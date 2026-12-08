-- Panel de administración: fechas de los campamentos, recálculo de edades, cuentas y cierre de temporada.

-- ── Fechas ──
alter table public.campamentos add column fecha_fin date;
alter table public.campamentos add constraint campamentos_fechas check (fecha_fin is null or (fecha_inicio is not null and fecha_fin >= fecha_inicio));

-- Código con que se arman los usuarios (alajuela.c0608, alajuela.general).
alter table public.campamentos add column cuenta text unique check (cuenta ~ '^[a-z0-9]{2,20}$');
alter table public.iglesias add column cuenta text unique check (cuenta ~ '^[a-z0-9]{2,30}$');

update public.campamentos c set fecha_inicio = v.ini, fecha_fin = v.fin, cuenta = v.cuenta
from (values ('6-8 años', date '2027-01-18', date '2027-01-18', 'c0608'),
             ('9-10 años', date '2027-01-16', date '2027-01-17', 'c0910'),
             ('11-12 años', date '2027-01-14', date '2027-01-16', 'c1112'),
             ('13-14 años', date '2027-01-11', date '2027-01-13', 'c1314'),
             ('15-16 años', date '2027-01-19', date '2027-01-21', 'c1516'),
             ('17-19 años', date '2027-01-08', date '2027-01-10', 'c1719'),
             ('20-25 años', date '2027-01-22', date '2027-01-24', 'c2025'),
             ('Obreros y pastores', date '2027-01-25', date '2027-01-29', 'obreros')) v(nombre, ini, fin, cuenta)
where c.nombre = v.nombre;

update public.iglesias i set cuenta = split_part(p.usuario, '.', 1)
from public.perfiles p where p.iglesia_id = i.id and p.rol = 'iglesia_general' and p.usuario like '%.general';

-- ── Recálculo de edades cuando cambia la fecha o el rango de un campamento ──
create or replace function privado.registros_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c public.campamentos;
  referencia date;
  fuera_de_rango boolean;
  cambio_relevante boolean;
  recalculo boolean := coalesce(current_setting('registro180.recalcular', true), '') = 'si';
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

create function privado.campamentos_recalcular() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fecha_inicio is distinct from old.fecha_inicio or new.edad_min is distinct from old.edad_min
     or new.edad_max is distinct from old.edad_max then
    perform set_config('registro180.recalcular', 'si', true);
    update public.registros set actualizado_en = actualizado_en where campamento_id = new.id;
    perform set_config('registro180.recalcular', '', true);
  end if;
  return null;
end $$;
revoke all on function privado.campamentos_recalcular() from public, anon, authenticated;
create trigger campamentos_recalcular after update on public.campamentos
  for each row execute function privado.campamentos_recalcular();

-- ── Cuentas (solo Admin Configuración) ──
-- Las contraseñas se generan en el servidor, se guardan solo como hash bcrypt y se devuelven una única vez.
create function privado.contrasena_nueva() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alfabeto constant text := 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sin 0/O, 1/l/I
  bytes bytea := extensions.gen_random_bytes(64);
  clave text := '';
  b integer;
begin
  for i in 0..63 loop
    b := get_byte(bytes, i);
    continue when b >= 228;  -- 228 = 57 × 4: sin sesgo
    clave := clave || substr(alfabeto, b % 57 + 1, 1);
    exit when length(clave) = 16;
  end loop;
  if length(clave) < 16 then return privado.contrasena_nueva(); end if;
  return substr(clave, 1, 4) || '-' || substr(clave, 5, 4) || '-' || substr(clave, 9, 4) || '-' || substr(clave, 13, 4);
end $$;

create function public.crear_cuentas(cuentas jsonb)
returns table (usuario text, contrasena text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  c jsonb;
  nuevo uuid;
  clave text;
  correo text;
begin
  if not privado.es_admin_config() then
    raise exception 'Solo Admin Configuración crea cuentas.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(cuentas) <> 'array' or jsonb_array_length(cuentas) > 200 then
    raise exception 'Lista de cuentas no válida.' using errcode = 'check_violation';
  end if;
  for c in select * from jsonb_array_elements(cuentas) loop
    usuario := lower(btrim(c ->> 'usuario'));
    if usuario !~ '^[a-z0-9]+([._-][a-z0-9]+)*$' or length(usuario) > 60 then
      raise exception 'Usuario no válido: %', usuario using errcode = 'check_violation';
    end if;
    if exists (select 1 from public.perfiles p where p.usuario = crear_cuentas.usuario) then
      raise exception 'El usuario % ya existe.', usuario using errcode = 'unique_violation';
    end if;
    correo := usuario || '@usuarios.registro180.invalid';
    clave := privado.contrasena_nueva();
    nuevo := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
      raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', nuevo, 'authenticated', 'authenticated', correo,
      extensions.crypt(clave, extensions.gen_salt('bf', 10)), now(), '{"provider":"email","providers":["email"]}',
      jsonb_build_object('usuario', usuario), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
    values (gen_random_uuid(), nuevo, nuevo::text, 'email',
      jsonb_build_object('sub', nuevo::text, 'email', correo, 'email_verified', true), now(), now());
    -- La política y los checks de perfiles validan rol, iglesia y campamento.
    insert into public.perfiles (user_id, usuario, rol, iglesia_id, campamento_id)
    values (nuevo, usuario, (c ->> 'rol')::public.rol_usuario, (c ->> 'iglesia_id')::smallint, (c ->> 'campamento_id')::smallint);
    contrasena := clave;
    return next;
  end loop;
end $$;

create function public.restablecer_contrasena(p_usuario text) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  id_usuario uuid;
  clave text := privado.contrasena_nueva();
begin
  if not privado.es_admin_config() then
    raise exception 'Solo Admin Configuración restablece contraseñas.' using errcode = 'insufficient_privilege';
  end if;
  select p.user_id into id_usuario from public.perfiles p where p.usuario = p_usuario;
  if id_usuario is null then raise exception 'No existe el usuario %.', p_usuario using errcode = 'no_data_found'; end if;
  update auth.users set encrypted_password = extensions.crypt(clave, extensions.gen_salt('bf', 10)), updated_at = now()
  where id = id_usuario;
  -- Cierra las sesiones abiertas con la contraseña anterior.
  delete from auth.refresh_tokens where user_id = id_usuario::text;
  delete from auth.sessions where user_id = id_usuario;
  return clave;
end $$;

-- ── Cierre de temporada: borrar los documentos (Ley 8968: no guardarlos más de lo necesario) ──
-- 1) documentos_guardados() da las rutas; 2) la app las borra con la API de Storage (Supabase no permite borrar por SQL);
-- 3) desenlazar_documentos_borrados() limpia en los registros las rutas cuyo archivo ya no existe.
create function public.documentos_guardados() returns setof text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not privado.es_admin_config() then
    raise exception 'Solo Admin Configuración.' using errcode = 'insufficient_privilege';
  end if;
  return query select o.name from storage.objects o where o.bucket_id = 'documentos' order by o.name;
end $$;

create function public.desenlazar_documentos_borrados() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  if not privado.es_admin_config() then
    raise exception 'Solo Admin Configuración.' using errcode = 'insufficient_privilege';
  end if;
  update public.registros r
  set permiso_path = case when exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.permiso_path) then r.permiso_path end,
      cedula_foto_path = case when exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.cedula_foto_path) then r.cedula_foto_path end
  where (r.permiso_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.permiso_path))
     or (r.cedula_foto_path is not null and not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = r.cedula_foto_path));
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function privado.contrasena_nueva() from public, anon, authenticated;
revoke all on function public.crear_cuentas(jsonb), public.restablecer_contrasena(text),
  public.documentos_guardados(), public.desenlazar_documentos_borrados() from public, anon;
grant execute on function public.crear_cuentas(jsonb), public.restablecer_contrasena(text),
  public.documentos_guardados(), public.desenlazar_documentos_borrados() to authenticated;
