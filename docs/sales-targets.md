# Metas de venta

Meta mensual de la empresa y de cada persona del equipo, con su avance. Tarea: TRY-126.

| Ruta | Descripción |
|---|---|
| `/admin/sales-targets` | Metas y avance de un mes. «Copiar del mes anterior» las trae al formulario |
| `/admin` | Tarjeta «Metas de venta»: la de la empresa y la propia, del mes en curso. Sin metas no aparece |

## Qué cuenta como vendido

- **Lo cobrado menos reembolsos, con IVA**, en el mes del cobro. Es «Cobrado neto» del reporte de ventas
  (`v_revenue_ledger`), con los mismos límites de mes. Las órdenes archivadas no cuentan.
- **Vendedor = `order.salesperson_partner_id`** (TRY-158). Ver «Vendedor de la orden».
- **Los pedidos de la tienda en línea** no tienen vendedor: solo suman a la empresa. Por eso las ventas
  por persona pueden sumar menos que el total.

## Vendedor de la orden

`20261231120000_order_salesperson.sql`. `order.created_by_partner_id` sigue diciendo quién capturó la orden;
quién hizo la venta va aparte.

| Origen de la orden | Vendedor al crearla |
|---|---|
| Panel | Quien la crea |
| Cotización desde un lead | El responsable del lead, si sigue en el equipo; si no, quien la crea |
| Punto de venta | Quien cobra |
| Tienda en línea, compras | Ninguno |

- **Reasignar:** solo owner/admin, al crear la orden o con «Cambiar vendedor» en su menú, también si ya está
  confirmada o cobrada. Una archivada hay que restaurarla antes. Lo valida la base
  (`order_salesperson_before_write`), que además exige que la persona sea del equipo y esté activa.
- **No se rodea escribiendo la orden por la API** (TRY-165, `20261231162559_harden_order_salesperson_guard.sql`):
  con sesión, al crear una venta solo la propia persona queda como vendedor sin más permiso; cualquier otro
  vendedor exige owner/admin, venga de `salesperson_partner_id` o de `created_by_partner_id`. Después de crear
  la orden, `created_by_partner_id` no cambia, y el tipo (venta o compra) solo cambia en borrador. Un borrador
  que pasa a compra y vuelve a venta queda a nombre de quien lo creó.
- **El cambio es retroactivo:** todo lo cobrado de la orden pasa al vendedor nuevo, también en meses pasados.
  Queda en la bitácora de auditoría.
- Las ventas anteriores a este campo quedaron a nombre de quien las creó.
- Duplicar una orden no copia el vendedor: es quien crea la copia.

## Ventas por vendedor en el reporte

`/admin/reports/sales` desglosa lo cobrado por persona en cualquier periodo (TRY-162, migración `20270102090000_sales_by_seller.sql`):

- `get_sales_by_seller(company, from, to)`: cobrado neto, sin IVA y órdenes con cobro. `SECURITY INVOKER`. El renglón con `partner_id` nulo son las ventas sin vendedor (tienda en línea).
- La suma es «Cobrado neto» del mismo reporte y, en un mes completo, lo vendido de las metas. Lo comprueba `scripts/ci/check-sales-by-seller.sql`.
- Owner/admin ve a todos. Un miembro recibe solo su renglón, y en el CSV las ventas ajenas dicen «Otra persona».
- `v_revenue_ledger.salesperson_partner_id` lleva al vendedor al CSV y a las órdenes que forman el total de cada persona.
- El CSV y ese detalle cortan el periodo igual que `get_sales_kpis` (`sameCutoffAsKpis`).

## Modelo

`20261230130000_create_sales_target.sql`:

| Objeto | Descripción |
|---|---|
| `sales_target` | Una fila por empresa, persona y mes. `partner_id` nulo es la meta de la empresa y `amount` 0 es «sin meta». No hay DELETE |
| `get_sales_target_progress(company, year, month)` | Meta y vendido. La fila con `partner_id` nulo es la empresa. `SECURITY INVOKER` |

| Rol | Ve | Edita |
|---|---|---|
| Owner, admin | Todas | Todas |
| Miembro | La de la empresa y la suya | No |

El límite es sobre las metas y su avance. Un miembro sigue viendo las órdenes de la empresa, como antes.

Solo se le da una meta a alguien del equipo. Si después sale, sus metas y sus ventas se conservan y
siguen apareciendo en los meses donde las tuvo.

## Avance y ritmo

Cálculo puro en `app/utils/salesTargets.ts`, probado en `tests/utils/salesTargets.test.ts`.

- **Por día hábil** = lo que falta ÷ días de lunes a viernes que quedan, con hoy incluido. No descuenta
  festivos ni cuenta sábados, aunque el negocio abra.
- **En ritmo** si lo vendido alcanza la parte de la meta que toca a los días hábiles ya terminados.

## Pruebas

- `scripts/ci/check-sales-targets.sql`: permisos, una meta por mes y mismo vendido que el reporte.
- `scripts/ci/check-order-salesperson.sql`: vendedor al crear, quién reasigna, los intentos de fijarlo por la API, bitácora y metas.
- `e2e/sales-targets.spec.ts`: captura y vista de miembro, con un Supabase simulado.

## Pendiente

Las comisiones (TRY-55) ya pueden partir de `salesperson_partner_id`.
