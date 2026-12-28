#!/usr/bin/env bash
# Verifica que `anon` (la clave pública de Supabase) solo pueda ejecutar las
# funciones SECURITY DEFINER de la lista blanca (TRY-65). Corre sobre la base ya
# migrada por check-migrations.sh. Falla si aparece una función fuera de la lista,
# para que una RPC nueva sin `REVOKE` no llegue a producción.
#
# Uso: DATABASE_URL=postgres://… scripts/ci/check-anon-functions.sh
set -euo pipefail

: "${DATABASE_URL:?Define DATABASE_URL (base ya migrada)}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ALLOWLIST="$ROOT/scripts/ci/anon-functions-allowlist.txt"

actual="$(psql "$DATABASE_URL" --no-psqlrc -At -c "
  SELECT p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.prokind = 'f'
    AND p.prosecdef
    AND p.prorettype <> 'trigger'::regtype
    AND has_function_privilege('anon', p.oid, 'EXECUTE')
  ORDER BY 1")"

allowed="$(grep -vE '^\s*(#|$)' "$ALLOWLIST" | sed -E 's/\s+$//' | sort -u)"

unexpected="$(comm -23 <(printf '%s\n' "$actual" | sed '/^$/d' | sort -u) <(printf '%s\n' "$allowed"))"

if [ -n "$unexpected" ]; then
  echo "✗ anon puede ejecutar funciones SECURITY DEFINER fuera de la lista blanca:"
  printf '%s\n' "$unexpected" | sed 's/^/  - /'
  echo
  echo "  Si es una RPC del panel, agrega a su migración:"
  echo "    REVOKE ALL ON FUNCTION public.<nombre>(<tipos>) FROM PUBLIC, anon;"
  echo "    GRANT EXECUTE ON FUNCTION public.<nombre>(<tipos>) TO authenticated;"
  echo "  Si debe ser pública (valida token, slug o is_public), agrégala a"
  echo "  scripts/ci/anon-functions-allowlist.txt y explica por qué en el PR."
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    echo "::error file=scripts/ci/anon-functions-allowlist.txt::anon puede ejecutar funciones SECURITY DEFINER fuera de la lista blanca: $(printf '%s' "$unexpected" | tr '\n' ' ')"
  fi
  exit 1
fi

count="$(printf '%s\n' "$actual" | sed '/^$/d' | wc -l | tr -d ' ')"
echo "✓ anon solo ejecuta las $count funciones SECURITY DEFINER de la lista blanca"
