-- Cierre de temporada: Admin Configuración puede ver y borrar cualquier archivo del bucket «documentos»,
-- incluso los que quedaron sueltos porque su registro ya no existe.
create policy documentos_leer_config on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and privado.es_admin_config());
create policy documentos_borrar_config on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and privado.es_admin_config());
