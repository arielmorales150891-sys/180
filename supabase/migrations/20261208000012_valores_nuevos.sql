-- Valores nuevos de los tipos (van solos: Postgres no deja usarlos en la misma transacción que los crea).
-- director: consulta los registros de su campamento, sin editar nada.
-- en_espera: el campamento estaba lleno; la administración decide si entra.  rechazado: la administración no lo aceptó.
alter type public.rol_usuario add value if not exists 'director';
alter type public.estado_registro add value if not exists 'en_espera';
alter type public.estado_registro add value if not exists 'rechazado';
