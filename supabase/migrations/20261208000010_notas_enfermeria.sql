-- Notas de Enfermería: historial médico que solo Enfermería ve y edita (ni iglesias ni administración).
-- Una nota por persona; se borra junto con su registro.
create table public.notas_enfermeria (
  registro_id uuid primary key references public.registros (id) on delete cascade,
  nota text not null check (privado.texto_ok(nota, 4000)),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid default auth.uid() references auth.users on delete set null
);

create function privado.es_enfermeria() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(privado.mi_rol() = 'enfermeria', false)
$$;
revoke all on function privado.es_enfermeria() from public, anon;
grant execute on function privado.es_enfermeria() to authenticated, service_role;

create function privado.notas_preparar() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.nota := btrim(new.nota);
  new.actualizado_en := now();
  new.actualizado_por := auth.uid();
  return new;
end $$;
create trigger preparar before insert or update on public.notas_enfermeria
  for each row execute function privado.notas_preparar();

revoke all on public.notas_enfermeria from anon;
alter table public.notas_enfermeria enable row level security;
create policy enfermeria on public.notas_enfermeria for all to authenticated
  using (privado.es_enfermeria()) with check (privado.es_enfermeria());
