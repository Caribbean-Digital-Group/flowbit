# Análisis del flujo comercial — CRM, ventas, sitio web, POS e inventario

> Fecha: 2026-11-03 · Rama analizada: `feat-storefront` (commit `e02c931`)
>
> Objetivo: que cada peso que entra y cada unidad que sale del almacén se pueda
> rastrear de punta a punta, desde el primer contacto del cliente hasta el cobro
> y la devolución.

---

## 1. Resumen ejecutivo

Flowbit ya tiene piezas sólidas: un **libro de inventario append-only**
(`stock_move`) con costo promedio y origen, **sesiones de caja** con corte X/Z,
un checkout de tienda **idempotente con precios del servidor** y analítica
first-party que liga eventos `purchase` a órdenes.

El problema no está en cada módulo por separado, sino en **las costuras entre
ellos**. Hoy no se puede responder con datos confiables a preguntas como:

| Pregunta de negocio | ¿Se puede responder hoy? | Motivo |
|---|---|---|
| ¿Cuánto vendí este mes, neto de devoluciones e IVA? | ❌ | El dashboard suma `amount_total` (con IVA) y no resta devoluciones POS |
| ¿Cuánto cobré realmente y cuándo? | ❌ | No hay libro de pagos fuera del POS; `paid_at` solo lo llena Stripe |
| ¿Cuánto vendió cada canal (panel / POS / tienda)? | ⚠️ Parcial | Las ventas POS creadas después de jul‑2026 quedan con `origin = 'dashboard'` |
| ¿Qué falta entregar de esta orden? | ❌ | `order_line.quantity_delivered` nunca se actualiza; no hay backorders |
| ¿Cuál fue el margen real de la venta? | ❌ | El margen usa `cost_price` del producto, no el costo promedio que salió del libro |
| ¿Cuánto vale mi inventario? | ⚠️ Distorsionado | Las entradas de compra no se valoran al precio de la orden de compra |
| ¿Cuánto stock hay en el almacén Norte? | ⚠️ Solo reporte | La validación de salida usa el saldo global, no el del almacén |
| ¿Qué leads terminaron en venta y cuánto facturaron? | ❌ | El vínculo lead ↔ orden es manual y no mueve la etapa |

Las correcciones se agrupan en **cinco ejes** (§4) y un **plan en cuatro fases**
(§6). La fase 1 corrige datos que hoy se registran mal y es prerrequisito de
cualquier reporte.

---

## 2. Flujo actual de una venta

```
 Sitio web ──(formulario)──► website_submission ──(botón manual)──► crm_lead
                                                                        │
                                                         (vínculo manual crm_lead_order)
                                                                        ▼
 Panel ───────────────► order (draft) ──post_order──► order (posted)
 Tienda ─place_storefront_order────────────────────► order (posted, unpaid)
 POS ───register_pos_sale──► order (posted, paid, delivered) ──► picking confirmado
                                                                        │
                       usuario marca is_delivered = true                │
                                     │                                  │
                                     ▼                                  ▼
                         picking (borrador) ──publicar──confirmar──► stock_move (out)
                                                                        │
                                                         product.stock_quantity / avg_cost

 Cobro: panel → botón «pagar» (payment_status = 'paid', sin monto ni fecha)
        POS   → pos_payment (monto, método, cambio)
        Stripe→ webhook → paid_at
```

Tres caminos distintos crean ventas, dos registran pagos y ninguno retroalimenta
a la orden cuando el almacén entrega.

---

## 3. Hallazgos por módulo

Severidad: 🔴 dato incorrecto hoy · 🟠 hueco de trazabilidad · 🟡 mejora de proceso

### 3.1 Ventas (órdenes)

| # | Sev. | Hallazgo | Dónde |
|---|---|---|---|
| V1 | 🔴 | **`is_delivered` está invertido.** Marcar la orden como entregada es lo que *crea* el picking en borrador; la orden dice «entregada» mientras el stock sigue en el almacén. | `sync_picking_on_order_delivery` en `20260507102000_create_inventory_control_module.sql:578` |
| V2 | 🔴 | **La entrega no retroalimenta a la orden.** Confirmar un picking no actualiza `order_line.quantity_delivered` (ninguna migración la escribe). | `apply_picking_inventory` en `20260911120000_…:521` |
| V3 | 🔴 | **Pickings parciales sin backorder.** Si se escanean 7 de 10 unidades, el picking se confirma como parcial y las 3 restantes desaparecen del flujo. | `20260529200000_partial_picking_inventory_control.sql` |
| V4 | 🔴 | **No se puede cancelar lo que no salió.** `handle_order_state_change` bloquea cancelar si `is_delivered`, aunque el picking siga en borrador. | `20260126233937_…:309` |
| V5 | 🔴 | **`tax_included` se ignora.** El cálculo de línea siempre suma el IVA encima del precio; con precios con IVA incluido los totales salen inflados. | `calculate_order_line_totals`, `20260126233937_…:219` |
| V6 | 🟠 | **Pago sin monto ni fecha.** «Pagar» solo cambia `payment_status`; `partial` existe en el CHECK pero no hay dónde guardar cuánto se abonó. `paid_at` solo lo llena Stripe. | `app/pages/admin/orders/[id]/index.vue:451` |
| V7 | 🟠 | **Margen con costo teórico.** `order_line.unit_cost` toma `product.cost_price` al crear la línea; el costo real (promedio) queda en `stock_move.unit_cost` y nunca vuelve a la línea. | `populate_order_line_from_product`, `20260126233937_…:361` |
| V8 | 🟠 | El picking de venta siempre usa el **almacén por defecto**; la orden no tiene almacén de salida. | `sync_order_to_draft_picking`, línea 432 |
| V9 | 🟡 | `v_orders` no tiene `security_invoker` (ver memoria de vistas `v_*`): fuga entre empresas al consultar la vista sin filtro. | `20260707120000_…:97` |

### 3.2 Punto de venta

| # | Sev. | Hallazgo | Dónde |
|---|---|---|---|
| P1 | 🔴 | **Las ventas POS nuevas quedan con `origin = 'dashboard'`.** `register_pos_sale` no asigna `origin`; solo hubo un backfill único al crear la columna. Consecuencia en cadena: `derive_stock_origin` las etiqueta `sale` en el libro, y los reportes por canal subestiman el POS. | `20260610030500_fix_pos_sale_order_line_insert.sql:9`, backfill en `20260707120000_…:84` |
| P2 | 🔴 | **Precio, costo, IVA y descuento vienen del navegador.** El RPC inserta `unit_price`, `unit_cost`, `tax_rate` y `discount_percent` del JSON del cliente. `pos_register.max_discount_percent` solo se aplica en la UI: un cajero puede vender a cualquier precio llamando al RPC. | mismo archivo, inserción de `order_line` |
| P3 | 🔴 | **Las devoluciones no reducen la venta.** `register_pos_refund` crea el picking de entrada y un `pos_payment` negativo, pero la orden original conserva su `amount_total`; el dashboard sigue contando el ingreso completo. | `20260610022803_create_pos_module.sql:795` |
| P4 | 🟠 | **Lotes y series ficticios.** Productos con lote salen como `VENTA-POS` y con serie como `POS-xxxxxxxx`: se rompe la trazabilidad por lote justo en el canal de mayor volumen. | `register_pos_sale`, bloque de `picking_line` |
| P5 | 🟠 | La devolución reingresa al **costo promedio vigente**, no al costo con el que salió; la valoración se mueve con cada devolución. | `record_stock_move` con `p_unit_cost = NULL` |

### 3.3 Inventario

| # | Sev. | Hallazgo | Dónde |
|---|---|---|---|
| I1 | 🔴 | **Las compras no valoran al precio de compra.** `apply_picking_inventory` siempre pasa `p_unit_cost => NULL`, así que una entrada de compra usa el promedio vigente o `cost_price`. El promedio ponderado nunca refleja lo que realmente se pagó. | `20260911120000_…:612` |
| I2 | 🔴 | **Validación de stock global, no por almacén.** La salida se valida contra `product.stock_quantity` (toda la empresa). Un almacén puede quedar en negativo mientras otro tiene saldo. | `apply_picking_inventory`, paso 1 |
| I3 | 🟠 | **Sin reservas.** La tienda valida stock al comprar pero no aparta; entre el checkout y la confirmación del picking otro canal puede vender las mismas unidades (documentado como sobreventa aceptada en `docs/storefront.md`). | `place_storefront_order` |
| I4 | 🟠 | La tienda no tiene **almacén de cumplimiento** configurable. | `storefront_settings` |
| I5 | 🟡 | El costo de **envío** es una línea sin producto: correcto para totales, pero se mezcla con ventas de producto en reportes de margen. | `place_storefront_order` |

**Fortalezas a conservar:** libro inmutable, una sola vía de cambio de stock,
origen sellado por picking, kardex con saldo corrido y tareas de reabasto
idempotentes.

### 3.4 CRM

| # | Sev. | Hallazgo | Dónde |
|---|---|---|---|
| C1 | 🟠 | **No hay «Crear cotización» desde el lead.** El vínculo `crm_lead_order` se hace a mano después de crear la orden en otra pantalla. | `useCrmLead.ts:196` |
| C2 | 🟠 | **Ganar la orden no gana el lead.** Confirmar o cobrar la orden vinculada no mueve el lead a la etapa ganada ni actualiza `amount` con el total real. El pipeline mide montos estimados, no vendidos. | — |
| C3 | 🟠 | Las órdenes de **tienda y POS** de clientes con lead abierto no se asocian, aunque se identifica al cliente por email. | `place_storefront_order` |
| C4 | 🟡 | `crm_lead.amount` es el único dato de valor; no hay campo «ingreso realizado» para comparar pronóstico contra venta. | — |

### 3.5 Sitio web y tienda en línea

| # | Sev. | Hallazgo | Dónde |
|---|---|---|---|
| W1 | 🟠 | Los formularios del sitio solo llegan al CRM con un **botón manual** (`convert_website_submission_to_lead`). | `20260916180000_…:2619` |
| W2 | 🟠 | **La atribución se queda en la analítica.** La tienda liga `purchase` a la orden con UTM y sesión, pero la orden no guarda la fuente: no se puede filtrar ventas por campaña ni llevarla al lead. | `20260707140000_…` |
| W3 | 🟡 | Las órdenes de tienda nacen `posted` pero esperan a que alguien las marque «entregadas» para generar picking: no existe una **cola de surtido**. | `docs/storefront.md` §Inventario |

### 3.6 Dashboard y reportes

| # | Sev. | Hallazgo | Dónde |
|---|---|---|---|
| D1 | 🔴 | **«Ingresos» = suma de `amount_total` de órdenes posted.** Incluye IVA y envío, no resta devoluciones y no distingue facturado de cobrado. | `app/pages/admin/index.vue:241` |
| D2 | 🟠 | Se descargan **todas las órdenes** de la empresa al navegador para sumar dos meses. No escala. | `app/pages/admin/index.vue:667` |
| D3 | 🟠 | No existe reporte de **ventas por canal**, **cuentas por cobrar** ni **margen real**. | — |

---

## 4. Modelo objetivo

### 4.1 Ciclo de vida único de la venta

Todos los canales (panel, POS, tienda) recorren los mismos estados. Cada estado
lo calcula la base de datos a partir de documentos, nunca de una casilla manual.

```
            ┌─────────── order_state ───────────┐
 Lead ──► draft (cotización) ──► posted ──────────────────────────────► closed
                                   │                                     ▲
           delivery_status:  pending ──► partial ──► delivered ──────────┤
               (de picking confirmado → order_line.quantity_delivered)   │
                                   │                                     │
           payment_status:   unpaid  ──► partial ──► paid ───────────────┘
               (de SUM(order_payment.amount) vs amount_total)
                                   │
           refunds:          order_refund → resta ingreso, reingresa stock
```

| Campo | Hoy | Objetivo |
|---|---|---|
| `is_delivered` | Casilla manual que dispara el picking | Derivado: `delivery_status IN ('pending','partial','delivered')` |
| `order_line.quantity_delivered` | Nunca se escribe | Lo actualiza `apply_picking_inventory` (neto de devoluciones) |
| `payment_status` | Se fija a mano | Derivado por trigger desde el libro de pagos |
| `paid_at` | Solo Stripe | Fecha del pago que completó el total |
| Acción del usuario | «Marcar entregada» | «Preparar entrega» (crea/publica el picking) |

### 4.2 Libro de pagos (`order_payment`)

Una tabla para **todos** los cobros y reembolsos, sin importar el canal:

```sql
order_payment (
  id, company_id, order_id,
  payment_method_id,
  amount        NUMERIC(15,2) NOT NULL,   -- negativo = reembolso
  paid_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  source        TEXT CHECK (source IN ('dashboard','pos','stripe')),
  pos_session_id, pos_payment_id,         -- trazabilidad al corte de caja
  stripe_payment_intent_id,
  reference, notes, active, auditoría…
)
```

- El POS escribe aquí además de `pos_payment` (que sigue siendo la base del corte).
- El webhook de Stripe escribe aquí en lugar de solo marcar la orden.
- El botón «pagar» del panel pide **monto, fecha y método**; permite abonos.
- Un trigger recalcula `payment_status`, `is_paid` y `paid_at` de la orden.

### 4.3 Devoluciones como documento

`order_refund` + `order_refund_line` (cantidad, importe, motivo), ligados a la
orden original, al picking de entrada y al pago negativo. Así:

- La venta neta = `amount_untaxed` − devoluciones (`amount_untaxed` devuelto).
- El reingreso al almacén se valora al **costo con el que salió** (se lee del
  `stock_move` de salida original), no al promedio del día.
- Funciona igual para POS, panel y tienda (hoy solo el POS sabe devolver).

### 4.4 Inventario por almacén y reservas

```sql
stock_quant (company_id, product_id, warehouse_id,
             quantity, reserved_quantity, avg_cost)   -- PK (product, warehouse)
```

- `record_stock_move` mantiene `stock_quant` además de `product.stock_quantity`
  (que pasa a ser la suma, por compatibilidad).
- La validación de salida se hace contra el **almacén del picking**.
- **Reserva**: al confirmar (`posted`) una orden de panel o tienda se reserva en
  el almacén de salida; al confirmar el picking se consume; al cancelar se libera.
  Disponible = `quantity − reserved_quantity`. El checkout de tienda valida contra
  disponible y deja de haber sobreventa entre canales.
- `order.warehouse_id` y `storefront_settings.warehouse_id` definen de dónde sale.

### 4.5 Costo real y margen

- Las **entradas de compra** se valoran al precio de la línea de la orden de
  compra (`order_line.unit_price` neto de descuento, convertido con `exchange_rate`).
- Al confirmar una salida de venta se escribe en `order_line.cost_delivered` el
  costo real tomado del libro; el margen real = `subtotal − cost_delivered`.
- `order_line.unit_cost` se conserva como costo estimado (cotización).

### 4.6 Libro de ingresos (`v_revenue_ledger`)

Vista con `security_invoker = true` que une, por fecha y canal, los eventos que
mueven el ingreso:

| Evento | Fecha | Signo | Fuente |
|---|---|---|---|
| Venta confirmada | `confirmation_date` | + `amount_untaxed` | `order` (sale, posted) |
| Devolución | `order_refund.created_at` | − importe sin IVA | `order_refund` |
| Cobro | `paid_at` | + | `order_payment` |
| Reembolso | `paid_at` | − | `order_payment` |
| Costo de venta | `stock_move.occurred_at` | − `total_cost` | `stock_move` (out, sale/pos/storefront) |

Columnas comunes: `company_id, occurred_at, channel, order_id, partner_id,
lead_id, utm_source, kind, amount`. Sobre ella se construye
`get_sales_kpis(company, desde, hasta)`, que calcula en servidor:

- Ventas brutas, devoluciones, **ventas netas** (sin IVA) e IVA trasladado.
- Cobrado vs. por cobrar (antigüedad 0‑30 / 31‑60 / 61‑90 / +90).
- Costo de venta y **margen bruto real**, por canal y por producto.
- Ticket promedio, unidades vendidas, tasa de devolución.

### 4.7 CRM conectado a la venta

- **«Crear cotización»** en el lead: abre una orden `draft` con el contacto y la
  liga en `crm_lead_order`.
- Trigger: cuando una orden ligada pasa a `posted`, el lead se mueve a la
  primera etapa `is_won` y guarda `won_amount` (ingreso realizado) junto al
  `amount` estimado.
- Al crear una orden de tienda o POS para un partner con **un solo lead abierto**,
  se liga automáticamente (con evento en `crm_history`).
- Opción en ajustes del sitio: «Convertir mensajes en leads automáticamente».

### 4.8 Atribución de canal y campaña

`order` gana `utm_source`, `utm_medium`, `utm_campaign` y
`analytics_session_id`, copiados por `place_storefront_order` de la sesión de
analítica. El lead creado desde el sitio hereda la misma fuente. Resultado:
**campaña → visita → lead → orden → cobro** en una sola consulta.

---

## 5. Trazabilidad resultante

Con el modelo objetivo, cada venta deja esta cadena consultable:

```
crm_lead ─► crm_lead_order ─► order ─┬─► order_line ─► picking_line ─► stock_move (out, costo real)
   ▲                                 │                                     │
   │ utm / submission                ├─► order_payment (cobros / reembolsos, sesión POS)
   │                                 │
website_submission / analytics       └─► order_refund ─► picking (entrada) ─► stock_move (in, costo original)
```

Y las preguntas del §1 se responden así:

| Pregunta | Fuente |
|---|---|
| Ventas netas del mes, por canal | `get_sales_kpis` sobre `v_revenue_ledger` |
| Cobrado y por cobrar | `order_payment` + `payment_status` derivado |
| Pendiente de entregar | `order_line.quantity − quantity_delivered` + backorders |
| Margen real por venta | `order_line.cost_delivered` (del libro) |
| Valor del inventario por almacén | `stock_quant` |
| Leads → ventas → ingresos | `crm_lead.won_amount` + `crm_lead_order` |
| Ventas por campaña | `order.utm_*` |

---

## 6. Plan de implementación

Cada fase es una migración nueva (nunca se editan las existentes) más los
cambios de UI. Las migraciones las aplica el usuario con `npm run db:push` y
`npm run db:types`.

### Fase 1 — Corregir los datos que hoy se registran mal ✅ implementada

Migración `20261103120000_fix_sales_flow_data_integrity.sql` (pendiente de
`db:push`) + `app/utils/orderMath.ts`, POS y formulario de órdenes. Ver §7.

| Tarea | Hallazgos |
|---|---|
| `register_pos_sale` asigna `origin = 'pos'` + backfill de órdenes con `pos_session_id` y re-sellado de `picking.origin` | P1 |
| `register_pos_sale` lee precio, costo e IVA del producto en servidor y valida el descuento contra `max_discount_percent` (con excepción para `admin`/`owner`) | P2 |
| Entradas de compra valoradas al precio de la orden de compra | I1 |
| `calculate_order_line_totals` respeta `tax_included` | V5 |
| `security_invoker = true` en `v_orders`, `v_pickings`, `v_stock_moves` y demás `v_*` | V9 |

### Fase 2 — Entrega y pagos derivados de documentos ✅ implementada

| Tarea | Hallazgos |
|---|---|
| `apply_picking_inventory` actualiza `quantity_delivered` y `cost_delivered`; nuevo `delivery_status` derivado | V2, V7 |
| Backorder automático al confirmar un picking parcial | V3 |
| Reemplazar «Marcar entregada» por «Preparar entrega»; permitir cancelar mientras nada haya salido | V1, V4 |
| Tabla `order_payment` + trigger de `payment_status`; POS y Stripe escriben ahí; modal de abono en el panel | V6 |
| `order_refund` genérico; el POS lo usa; reingreso al costo original | P3, P5 |

### Fase 3 — Inventario multi-almacén y reservas ✅ implementada

| Tarea | Hallazgos |
|---|---|
| `stock_quant` + backfill desde `stock_move` | I2 |
| Validación por almacén; `order.warehouse_id`, `storefront_settings.warehouse_id` | I2, I4, V8 |
| Reservas al confirmar orden; disponible = existencia − reservado en tienda y POS | I3 |
| POS: selección de lote/serie real (o bloqueo de productos rastreados sin captura) | P4 |
| Cola de surtido de órdenes de tienda (`delivery_status = 'pending'`) | W3 |

### Fase 4 — Reportes, CRM y atribución ✅ implementada

| Tarea | Hallazgos |
|---|---|
| `v_revenue_ledger` + `get_sales_kpis`; el dashboard consume el RPC | D1, D2, D3 |
| Página `/admin/reports/sales`: ventas netas, cobranza, margen, por canal/producto/vendedor, exportación CSV | D3 |
| «Crear cotización» desde el lead; trigger lead ganado + `won_amount` | C1, C2, C4 |
| Auto-vínculo de órdenes de tienda/POS a lead abierto | C3 |
| `order.utm_*` y conversión automática de mensajes del sitio | W1, W2 |
| Artículos del manual (`app/utils/manual/`) para el nuevo flujo de entrega, pagos y reportes | — |

### Riesgos y decisiones abiertas

| Tema | Decisión necesaria |
|---|---|
| Ingreso reconocido | **Decidido (2026-11-03): al cobrar** (base de caja). |
| Reserva en órdenes del panel | **Decidido (2026-11-03): al «Preparar entrega»**. Las órdenes de la tienda se preparan solas al confirmarse, así que reservan al comprar. |
| Datos históricos | Las órdenes antiguas no tienen pagos con monto ni `quantity_delivered`; el backfill propuesto asume pago total en `paid` y entrega total en pickings confirmados. |
| Facturación (CFDI) | Fuera de alcance; `is_invoiced` sigue manual. El modelo deja lugar para un módulo de facturas que lea `order_payment`. |
| Shims de tipos | `db:types` falla desde la sesión; cada fase añadirá columnas a los shims (`types/*.types.ts`) hasta regenerar. |

---

## 7. Fase 1 — qué cambió

| Hallazgo | Cambio | Efecto visible |
|---|---|---|
| P1 | Trigger `enforce_pos_order_origin` (toda orden con `pos_session_id` es `origin = 'pos'`) + backfill de órdenes, pickings y asientos del libro (`sale` → `pos`, solo la etiqueta) | Reportes por canal e inventario por origen correctos, también hacia atrás |
| P2 | `register_pos_sale` toma precio, costo (promedio), IVA, modo fiscal y descripción del producto; valida `max_discount_percent` salvo owner/admin; suma líneas repetidas al validar stock | Un precio manipulado o un ticket con precio viejo se rechaza: «El precio de X cambió…» |
| I1 | `apply_picking_inventory` valora las recepciones de compra al precio neto de la OC (con `exchange_rate` si la OC está en otra moneda) | El costo promedio refleja lo pagado |
| V5 + extra | Nueva columna `order_line.price_include_tax` (NULL = hereda `order.tax_included`). Tienda y POS la fijan desde `product.tax_included`. | **Tienda y POS dejan de sobrecobrar** productos con IVA incluido (se mostraba $116 y se cobraba $134.56) |
| extra | El trigger de autocompletado de líneas (`trigger_order_line_a_populate`) corre antes del cálculo | Una línea agregada solo con producto ya no queda en $0 |
| extra | `record_stock_move` y `apply_picking_inventory` dejan de ser invocables por clientes; `set_picking_status` valida la empresa | Nadie puede mover stock ni confirmar pickings de otra empresa vía RPC |
| V9 | `security_invoker = true` y `REVOKE … FROM anon` en **todas** las vistas `v_*`; política nueva para ver partners (también archivados) de las empresas propias | Fin de la fuga entre empresas por vistas; los clientes archivados conservan su nombre en órdenes históricas |

**Datos históricos:** ningún importe se recalcula. Las líneas de órdenes ya
confirmadas con `tax_included = true` quedan fijadas en `price_include_tax = false`
(como se calcularon). Solo las órdenes en borrador se recalculan al cambiar
«precios con IVA».

**Verificación:** la cadena completa de migraciones se aplicó sobre PostgreSQL 17
(PGlite) con stubs de Supabase. Se reprodujo el bug de origen con la versión
anterior y se comprobó: backfill de los tres niveles, inmutabilidad del libro,
venta POS con IVA incluido y excluido (232 = 116 + 116), rechazo de precio
manipulado y de IVA/costo del cliente, límite de descuento de cajero vs. owner,
stock agregado, valoración de compra (7 × $50 + 10 × $80 → promedio $67.6471),
autocompletado y recálculo de líneas en el panel, orden de tienda con IVA incluido,
RLS de vistas entre empresas, permisos de las funciones de stock, devolución y
corte X del POS, y cuadre libro = saldo.

**Pendiente tras `db:push`:** un ticket POS que haya quedado guardado en el
navegador antes del despliegue y contenga productos con IVA incluido fallará al
cobrar («Los pagos no cubren el total»); basta con descartarlo y volver a
capturarlo.

---

## 8. Fases 2 a 4 — qué cambió

Migraciones (pendientes de `db:push`, en este orden):

| Migración | Fase |
|---|---|
| `20261103130000_sales_fulfillment_and_payments.sql` | 2 — entrega, libro de pagos, devoluciones |
| `20261103140000_warehouse_stock_and_reservations.sql` | 3 — existencias por almacén, reservas, lotes FIFO, traspasos |
| `20261103150000_sales_reports_crm_attribution.sql` | 4 — libro de ingresos, KPIs, CRM y atribución |

### Fase 2

| Cambio | Detalle |
|---|---|
| Campos del sistema | `delivery_status`, `is_delivered`, `payment_status`, `is_paid`, `paid_at`, `amount_paid`, `amount_refunded` solo los escriben funciones del sistema (bandera `flowbit.order_sync`); un `UPDATE` directo se ignora. |
| Entrega | `prepare_order_delivery` crea o reconstruye el picking en borrador con lo pendiente. Al confirmar un picking, `apply_picking_to_order` actualiza `quantity_delivered`, `quantity_returned` y `cost_delivered` (costo real del libro) y recalcula el estado. Si queda pendiente se crea un **backorder** (`picking.backorder_of_id`). |
| Pendiente por línea | `cantidad − acreditado − (entregado − devuelto)`; cubre entregas parciales, devoluciones con o sin reingreso y acreditaciones de lo nunca entregado. |
| Libro de pagos | `order_payment` (cobros positivos, reembolsos negativos). El POS lo alimenta por trigger desde `pos_payment`; Stripe por `mark_storefront_order_paid` (idempotente por payment intent); el panel por `register_order_payment` (abonos con fecha, método y referencia). Anulación (`void_order_payment`) y condonación (`condone_order_balance`) solo para owner/admin. |
| Devoluciones | `order_refund` + `order_refund_line` con `register_order_refund` para cualquier canal; `register_pos_refund` la usa por dentro. El reingreso va al costo con que salió la mercancía y el reembolso nunca supera lo cobrado. |
| Cancelación | Bloqueada si hubo entregas o cobros. Cancelar libera el picking en borrador (y su reserva). |
| Tienda | Al confirmarse, la orden se prepara sola (entra a «Por surtir» y reserva). Nunca bloquea el checkout. |
| Compras | `post_order` deja preparada la recepción. |
| Implantación | Entregado y costo desde `stock_move`; devoluciones POS previas convertidas a documentos; pagos POS al libro; órdenes marcadas como pagadas sin registro reciben un pago «Registro previo» por su total. |

### Fase 3

| Cambio | Detalle |
|---|---|
| `stock_quant` | Existencia por producto y almacén, mantenida por trigger sobre `stock_move`. Los asientos sin almacén se asignaron al predeterminado. |
| Validación | Una salida no puede dejar en negativo un almacén (`inventory_settings.enforce_warehouse_stock`, activo por defecto). |
| Reservas | Derivadas: líneas de pickings de salida en borrador o publicados. `v_stock_availability` = existencia, reservado, disponible. |
| Almacén de salida | `order.warehouse_id` → caja del POS → `storefront_settings.warehouse_id` → predeterminado. |
| Disponible en ventas | POS (`assert_stock_available`) y checkout de la tienda validan **disponible** en su almacén. |
| Faltantes | `get_order_delivery_shortages` avisa en la orden qué no alcanza para surtir. |
| Lotes y series | `build_picking_lines` asigna lotes y series reales FIFO en salidas (incluido el POS, que antes escribía «VENTA-POS»); lo que no alcanza queda con marcador para captura manual. |
| Ajustes | `create_stock_adjustment` con almacén cuenta ese almacén (antes comparaba contra el total de la empresa). |
| Traspasos | `transfer_stock` (origen `transfer`): salida + entrada al costo promedio. |

### Fase 4

| Cambio | Detalle |
|---|---|
| `v_revenue_ledger` | Cobros, reembolsos, pagos a proveedor y costo de lo vendido, por fecha y canal, en moneda de la empresa (IVA separado en proporción). |
| `get_sales_kpis` | Cobrado neto, ingreso sin IVA, costo, margen, flujo neto, por canal, mes, método, producto y campaña; cartera con antigüedad, por pagar, entregas pendientes y devoluciones. |
| Interfaz | `/admin/reports/sales` (con exportación CSV del libro) y el dashboard en base de caja. |
| CRM | «Crear cotización» (`create_quotation_from_lead`); al confirmarse una orden vinculada el lead pasa a ganado; `won_amount` y `collected_amount` en el lead. Órdenes de tienda/POS se vinculan solas al único lead abierto del cliente. |
| Atribución | `v_order_attribution` (sesión de la tienda o lead); los leads del sitio guardan `utm_*` de la URL. |
| Sitio web | `website_settings.auto_convert_submissions` convierte cada mensaje en lead. |

### Interfaz

| Pantalla | Cambio |
|---|---|
| Orden | Panel de seguimiento (`Order/FulfillmentPanel.vue`): preparar entrega, pendiente por línea, movimientos, cobros/abonos, devoluciones, condonación. Entrega y pago ya no se editan. Selector de almacén. |
| Órdenes | Columnas Entrega y Saldo; filtros «Por surtir» y «Con saldo por cobrar» (`?delivery=pending`); por cobrar con saldo real. |
| Inventario | Existencias por almacén con reservado/disponible y traspasos; ajuste por almacén. |
| Tienda, sitio, lead | Almacén de la tienda; conversión automática de mensajes; «Crear cotización» y vendido/cobrado. |
| Manual | Artículos actualizados (orden, tienda, trazabilidad, lead, sitio) y nuevo «Reporte de ventas». |

### Verificación

Cadena completa de migraciones sobre PostgreSQL 17 (PGlite) con stubs de Supabase,
con datos «legados» creados con las funciones anteriores para probar la
implantación: 82 pasos entre las cuatro fases (entrega parcial y backorder,
abonos y sobrepago, devolución al costo de salida y crédito sin reingreso, POS y
corte, Stripe idempotente, compras, cancelación, traspasos, reservas, faltantes,
negativo por almacén, lotes FIFO, checkout contra disponible, KPIs cuadrados con
el libro, cotización y lead ganado/cobrado, auto‑vínculo, conversión del sitio
con UTM y RLS de las vistas nuevas). `vue-tsc`: sin errores nuevos (26
preexistentes).

### Notas de operación

- **Antes de vender tras el despliegue**, revisa en Inventario que cada almacén
  tenga sus existencias: los asientos viejos sin almacén quedaron en el
  predeterminado, y las cajas del POS solo venden de su almacén.
- Las órdenes del panel que se marcaron «entregadas» a mano pero cuyo picking
  nunca se confirmó vuelven a «Por entregar»: es el estado real.
- Las órdenes del panel aplican el modo fiscal de la orden («Impuesto incluido»),
  no el del producto; la tienda y el POS usan el del producto.

## 9. Cotizaciones compartibles (TRY-29)

Migración `20261115120000_order_quote_share.sql`. Una cotización es una orden de
venta en borrador; ahora puede enviarse al cliente como enlace público
`/q/{token}` para que la acepte o la rechace sin cuenta.

### Modelo

| Elemento | Qué es |
|---|---|
| `order.quote_token` | Token aleatorio de 64 caracteres hex (2 × UUIDv4). Índice único. `NULL` = no se comparte. |
| `order.quote_status` | `shared` · `accepted` · `rejected` · `revoked`. «Vencida» **no se guarda**: se calcula con `quote_valid_until`. |
| `order.quote_valid_until` | Último día (inclusive) en que se puede aceptar. Opcional. |
| `order.quote_viewed_at` / `quote_responded_at` / `quote_response_name` / `quote_response_note` | Primera apertura y respuesta del cliente. |
| `order.quote_response_seen_at` | Cuándo alguien del equipo abrió la orden tras la respuesta: apaga el aviso de la campana. |
| `order_quote_event` | Bitácora de solo inserción: `shared`, `emailed` (el correo al cliente salió, TRY-127), `viewed` (solo la primera vez), `accepted`, `rejected`, `revoked`. Lectura para miembros de la empresa; nadie escribe salvo los RPC. |

El trigger `trigger_order_01_protect_quote_fields` restaura las columnas `quote_*`
en cualquier `INSERT`/`UPDATE` que no venga de los RPC (bandera de sesión
`flowbit.quote_sync`, mismo patrón que `flowbit.order_sync`). Así nadie del equipo
puede marcar una cotización como aceptada con un `update` directo.

### RPC

| RPC | Rol | Qué hace |
|---|---|---|
| `order_quote_share(order_id, valid_until)` | authenticated | Solo ventas en borrador con líneas. Conserva el token si ya existía (el enlace enviado sigue sirviendo) y reinicia la respuesta. |
| `order_quote_revoke(order_id)` | authenticated | Borra el token; el enlace anterior deja de abrir. |
| `order_quote_email_defaults(order_id)` | authenticated | Correo sugerido del cliente y si la empresa tiene activo el envío. |
| `order_quote_send_email(order_id, recipient, message)` | authenticated | Encola el correo con el enlace. Solo cotizaciones compartidas y vigentes, con límites por hora (TRY-127, `docs/notifications.md`). |
| `order_quote_mark_seen(order_id)` | authenticated | Lo llama el panel al abrir la orden. |
| `get_public_quote(token)` | anon | Datos de la empresa, la orden y las líneas **sin costos ni márgenes**. Registra la primera apertura. |
| `respond_public_quote(token, decision, name, note)` | anon | Valida estado efectivo, nombre (≤ 120) y motivo obligatorio al rechazar (≤ 1000). |

**Estado efectivo** (`_quote_effective_status`, replicado en `app/utils/quote.ts`):
una cotización `shared` se muestra como `expired` si pasó su vigencia, `closed` si
el equipo la confirmó por su cuenta y `cancelled` si la canceló. Solo `shared`
admite respuesta; aceptada, rechazada, vencida o revocada no se vuelve a responder.

**Aceptar** confirma la orden dentro del mismo RPC con la lógica de `post_order`
para ventas (`order_state = 'posted'` + `recompute_order_delivery`). No reserva
stock: la entrega se sigue preparando a mano. El trigger `sync_crm_from_order`
pasa el lead vinculado a la primera etapa ganada.

**Rechazar** deja la orden en borrador y crea una actividad `followup` para el
responsable de cada lead vinculado, con el motivo del cliente. No marca el lead
como perdido: el vendedor decide si renegocia o lo cierra con un motivo del catálogo.

### Interfaz

- Panel `Quote/SharePanel.vue` en el detalle de órdenes de venta: vigencia,
  copiar enlace, WhatsApp, correo al cliente (`Quote/EmailForm.vue`), revocar, respuesta del cliente e historial.
- Página pública `app/pages/q/[token].vue` (layout `public`, `noindex`), lista
  para imprimir o guardar en PDF.
- Campana del panel: sección «Cotizaciones respondidas» con las respuestas que
  nadie ha abierto (`useOrderQuote().getUnseenQuoteResponses`) y «Cotizaciones por
  vencer» con las compartidas sin respuesta a 3 días o menos de su vigencia
  (`getExpiringQuotes`, TRY-124).
- Correo al equipo (opcional, `/admin/notifications`, grupo «Ventas»): cotización
  aceptada, rechazada y por vencer. Ver `docs/notifications.md` (TRY-124).
- Manual: artículo `orders-quote-share`.

### Pendiente

- Tipos: tras `npm run db:push && npm run db:types` se pueden quitar los casts
  `as never` de `useOrderQuote`.
- Correo al equipo: hecho en TRY-124. Correo al cliente: hecho en TRY-127. Portal del cliente: TRY-40.

---

## 10. Cuentas por cobrar y por pagar (TRY-39)

Reporte de antigüedad de saldos y estado de cuenta por contacto, sin tablas nuevas:
reutiliza `order.amount_paid` / `amount_refunded` (libro `order_payment` y `order_refund`)
y `payment_due_date`.

### Reglas

| Concepto | Regla |
|---|---|
| Saldo de una orden | `amount_total − amount_refunded − amount_paid` (igual que `v_orders.balance_due`) |
| Órdenes incluidas | `posted`, `payment_status` distinto de `paid` y `condoned`, saldo > 0.005 |
| Vencimiento | `payment_due_date`, si no `confirmation_date`, si no `order_date` |
| Días de atraso | fecha de corte − vencimiento; ≤ 0 = al corriente |
| Cubetas | al corriente, 1–30, 31–60, 61–90, +90 días |
| Moneda | moneda de la empresa con el `exchange_rate` de la orden |

Son las mismas reglas del bloque `receivables` de `get_sales_kpis`, así que el reporte de
ventas y la antigüedad de saldos nunca se contradicen.

### Base de datos (`20261116120000_receivables_aging_and_statement.sql`)

- `get_aging_report(p_company_id, p_order_type = 'sale', p_as_of = hoy)` → JSONB con
  `totals` (cubetas, órdenes, contactos) y `partners[]` ordenados por saldo.
  `p_order_type = 'purchase'` da las cuentas por pagar.
- `get_partner_statement(p_company_id, p_partner_id, p_order_type, p_from, p_as_of)` → JSONB con
  `opening_balance` (movimientos anteriores a `p_from`), `entries[]` cronológicos y `open_orders[]`.
  - Cargo: orden confirmada (total) y reembolso entregado (pago negativo del libro).
  - Abono: cobro/pago positivo y devolución (`order_refund.amount_total`).
  - Una devolución reembolsada en efectivo deja el saldo igual (abono + cargo).

Ambas son `SECURITY DEFINER` con `user_belongs_to_company` (mismo patrón que `get_sales_kpis`)
y solo se otorgan a `authenticated`. La agregación ocurre en la base: el navegador no descarga
todas las órdenes.

### Interfaz

- `/admin/reports/receivables` — tarjetas (total, al corriente, vencido, +90 días), barra de
  distribución, tabla por contacto con búsqueda y filtro «Solo con saldo vencido», exportación CSV.
  `?kind=purchase` muestra proveedores.
- `/admin/reports/receivables/[partnerId]` — estado de cuenta con periodo, órdenes abiertas con días
  de atraso, movimientos con saldo acumulado, impresión (iframe sin layout) y CSV.
- Accesos: sidebar «Cuentas por cobrar» (Ventas/Compras), enlace «Ver por cliente» en el reporte de
  ventas y opciones «Estado de cuenta» en el menú del contacto.
- Lógica pura (`app/utils/receivables.ts`): cubetas, días de atraso, saldo acumulado y filtros,
  probada en `tests/utils/receivables.test.ts`.

### Pendiente (fase 2)

- ~~Indicador «Vencido» en `Partner/MetricsPanel`~~ — hecho en TRY-44 (§11), como componente aparte.
- Recordatorios de cobranza (requiere TRY-35, avisos por correo).

---

## 11. Saldo vencido y límite de crédito (TRY-44, fase 1)

Sin migración: reutiliza `get_partner_statement` (§10).

- `useReceivables().getPartnerCreditSummary(companyId, partnerId)` llama el RPC con `from` = hoy
  (para no traer el historial) y solo suma `open_orders[].balance` y `days_overdue` que ya
  calculó la base, en moneda de la empresa (`summarizeOpenOrders`). No recalcula pagos.
- Lógica pura en `app/utils/receivables.ts`: `summarizeOpenOrders`, `toCompanyCurrency` y
  `evaluateCreditStatus({ openBalance, overdue, orderTotal, creditLimit })`, probadas en
  `tests/utils/receivables.test.ts`. `credit_limit = 0` significa sin límite.
- `components/Partner/CreditStatus.vue` muestra el badge «Vencido» (monto, órdenes y días máximos
  de atraso, enlaza al estado de cuenta) y el aviso ámbar cuando
  `saldo abierto + esta orden > credit_limit`. Se usa en:
  - la ficha del contacto (`/admin/partners/[id]`), sin orden: avisa si el saldo ya rebasa el límite;
  - `Order/Form.vue` bajo los totales, solo en ventas con cliente y no canceladas. Un borrador
    suma su total convertido con su tipo de cambio; una orden confirmada ya está en el saldo
    abierto y no se suma otra vez.
- **Solo avisa, nunca bloquea** guardar ni confirmar. Si el RPC falla o falta la migración, el
  componente no muestra nada.

### Pendiente (fase 2)

- ~~Bloqueo opcional por empresa al confirmar~~ — hecho en TRY-45 (§13), en `post_order`.
- ~~Badge en el listado de contactos y en el selector del POS~~ — hecho en TRY-45 (§13).

## 12. Archivar órdenes (TRY-87)

Migración `20261202120000_archive_orders`. Archivar es un «eliminar sin eliminar»: la orden deja de
verse en listados, tablero y reportes, pero sigue en la base y se puede restaurar.

### Modelo

- `order.active` (`true` por defecto), `archived_at` y `archived_by`. Solo cambian con los RPC
  `archive_order(p_order_id)` y `unarchive_order(p_order_id)`; el trigger
  `trigger_order_02_protect_archive_fields` ignora cualquier escritura directa (como
  `protect_order_system_fields` con entrega y pago).
- Solo **owner/admin** (`is_company_admin`): archivar cambia los reportes de toda la empresa.
- Reglas (`order_archive_blocker`, espejo en `app/utils/orderArchive.ts`): se archivan borradores,
  canceladas y confirmadas con `delivery_status` en `delivered`/`no_delivery` y pagadas o
  condonadas (o con saldo ≤ 0.005), sin pickings `borrador`/`publicado`. Así una orden archivada
  nunca deja saldo por cobrar ni stock reservado.
- **Solo lectura:** una orden archivada rechaza cualquier UPDATE directo (formulario, `post_order`,
  `cancel_order`, cotización compartida) y los cambios en `order_line`, `order_payment` (incluida la
  anulación), `order_refund` y pickings nuevos (`guard_archived_order_children`). Se permiten los
  recálculos derivados (`flowbit.order_sync`) y las acciones en cascada (`pg_trigger_depth() > 1`).
- Los `stock_move` no se tocan: las existencias reflejan lo que pasó físicamente.

### Qué excluye las archivadas

| Objeto | Cómo |
|---|---|
| `v_orders` | Conserva todas (la vista de archivadas y el detalle la leen) y agrega `archived_by_name`. `getOrdersByCompany` filtra `active`; `{ archived: true }` trae solo las archivadas. `getOrdersByPartner` y `getOrdersByProject` solo activas |
| `v_order_lines` | Nueva columna `order_active`; el listado de líneas solo muestra activas |
| `v_revenue_ledger` | `AND o.active` en cobros y costo de lo vendido → reporte de ventas y estado de resultados |
| `get_sales_kpis` | Libro filtrado, más cartera, entregas pendientes, devoluciones y órdenes confirmadas |
| `get_dashboard_snapshot` | Borradores, confirmadas por día, monedas y actividad reciente |
| `get_aging_report`, `get_partner_statement` | `AND o.active` (una pagada archivada tiene saldo 0; una condonada deja de sumar lo no cobrado) |
| POS | La búsqueda de tickets para devolución omite archivadas. El detalle de una sesión de caja sigue mostrando todos sus tickets, porque el arqueo es dinero físico |

No cambian: el historial del lead en el CRM (`won_amount`, `collected_amount`), los pedidos que el
cliente ve en su cuenta de la tienda y el contador de «Primeros pasos» del tablero.

### UI

- Listado `/admin/orders`: botón por fila y acción en bloque «Archivar» (owner/admin). Las que no
  cumplen las reglas se omiten con aviso. Enlace a «Archivadas».
- `/admin/orders/archived`: listado con fecha y quién archivó, ver y restaurar (por fila o en bloque).
- Detalle: opciones «Archivar» / «Restaurar» en el menú, badge «Archivada» y banner. El panel de
  entregas y cobros pasa a solo lectura (`readonly`) y se oculta el panel de cotización.

---

## 13. Bloqueo opcional por límite de crédito y badge «Vencido» en listas (TRY-45, fase 3)

Migración `20261206120000_credit_limit_block`. La fase 1 (§11) solo avisaba; ahora cada empresa
puede convertir el límite de crédito en una regla.

### Ajuste por empresa: `sales_settings`

- Tabla nueva (ninguna existente encajaba: `inventory_settings`, `hr_settings`, etc. son de otros
  dominios). Una fila por empresa (`UNIQUE (company_id)`), estructura estándar (auditoría,
  `active`, trigger `updated_at`). **Sin fila = valores por defecto.**
- `block_over_credit_limit BOOLEAN NOT NULL DEFAULT false` — apagado por defecto.
- RLS: la lee cualquier miembro (`user_belongs_to_company`); solo **owner/admin** la crean o
  cambian (`is_company_admin`). Sin DELETE: para volver al comportamiento original se apaga.
- UI: tarjeta «Ventas: bloquear órdenes que excedan el límite de crédito» en `/admin/settings`
  (`components/Sales/CreditLimitSetting.vue`, visible para owner/admin). Composable
  `useSalesSettings`; usa `Tables<'sales_settings'>` de los tipos generados.

### Dónde se aplica: `post_order`

- `post_order(p_order_id, p_override_credit_limit DEFAULT false)`. Se eliminó la firma anterior
  `post_order(UUID)` para no dejar dos sobrecargas ambiguas en PostgREST; llamarla solo con
  `p_order_id` funciona igual que antes.
- Solo en **ventas**, tras las validaciones de siempre y antes de pasar a `posted`, llama a la
  función interna `_enforce_order_credit_limit` (sin `EXECUTE` para `authenticated` ni `anon`):
  1. Sin el ajuste activo, sin cliente o con `credit_limit <= 0` → no hace nada.
  2. Bloquea la fila del cliente (`FOR UPDATE`) para que dos confirmaciones simultáneas no
     rebasen el límite entre ambas.
  3. Saldo abierto = mismas reglas que `get_aging_report`: ventas confirmadas, activas, no pagadas
     ni condonadas, `amount_total − amount_refunded − amount_paid > 0.005`, en moneda de la
     empresa con el `exchange_rate` de cada orden.
  4. Esta orden = `max(amount_total − amount_refunded − amount_paid, 0)` convertida igual: un
     anticipo ya registrado reduce lo que queda por cobrar.
  5. Si `saldo + esta orden − límite > 0.005`, lanza
     «El cliente excede su límite de crédito (límite …, saldo abierto …, esta orden …, excedente …).»
     con `HINT = 'credit_limit_exceeded'`.
- **Autorización (override):** owner/admin reintentan con `p_override_credit_limit = true`. La base
  vuelve a validar el rol con `is_company_admin`; si un miembro envía el flag recibe «Solo el owner
  o un admin pueden confirmar una venta que excede el límite de crédito del cliente.» Se eligió un
  override explícito en lugar de eximir a owner/admin siempre: en empresas pequeñas casi todos son
  owner y el bloqueo no serviría; así cada excepción es una decisión consciente.
- Espejo puro: `wouldExceedCreditLimit` en `app/utils/receivables.ts` (probado en
  `tests/utils/receivables.test.ts`); `isCreditLimitError` reconoce el HINT.

### Qué no se bloquea

| Flujo | Por qué |
|---|---|
| Compras | No generan cuentas por cobrar |
| POS (`register_pos_sale`) | El ticket nace pagado y no pasa por `post_order` |
| Tienda en línea | El checkout es del cliente final y no usa `post_order` |
| Cotización aceptada (`respond_public_quote`) | La decide el cliente en una página pública: no se le muestra información de crédito. El vendedor ya decidió al compartirla |
| Ajuste apagado | `post_order` se comporta igual que antes |

### Interfaz

- Detalle de la orden: el error de la base se muestra tal cual en el aviso rojo. Si es el bloqueo
  de crédito y quien confirma es owner/admin, aparece «Confirmar de todos modos», que reintenta
  con el override (`useOrder().postOrderById(id, { overrideCreditLimit: true })` devuelve
  `creditLimitExceeded`).
- `Partner/CreditStatus.vue`: con el bloqueo activo, el aviso ámbar de una venta en borrador
  avisa que no se podrá confirmar sin autorización.
- **Badge «Vencido» en listas:** `useReceivables().getOverduePartnerIds(companyId)` hace **una**
  llamada a `get_aging_report` (la base agrega y solo devuelve contactos con saldo) y
  `overduePartnerIds` se queda con los que tienen saldo en cubetas de atraso. Se usa en:
  - `/admin/partners`: columna «Cobranza» con el badge, que abre el estado de cuenta. Se carga en
    paralelo y no retrasa el listado; también entra en la búsqueda y en la exportación CSV.
  - Terminal POS: badge en el selector de clientes (F3) y junto al cliente del ticket. Solo
    informa; no frena la venta.
  - Si el RPC falla, simplemente no se muestra el badge.


---

## 14. Términos y condiciones predeterminados (TRY-129)

`order.terms` existe desde la primera migración de órdenes y se muestra en la orden impresa y en
la cotización en línea (`/q/[token]`). Antes había que escribirlo en cada orden; ahora la empresa
guarda un texto para ventas y otro para compras.

### Modelo

- `sales_settings.default_sale_terms` y `sales_settings.default_purchase_terms` (`TEXT`, opcionales,
  máximo 20 000 caracteres por `CHECK`). Migración `20261219120000_add_default_terms_to_sales_settings`.
- Sin políticas nuevas: `sales_settings` la lee todo el equipo y solo owner/admin la escriben (§13).

### Comportamiento

- **Configuración** (`/admin/settings`, owner/admin): tarjeta «Órdenes: términos y condiciones
  predeterminados» (`Sales/DefaultTermsSetting.vue`, `useSalesSettings().setDefaultTerms`).
- **Nueva orden** (`/admin/orders/create`): al cargar, el campo «Términos y condiciones» se llena
  con el texto del tipo de orden. Si el usuario cambia de venta a compra, el texto cambia mientras
  siga siendo el precargado. Lo que el usuario escribe nunca se reemplaza (`prefillTerms` en
  `app/utils/orderTerms.ts`, probado en `tests/utils/orderTerms.test.ts`).
- **Duplicar orden** (`?from=`): conserva los términos de la orden original; no se precarga.
- **Sin cambios:** órdenes existentes, POS, tienda en línea, órdenes de compra sugeridas desde
  «Por reabastecer» y cotizaciones ya compartidas. La precarga ocurre solo en el formulario del panel.
