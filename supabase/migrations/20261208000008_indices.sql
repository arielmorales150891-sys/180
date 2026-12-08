-- Índices recomendados por Supabase (Query Performance / Index Advisor y el linter «unindexed_foreign_keys»),
-- creados antes de la temporada, mientras las tablas están vacías.

-- Sugerido por Query Performance para la consulta de PostgREST sobre costos.
-- Nota: la llave primaria (campamento_id, tipo) ya empieza por campamento_id y sirve para la misma búsqueda;
-- este índice es más chico pero la ganancia es mínima (tabla de ~40 filas). Se deja por pedido explícito.
create index if not exists costos_campamento on public.costos (campamento_id);

-- Llaves foráneas sin índice: aceleran los ON DELETE (cascade / set null) al borrar un campamento,
-- una iglesia o una cuenta, y los filtros por esas columnas.
create index if not exists pagos_campamento on public.pagos (campamento_id);
create index if not exists pagos_creado_por on public.pagos (creado_por);
create index if not exists perfiles_iglesia on public.perfiles (iglesia_id);
create index if not exists perfiles_campamento on public.perfiles (campamento_id);
create index if not exists registros_creado_por on public.registros (creado_por);
create index if not exists registros_actualizado_por on public.registros (actualizado_por);
create index if not exists registros_revisado_por on public.registros (revisado_por);
create index if not exists registros_grupales_campamento on public.registros_grupales (campamento_id);
create index if not exists registros_grupales_creado_por on public.registros_grupales (creado_por);
create index if not exists registros_grupales_actualizado_por on public.registros_grupales (actualizado_por);
