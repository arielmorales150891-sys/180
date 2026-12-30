-- Rol de turnos de Enfermería:
--  · lo consultan también la administración (todo) y los directores (solo su campamento, y de quienes tienen turno ahí);
--  · teléfono del personal, para contactarlo;
--  · horarios de los turnos: general, de un campamento o de un día. Editar sigue siendo solo de Admin Enfermería.

-- p_campamento nulo: el horario general, que ven todos ellos.
create function privado.ve_rol_enfermeria(p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.perfiles p
    where p.user_id = auth.uid() and p.activo and (
      p.rol in ('admin', 'admin_config', 'enfermeria', 'enfermeria_admin')
      or (p.rol = 'director' and (p.campamento_id is null or p_campamento is null or p.campamento_id = p_campamento))))
$$;
create function privado.ve_personal_enfermeria(p_personal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_enfermeria() or privado.es_admin()
    or exists (select 1 from public.turnos_enfermeria t where t.personal_id = p_personal and privado.ve_rol_enfermeria(t.campamento_id))
$$;
revoke all on function privado.ve_rol_enfermeria(smallint), privado.ve_personal_enfermeria(uuid) from public, anon;
grant execute on function privado.ve_rol_enfermeria(smallint), privado.ve_personal_enfermeria(uuid) to authenticated, service_role;

alter policy consultar on public.turnos_enfermeria using (privado.ve_rol_enfermeria(campamento_id));
alter policy consultar on public.personal_enfermeria using (privado.ve_personal_enfermeria(id));
-- Las versiones traen el rol completo: la administración sí, los directores no.
alter policy leer on public.rol_enfermeria_versiones using ((select privado.es_enfermeria() or privado.es_admin()));

-- ── Teléfono ──
alter table public.personal_enfermeria add column telefono text check (telefono is null or privado.telefono_ok(telefono));
create or replace function privado.personal_enfermeria_preparar() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.nombre := regexp_replace(btrim(new.nombre), '\s+', ' ', 'g');
  new.puesto := nullif(regexp_replace(btrim(new.puesto), '\s+', ' ', 'g'), '');
  new.telefono := nullif(regexp_replace(new.telefono, '[^0-9+]', '', 'g'), '');
  return new;
end $$;

-- ── Horarios ──
-- Sin campamento: general. Con campamento y sin fecha: todo ese campamento. Con fecha: solo ese día. Vale el más
-- específico; si no hay ninguno, AM es de 7:00 a 14:00 y PM de 14:00 a 20:00 (lo pone la app).
create table public.horarios_enfermeria (
  id uuid primary key default gen_random_uuid(),
  campamento_id smallint references public.campamentos on delete cascade,
  fecha date,
  turno text not null check (turno in ('am', 'pm')),
  inicio time not null,
  fin time not null,
  check (fin > inicio),
  check (fecha is null or campamento_id is not null),
  constraint horarios_enfermeria_unico unique nulls not distinct (campamento_id, fecha, turno)
);
revoke all on public.horarios_enfermeria from anon;
alter table public.horarios_enfermeria enable row level security;
create policy enfermeria_admin on public.horarios_enfermeria for all to authenticated
  using ((select privado.es_enfermeria_admin())) with check ((select privado.es_enfermeria_admin()));
create policy consultar on public.horarios_enfermeria for select to authenticated using (privado.ve_rol_enfermeria(campamento_id));
