-- Menores de edad: se indica obligatoriamente a quién pertenece el teléfono registrado
-- («Propio», «Madre», «Padre», «Encargado legal» u otra persona).
alter table public.registros add column telefono_de text
  check (telefono_de is null or privado.texto_ok(telefono_de, 60));
-- «not valid»: los registros hechos antes de esta regla no se rechazan; se exige al crear o editar.
alter table public.registros add constraint menor_telefono_de
  check (edad >= 18 or telefono_de is not null) not valid;
