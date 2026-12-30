-- Valor nuevo del tipo (va solo: Postgres no deja usarlo en la misma transacción que lo crea).
-- enfermeria_admin: lo mismo que Enfermería, más planear el rol de turnos.
alter type public.rol_usuario add value if not exists 'enfermeria_admin';
