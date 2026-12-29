-- Con la inscripción cerrada, las iglesias pueden corregir los datos y documentos de sus registros hasta el día
-- de inicio del campamento (inclusive, hora de Costa Rica). Siguen sin poder agregar, eliminar ni cambiar a nadie
-- de campamento. Si el campamento no tiene fecha de inicio, cerrado significa cerrado también para corregir.
-- Obreros y pastores no cambia: ahí el único dato es la cantidad, y subirla sería agregar personas.

create function privado.puede_corregir(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.puede_escribir(p_iglesia, p_campamento) or exists (
    select 1 from public.perfiles p
    join public.campamentos c on c.id = p_campamento
    where p.user_id = auth.uid() and p.activo and p.iglesia_id = p_iglesia
      and (p.rol = 'iglesia_general' or (p.rol = 'iglesia_campamento' and p.campamento_id = p_campamento))
      and privado.hoy_cr() <= c.fecha_inicio)
$$;
revoke all on function privado.puede_corregir(smallint, smallint) from public, anon;
grant execute on function privado.puede_corregir(smallint, smallint) to authenticated, service_role;

alter policy editar on public.registros
  using (privado.puede_corregir(iglesia_id, campamento_id)) with check (privado.puede_corregir(iglesia_id, campamento_id));

-- Los documentos siguen la misma regla que los datos del registro.
create or replace function privado.documento_editable(ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registros r
                 where r.id = privado.registro_de_documento(ruta) and privado.puede_corregir(r.iglesia_id, r.campamento_id))
$$;

-- Corregir no incluye mover: ni hacia un campamento cerrado (sería agregar) ni desde uno cerrado (sería retirar).
create function privado.registros_no_mover_cerrado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (privado.es_admin() or privado.es_sistema())
     and not (privado.inscripcion_abierta(old.campamento_id) and privado.inscripcion_abierta(new.campamento_id)) then
    raise exception 'La inscripción está cerrada: no se puede cambiar el campamento de un registro.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function privado.registros_no_mover_cerrado() from public, anon, authenticated;
create trigger registros_no_mover_cerrado before update on public.registros
  for each row when (new.campamento_id is distinct from old.campamento_id)
  execute function privado.registros_no_mover_cerrado();
