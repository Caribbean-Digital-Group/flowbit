# Listas de precios por cliente y por volumen

Precios especiales por cliente y descuentos por cantidad en las órdenes de venta del panel.
Tarea: TRY-41 (fase 1).

## Rutas

| Ruta | Vista | Descripción |
|---|---|---|
| `/admin/pricelists` | Lista | Listas de la empresa con vigencia, clientes asignados y si es la predeterminada. «Mostrar archivadas» para restaurar |
| `/admin/pricelists/create` | Alta | Encabezado: nombre, código, moneda, vigencia y «predeterminada» |
| `/admin/pricelists/[id]` | Detalle | Encabezado editable y editor de precios por producto (escalones) |
| `/admin/partners/[id]` | Contacto | Tarjeta «Lista de precios» para asignar la lista del cliente en la empresa en uso |

En el sidebar viven en **Ventas / Compras › Listas de precios**.

## Modelo de datos

Las tablas de listas existen desde `20260126220118_create_product_table.sql`; la fase 1
(`20261214120000_customer_pricelists.sql`) las completa y agrega la asignación.

| Tabla | Uso |
|---|---|
| `product_pricelist` | Encabezado por empresa: `name`, `code` (único por empresa), `currency`, `start_date`/`end_date`, `is_active` (archivo lógico), `is_default` (una por empresa, la garantiza el trigger `ensure_single_default_pricelist`) |
| `product_pricelist_item` | Escalón: `product_id`, `min_quantity`, `price`, `discount_percent`, vigencia propia. Único por (lista, producto, cantidad mínima) |
| `partner_pricelist` | Lista de un contacto en una empresa. Única por (`company_id`, `partner_id`); `active = false` equivale a «sin lista» |

Reglas en la base:

- Un escalón solo puede apuntar a un producto de la empresa de su lista; precio ≥ 0,
  cantidad mínima > 0 y descuento entre 0 y 100 (`product_pricelist_item_before_write`).
- La asignación exige que la lista sea de la empresa y que el contacto sea contacto de la empresa
  (`partner_pricelist_before_write`). Ni listas ni asignaciones cambian de empresa.
- **Permisos:** todo el equipo lee; solo owner/admin (`is_company_admin`) crean, editan, archivan
  y asignan. Los escalones son detalle sin estado propio (como una línea de orden): quitarlos los borra.

## Resolución del precio

Pura y probada en `app/utils/pricelist.ts` (`tests/utils/pricelist.test.ts`):

1. Lista asignada al cliente, si está activa y vigente en la fecha de la orden.
2. Si no tiene, o si su lista no tiene el producto, la lista predeterminada de la empresa.
3. Si ninguna tiene un escalón aplicable, el precio de venta del producto (`sale_price`).

Dentro de una lista gana el escalón vigente con la mayor `min_quantity` que no supere la cantidad.

`usePricelist().getPricingContext()` lee la lista del cliente, la predeterminada y los escalones
del producto (RLS normal) y `suggestLinePrice()` decide.

## En la orden de venta

`OrderLine/Form.vue` recibe `partner-id` y `price-date` (fecha de la orden) desde `Order/Form.vue`:

- Al elegir un producto del catálogo se carga el contexto y se aplica el precio y el descuento sugeridos.
- Al cambiar la cantidad se vuelve a resolver el escalón, sin nuevas consultas.
- Si el usuario cambió el precio o el descuento a mano, ya no se sobrescribe; la línea muestra de qué lista
  vendría el precio y que no se aplicó.
- Las líneas guardadas no cambian: la lista solo sugiere al capturar.
- Órdenes de compra: no aplica.

## Fuera de alcance (fase 2, TRY-119)

- Punto de venta (`register_pos_sale`) y tienda en línea (`place_storefront_order`, `storefront_display_price`)
  siguen con el precio del producto. Aplicar la lista ahí requiere resolverla en SQL dentro de esos RPC.
- La exportación incluye `product_pricelist` y `partner_pricelist`; los escalones (`product_pricelist_item`,
  sin `company_id`) entran con la fase 2 de la exportación (TRY-115).
