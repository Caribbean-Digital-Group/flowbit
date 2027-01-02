# Gastos y estado de resultados

Registro de los gastos de operación (renta, servicios, publicidad, honorarios…) y
un estado de resultados mensual en base de caja que los cruza con los cobros y los
pagos a proveedores del flujo comercial. Tarea: TRY-10.

## Rutas

| Ruta | Vista | Descripción |
|---|---|---|
| `/admin/expenses` | Lista | Totales por estado, filtros (estado, categoría, fechas), acción «Marcar pagado» y exportación CSV. Acepta `?status=`, `?category=`, `?from=` y `?to=` |
| `/admin/expenses/create` | Alta | Acepta `?project=`, `?partner=` y `?category=` para prellenar |
| `/admin/expenses/[id]` | Detalle | Edición y cambios de estado desde el menú (aprobar, pagar, cancelar, regresar a borrador, archivar) |
| `/admin/expense-categories` | Catálogo | Categorías con color; el detalle enlaza a los gastos de la categoría |
| `/admin/reports/profit-loss` | Reporte | Estado de resultados por mes, desglose por categoría (con presupuesto y avance si hay presupuestos) y exportación CSV |
| `/admin/expense-budgets` | Presupuestos | Cuadrícula categorías × meses del año, editable en línea por owner/admin, con «Copiar del mes anterior» (TRY-92) |
| `/admin/reports/cash-flow` | Reporte | Flujo de efectivo proyectado por semana, solo owner/admin (TRY-125) |

En el sidebar viven en el grupo **Ventas / Compras**: «Gastos», «Estado de resultados»,
«Flujo de efectivo», «Presupuestos de gasto» y «Categorías de gasto».

## Modelo de datos

Migración: `20261114120000_create_expense_tables.sql`.

| Tabla | Uso |
|---|---|
| `expense_category` | Catálogo por empresa: `name` (único entre las activas, sin distinguir mayúsculas), `description`, `color` (token de la paleta: `slate`, `sky`, `indigo`, `violet`, `fuchsia`, `rose`, `amber`, `emerald`, `teal`) |
| `expense` | Gasto: `expense_date`, `description`, `category_id`, `partner_id` (proveedor), `project_id`, `payment_method_id`, `amount` (subtotal), `tax_amount` (IVA), `currency`, `reference` (folio o comprobante), `notes`, `status`, `paid_at` |

- **Total del gasto** = `amount + tax_amount`. Ninguno puede ser negativo.
- **Estados**: `draft` (Borrador) → `approved` (Aprobado) → `paid` (Pagado); `cancelled` (Cancelado).
  Desde «Pagado» o «Cancelado» se puede regresar a borrador.
- Ambas tablas tienen las columnas estándar (`active`, auditoría, `updated_at` con trigger).
  El borrado es lógico (`active = false`).
- Índice de texto completo `spanish` sobre descripción y folio.

### Reglas en base de datos (trigger `expense_before_write`)

- Categoría, proyecto y método de pago deben pertenecer a la empresa del gasto; el
  proveedor debe ser un contacto de la empresa (`rel_partner_company`).
- No se puede cambiar la empresa de un gasto.
- `paid_at`: al pasar a `paid` sin fecha de pago se usa `expense_date`; al salir de
  `paid` se limpia. Así el reporte siempre tiene una fecha de pago confiable.

### Seguridad (RLS)

Ambas tablas usan `public.user_belongs_to_company(company_id)`: cualquier miembro de
la empresa (owner, admin o member) puede leer, crear y actualizar. No hay política
`DELETE`, coherente con el borrado lógico.

## Estado de resultados

Base de caja, la misma decisión de negocio que el reporte de ventas:

| Renglón | Fuente | Regla |
|---|---|---|
| Ingresos | `get_sales_kpis` → `monthly[].income` | Cobrado neto (cobros − reembolsos), con IVA, en la fecha del cobro |
| Compras | `get_sales_kpis` → `monthly[].expense` | Pagos registrados en órdenes de compra, en la fecha del pago |
| Gastos | tabla `expense` | Solo `status = 'paid'`, por su total (subtotal + IVA), en el mes de `paid_at` |
| Resultado | — | Ingresos − compras − gastos |

- Los gastos en borrador, aprobados sin pagar o cancelados **no cuentan**. «Aprobado»
  significa autorizado, no pagado; contarlo mezclaría devengado con caja.
- El armado es puro y está probado: `buildProfitLoss` en `app/utils/expenses.ts`
  (`tests/utils/expenses.test.ts`). Genera todos los meses del periodo aunque no
  tengan movimientos, agrupa los gastos sin categoría como «Sin categoría» y ordena
  las categorías de mayor a menor gasto.
- Si `get_sales_kpis` no está disponible (migraciones de ventas sin aplicar o error),
  la página avisa y muestra solo los gastos.
- Los importes se suman tal como se capturaron: un gasto en otra moneda no se
  convierte. Conviene capturarlos en la moneda de la empresa.
- El periodo admite hasta cinco años.
- No sustituye la contabilidad fiscal (no hay devengado, depreciación ni IVA acreditable).

## Presupuestos por categoría (TRY-92)

Migración: `20261205120000_create_expense_budget.sql`.

| Tabla / función | Uso |
|---|---|
| `expense_budget` | Un renglón por empresa + categoría + año + mes (`UNIQUE`), con `amount` (con IVA, ≥ 0). `0` equivale a «sin presupuesto». Columnas estándar de auditoría y `active` |
| `get_expense_budget_status(company, year, month)` | Presupuesto y ejercido por categoría de un mes, solo categorías con presupuesto > 0. `SECURITY INVOKER`: respeta el RLS |

- **Ejercido = la misma regla del estado de resultados**: gastos `paid`, por su total con IVA,
  en el mes de `paid_at` (o `expense_date`). Presupuesto y reporte nunca se contradicen.
- **RLS**: cualquier miembro lee; solo owner/admin (`is_company_admin`) crea y edita. No hay
  `DELETE`: para quitar un presupuesto se guarda en 0. Un trigger valida que la categoría sea de la empresa.
- **Niveles** (puros, en `app/utils/expenses.ts`, probados en `tests/utils/expenseBudgets.test.ts`):
  `ok` < 80 %, `warning` ≥ 80 %, `over` ≥ 100 %. Se compara sin redondear.
- **Avisos en la campana**: el layout del panel llama a `get_expense_budget_status` del mes en curso
  y `buildBudgetAlerts` deja una entrada por categoría con el mayor umbral alcanzado. El aviso del
  100 % sustituye al del 80 %, así que cada umbral aparece una vez por categoría y mes. Son
  derivados (no hay tabla de notificaciones) y solo se muestran a owner/admin.
- **Copiar del mes anterior** (`copyBudgetMonth`) llena en pantalla el mes elegido con los montos
  del mes previo (cruza el cambio de año); el usuario revisa y guarda.
- El estado de resultados suma los presupuestos de los meses del periodo (`sumBudgetsInRange`) y
  muestra «Presupuesto» y una barra de «Ejercido» por categoría. Sin presupuestos, las columnas no aparecen.
- El presupuesto **no bloquea** gastos: solo informa.

## Flujo de efectivo proyectado (TRY-125)

Responde «¿me alcanza el dinero las próximas semanas?» sin capturar nada nuevo ni crear tablas.

| Partida | Fuente | Fecha | Importe |
|---|---|---|---|
| Entrada | Órdenes de venta `posted`, activas, no `paid`/`condoned` | `payment_due_date` → confirmación → `order_date` (`resolveDueDate`) | `amount_total − amount_refunded − amount_paid`, convertido con `exchange_rate` |
| Salida | Órdenes de compra con la misma regla | Igual | Igual |
| Salida | `expense` en estado `approved` | `expense_date` | `amount + tax_amount` |
| Salida | `payroll_period` en `calculated` o `approved` | `payment_date` → `end_date` | `total_net` |
| Estimado | Servicios (`service_contract`) activos: periodos por generar | Inicio del periodo + `payment_term_days` | Conceptos vigentes al inicio del periodo, con impuestos |
| Estimado | Cargos de esos servicios cuya orden sigue en `draft` | Igual que una orden | Igual que una orden |

- Semanas de lunes a domingo; la primera contiene «hoy» (`localDateKey()`). Horizonte de 4, 8, 12 o 26 semanas.
- El saldo inicial lo escribe el usuario. No se guarda en la base; se recuerda en `localStorage`
  (`flowbit:cash-flow-balance:{companyId}`) solo como comodidad.
- Lo vencido antes de hoy se muestra aparte («Vencido, sin fecha cierta») y **no** se suma a ninguna semana.
  Lo posterior al horizonte se resume en «Después».
- **Servicios (TRY-174)**: sus cargos van en una columna propia y no en «Entradas», porque la orden nace en
  borrador. Suman al saldo salvo que se quite la casilla; si el saldo solo se sostiene con ellos, la vista lo avisa.
  Un periodo con cargo no se vuelve a estimar: con la orden confirmada ya cuenta como venta, y cancelado no se cobra.
  Un cargo con fecha pasada y sin confirmar se lista aparte, fuera de la cartera vencida. Los posteriores al
  horizonte no se resumen en «Después». Los servicios en otra moneda no se estiman (el contrato no guarda tipo de
  cambio) y la vista dice cuáles son.
- Se marca la primera semana que cierra en negativo y el saldo más bajo del horizonte.
- Fuera de la fase 1: presupuestos de gasto (se contarían dos veces con los gastos aprobados), cuotas
  patronales de nómina y zona horaria por empresa (TRY-69).
- Cálculo puro en `app/utils/cashFlow.ts` (`buildCashFlowForecast`, probado en `tests/utils/cashFlow.test.ts`);
  lectura en `app/composables/useCashFlow.ts`; vista en `app/pages/admin/reports/cash-flow.vue`.
  Si una fuente falla (p. ej. RLS de nómina), la vista avisa y proyecta con las demás.

## Código

| Archivo | Rol |
|---|---|
| `app/composables/useExpense.ts` | CRUD, `setStatus`, `getPaidInRange` (para el reporte) |
| `app/composables/useExpenseCategory.ts` | CRUD del catálogo |
| `app/composables/useExpenseLookups.ts` | Opciones de categorías, proveedores, proyectos y métodos de pago |
| `app/composables/useExpenseBudget.ts` | Presupuestos: `getByYears`, `saveMany` (upsert), `getMonthStatus` (RPC) |
| `app/pages/admin/expense-budgets/index.vue` | Cuadrícula de presupuestos |
| `types/expense-budget.types.ts` | Tipos temporales de `expense_budget` hasta correr `npm run db:types` |
| `app/utils/expenses.ts` | Etiquetas y colores de estado, `expenseTotal`, `buildProfitLoss`, niveles y avisos de presupuesto |
| `app/components/Expense/Form.vue` | Formulario (`ExpenseFormData`, `createEmptyExpenseForm`, `validateExpenseForm`) |
| `app/components/ExpenseCategory/Form.vue` | Formulario de categoría |
| `app/utils/expenseRows.ts` | `toExpenseRow()`: valida `expense.status` al leer (un valor desconocido se trata como borrador) |
| `types/expense.types.ts` | Alias sobre los tipos generados (`Tables<'expense'>`, `Tables<'expense_category'>`); solo estrecha `status` |

Los listados usan `fetchAllRows`, así que no se cortan en 1000 filas.

## Pendientes tras el merge

1. `npm run db:push` (o el workflow de `main`) para aplicar la migración.
2. `npm run db:types`. Desde TRY-102 los composables usan el cliente sin cast y los tipos
   generados: si una migración cambia `expense` o `expense_category`, TypeScript marca los usos.
