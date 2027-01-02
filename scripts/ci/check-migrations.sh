#!/usr/bin/env bash
# Aplica toda la cadena de supabase/migrations/*.sql, en orden, sobre un
# PostgreSQL limpio con los stubs de Supabase (TRY-48). Falla en el primer error
# e indica el archivo, para que un PR con una migración rota no llegue a `main`.
#
# Uso: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres \
#        scripts/ci/check-migrations.sh
set -euo pipefail

: "${DATABASE_URL:?Define DATABASE_URL (base de datos vacía de PostgreSQL 15 o superior)}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MIGRATIONS_DIR="$ROOT/supabase/migrations"
# Sin NOTICE de «does not exist, skipping»: solo advertencias y errores.
export PGOPTIONS="${PGOPTIONS:-} -c client_min_messages=warning"
# Los resultados de los SELECT se descartan; errores y avisos salen por stderr.
PSQL=(psql "$DATABASE_URL" --no-psqlrc --quiet -v ON_ERROR_STOP=1 --output=/dev/null)

echo "▶ Stubs de Supabase (roles, auth, storage, extensions)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/supabase-stubs.sql"

shopt -s nullglob
files=("$MIGRATIONS_DIR"/*.sql)
if [ ${#files[@]} -eq 0 ]; then
  echo "No hay migraciones en $MIGRATIONS_DIR"
  exit 0
fi

applied=0
for file in "${files[@]}"; do
  name="$(basename "$file")"
  # Cada migración en su propia transacción, como `supabase db push`.
  if ! output="$("${PSQL[@]}" --single-transaction -f "$file" 2>&1)"; then
    echo "✗ Falló la migración: supabase/migrations/$name"
    echo "$output"
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
      # psql reporta «psql:<ruta>:<línea>: ERROR: …»: se extrae la línea para la anotación.
      first_error="$(printf '%s\n' "$output" | grep -m1 'ERROR' || true)"
      line="$(printf '%s' "$first_error" | sed -nE 's/^psql:[^:]+:([0-9]+):.*/\1/p')"
      message="$(printf '%s' "$first_error" | sed -E 's/^psql:[^:]+:[0-9]+: //')"
      echo "::error file=supabase/migrations/$name,line=${line:-1}::${message:-La migración no se pudo aplicar}"
    fi
    exit 1
  fi
  if [ -n "$output" ]; then
    printf '%s\n' "$output" | sed "s|^|  [$name] |"
  fi
  applied=$((applied + 1))
done

echo "✓ $applied migraciones aplicadas sin errores"

# La fusión de contactos mueve todo lo que apunta a `partner` y respeta permisos (TRY-123).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-partner-merge.sql"

# Ninguna función SECURITY DEFINER nueva queda al alcance de `anon` sin estar en la lista blanca (TRY-65).
"$ROOT/scripts/ci/check-anon-functions.sh"

# Toda función SECURITY DEFINER fija su search_path y valida la empresa, o explica por qué no (TRY-140).
"$ROOT/scripts/ci/check-definer-guards.sh"

# Ninguna política RLS nueva pregunta por la empresa en cada fila (TRY-150).
"$ROOT/scripts/ci/check-rls-per-row.sh"

# Un contacto o un usuario ajeno no ve ni cambia datos de la empresa (TRY-138).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-tenant-isolation.sql"

# El correo de una cotización solo sale con permiso, vigente y al destinatario indicado (TRY-127).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-quote-email.sql"

# La invitación al equipo solo la envía owner/admin, al correo de la persona invitada y con topes (TRY-141).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-team-invitation-email.sql"

# Cada quien ve las metas de venta que le tocan y «vendido» coincide con el reporte de ventas (TRY-126).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-sales-targets.sql"

# El vendedor de una orden solo lo reasignan owner/admin y las metas lo siguen (TRY-158).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-order-salesperson.sql"

# Un pedido de la tienda en línea avisa una vez al confirmarse y respeta la configuración (TRY-167).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-storefront-order-notification.sql"

# Servicios: el equipo crea borradores, solo owner/admin controla el ciclo de vida, y nada cruza de empresa (TRY-168).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-service-contracts.sql"

# Servicios: una orden en borrador por periodo, sin duplicar; generar y regenerar solo owner/admin (TRY-170).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-service-charges.sql"

# Servicios: un aviso por cargo generado, el de vencimiento no se repite, y el resumen normaliza a un mes (TRY-172).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-service-notifications.sql"

# La orden de compra solo sale confirmada, sin notas internas, y se registra cuando el correo sale (TRY-145).
psql "$DATABASE_URL" --no-psqlrc -q -o /dev/null -f "$ROOT/scripts/ci/check-purchase-order-email.sql"
