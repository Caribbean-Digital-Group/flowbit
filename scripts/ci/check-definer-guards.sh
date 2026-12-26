#!/usr/bin/env bash
# Revisa las funciones SECURITY DEFINER de la base ya migrada (TRY-140):
#   1. Toda función fija su search_path (triggers incluidos).
#   2. Toda la que `authenticated` puede ejecutar llama a un helper que valida la empresa o a la
#      persona, o está en definer-guards-allowlist.txt con su motivo.
# Las públicas de anon-functions-allowlist.txt ya están justificadas ahí y no se piden otra vez.
# Es una red de seguridad: confirma que el helper se llama, no que se use bien.
#
# Uso: DATABASE_URL=postgres://… scripts/ci/check-definer-guards.sh
set -euo pipefail

: "${DATABASE_URL:?Define DATABASE_URL (base ya migrada)}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ALLOWLIST="$ROOT/scripts/ci/definer-guards-allowlist.txt"
ANON_ALLOWLIST="$ROOT/scripts/ci/anon-functions-allowlist.txt"

# Helpers que comprueban que la empresa, la solicitud o el registro son de quien llama.
GUARDS='user_belongs_to_company|is_company_admin|is_company_member|is_company_owner_user'
GUARDS="$GUARDS|is_own_partner|hr_is_own_employee|valle_is_team_partner"
GUARDS="$GUARDS|approval_can_view|approval_assert_owner_or_admin"

query() { psql "$DATABASE_URL" --no-psqlrc -At -v ON_ERROR_STOP=1 -c "$1"; }
lines() { printf '%s\n' "$1" | sed '/^$/d' | LC_ALL=C sort -u; }
# Firmas de una lista: sin comentarios, sin motivo y sin espacios al final.
signatures() { { grep -vE '^\s*(#|$)' "$1" || true; } | sed -E 's/\s*\|.*$//; s/\s+$//' | LC_ALL=C sort -u; }

fail() {
  local title="$1" items="$2" file="$3"
  echo "✗ $title"
  printf '%s\n' "$items" | sed 's/^/  - /'
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    echo "::error file=$file::$title $(printf '%s' "$items" | tr '\n' ' ')"
  fi
  failed=1
}

SIGNATURE="p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'"
DEFINER="FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind IN ('f', 'p') AND p.prosecdef"
failed=0

# 1. search_path
unpinned="$(query "SELECT $SIGNATURE $DEFINER
  AND NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%') ORDER BY 1")"
if [ -n "$unpinned" ]; then
  fail "Funciones SECURITY DEFINER sin search_path fijo:" "$unpinned" supabase/migrations
  echo "  Agrega «SET search_path = public» a su definición."
  echo
fi

# 2. Validación de empresa. Los comentarios se quitan antes de buscar para que no cuenten como llamada.
unguarded="$(query "SELECT $SIGNATURE $DEFINER
  AND p.prorettype <> 'trigger'::regtype
  AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  AND regexp_replace(regexp_replace(COALESCE(pg_get_function_sqlbody(p.oid), p.prosrc), '/\*.*?\*/', '', 'g'), '--[^\n]*', '', 'g')
      !~ '\m($GUARDS)\s*\('
  ORDER BY 1")"
allowed="$(signatures "$ALLOWLIST")"
missing="$(LC_ALL=C comm -23 <(lines "$unguarded") <(printf '%s\n%s\n' "$allowed" "$(signatures "$ANON_ALLOWLIST")" | LC_ALL=C sort -u))"
if [ -n "$missing" ]; then
  fail "Funciones SECURITY DEFINER que no validan la empresa:" "$missing" scripts/ci/definer-guards-allowlist.txt
  echo "  Cualquier usuario con sesión puede llamarlas, también desde otra empresa. Según el caso:"
  echo "    · RPC del panel: valida con public.user_belongs_to_company(<company_id de la fila>)"
  echo "      o public.is_company_admin(…) y rechaza con ERRCODE 42501."
  echo "    · Función interna: REVOKE ALL ON FUNCTION public.<nombre>(<tipos>) FROM PUBLIC, anon, authenticated;"
  echo "    · No necesita empresa (por ejemplo, solo mira auth.uid()): agrega su firma y el motivo a"
  echo "      scripts/ci/definer-guards-allowlist.txt."
  echo
fi

# La lista se mantiene al día: cada línea con motivo y sin entradas que ya no hacen falta.
unexplained="$(grep -vE '^\s*(#|$)' "$ALLOWLIST" | grep -vE '\|\s*\S' || true)"
if [ -n "$unexplained" ]; then
  fail "Entradas sin motivo (formato: firma | motivo):" "$unexplained" scripts/ci/definer-guards-allowlist.txt
fi
stale="$(LC_ALL=C comm -13 <(lines "$unguarded") <(printf '%s\n' "$allowed" | sed '/^$/d'))"
if [ -n "$stale" ]; then
  fail "Entradas que ya no hacen falta (la función cambió, valida la empresa o no existe); quítalas:" "$stale" scripts/ci/definer-guards-allowlist.txt
fi

[ "$failed" -eq 0 ] || exit 1

total="$(query "SELECT count(*) $DEFINER")"
echo "✓ $total funciones SECURITY DEFINER con search_path fijo; $(lines "$allowed" | wc -l | tr -d ' ') sin validar empresa, todas con su motivo"
