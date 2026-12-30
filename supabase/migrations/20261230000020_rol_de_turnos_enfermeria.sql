-- Rol de turnos de Enfermería: personal asignable, turnos AM (7 a. m. a 2 p. m.) y PM (2 p. m. a 8 p. m.) por día de
-- campamento, y las versiones del PDF que se han generado. Solo lo ve y edita la cuenta «enfermeria_admin», que además
-- consulta lo mismo que Enfermería. La cuenta de Enfermería de siempre no cambia.

create or replace function privado.puede_ver(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config', 'enfermeria', 'enfermeria_admin')
      or (p.rol = 'director' and (p.campamento_id is null or p.campamento_id = p_campamento))
      or (p.rol = 'iglesia_general' and p.iglesia_id = p_iglesia)
      or (p.rol = 'iglesia_campamento' and p.iglesia_id = p_iglesia and p.campamento_id = p_campamento)))
$$;

create or replace function privado.es_enfermeria() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(privado.mi_rol() in ('enfermeria', 'enfermeria_admin'), false)
$$;

create function privado.es_enfermeria_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(privado.mi_rol() = 'enfermeria_admin', false)
$$;
revoke all on function privado.es_enfermeria_admin() from public, anon;
grant execute on function privado.es_enfermeria_admin() to authenticated, service_role;

-- ── Personal ──
create table public.personal_enfermeria (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (privado.texto_ok(nombre, 80)),
  puesto text check (puesto is null or privado.texto_ok(puesto, 60)),
  creado_en timestamptz not null default now()
);
create unique index personal_enfermeria_nombre on public.personal_enfermeria (lower(nombre));

create function privado.personal_enfermeria_preparar() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.nombre := regexp_replace(btrim(new.nombre), '\s+', ' ', 'g');
  new.puesto := nullif(regexp_replace(btrim(new.puesto), '\s+', ' ', 'g'), '');
  return new;
end $$;
create trigger preparar before insert or update on public.personal_enfermeria
  for each row execute function privado.personal_enfermeria_preparar();

-- ── Turnos ──
create table public.turnos_enfermeria (
  campamento_id smallint not null references public.campamentos on delete cascade,
  fecha date not null,
  turno text not null check (turno in ('am', 'pm')),
  personal_id uuid not null references public.personal_enfermeria on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (campamento_id, fecha, turno, personal_id)
);
create index turnos_enfermeria_personal on public.turnos_enfermeria (personal_id);

-- El día debe ser del campamento. Si luego cambian las fechas, lo asignado se conserva y la app lo avisa.
create function privado.turnos_enfermeria_validar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.campamentos c where c.id = new.campamento_id
                 and new.fecha between c.fecha_inicio and coalesce(c.fecha_fin, c.fecha_inicio)) then
    raise exception 'Ese día no es parte del campamento.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function privado.turnos_enfermeria_validar() from public, anon, authenticated;
create trigger validar before insert or update on public.turnos_enfermeria
  for each row execute function privado.turnos_enfermeria_validar();

-- ── Versiones del PDF ── (contenido: lo que decía el rol, para saber si hubo cambios después)
create table public.rol_enfermeria_versiones (
  numero integer primary key check (numero > 0),
  contenido text not null check (length(contenido) <= 200000),
  generado_en timestamptz not null default now()
);

revoke all on public.personal_enfermeria, public.turnos_enfermeria, public.rol_enfermeria_versiones from anon;
alter table public.personal_enfermeria enable row level security;
alter table public.turnos_enfermeria enable row level security;
alter table public.rol_enfermeria_versiones enable row level security;
create policy enfermeria_admin on public.personal_enfermeria for all to authenticated
  using ((select privado.es_enfermeria_admin())) with check ((select privado.es_enfermeria_admin()));
create policy enfermeria_admin on public.turnos_enfermeria for all to authenticated
  using ((select privado.es_enfermeria_admin())) with check ((select privado.es_enfermeria_admin()));
create policy leer on public.rol_enfermeria_versiones for select to authenticated using ((select privado.es_enfermeria_admin()));
create policy agregar on public.rol_enfermeria_versiones for insert to authenticated with check ((select privado.es_enfermeria_admin()));
