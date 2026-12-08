-- Borra lo que crean las pruebas de punta a punta (e2e/*.mjs). Correr como dueño de la base (SQL editor de Supabase).
-- Los archivos del bucket se borran desde la app (Configuración → Cierre de temporada) o los borran las mismas pruebas.
begin;
delete from public.pagos where detalle like '%E2E%';
delete from public.registros where apellido = 'Prueba-E2E';
delete from public.registros_grupales where iglesia_id = (select id from public.iglesias where nombre = 'Sierpe');
delete from auth.users where id in (select user_id from public.perfiles
  where usuario like '%.c3040' or usuario like 'pruebae2e.%' or usuario like 'prueba.e2e.%');
delete from public.campamentos where nombre = '30-40 años E2E';
delete from public.iglesias where nombre = 'Iglesia Prueba E2E';
update public.campamentos set edad_min = 6, edad_max = 8 where nombre = '6-8 años';
update public.costos set monto = 18850 where tipo in ('campista', 'lider') and campamento_id = (select id from public.campamentos where nombre = '6-8 años');
select setval('public.registros_numero_seq', 1, false) where not exists (select 1 from public.registros);
commit;
