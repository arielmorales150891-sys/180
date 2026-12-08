-- Un registro solo puede apuntar a un documento que ya se subió a su carpeta del bucket.
-- Evita rutas que no llevan a ningún archivo (y que la advertencia «falta permiso» se apague sin archivo).

create function privado.registros_validar_documentos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.permiso_path is not null and new.permiso_path is distinct from (case when tg_op = 'UPDATE' then old.permiso_path end)
     and not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = new.permiso_path) then
    raise exception 'El documento no se encontró. Vuelve a subirlo.' using errcode = 'check_violation';
  end if;
  if new.cedula_foto_path is not null and new.cedula_foto_path is distinct from (case when tg_op = 'UPDATE' then old.cedula_foto_path end)
     and not exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = new.cedula_foto_path) then
    raise exception 'El documento no se encontró. Vuelve a subirlo.' using errcode = 'check_violation';
  end if;
  return new;
end $$;

revoke all on function privado.registros_validar_documentos() from public, anon, authenticated;

-- Se llama después de registros_preparar (orden alfabético), que ya validó la carpeta.
create trigger registros_validar_documentos before insert or update of permiso_path, cedula_foto_path on public.registros
  for each row execute function privado.registros_validar_documentos();
