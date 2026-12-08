-- Registro 180: esquema base, reglas de validación y seguridad por filas (RLS).
-- Toda la lógica de acceso vive en la base de datos: la aplicación no decide quién ve qué.

-- ───────────────────────── Tipos ─────────────────────────
create type public.rol_usuario as enum ('iglesia_general', 'iglesia_campamento', 'admin', 'admin_config', 'enfermeria');
create type public.tipo_registro as enum ('campista', 'lider', 'staff');
create type public.genero as enum ('hombre', 'mujer');
create type public.estado_registro as enum ('aprobado', 'pendiente_revision');

-- Funciones internas: fuera del esquema público para que no se expongan por la API.
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated;

-- ───────────────────────── Catálogos ─────────────────────────
create table public.iglesias (
  id smallint generated always as identity primary key,
  nombre text not null unique check (length(btrim(nombre)) between 2 and 80),
  activa boolean not null default true,
  creado_en timestamptz not null default now()
);

create table public.campamentos (
  id smallint generated always as identity primary key,
  nombre text not null unique check (length(btrim(nombre)) between 2 and 80),
  edad_min smallint,
  edad_max smallint,
  -- Grupal: solo se registra iglesia y cantidad (p. ej. Obreros y pastores).
  es_grupal boolean not null default false,
  tipos_permitidos public.tipo_registro[] not null default '{campista,lider,staff}',
  -- Fecha contra la que se calcula la edad. Si está vacía se usa la fecha del registro.
  fecha_inicio date,
  orden smallint not null default 0,
  activo boolean not null default true,
  check ((edad_min is null and edad_max is null) or (edad_min >= 0 and edad_max >= edad_min))
);

create table public.costos (
  campamento_id smallint not null references public.campamentos on delete cascade,
  tipo public.tipo_registro not null,
  monto integer not null check (monto >= 0),
  primary key (campamento_id, tipo),
  constraint staff_sin_costo check (tipo <> 'staff' or monto = 0)
);

-- ───────────────────────── Usuarios ─────────────────────────
create table public.perfiles (
  user_id uuid primary key references auth.users on delete cascade,
  usuario text not null unique check (usuario ~ '^[a-z0-9._-]{3,60}$'),
  nombre text check (length(nombre) <= 120),
  rol public.rol_usuario not null,
  iglesia_id smallint references public.iglesias,
  campamento_id smallint references public.campamentos,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  constraint alcance_segun_rol check (case rol
    when 'iglesia_general' then iglesia_id is not null and campamento_id is null
    when 'iglesia_campamento' then iglesia_id is not null and campamento_id is not null
    else iglesia_id is null and campamento_id is null end)
);

-- ───────────────────────── Funciones de alcance ─────────────────────────
create function privado.mi_rol() returns public.rol_usuario
language sql stable security definer set search_path = '' as $$
  select p.rol from public.perfiles p where p.user_id = auth.uid() and p.activo
$$;

create function privado.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(privado.mi_rol() in ('admin', 'admin_config'), false)
$$;

create function privado.es_admin_config() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(privado.mi_rol() = 'admin_config', false)
$$;

-- Lectura: admins y enfermería todo; iglesia general su iglesia; iglesia-campamento su iglesia y campamento.
create function privado.puede_ver(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config', 'enfermeria')
      or (p.rol = 'iglesia_general' and p.iglesia_id = p_iglesia)
      or (p.rol = 'iglesia_campamento' and p.iglesia_id = p_iglesia and p.campamento_id = p_campamento)))
$$;

-- Escritura: igual que lectura, pero enfermería nunca escribe.
create function privado.puede_escribir(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config')
      or (p.rol = 'iglesia_general' and p.iglesia_id = p_iglesia)
      or (p.rol = 'iglesia_campamento' and p.iglesia_id = p_iglesia and p.campamento_id = p_campamento)))
$$;

-- Escrituras sin usuario: clave de servicio o migraciones. (anon no tiene permisos de escritura.)
create function privado.es_sistema() returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is null
$$;

create function privado.texto_ok(t text, maximo integer) returns boolean
language sql immutable set search_path = '' as $$
  select t is not null and length(t) between 1 and maximo
$$;

create function privado.telefono_ok(t text) returns boolean
language sql immutable set search_path = '' as $$
  select t is not null and t ~ '^\+?[0-9]{8,15}$'
$$;

create function privado.lista_ok(a text[]) returns boolean
language sql immutable set search_path = '' as $$
  select cardinality(a) <= 30 and not exists (select 1 from unnest(a) x where x is null or length(x) not between 1 and 80)
$$;

create function privado.hoy_cr() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Costa_Rica')::date
$$;

-- ───────────────────────── Registros individuales ─────────────────────────
create sequence public.registros_numero_seq maxvalue 999999 no cycle;

create table public.registros (
  id uuid primary key default gen_random_uuid(),
  numero integer not null unique,
  codigo text not null unique check (codigo ~ '^[A-Z]{3}[0-9]{6}$'),
  iglesia_id smallint not null references public.iglesias,
  campamento_id smallint not null references public.campamentos,
  tipo public.tipo_registro not null,
  nombre text not null check (privado.texto_ok(nombre, 60)),
  apellido text not null check (privado.texto_ok(apellido, 60)),
  segundo_apellido text not null check (privado.texto_ok(segundo_apellido, 60)),
  telefono text not null check (privado.telefono_ok(telefono)),
  genero public.genero not null,
  fecha_nacimiento date not null,
  edad smallint not null check (edad between 0 and 120),
  encargado_nombre text check (encargado_nombre is null or privado.texto_ok(encargado_nombre, 120)),
  cedula text check (cedula is null or cedula ~ '^[0-9A-Za-z-]{5,25}$'),
  limites_actividades text[] not null default '{}' check (privado.lista_ok(limites_actividades)),
  padecimientos boolean not null,
  padecimientos_detalle text check (padecimientos_detalle is null or privado.texto_ok(padecimientos_detalle, 1000)),
  alergias boolean not null,
  alergias_detalle text[] not null default '{}' check (privado.lista_ok(alergias_detalle)),
  emergencia1_nombre text not null check (privado.texto_ok(emergencia1_nombre, 120)),
  emergencia1_telefono text not null check (privado.telefono_ok(emergencia1_telefono)),
  emergencia2_nombre text check (emergencia2_nombre is null or privado.texto_ok(emergencia2_nombre, 120)),
  emergencia2_telefono text check (emergencia2_telefono is null or privado.telefono_ok(emergencia2_telefono)),
  autoriza_traslado boolean not null,
  retiro1_nombre text check (retiro1_nombre is null or privado.texto_ok(retiro1_nombre, 120)),
  retiro1_telefono text check (retiro1_telefono is null or privado.telefono_ok(retiro1_telefono)),
  retiro2_nombre text check (retiro2_nombre is null or privado.texto_ok(retiro2_nombre, 120)),
  retiro2_telefono text check (retiro2_telefono is null or privado.telefono_ok(retiro2_telefono)),
  permiso_path text,
  cedula_foto_path text,
  estado public.estado_registro not null default 'aprobado',
  revisado_por uuid references auth.users on delete set null,
  revisado_en timestamptz,
  creado_por uuid references auth.users on delete set null,
  creado_en timestamptz not null default now(),
  actualizado_por uuid references auth.users on delete set null,
  actualizado_en timestamptz not null default now(),
  -- Campistas: encargado legal y cédula (del encargado si es menor).
  constraint campista_encargado check (tipo <> 'campista' or (encargado_nombre is not null and cedula is not null)),
  -- Campistas menores: al menos un contacto de retiro.
  constraint menor_retiro check (tipo <> 'campista' or edad >= 18 or (retiro1_nombre is not null and retiro1_telefono is not null)),
  constraint retiro2_completo check ((retiro2_nombre is null) = (retiro2_telefono is null)),
  constraint emergencia2_completo check ((emergencia2_nombre is null) = (emergencia2_telefono is null)),
  constraint padecimientos_detalle_requerido check (padecimientos = (padecimientos_detalle is not null)),
  constraint alergias_detalle_requerido check (alergias = (cardinality(alergias_detalle) > 0))
);

create index registros_iglesia_campamento on public.registros (iglesia_id, campamento_id);
create index registros_campamento on public.registros (campamento_id);
create index registros_pendientes on public.registros (estado) where estado = 'pendiente_revision';

create function privado.limpiar(t text) returns text
language sql immutable set search_path = '' as $$ select nullif(btrim(regexp_replace(t, '\s+', ' ', 'g')), '') $$;

create function privado.limpiar_telefono(t text) returns text
language sql immutable set search_path = '' as $$ select nullif(regexp_replace(t, '[^0-9+]', '', 'g'), '') $$;

create function privado.limpiar_lista(a text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct privado.limpiar(x)) filter (where privado.limpiar(x) is not null), '{}') from unnest(a) x
$$;

create function privado.inicial(t text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(regexp_replace(upper(translate(left(btrim(t), 1), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '[^A-Z]', '', 'g'), ''), 'X')
$$;

create function privado.registros_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.campamentos;
  referencia date;
  fuera_de_rango boolean;
  cambio_relevante boolean;
begin
  -- Normalizar texto, teléfonos y listas.
  new.nombre := privado.limpiar(new.nombre);
  new.apellido := privado.limpiar(new.apellido);
  new.segundo_apellido := privado.limpiar(new.segundo_apellido);
  new.encargado_nombre := privado.limpiar(new.encargado_nombre);
  new.cedula := upper(regexp_replace(new.cedula, '\s', '', 'g'));
  new.cedula := nullif(new.cedula, '');
  new.padecimientos_detalle := privado.limpiar(new.padecimientos_detalle);
  new.emergencia1_nombre := privado.limpiar(new.emergencia1_nombre);
  new.emergencia2_nombre := privado.limpiar(new.emergencia2_nombre);
  new.retiro1_nombre := privado.limpiar(new.retiro1_nombre);
  new.retiro2_nombre := privado.limpiar(new.retiro2_nombre);
  new.telefono := privado.limpiar_telefono(new.telefono);
  new.emergencia1_telefono := privado.limpiar_telefono(new.emergencia1_telefono);
  new.emergencia2_telefono := privado.limpiar_telefono(new.emergencia2_telefono);
  new.retiro1_telefono := privado.limpiar_telefono(new.retiro1_telefono);
  new.retiro2_telefono := privado.limpiar_telefono(new.retiro2_telefono);
  new.limites_actividades := privado.limpiar_lista(coalesce(new.limites_actividades, '{}'));
  new.alergias_detalle := privado.limpiar_lista(coalesce(new.alergias_detalle, '{}'));
  if not new.padecimientos then new.padecimientos_detalle := null; end if;
  if not new.alergias then new.alergias_detalle := '{}'; end if;

  -- Campos fijos: no se pueden falsificar desde el cliente.
  if tg_op = 'INSERT' then
    new.numero := nextval('public.registros_numero_seq');
    new.codigo := privado.inicial(new.nombre) || privado.inicial(new.apellido) || privado.inicial(new.segundo_apellido)
                  || lpad(new.numero::text, 6, '0');
    new.creado_por := auth.uid();
    new.creado_en := now();
  else
    new.id := old.id;
    new.numero := old.numero;
    new.codigo := old.codigo;
    new.creado_por := old.creado_por;
    new.creado_en := old.creado_en;
  end if;
  new.actualizado_por := auth.uid();
  new.actualizado_en := now();

  select * into c from public.campamentos where id = new.campamento_id;
  if c.es_grupal then
    raise exception 'El campamento «%» se registra solo por cantidad.', c.nombre using errcode = 'check_violation';
  end if;
  if not (new.tipo = any (c.tipos_permitidos)) then
    raise exception 'El tipo de registro no aplica para «%».', c.nombre using errcode = 'check_violation';
  end if;
  if new.tipo = 'staff' and not (privado.es_admin() or privado.es_sistema())
     and (tg_op = 'INSERT' or old.tipo is distinct from 'staff') then
    raise exception 'Solo la administración puede registrar Staff.' using errcode = 'insufficient_privilege';
  end if;

  -- Edad al inicio del campamento (o a la fecha de registro si no hay fecha de inicio).
  referencia := coalesce(c.fecha_inicio, case when tg_op = 'INSERT' then privado.hoy_cr() else (old.creado_en at time zone 'America/Costa_Rica')::date end);
  if new.fecha_nacimiento > referencia then
    raise exception 'La fecha de nacimiento no es válida.' using errcode = 'check_violation';
  end if;
  new.edad := extract(year from age(referencia, new.fecha_nacimiento));

  -- Datos que no aplican a líderes/staff ni (retiro) a mayores de edad.
  if new.tipo <> 'campista' then
    new.encargado_nombre := null;
    new.cedula := null;
  end if;
  if new.tipo <> 'campista' or new.edad >= 18 then
    new.retiro1_nombre := null; new.retiro1_telefono := null;
    new.retiro2_nombre := null; new.retiro2_telefono := null;
  end if;

  -- Los documentos deben estar dentro de la carpeta de este registro.
  if new.permiso_path is not null and new.permiso_path not like new.id::text || '/permiso-%' then
    raise exception 'Ruta de documento no válida.' using errcode = 'check_violation';
  end if;
  if new.cedula_foto_path is not null and new.cedula_foto_path not like new.id::text || '/cedula-%' then
    raise exception 'Ruta de documento no válida.' using errcode = 'check_violation';
  end if;

  -- Advertencia de edad: se guarda igual, pero queda pendiente hasta que un admin la acepte.
  fuera_de_rango := new.tipo = 'campista' and c.edad_min is not null and new.edad not between c.edad_min and c.edad_max;
  cambio_relevante := tg_op = 'INSERT' or new.fecha_nacimiento is distinct from old.fecha_nacimiento
                      or new.campamento_id is distinct from old.campamento_id or new.tipo is distinct from old.tipo;
  if cambio_relevante then
    new.estado := case when fuera_de_rango then 'pendiente_revision' else 'aprobado' end::public.estado_registro;
    new.revisado_por := null;
    new.revisado_en := null;
  elsif new.estado is distinct from old.estado then
    if not (privado.es_admin() or privado.es_sistema()) then
      new.estado := old.estado;  -- solo la administración acepta advertencias
    elsif new.estado = 'aprobado' then
      new.revisado_por := auth.uid();
      new.revisado_en := now();
    else
      new.revisado_por := null;
      new.revisado_en := null;
    end if;
  else
    new.revisado_por := old.revisado_por;
    new.revisado_en := old.revisado_en;
  end if;
  return new;
end $$;

create trigger registros_preparar before insert or update on public.registros
  for each row execute function privado.registros_preparar();

-- ───────────────────────── Registros grupales (Obreros y pastores) ─────────────────────────
create table public.registros_grupales (
  id uuid primary key default gen_random_uuid(),
  iglesia_id smallint not null references public.iglesias,
  campamento_id smallint not null references public.campamentos,
  cantidad integer not null check (cantidad between 0 and 9999),
  creado_por uuid references auth.users on delete set null,
  actualizado_por uuid references auth.users on delete set null,
  actualizado_en timestamptz not null default now(),
  unique (iglesia_id, campamento_id)
);

create function privado.grupales_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.campamentos where id = new.campamento_id and es_grupal) then
    raise exception 'Este campamento requiere registros individuales.' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then new.creado_por := auth.uid(); else new.id := old.id; new.creado_por := old.creado_por; end if;
  new.actualizado_por := auth.uid();
  new.actualizado_en := now();
  return new;
end $$;

create trigger grupales_preparar before insert or update on public.registros_grupales
  for each row execute function privado.grupales_preparar();

-- Escritura grupal: administración, o la cuenta de esa iglesia para ese campamento.
create function privado.puede_escribir_grupal(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config')
      or (p.rol = 'iglesia_campamento' and p.iglesia_id = p_iglesia and p.campamento_id = p_campamento)))
$$;

-- ───────────────────────── Pagos ─────────────────────────
create table public.pagos (
  id uuid primary key default gen_random_uuid(),
  iglesia_id smallint not null references public.iglesias,
  campamento_id smallint not null references public.campamentos,
  monto integer not null check (monto > 0),
  fecha date not null default privado.hoy_cr(),
  detalle text check (length(detalle) <= 500),
  creado_por uuid references auth.users on delete set null default auth.uid(),
  creado_en timestamptz not null default now()
);
create index pagos_iglesia_campamento on public.pagos (iglesia_id, campamento_id);

-- ───────────────────────── Permisos y RLS ─────────────────────────
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema privado from public, anon;
grant usage on schema privado to service_role;
grant execute on all functions in schema privado to authenticated, service_role;
alter default privileges in schema public revoke all on tables from anon;

alter table public.iglesias enable row level security;
alter table public.campamentos enable row level security;
alter table public.costos enable row level security;
alter table public.perfiles enable row level security;
alter table public.registros enable row level security;
alter table public.registros_grupales enable row level security;
alter table public.pagos enable row level security;

-- Catálogos: lectura para cualquier usuario con perfil; cambios solo Admin Configuración.
create policy leer on public.iglesias for select to authenticated using (privado.mi_rol() is not null);
create policy configurar on public.iglesias for all to authenticated using (privado.es_admin_config()) with check (privado.es_admin_config());
create policy leer on public.campamentos for select to authenticated using (privado.mi_rol() is not null);
create policy configurar on public.campamentos for all to authenticated using (privado.es_admin_config()) with check (privado.es_admin_config());
create policy leer on public.costos for select to authenticated using (privado.mi_rol() is not null);
create policy configurar on public.costos for all to authenticated using (privado.es_admin_config()) with check (privado.es_admin_config());

-- Perfiles: cada quien ve el suyo; la administración ve todos; solo Admin Configuración los cambia.
create policy leer_propio on public.perfiles for select to authenticated using (user_id = (select auth.uid()) or privado.es_admin());
create policy configurar on public.perfiles for all to authenticated using (privado.es_admin_config()) with check (privado.es_admin_config());

-- Registros individuales.
create policy leer on public.registros for select to authenticated using (privado.puede_ver(iglesia_id, campamento_id));
create policy crear on public.registros for insert to authenticated with check (privado.puede_escribir(iglesia_id, campamento_id));
create policy editar on public.registros for update to authenticated
  using (privado.puede_escribir(iglesia_id, campamento_id)) with check (privado.puede_escribir(iglesia_id, campamento_id));
create policy borrar on public.registros for delete to authenticated using (privado.puede_escribir(iglesia_id, campamento_id));

-- Registros grupales.
create policy leer on public.registros_grupales for select to authenticated using (privado.puede_ver(iglesia_id, campamento_id));
create policy crear on public.registros_grupales for insert to authenticated with check (privado.puede_escribir_grupal(iglesia_id, campamento_id));
create policy editar on public.registros_grupales for update to authenticated
  using (privado.puede_escribir_grupal(iglesia_id, campamento_id)) with check (privado.puede_escribir_grupal(iglesia_id, campamento_id));
create policy borrar on public.registros_grupales for delete to authenticated using (privado.puede_escribir_grupal(iglesia_id, campamento_id));

-- Pagos: solo administración.
create policy administrar on public.pagos for all to authenticated using (privado.es_admin()) with check (privado.es_admin());

-- ───────────────────────── Vistas (respetan RLS del usuario) ─────────────────────────
create view public.v_registros with (security_invoker = true) as
select r.*, i.nombre as iglesia, c.nombre as campamento,
       coalesce(k.monto, 0) as costo,
       (r.tipo = 'campista' and r.permiso_path is null) as falta_permiso,
       (r.tipo = 'campista' and r.cedula_foto_path is null) as falta_cedula,
       cardinality(r.limites_actividades) as cantidad_limites,
       cardinality(r.alergias_detalle) as cantidad_alergias
from public.registros r
join public.iglesias i on i.id = r.iglesia_id
join public.campamentos c on c.id = r.campamento_id
left join public.costos k on k.campamento_id = r.campamento_id and k.tipo = r.tipo and r.tipo <> 'staff';

create view public.v_asistencia with (security_invoker = true) as
with ind as (
  select r.iglesia_id, r.campamento_id,
         count(*) filter (where r.tipo = 'campista' and r.genero = 'hombre') as campistas_hombre,
         count(*) filter (where r.tipo = 'campista' and r.genero = 'mujer') as campistas_mujer,
         count(*) filter (where r.tipo = 'lider' and r.genero = 'hombre') as lideres_hombre,
         count(*) filter (where r.tipo = 'lider' and r.genero = 'mujer') as lideres_mujer,
         count(*) filter (where r.tipo = 'staff') as staff,
         0::bigint as cantidad_grupal,
         sum(r.costo) as costo_total
  from public.v_registros r group by r.iglesia_id, r.campamento_id
), grp as (
  select g.iglesia_id, g.campamento_id, 0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint,
         g.cantidad::bigint, g.cantidad::bigint * coalesce(k.monto, 0)
  from public.registros_grupales g
  left join public.costos k on k.campamento_id = g.campamento_id and k.tipo = 'campista'
), todo as (select * from ind union all select * from grp)
select t.iglesia_id, i.nombre as iglesia, t.campamento_id, c.nombre as campamento, c.orden,
       t.campistas_hombre, t.campistas_mujer, t.lideres_hombre, t.lideres_mujer, t.staff, t.cantidad_grupal,
       t.campistas_hombre + t.campistas_mujer + t.lideres_hombre + t.lideres_mujer + t.cantidad_grupal as total_sin_staff,
       t.campistas_hombre + t.campistas_mujer + t.lideres_hombre + t.lideres_mujer + t.cantidad_grupal + t.staff as total_general,
       coalesce(t.costo_total, 0)::bigint as costo_total
from todo t
join public.iglesias i on i.id = t.iglesia_id
join public.campamentos c on c.id = t.campamento_id;

create view public.v_finanzas with (security_invoker = true) as
with a as (
  select iglesia_id, campamento_id, campistas_hombre + campistas_mujer + cantidad_grupal as campistas,
         lideres_hombre + lideres_mujer as lideres, staff, total_general, costo_total
  from public.v_asistencia
), p as (
  select iglesia_id, campamento_id, sum(monto)::bigint as pagado from public.pagos group by iglesia_id, campamento_id
)
select coalesce(a.iglesia_id, p.iglesia_id) as iglesia_id, i.nombre as iglesia,
       coalesce(a.campamento_id, p.campamento_id) as campamento_id, c.nombre as campamento, c.orden,
       coalesce(a.campistas, 0) as campistas, coalesce(a.lideres, 0) as lideres, coalesce(a.staff, 0) as staff,
       coalesce(a.total_general, 0) as total_general, coalesce(a.costo_total, 0) as costo_total,
       coalesce(p.pagado, 0) as pagado, coalesce(a.costo_total, 0) - coalesce(p.pagado, 0) as saldo
from a full join p on p.iglesia_id = a.iglesia_id and p.campamento_id = a.campamento_id
join public.iglesias i on i.id = coalesce(a.iglesia_id, p.iglesia_id)
join public.campamentos c on c.id = coalesce(a.campamento_id, p.campamento_id);

revoke all on public.v_registros, public.v_asistencia, public.v_finanzas from anon;
grant select on public.v_registros, public.v_asistencia, public.v_finanzas to authenticated;
