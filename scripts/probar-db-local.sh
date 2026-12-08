#!/usr/bin/env bash
# Levanta un Postgres temporal, aplica las migraciones y corre supabase/tests/rls.sql.
# Requiere los binarios de PostgreSQL (initdb, pg_ctl, psql). Uso: npm run test:db
set -euo pipefail
raiz="$(cd "$(dirname "$0")/.." && pwd)"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
dir="$(mktemp -d)"
trap '"$bin/pg_ctl" -D "$dir/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
"$bin/initdb" -D "$dir/data" -U postgres --auth=trust -E UTF8 >/dev/null
"$bin/pg_ctl" -D "$dir/data" -o "-k $dir -c listen_addresses=''" -l "$dir/log" start -w >/dev/null
psql=(psql -h "$dir" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
"${psql[@]}" -f "$raiz/supabase/tests/supabase_local.sql"
for m in "$raiz"/supabase/migrations/*.sql; do "${psql[@]}" -f "$m"; done
if [ -n "${SOLO_MIGRAR:-}" ]; then echo "$dir"; trap - EXIT; exit 0; fi
"${psql[@]}" -t -f "$raiz/supabase/tests/rls.sql" | grep -v '^\s*$' | tail -1
