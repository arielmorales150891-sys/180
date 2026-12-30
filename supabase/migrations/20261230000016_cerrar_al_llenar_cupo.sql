-- La inscripción de un campamento se cierra sola al ocuparse el último cupo (campistas y líderes; Staff no cuenta).
-- Solo se cierra cuando alguien ocupa un lugar o cuando cambia el cupo. Por eso:
--  · Admin Configuración puede reabrir un campamento lleno: lo que registren las iglesias queda en lista de espera
--    y no lo vuelve a cerrar; se cierra otra vez cuando alguien más entra al campamento;
--  · si después se libera un lugar o se sube el cupo, no se reabre sola: podría haberse cerrado a mano.

create function privado.registros_cerrar_lleno() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Ya ocupaba un lugar en este campamento: no cambia nada.
  if tg_op = 'UPDATE' and old.campamento_id = new.campamento_id and old.tipo <> 'staff'
     and old.estado in ('aprobado', 'pendiente_revision') then
    return null;
  end if;
  if not exists (select 1 from public.campamentos c
                 where c.id = new.campamento_id and c.cupo is not null and c.inscripcion_abierta) then
    return null;
  end if;
  perform pg_advisory_xact_lock(180, new.campamento_id);  -- el mismo candado del cupo: dos registros a la vez se cuentan bien
  update public.campamentos c set inscripcion_abierta = false
  where c.id = new.campamento_id and c.inscripcion_abierta
    and c.cupo <= (select count(*) from public.registros r
                   where r.campamento_id = new.campamento_id and r.tipo <> 'staff'
                     and r.estado in ('aprobado', 'pendiente_revision'));
  return null;
end $$;
revoke all on function privado.registros_cerrar_lleno() from public, anon, authenticated;
create trigger registros_cerrar_lleno after insert or update on public.registros
  for each row when (new.tipo <> 'staff' and new.estado in ('aprobado', 'pendiente_revision'))
  execute function privado.registros_cerrar_lleno();

-- Poner un cupo igual o menor a los inscritos también cierra.
create function privado.campamentos_cerrar_lleno() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cupo <= (select count(*) from public.registros r
                  where r.campamento_id = new.id and r.tipo <> 'staff'
                    and r.estado in ('aprobado', 'pendiente_revision')) then
    new.inscripcion_abierta := false;
  end if;
  return new;
end $$;
revoke all on function privado.campamentos_cerrar_lleno() from public, anon, authenticated;
create trigger campamentos_cerrar_lleno before update on public.campamentos
  for each row when (new.cupo is distinct from old.cupo and new.cupo is not null and not new.es_grupal)
  execute function privado.campamentos_cerrar_lleno();
