-- Metas de campistas por iglesia, cupos con lista de espera, cierre manual de la inscripción,
-- segunda foto de cédula y cuentas de Director de campamento (solo lectura).

-- ───────────────────────── Campamentos: cupo e inscripción ─────────────────────────
-- cupo: máximo de campistas y líderes (Staff no cuenta). Vacío = sin límite. Solo Admin Configuración lo cambia
-- (la política «configurar» de campamentos ya lo limita a ese rol).
alter table public.campamentos add column cupo integer check (cupo is null or cupo between 0 and 99999);
alter table public.campamentos add column inscripcion_abierta boolean not null default true;

create function privado.inscripcion_abierta(p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.inscripcion_abierta from public.campamentos c where c.id = p_campamento), true)
$$;

-- ───────────────────────── Director de campamento ─────────────────────────
-- Sin iglesia; con campamento ve solo ese campamento (sin campamento vería todos).
alter table public.perfiles drop constraint alcance_segun_rol;
alter table public.perfiles add constraint alcance_segun_rol check (case rol
  when 'iglesia_general' then iglesia_id is not null and campamento_id is null
  when 'iglesia_campamento' then iglesia_id is not null and campamento_id is not null
  when 'director' then iglesia_id is null
  else iglesia_id is null and campamento_id is null end);

create or replace function privado.puede_ver(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config', 'enfermeria')
      or (p.rol = 'director' and (p.campamento_id is null or p.campamento_id = p_campamento))
      or (p.rol = 'iglesia_general' and p.iglesia_id = p_iglesia)
      or (p.rol = 'iglesia_campamento' and p.iglesia_id = p_iglesia and p.campamento_id = p_campamento)))
$$;

-- Escritura: las iglesias solo mientras la inscripción del campamento esté abierta. Director y Enfermería nunca.
create or replace function privado.puede_escribir(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config')
      or (privado.inscripcion_abierta(p_campamento) and (
        (p.rol = 'iglesia_general' and p.iglesia_id = p_iglesia)
        or (p.rol = 'iglesia_campamento' and p.iglesia_id = p_iglesia and p.campamento_id = p_campamento)))))
$$;

create or replace function privado.puede_escribir_grupal(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config')
      or (p.rol = 'iglesia_campamento' and p.iglesia_id = p_iglesia and p.campamento_id = p_campamento
          and privado.inscripcion_abierta(p_campamento))))
$$;

-- ───────────────────────── Segunda foto de cédula ─────────────────────────
alter table public.registros add column cedula_foto2_path text;

-- ───────────────────────── Registro: cupo y lista de espera ─────────────────────────
-- Igual que la versión anterior, más:
--  · si el campamento tiene cupo y ya está lleno, lo que registra una iglesia queda «en_espera»;
--  · solo la administración saca a alguien de la espera (lo acepta) o lo marca «rechazado»;
--  · la segunda foto de cédula también debe estar en la carpeta del registro.
create or replace function privado.registros_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.campamentos;
  referencia date;
  fuera_de_rango boolean;
  cambio_relevante boolean;
  recalculo boolean := coalesce(current_setting('registro180.recalcular', true), '') = 'si';
  administra boolean := privado.es_admin() or privado.es_sistema();
  ocupados integer;
  lleno boolean := false;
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
  if new.tipo = 'staff' and not administra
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
  if new.cedula_foto2_path is not null and new.cedula_foto2_path not like new.id::text || '/cedula-%' then
    raise exception 'Ruta de documento no válida.' using errcode = 'check_violation';
  end if;

  -- Cupo: al entrar al campamento (registro nuevo, cambio de campamento o deja de ser Staff).
  -- La administración puede pasar del cupo; las iglesias quedan en lista de espera.
  if c.cupo is not null and new.tipo <> 'staff' and not administra
     and (tg_op = 'INSERT' or new.campamento_id is distinct from old.campamento_id or old.tipo = 'staff') then
    perform pg_advisory_xact_lock(180, new.campamento_id);  -- dos registros a la vez no pasan del cupo
    select count(*) into ocupados from public.registros r
    where r.campamento_id = new.campamento_id and r.tipo <> 'staff' and r.id <> new.id
      and r.estado in ('aprobado', 'pendiente_revision');
    lleno := ocupados >= c.cupo;
  end if;

  -- Advertencia de edad: se guarda igual, pero queda pendiente hasta que un admin la acepte.
  fuera_de_rango := new.tipo = 'campista' and c.edad_min is not null and new.edad not between c.edad_min and c.edad_max;
  cambio_relevante := tg_op = 'INSERT' or new.fecha_nacimiento is distinct from old.fecha_nacimiento
                      or new.campamento_id is distinct from old.campamento_id or new.tipo is distinct from old.tipo;

  if tg_op = 'UPDATE' and old.estado in ('en_espera', 'rechazado') then
    -- En lista de espera o no aceptado: solo la administración cambia el estado.
    if new.estado is distinct from old.estado and administra then
      if new.estado in ('aprobado', 'pendiente_revision') then
        -- Aceptado en el campamento; la edad fuera de rango sigue su propia revisión.
        new.estado := case when fuera_de_rango then 'pendiente_revision' else 'aprobado' end::public.estado_registro;
      end if;
      new.revisado_por := null; new.revisado_en := null;
    elsif new.campamento_id is distinct from old.campamento_id and not administra then
      -- La iglesia lo pasó a otro campamento: se evalúa como un registro nuevo.
      new.estado := case when lleno then 'en_espera' when fuera_de_rango then 'pendiente_revision' else 'aprobado' end::public.estado_registro;
      new.revisado_por := null; new.revisado_en := null;
    else
      new.estado := old.estado; new.revisado_por := old.revisado_por; new.revisado_en := old.revisado_en;
    end if;
  elsif cambio_relevante then
    new.estado := case when lleno then 'en_espera' when fuera_de_rango then 'pendiente_revision' else 'aprobado' end::public.estado_registro;
    new.revisado_por := null;
    new.revisado_en := null;
  elsif recalculo then
    -- Cambió la fecha o el rango de edad del campamento (Configuración): se vuelve a evaluar.
    if not fuera_de_rango then
      if old.estado <> 'aprobado' then new.revisado_por := null; new.revisado_en := null;
      else new.revisado_por := old.revisado_por; new.revisado_en := old.revisado_en; end if;
      new.estado := 'aprobado';
    elsif old.estado = 'aprobado' and old.revisado_por is not null and new.edad = old.edad then
      new.estado := old.estado; new.revisado_por := old.revisado_por; new.revisado_en := old.revisado_en;  -- ya aceptado por un admin
    else
      new.estado := 'pendiente_revision'; new.revisado_por := null; new.revisado_en := null;
    end if;
  elsif new.estado is distinct from old.estado then
    if not administra then
      new.estado := old.estado;  -- solo la administración acepta advertencias o mueve a lista de espera
      new.revisado_por := old.revisado_por; new.revisado_en := old.revisado_en;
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

-- Cupos de cada campamento, para todos los usuarios: solo cantidades, sin datos de nadie.
-- «En espera» solo lo ve la administración.
create function public.cupos()
returns table (campamento_id smallint, cupo integer, ocupados integer, disponibles integer, en_espera integer)
language sql stable security definer set search_path = '' as $$
  select c.id, c.cupo, coalesce(o.n, 0)::integer,
         case when c.cupo is null then null else greatest(c.cupo - coalesce(o.n, 0), 0)::integer end,
         case when privado.es_admin() then coalesce(e.n, 0)::integer end
  from public.campamentos c
  left join (select r.campamento_id, count(*) as n from public.registros r
             where r.tipo <> 'staff' and r.estado in ('aprobado', 'pendiente_revision') group by r.campamento_id) o on o.campamento_id = c.id
  left join (select r.campamento_id, count(*) as n from public.registros r
             where r.estado = 'en_espera' group by r.campamento_id) e on e.campamento_id = c.id
  where privado.mi_rol() is not null and not c.es_grupal
  order by c.orden
$$;
revoke all on function public.cupos() from public, anon;
grant execute on function public.cupos() to authenticated;

-- Asistencia y finanzas cuentan solo a quienes están en el campamento (no la lista de espera ni los no aceptados).
create or replace view public.v_asistencia with (security_invoker = true) as
with ind as (
  select r.iglesia_id, r.campamento_id,
         count(*) filter (where r.tipo = 'campista' and r.genero = 'hombre') as campistas_hombre,
         count(*) filter (where r.tipo = 'campista' and r.genero = 'mujer') as campistas_mujer,
         count(*) filter (where r.tipo = 'lider' and r.genero = 'hombre') as lideres_hombre,
         count(*) filter (where r.tipo = 'lider' and r.genero = 'mujer') as lideres_mujer,
         count(*) filter (where r.tipo = 'staff') as staff,
         0::bigint as cantidad_grupal,
         sum(r.costo) as costo_total
  from public.v_registros r
  where r.estado in ('aprobado', 'pendiente_revision')
  group by r.iglesia_id, r.campamento_id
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

-- ───────────────────────── Metas de campistas (administración) ─────────────────────────
create table public.metas (
  iglesia_id smallint not null references public.iglesias on delete cascade,
  campamento_id smallint not null references public.campamentos on delete cascade,
  meta integer not null check (meta between 0 and 9999),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid() references auth.users on delete set null,
  primary key (iglesia_id, campamento_id)
);
create index metas_campamento on public.metas (campamento_id);
create index metas_actualizado_por on public.metas (actualizado_por);

create function privado.metas_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.campamentos where id = new.campamento_id and es_grupal) then
    raise exception 'Las metas son solo para campamentos con registro de campistas.' using errcode = 'check_violation';
  end if;
  new.actualizado_en := now();
  new.actualizado_por := auth.uid();
  return new;
end $$;
revoke all on function privado.metas_preparar() from public, anon, authenticated;
create trigger preparar before insert or update on public.metas for each row execute function privado.metas_preparar();

revoke all on public.metas from anon;
alter table public.metas enable row level security;
create policy administrar on public.metas for all to authenticated using (privado.es_admin()) with check (privado.es_admin());

-- ───────────────────────── Cierre de temporada: también la segunda foto ─────────────────────────
create or replace function public.desenlazar_documentos_borrados() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  if not privado.es_admin_config() then
    raise exception 'Solo Admin Configuración.' using errcode = 'insufficient_privilege';
  end if;
  update public.registros r
  set permiso_path = case when exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.permiso_path) then r.permiso_path end,
      cedula_foto_path = case when exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.cedula_foto_path) then r.cedula_foto_path end,
      cedula_foto2_path = case when exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.cedula_foto2_path) then r.cedula_foto2_path end
  where (r.permiso_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.permiso_path))
     or (r.cedula_foto_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.cedula_foto_path))
     or (r.cedula_foto2_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.cedula_foto2_path));
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function privado.inscripcion_abierta(smallint) from public, anon;
grant execute on function privado.inscripcion_abierta(smallint) to authenticated, service_role;
