-- La cuenta de Enfermería consulta el rol de turnos (personal, turnos y versión del PDF) sin poder cambiarlo.
-- Editar sigue siendo solo de Admin Enfermería (políticas «enfermeria_admin» y «agregar»).
create policy consultar on public.personal_enfermeria for select to authenticated using ((select privado.es_enfermeria()));
create policy consultar on public.turnos_enfermeria for select to authenticated using ((select privado.es_enfermeria()));
alter policy leer on public.rol_enfermeria_versiones using ((select privado.es_enfermeria()));
