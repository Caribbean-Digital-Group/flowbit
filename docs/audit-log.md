# Bitácora de auditoría (TRY-24)

Registro de **quién cambió qué y cuándo** en las tablas sensibles de Flowbit. Antes solo se guardaban
`created_by` y `updated_by`: se sabía quién tocó un registro por última vez, pero no qué cambió.

| Pieza | Dónde |
|---|---|
| Tabla, trigger, vista y RLS | `supabase/migrations/20261210120000_create_audit_log.sql` |
| Interpretación pura (etiquetas, diff, «Archivó») | `app/utils/auditLog.ts` (probado en `tests/utils/auditLog.test.ts`) |
| Lectura | `app/composables/useAuditLog.ts` |
| Vista de toda la empresa | `/admin/audit-log` (Sistema → Bitácora de auditoría) |
| Historial de un registro | `components/AuditLog/RecordHistory.vue` en orden, producto y gasto |
| Manual | artículo `audit-log` en `app/utils/manual/articles.ts` |

## Modelo

`audit_log` es una tabla de eventos inmutable, como `valle_xp_event`: no lleva `active` ni `updated_*`.

| Columna | Contenido |
|---|---|
| `table_name`, `record_id` | Registro afectado |
| `record_label` | `name`, `reference` o `description` del registro al momento del cambio |
| `action` | `insert`, `update` o `delete` |
| `changes` | `update`: `{ campo: { old, new } }`. `delete`: `{ campo: { old } }`. `insert`: `NULL` |
| `actor_id` | `auth.uid()` de quien hizo el cambio. `NULL` = sistema (webhook de Stripe, tarea programada, `service_role`) |

`v_audit_log` (con `security_invoker`) agrega `actor_name` desde `partner`.

## Trigger genérico `audit_row_change()`

Trigger `AFTER INSERT OR UPDATE OR DELETE … FOR EACH ROW`, `SECURITY DEFINER`, sin `EXECUTE` para
`anon` ni `authenticated` (función interna). Recibe dos argumentos opcionales, separados por coma:

1. **Columnas protegidas**: se registra `{ "redacted": true }`, nunca el valor.
2. **Columnas ignoradas**: si solo cambian esas, no se escribe nada. Siempre se ignoran
   `created_at`, `created_by`, `updated_at` y `updated_by`.

Reglas:

- **Nunca rompe la operación.** Cualquier error dentro del trigger se convierte en `WARNING` y la
  transacción sigue. Una orden, un pago o una nómina se guardan aunque la bitácora falle.
- **Nadie la escribe desde el cliente.** No hay políticas INSERT/UPDATE/DELETE y se revocan esos
  permisos a `anon` y `authenticated`. Solo owner/admin leen (`is_company_admin`).
- Solo se guardan los campos que cambiaron, no la fila completa (salvo al borrar).

### Tablas auditadas

| Tabla | Protegidas | Ignoradas |
|---|---|---|
| `order` | — | `quote_viewed_at`, `quote_response_seen_at` (lecturas del cliente) |
| `order_payment` | — | — |
| `product` | — | `stock_quantity`, `avg_cost` (los deriva el libro `stock_move`, que ya es su bitácora) |
| `expense` | — | — |
| `employee_private` | `curp`, `nss`, `birth_date`, `bank_clabe`, `bank_account`, `emergency_contact_phone`, `hr_notes`, `cfdi_tax_zip` | — |
| `hr_salary` | — | — |
| `payroll_period` | — | — |
| `partner_merge` (solo altas) | — | — |

### Auditar una tabla nueva

1. En una migración nueva:
   ```sql
   CREATE TRIGGER audit_mi_tabla_change
     AFTER INSERT OR UPDATE OR DELETE ON public.mi_tabla
     FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('col_protegida', 'col_derivada');
   ```
   La tabla debe tener `id` y `company_id`.
2. Agrega su etiqueta (y su ruta de detalle, si tiene) en `AUDITED_TABLES` de `app/utils/auditLog.ts`.
3. Si la pantalla de detalle es un `CardSheet`, agrega
   `<AuditLogRecordHistory table-name="mi_tabla" :record-id="id" />`.
4. Si la tabla tiene campos con nombre técnico poco claro, agrega su etiqueta en `AUDIT_FIELD_LABELS`.

## Exportación

`audit_log` entra en **Exportar datos** como dato sensible (`privado/bitacora_auditoria.csv`): puede
contener salarios y totales de nómina. Solo se incluye si se marca la casilla de datos privados.

## Pendientes y decisiones

- **Retención:** hoy no se purga. Si crece mucho, conviene un `pg_cron` que archive lo de más de N años.
- **Más tablas:** contactos (`partner` no tiene `company_id`; requiere auditar `rel_partner_company`),
  membresías y roles del equipo, ajustes de empresa.
- **Tipos:** `types/auditLog.types.ts` es un shim temporal. Tras `npm run db:types`, usar
  `Tables<'v_audit_log'>` y quitar el cast de `useAuditLog` (TRY-96).
