-- El nombre del padre, madre o encargado legal solo se exige a campistas menores de edad.
-- A todos los campistas se les sigue exigiendo la cédula (la del encargado si es menor, la propia si es mayor).
-- Los registros existentes cumplen la regla nueva (la anterior era más estricta).
alter table public.registros drop constraint campista_encargado;
alter table public.registros add constraint campista_encargado
  check (tipo <> 'campista' or (cedula is not null and (edad >= 18 or encargado_nombre is not null)));
