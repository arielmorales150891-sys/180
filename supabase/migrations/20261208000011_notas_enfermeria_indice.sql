-- Índice para la llave foránea de quién actualizó la nota (sugerencia del asesor de rendimiento de Supabase).
create index notas_enfermeria_actualizado_por on public.notas_enfermeria (actualizado_por);
