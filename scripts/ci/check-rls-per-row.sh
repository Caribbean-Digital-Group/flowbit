#!/usr/bin/env bash
# Revisa que ninguna política RLS nueva pregunte por la empresa en cada fila (TRY-150).
# Una política que filtra filas (USING) con user_belongs_to_company(company_id) o un helper parecido
# ejecuta esa función en cada una; debe comparar contra my_company_ids() o my_admin_company_ids().
# Las que ya existían están en rls-per-row-pending.txt. Esa lista solo se acorta.
#
# Uso: DATABASE_URL=postgres://… scripts/ci/check-rls-per-row.sh
set -euo pipefail

: "${DATABASE_URL:?Define DATABASE_URL (base ya migrada)}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PENDING="$ROOT/scripts/ci/rls-per-row-pending.txt"
HELPERS='user_belongs_to_company|is_company_member|is_company_admin|is_company_owner_user|partner_shares_company_with_user'

sorted() { sed '/^$/d' | LC_ALL=C sort -u; }

current="$(psql "$DATABASE_URL" --no-psqlrc -At -F ' | ' -v ON_ERROR_STOP=1 -c "
  SELECT tablename, policyname FROM pg_policies
  WHERE schemaname = 'public' AND qual ~ '\m($HELPERS)\s*\('" | sorted)"
pending="$({ grep -vE '^\s*(#|$)' "$PENDING" || true; } | sorted)"

new="$(LC_ALL=C comm -23 <(printf '%s\n' "$current") <(printf '%s\n' "$pending") | sorted)"
stale="$(LC_ALL=C comm -13 <(printf '%s\n' "$current") <(printf '%s\n' "$pending") | sorted)"
failed=0

if [ -n "$new" ]; then
  echo "✗ Políticas RLS que preguntan por la empresa en cada fila:"
  printf '%s\n' "$new" | sed 's/^/  - /'
  echo "  En USING escribe: company_id = ANY (ARRAY(SELECT public.my_company_ids()))"
  echo "  o my_admin_company_ids() si es solo owner/admin. Ver docs/security-definer.md."
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error file=supabase/migrations::Políticas RLS por fila: $(printf '%s' "$new" | tr '\n' ';')"
  failed=1
fi

if [ -n "$stale" ]; then
  echo "✗ Ya no están pendientes; quítalas de scripts/ci/rls-per-row-pending.txt:"
  printf '%s\n' "$stale" | sed 's/^/  - /'
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::error file=scripts/ci/rls-per-row-pending.txt::Entradas que ya no aplican: $(printf '%s' "$stale" | tr '\n' ';')"
  failed=1
fi

[ "$failed" -eq 0 ] || exit 1
echo "✓ ninguna política RLS nueva pregunta por la empresa en cada fila; $(printf '%s\n' "$pending" | sorted | wc -l | tr -d ' ') pendientes"
