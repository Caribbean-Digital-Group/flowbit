# Inventario — trazabilidad, valoración y reabastecimiento

El inventario dejó de ser «un número en el producto» para convertirse en un
**libro de movimientos auditable**. Cada unidad que entra o sale deja un asiento
con su origen, su costo y el saldo resultante.

---

## El problema que resuelve

Antes de la migración `20260911120000_create_inventory_traceability_module`:

| Situación | Consecuencia |
|---|---|
| `product.stock_quantity` era editable desde el formulario | Cualquiera reescribía el stock sin dejar rastro |
| No existía registro de movimientos | Imposible responder «¿de dónde salieron estas unidades?» |
| El costo no se capturaba al mover | La valoración histórica no se podía reconstruir |
| El origen era texto libre en las notas | No se distinguía una venta del panel de una del POS |
| No había reportes de existencias ni valoración | El valor del inventario se calculaba a mano |

## Arquitectura

```
Confirmación de picking ─┐
Ajuste registrado ───────┼─► record_stock_move() ─► stock_move (append-only)
Alta con existencias ────┘          │
                                    ├─► product.stock_quantity  (saldo)
                                    ├─► product.avg_cost        (promedio ponderado)
                                    └─► trigger ─► tarea de reabastecimiento en la agenda
```

`record_stock_move` es **la única vía** por la que el stock puede cambiar. Un
trigger sobre `product` rechaza cualquier `UPDATE` directo de `stock_quantity`:

```
ERROR: El stock no se modifica directamente. Usa un ajuste de inventario
       (create_stock_adjustment) o confirma un movimiento.
```

## Tipos y origen de los movimientos

`picking.origin` y `stock_move.origin` comparten el enum `stock_move_origin`:

| Origen | Cuándo se registra |
|---|---|
| `initial` | Saldo de apertura al implantar el libro o al dar de alta un producto con existencias |
| `purchase` | Picking de entrada ligado a una orden de compra |
| `sale` | Picking de salida de una orden de venta del panel |
| `pos` | Venta cobrada en el punto de venta (`order.origin = 'pos'`) |
| `storefront` | Pedido de la tienda en línea (`order.origin = 'storefront'`) |
| `return_in` / `return_out` | Devolución de cliente / a proveedor (`picking.is_return`) |
| `adjustment` | Ajuste manual con motivo obligatorio |
| `manual` | Movimiento de almacén sin documento asociado |

El origen se sella en el picking al crearlo (`derive_stock_origin`) y se copia a
cada asiento. Los pickings anteriores a la migración se tipifican en el backfill.

## Valoración

Costo **promedio ponderado**, recalculado en cada entrada:

```
nuevo_promedio = (saldo × promedio_actual + entrada × costo_entrada)
                 ÷ (saldo + entrada)
```

Las **recepciones de compra** entran al precio neto de la línea de la orden de
compra (`subtotal / cantidad`, convertido con `exchange_rate` si la OC está en
otra moneda); el resto de entradas usa el costo de reposición. Las salidas se
valoran al promedio vigente. El asiento guarda `unit_cost`,
`total_cost` y `avg_cost_after`, de modo que la valoración de cualquier fecha es
reconstruible. `v_product_stock.stock_value = stock_quantity × unit_cost`.

> Los productos con existencias pero sin costo capturado valen $0 y subvalúan el
> total. El panel los cuenta aparte (`uncosted_count`) y lo advierte.

## Reabastecimiento automático

Cuando el stock cruza el mínimo, un trigger crea una tarea en el proyecto
interno **«Reabastecimiento de inventario»**:

- **Idempotente**: la tarea lleva el código `RESTOCK-<producto>`; si ya hay una
  abierta se actualiza en lugar de duplicarse.
- **Prioridad según gravedad**: `urgent` si el stock es negativo, `high` si está
  agotado, `medium` si está bajo el mínimo.
- **Se cierra sola** cuando el producto vuelve a nivel correcto.
- **Nunca bloquea una venta**: si la tarea falla (por ejemplo, una empresa sin
  miembros de equipo a quien asignarla), se registra una advertencia y el
  movimiento de inventario continúa.

Para que aparezcan en la agenda, la tarea necesita responsable:
`inventory_settings.restock_responsible_partner_id`. Si no está definido, se usa
el propietario del equipo.

## Por reabastecer (órdenes de compra sugeridas)

La tarea de la agenda avisa; `/admin/inventory/restock` resuelve. Lista los
productos bajo su mínimo, calcula cuánto pedir y crea las órdenes de compra en
borrador, una por proveedor habitual.

| Regla | Detalle |
|---|---|
| Candidatos | `is_stockable = true`, `stock_min > 0` y estado distinto de `inactive`/`discontinued` |
| Disponible | `stock_quantity − Σ reserved` de `v_stock_availability` (todas las bodegas) |
| Entra a la lista | Disponible `<` mínimo |
| Cantidad sugerida | `stock_max − disponible`; sin máximo válido (`≤ mínimo`), `2 × stock_min − disponible` |
| Urgencia | Negativo → agotado → bajo mínimo |
| Proveedor sugerido | El preferido de `product_supplier`; sin preferido, el de menor costo (a igual costo, el que entrega antes). Sin filas en `product_supplier`, `product.default_supplier_id` como antes |
| Agrupación | Por el proveedor elegido en cada línea (se cambia con el selector); los productos sin proveedor se muestran aparte y no generan orden |
| Orden creada | `create_order(..., 'purchase', proveedor)` + `add_order_line` por producto, precio = costo del proveedor (o `cost_price` si no tiene) y cantidad = `max(sugerida, cantidad mínima del proveedor)`; queda en **borrador** |

La lógica es pura y está
probada en `app/utils/restock.ts` / `tests/utils/restock.test.ts`. El dashboard
muestra un aviso con el número de productos por reabastecer.

Limitaciones conocidas (seguimiento en Linear):

- El cálculo es por empresa, no por almacén: una sucursal puede estar vacía
  mientras otra tiene de sobra. En ese caso conviene un traspaso, no una compra.
- La campana de notificaciones aún no incluye este aviso.

## Proveedores por producto

Un producto puede comprarse a varios proveedores (TRY-118). La sección
«Proveedores» del detalle del producto (`/admin/products/[id]`) los administra y
«Por reabastecer» los usa para sugerir a quién comprar.

| Campo (`product_supplier`) | Uso |
|---|---|
| `partner_id` | Contacto proveedor; uno por producto entre los activos (índice único parcial) |
| `unit_cost`, `currency` | Costo con ese proveedor; vacío = usa `product.cost_price` |
| `supplier_sku` | Código del producto en el catálogo del proveedor |
| `lead_time_days` | Días de entrega; se muestra al elegir proveedor |
| `min_quantity` | Cantidad mínima de compra; la orden sugerida no pide menos |
| `is_preferred` | Uno solo por producto. Marcar otro desmarca al anterior (trigger) |

Reglas de la base:

- El trigger `product_supplier_before_write` valida que el producto sea de la
  misma empresa, impide mover la fila a otro producto y mantiene un solo preferido.
  Archivar (`active = false`) quita la marca de preferido.
- El trigger `product_supplier_sync_product` copia el preferido a
  `product.default_supplier_id`, `supplier_sku` y `lead_time`, así las pantallas
  que ya leían esos campos siguen igual. Si se quita el preferido sin reemplazo,
  `default_supplier_id` queda vacío.
- La migración `20261215120000_create_product_supplier.sql` convierte el proveedor
  habitual de cada producto en su proveedor preferido, con el costo del producto.
- RLS: el equipo de la empresa lee y escribe, igual que en `product`. No hay
  `DELETE`: se archiva.

Pendiente (fase 2, en Linear): actualizar el último costo del proveedor al
confirmar una orden de compra y aceptar proveedores en la importación CSV.

## API de base de datos

| Función | Uso |
|---|---|
| `record_stock_move(...)` | Interna: escribe el asiento y actualiza saldo y promedio |
| `create_stock_adjustment(product, cantidad, motivo, almacén?)` | Ajuste manual; el motivo es obligatorio |
| `get_inventory_summary(company)` | Totales, valoración, desglose por categoría y almacén, alertas |
| `get_product_stock_card(product, limite)` | Kardex con saldo corrido |
| `generate_restock_tasks(company)` | Sincroniza la agenda con el estado del catálogo |
| `get_warehouse_stock(warehouse)` | Existencias y valoración de un almacén |
| `derive_stock_origin(order, tipo, es_devolución)` | Deduce el origen de un movimiento |

| Vista | Contenido |
|---|---|
| `v_product_stock` | Existencias, mínimos, costo, valoración y semáforo por producto |
| `v_stock_moves` | Libro con producto, almacén y documento resueltos |
| `v_pickings` | Ahora incluye `origin` y `move_value` |

## Interfaz

| Ruta | Contenido |
|---|---|
| `/admin/inventory` | Tablero: valor del inventario, alertas, valoración por categoría y almacén, reporte filtrable, exportación CSV, ajuste, sincronización de la agenda y **ajustes del módulo** |
| `/admin/inventory/restock` | **Por reabastecer**: productos bajo mínimo con cantidad sugerida y creación de órdenes de compra en borrador por proveedor |
| `/admin/inventory/[id]` | Trazabilidad del producto: kardex con origen, documento, lote/serie, costo y saldo |
| `/admin/pickings` | Listado con columna de origen y **valor del movimiento** |
| `/admin/products/[id]` | Stock de solo lectura y **historial tomado del libro** (incluye ajustes y costos) |
| `/admin/warehouses/[id]` | **Existencias y valoración de ese almacén**, calculadas desde el libro |

### Ajustes del módulo

`Inventario → Ajustes` (`Inventory/SettingsModal.vue`) escribe en
`inventory_settings`:

| Ajuste | Efecto |
|---|---|
| Crear tareas automáticamente | Activa o apaga el trigger de reabastecimiento |
| Responsable de surtir | Partner al que se asignan las tareas; sin él se usa el propietario del equipo |
| Días para surtir | Plazo que se pone como `due_date` de la tarea |

### Existencias por almacén

`product.stock_quantity` es el saldo **de toda la empresa**. El reparto entre
almacenes solo lo conoce `stock_move`, y lo resuelve
`get_warehouse_stock(warehouse_id)` (migración
`20260911160000_add_warehouse_stock_report`). Cada almacén valora sus unidades
al costo de **sus propias entradas**, no al promedio global: si Central recibió
a $20 y Norte a $25, cada uno se valora con su costo.

### Tipos en el cliente

Desde TRY-104, `useInventory` usa el cliente de Supabase sin cast y los tipos
generados (`Tables<'stock_move'>`, `Tables<'inventory_settings'>`,
`Enums<'stock_move_origin'>`). Si una migración cambia el libro, `npm run db:types`
hace que TypeScript marque los usos. `types/inventory.types.ts` solo guarda alias y
la forma JSON que devuelven los RPC.

Las vistas `v_product_stock` y `v_stock_moves` se generan con todas sus columnas
anulables. `app/utils/inventoryRows.ts` las normaliza al leer: importes y
cantidades en 0 cuando llegan nulos y semáforo validado; si llega un estado
desconocido se recalcula con la misma regla de la vista (probado en
`tests/utils/inventoryRows.test.ts`).

El conteo físico sigue el mismo criterio desde TRY-105: `useStockCount` usa
`Tables<'stock_count'>` y `Tables<'stock_count_line'>` sin cast.
`app/utils/stockCountRows.ts` valida `stock_count.status` (un estado desconocido
se muestra como cancelado, de solo lectura) y el JSON de `apply_stock_count`
(probado en `tests/utils/stockCountRows.test.ts`).

## Archivos

| Capa | Archivos |
|---|---|
| Migraciones | `20260911120000_create_inventory_traceability_module.sql`, `20260911160000_add_warehouse_stock_report.sql` |
| Tipos | `types/inventory.types.ts` (alias sobre los tipos generados; ver «Tipos en el cliente») |
| Composables | `app/composables/useInventory.ts`, `app/composables/useRestock.ts` |
| Utilidades | `app/utils/restock.ts` (cálculo puro, probado en `tests/utils/restock.test.ts`) |
| Páginas | `app/pages/admin/inventory/index.vue`, `app/pages/admin/inventory/[id].vue`, `app/pages/admin/inventory/restock.vue`, `app/pages/admin/inventory/counts/` |
| Componentes | `app/components/Inventory/SettingsModal.vue` |

## Verificación

La migración se aplicó y probó contra un PostgreSQL 16 real, sobre la cadena
completa de migraciones del proyecto. Casos cubiertos: asiento de apertura,
bloqueo de edición directa, promedio ponderado, ajuste con y sin motivo,
cuadre libro/saldo, inmutabilidad del libro, creación y cierre idempotente de
tareas, deducción de origen (panel/POS), rechazo de salida sin existencias,
kardex y resumen.

## Existencias por almacén, reservas y traspasos

Migración `20261103140000_warehouse_stock_and_reservations` (ver
`docs/sales-flow-analysis.md` §8).

| Pieza | Qué hace |
|---|---|
| `stock_quant` | Existencia por producto y almacén; la mantiene un trigger sobre `stock_move`. `product.stock_quantity` sigue siendo el total. |
| Validación | Una salida no puede dejar en negativo el almacén (`inventory_settings.enforce_warehouse_stock`). |
| Reservado | Líneas de pickings de salida en borrador o publicados. Nace con «Preparar entrega» (o al comprar en la tienda). |
| `v_stock_availability` | Existencia, reservado y disponible por almacén. |
| `transfer_stock` | Traspaso (origen `transfer`): salida + entrada al costo promedio. |
| Lotes y series | Las salidas toman lotes/series reales FIFO del almacén (`build_picking_lines`). |
| Ajuste por almacén | `create_stock_adjustment(..., p_warehouse_id)` compara contra lo contado en ese almacén. |

Las devoluciones de venta reingresan al costo con el que salió la mercancía y
las recepciones de compra al precio neto de la orden de compra.

## Conteo físico

Migración `20261207120000_create_stock_count` (TRY-42). Sustituye el «cuenta en
papel y ajusta producto por producto» por una sesión de conteo por almacén.

### Regla de cálculo

Al iniciar, la base **congela** por cada producto inventariable activo del
almacén (opcionalmente de una categoría) su existencia en ese almacén
(`stock_quant`) y su costo promedio (`avg_cost`, o `cost_price` si no hay).

```
diferencia = contado − esperado (congelado al iniciar)
ajuste     = diferencia
             salvo faltante mayor que la existencia actual → ajuste hasta 0
```

El ajuste se suma a la existencia **de hoy**, así que las ventas y entradas
hechas mientras se contaba se respetan. Ejemplo: esperado 100, contado 97 y se
vendieron 5 durante el conteo (hoy hay 95) → ajuste −3 → el almacén queda en 92.
Si comparáramos contra la existencia actual (como hace `create_stock_adjustment`)
el ajuste sería +2 y la venta desaparecería del inventario.

### Modelo

| Tabla | Contenido |
|---|---|
| `stock_count` | Sesión: folio `CNT-00001` por empresa, almacén, categoría opcional, estado (`in_progress` → `applied` / `cancelled`), notas, quién y cuándo aplicó |
| `stock_count_line` | Producto, `expected_quantity` y `unit_cost` congelados, `counted_quantity` (NULL = sin contar), quién contó, `adjusted_quantity` y `stock_move_id` al aplicar |

Un almacén admite **un conteo en curso** (índice único parcial): dos conteos
simultáneos ajustarían dos veces la misma diferencia.

### API

| RPC | Quién | Qué hace |
|---|---|---|
| `start_stock_count(almacén, categoría?, notas?)` | Miembro | Crea la sesión y congela las líneas. Devuelve el id |
| `set_stock_count_line(línea, cantidad \| NULL)` | Miembro | Captura o borra lo contado mientras el conteo esté abierto |
| `apply_stock_count(conteo, sin_contar_como_cero?)` | Owner/admin | Escribe un asiento `adjustment` por diferencia con `record_stock_move`, referencia = folio, costo congelado en las entradas. Devuelve un resumen |
| `cancel_stock_count(conteo)` | Owner/admin | Cancela sin tocar el inventario |

Las tablas tienen RLS de lectura para el equipo y **no** admiten escritura
directa: todo cambio pasa por estos RPC.

### Interfaz

| Ruta | Contenido |
|---|---|
| `/admin/inventory/counts` | Listado de conteos y formulario para iniciar uno |
| `/admin/inventory/counts/[id]` | Captura (buscador que acepta lector de códigos, «✓ Igual»), filtros «Sin contar» / «Con diferencia», resumen en unidades y pesos, hoja de conteo y reporte de diferencias imprimibles, aplicar o cancelar |

El cálculo que se muestra antes de aplicar está en `app/utils/stockCount.ts`
(probado en `tests/utils/stockCount.test.ts`) y replica la regla de la base.

### Documentos imprimibles (TRY-117)

Desde el detalle del conteo, cualquier miembro puede sacar:

| Documento | Contenido |
|---|---|
| Hoja de conteo | Productos ordenados por nombre, con SKU y código de barras, columnas en blanco para lo contado y observaciones, y firmas «Contó» / «Revisó». **A ciegas por defecto**: no muestra la existencia esperada para no influir en quien cuenta. La casilla «Incluir existencia esperada» la agrega |
| Reporte de diferencias | Solo sobrantes y faltantes, ordenados por valor, con unidades, valor al costo congelado, efecto neto y firmas. Si el conteo ya se aplicó, agrega el ajuste registrado (que puede diferir por el recorte a cero) |
| Diferencias (CSV) | Las mismas filas del reporte, con el serializador seguro de `app/utils/csv.ts` |

El armado es puro en `app/utils/stockCountSheet.ts` (probado en
`tests/utils/stockCountSheet.test.ts`). Todo texto de usuario pasa por
`escapeHtml`, porque el documento se abre en una URL `blob:` del mismo origen.

### Verificación

Probado contra PostgreSQL 16 con la cadena completa de migraciones: congelado al
iniciar, bloqueo de un segundo conteo en el mismo almacén, rechazo de escritura
directa y de cantidades negativas, venta durante el conteo (100 → 97 contado,
5 vendidos → 92), faltante recortado a cero, sobrante al costo congelado,
miembro sin permiso para aplicar, doble aplicación rechazada y cancelación.

### Pendiente

- Aprobación con el motor de Aprobaciones cuando el valor de la diferencia
  supere un monto (opcional, ver TRY-49).

## Etiquetas de productos

Hoja imprimible con código de barras, nombre y precio de venta para el anaquel
y el escáner del POS (TRY-131). No requiere migración ni dependencias: todo se
genera en el navegador.

### Regla del código

- Se imprime `product.barcode`; si está vacío, `product.sku`. Sin ninguno de
  los dos, el producto se omite y el modal lo avisa.
- 13 dígitos con dígito verificador válido → **EAN-13**. Cualquier otro valor
  → **Code 128** (ASCII imprimible, con el juego C para series de dígitos). El
  escáner devuelve exactamente el valor guardado, así que el POS lo encuentra
  con `getProductByBarcode` sin conversión.
- Valores con acentos, ñ o saltos de línea no se pueden codificar: se omiten
  con el motivo «invalid_code».

### Formatos

| Id | Hoja | Etiqueta |
|---|---|---|
| `letter-3x10` | Carta, 30 por hoja (tipo 5160) | 66.7 × 25.4 mm |
| `a4-3x8` | A4, 24 por hoja | 70 × 37 mm |
| `thermal-50x25` | Rollo térmico, una por página | 50 × 25 mm |

Tope de 1000 etiquetas por impresión (`MAX_LABELS_PER_PRINT`). El último
formato usado se recuerda por navegador (`localStorage`, clave
`flowbit:label-format`); si el almacenamiento no está disponible se usa el
predeterminado.

### Archivos

| Archivo | Rol |
|---|---|
| `app/utils/barcode.ts` | EAN-13 y Code 128 puros; `barcodeSvg` dibuja el SVG |
| `app/utils/productLabels.ts` | Formatos, `planLabels` (copias, omitidos, tope) y `buildLabelSheetHtml` (texto escapado con `escapeHtml`) |
| `app/components/Product/LabelsModal.vue` | Formato, copias por producto, avisos e impresión |
| `app/pages/admin/products/index.vue` | Acción masiva «Imprimir etiquetas» |
| `app/pages/admin/products/[id]/index.vue` | Opción «Imprimir etiquetas» en el menú del detalle |
| `app/pages/admin/pickings/[id]/index.vue` | «Imprimir etiquetas» de lo recibido en una entrada confirmada |
| `e2e/receipt-labels.spec.ts` | La opción en la pantalla de picking, con un Supabase simulado |
| `tests/utils/barcode.test.ts`, `tests/utils/productLabels.test.ts` | Ida y vuelta de Code 128 con un decodificador, EAN-13, escape y paginación |

### Desde una recepción

El detalle de un picking de **entrada confirmado** ofrece «Imprimir etiquetas»
en su menú (TRY-133). Abre el mismo modal con una copia por pieza recibida,
editable. `receivedLabelCopies` calcula las copias:

- Sigue la regla con la que la base confirma el picking: `done_quantity` si la
  línea se escaneó (`scanned_at`) y `quantity` si no.
- Suma las líneas del mismo producto (varios lotes o series) y redondea el
  total hacia arriba.
- Deja fuera los productos de los que no llegó nada.
