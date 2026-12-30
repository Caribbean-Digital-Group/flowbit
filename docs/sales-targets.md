# Metas de venta

Meta mensual de la empresa y de cada persona del equipo, con su avance. Tarea: TRY-126.

| Ruta | Descripción |
|---|---|
| `/admin/sales-targets` | Metas y avance de un mes. «Copiar del mes anterior» las trae al formulario |
| `/admin` | Tarjeta «Metas de venta»: la de la empresa y la propia, del mes en curso. Sin metas no aparece |

## Qué cuenta como vendido

- **Lo cobrado menos reembolsos, con IVA**, en el mes del cobro. Es «Cobrado neto» del reporte de ventas
  (`v_revenue_ledger`), con los mismos límites de mes. Las órdenes archivadas no cuentan.
- **Vendedor = quien creó la orden** (`order.created_by_partner_id`), también en el punto de venta. La
  orden no tiene un campo de vendedor.
- **Los pedidos de la tienda en línea** no tienen vendedor: solo suman a la empresa. Por eso las ventas
  por persona pueden sumar menos que el total.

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
- `e2e/sales-targets.spec.ts`: captura y vista de miembro, con un Supabase simulado.

## Pendiente

Las comisiones (TRY-55) necesitan poder reasignar una venta: conviene agregar antes un campo «Vendedor»
a la orden.
