-- La inscripción que se cerró sola por cupo lleno se reabre sola cuando vuelve a haber lugar: se elimina a alguien,
-- sale del campamento (otro campamento, Staff, en espera, no aceptado) o sube el cupo.
-- Lo que Admin Configuración cierra a mano no se reabre solo; por eso se guarda el motivo del cierre.
alter table public.campamentos add column cerrada_por_cupo boolean not null default false;

create or replace function privado.registros_cerrar_lleno() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Ya ocupaba un lugar en este campamento: no cambia nada.
  if tg_op = 'UPDATE' and old.campamento_id = new.campamento_id and old.tipo <> 'staff'
     and old.estado in ('aprobado', 'pendiente_revision') then
    return null;
  end if;
  if not exists (select 1 from public.campamentos c where c.id = new.campamento_id and c.cupo is not null) then
    return null;
  end if;
  perform pg_advisory_xact_lock(180, new.campamento_id);  -- el mismo candado del cupo: dos cambios a la vez se cuentan bien
  update public.campamentos c set inscripcion_abierta = false, cerrada_por_cupo = true
  where c.id = new.campamento_id and c.inscripcion_abierta
    and c.cupo <= (select count(*) from public.registros r
                   where r.campamento_id = new.campamento_id and r.tipo <> 'staff'
                     and r.estado in ('aprobado', 'pendiente_revision'));
  return null;
end $$;

create function privado.registros_reabrir() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Sigue ocupando su lugar en el mismo campamento: no cambia nada.
  if tg_op = 'UPDATE' then
    if new.campamento_id = old.campamento_id and new.tipo <> 'staff'
       and new.estado in ('aprobado', 'pendiente_revision') then
      return null;
    end if;
  end if;
  if not exists (select 1 from public.campamentos c where c.id = old.campamento_id and c.cupo is not null) then
    return null;
  end if;
  perform pg_advisory_xact_lock(180, old.campamento_id);
  update public.campamentos c set inscripcion_abierta = true
  where c.id = old.campamento_id and c.cerrada_por_cupo
    and c.cupo > (select count(*) from public.registros r
                  where r.campamento_id = old.campamento_id and r.tipo <> 'staff'
                    and r.estado in ('aprobado', 'pendiente_revision'));
  return null;
end $$;
revoke all on function privado.registros_reabrir() from public, anon, authenticated;
create trigger registros_reabrir after update or delete on public.registros
  for each row when (old.tipo <> 'staff' and old.estado in ('aprobado', 'pendiente_revision'))
  execute function privado.registros_reabrir();

-- Al cambiar el cupo: cierra si queda lleno y reabre si queda lugar (solo lo que se cerró por cupo).
-- Abrir, a mano o sola, borra el motivo: si luego se cierra a mano, no se reabre sola.
create or replace function privado.campamentos_cerrar_lleno() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.cupo is distinct from old.cupo and not new.es_grupal then
    if new.cupo <= (select count(*) from public.registros r
                    where r.campamento_id = new.id and r.tipo <> 'staff'
                      and r.estado in ('aprobado', 'pendiente_revision')) then
      if new.inscripcion_abierta then
        new.inscripcion_abierta := false;
        new.cerrada_por_cupo := true;
      end if;
    elsif new.cerrada_por_cupo then
      new.inscripcion_abierta := true;
    end if;
  end if;
  if new.inscripcion_abierta then new.cerrada_por_cupo := false; end if;
  return new;
end $$;
drop trigger campamentos_cerrar_lleno on public.campamentos;
create trigger campamentos_cerrar_lleno before update on public.campamentos
  for each row execute function privado.campamentos_cerrar_lleno();
