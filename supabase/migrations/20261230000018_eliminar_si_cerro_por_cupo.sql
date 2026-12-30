-- Si la inscripción se cerró sola por cupo lleno, las iglesias pueden eliminar a los suyos (una baja libera el lugar y
-- la reabre) hasta el día de inicio del campamento, igual que las correcciones. Cerrada a mano: siguen sin eliminar.
create function privado.puede_eliminar(p_iglesia smallint, p_campamento smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.puede_escribir(p_iglesia, p_campamento) or (
    privado.puede_corregir(p_iglesia, p_campamento)
    and exists (select 1 from public.campamentos c where c.id = p_campamento and c.cerrada_por_cupo))
$$;
revoke all on function privado.puede_eliminar(smallint, smallint) from public, anon;
grant execute on function privado.puede_eliminar(smallint, smallint) to authenticated, service_role;

alter policy borrar on public.registros using (privado.puede_eliminar(iglesia_id, campamento_id));
