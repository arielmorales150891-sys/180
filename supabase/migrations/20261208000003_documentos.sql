-- Permiso Firmado y Foto Cédula: bucket privado. Solo se accede con URLs firmadas temporales.
-- Ruta obligatoria: <id del registro>/permiso-<nombre> o <id del registro>/cedula-<nombre>.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function privado.registro_de_documento(ruta text) returns uuid
language sql immutable set search_path = '' as $$
  select case when ruta ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(permiso|cedula)-[A-Za-z0-9._-]{1,120}$'
              then split_part(ruta, '/', 1)::uuid end
$$;

create function privado.documento_visible(ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registros r
                 where r.id = privado.registro_de_documento(ruta) and privado.puede_ver(r.iglesia_id, r.campamento_id))
$$;

create function privado.documento_editable(ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.registros r
                 where r.id = privado.registro_de_documento(ruta) and privado.puede_escribir(r.iglesia_id, r.campamento_id))
$$;

revoke all on function privado.registro_de_documento(text), privado.documento_visible(text), privado.documento_editable(text) from public, anon;
grant execute on function privado.registro_de_documento(text), privado.documento_visible(text), privado.documento_editable(text) to authenticated, service_role;

create policy documentos_leer on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and privado.documento_visible(name));
create policy documentos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and privado.documento_editable(name));
create policy documentos_reemplazar on storage.objects for update to authenticated
  using (bucket_id = 'documentos' and privado.documento_editable(name))
  with check (bucket_id = 'documentos' and privado.documento_editable(name));
create policy documentos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and privado.documento_editable(name));
