# Servicios — contratos con cobro recurrente

Un **servicio** es el contrato de un cliente con la empresa, que se cobra cada periodo (semanal,
mensual, anual…) mientras dura. Cada cobro es una **orden de venta** ligada al servicio, así que
entrega, pagos, cuentas por cobrar, metas de venta y reportes funcionan sin lógica propia.

Tareas: TRY-168 (base de datos), TRY-169 (pantallas), TRY-170 (cargos), TRY-171 (CRM), TRY-172
(avisos y métricas), TRY-173 (documentación). El plan original y sus decisiones están en
`docs/specs/services.md`.

## Rutas

| Ruta | Contenido |
|---|---|
| `/admin/services` | Listado con resumen (ingreso recurrente mensual, cargos por revisar, por vencer) y filtros por estado, tipo, vendedor, «Por vencer» y archivados |
| `/admin/services/create` | Alta. Acepta `?lead=<id>` (lead ganado) y `?partner=<id>` (tarjeta del contacto) |
| `/admin/services/[id]` | Ficha: datos, conceptos, cargos por periodo con su orden, otras órdenes ligadas, historial y acciones |
| `/admin/service-types` | Catálogo de tipos de servicio |
| `/admin/orders/[id]` | Tarjeta «Servicio»: muestra el servicio de la orden o permite ligar una orden normal |
| `/admin/partners/[id]` | Tarjeta «Servicios» del contacto |
| `/admin/crm/leads/[id]`, `/admin/crm/kanban` | «¿Crear el servicio de este cliente?» al ganar un lead |
| `/admin/products/[id]` | Interruptor «Es una tarifa de servicio» |
| `/admin` | Tarjeta «Servicios» del dashboard (solo si la empresa los usa) |

En el sidebar: **Ventas / Compras › Servicios** y **Tipos de servicio**.

## Modelo de datos

Migraciones: `20261231223600_create_service_contracts.sql`,
`20270101000711_service_contract_charge_generation.sql` y
`20270101190548_service_contract_notifications.sql`.

Los nombres llevan el prefijo `service_contract` para no confundirse con
`product_type = 'service'` (un producto de tipo servicio), que es otra cosa.

| Tabla / columna | Uso |
|---|---|
| `product.is_rate` | Marca un producto como **tarifa**. Solo en productos sin inventario |
| `service_type` | Catálogo: nombre, descripción, color, periodicidad y tarifa sugeridas. Escritura solo owner/admin |
| `service_contract` | El servicio: `contract_number` (único por empresa, folio `CT-000001` si se deja vacío), cliente, vendedor, tipo, `lead_id`, vigencia, `billing_period` + `billing_interval`, `next_charge_date`, `payment_term_days`, moneda, textos, `expiry_notice_days` y `status` |
| `service_contract_line` | Conceptos que se cobran cada periodo: producto, cantidad, precio sin impuestos, IVA. Exactamente uno con `is_base_rate`, y su producto debe ser tarifa |
| `service_contract_charge` | Un renglón por periodo cobrado, con su orden. `UNIQUE (service_contract_id, period_start)` hace la generación idempotente |
| `service_contract_event` | Historial de solo lectura: activación, cambio de tarifa, pausa, reanudación, renovación, cancelación y cargos generados |
| `order.service_contract_id` | Servicio de la orden. La orden de un cargo no se desliga; una orden normal se liga y desliga a mano |

`types/service.types.ts` solo estrecha estado y periodicidad sobre los tipos generados; las filas
se normalizan con `toServiceContractRow()` y `toServiceTypeRow()` (`app/utils/serviceContract.ts`).

## Ciclo de vida

```
borrador ──activar──▶ activo ──pausar──▶ pausado
                        │  ◀──reanudar──┘
                        ├──llega end_date──▶ terminado ──renovar──▶ activo
                        └──cancelar (motivo)──▶ cancelado
```

`status` y `next_charge_date` **solo cambian por RPC**; cargos e historial no se escriben desde el cliente.

| RPC (owner/admin) | Qué hace |
|---|---|
| `activate_service_contract` | Valida cliente, tarifa base, fechas y periodicidad; fija `next_charge_date = start_date` |
| `change_service_contract_rate` | Nuevo precio con fecha de vigencia; aplica a los periodos que inician en esa fecha o después |
| `pause_service_contract` / `resume_service_contract` | Detiene y reanuda la generación; los periodos en pausa no se cobran |
| `renew_service_contract` | Extiende `end_date` y deja el contrato activo |
| `cancel_service_contract` | Pide motivo y detiene la generación; no toca las órdenes ya generadas |
| `generate_service_contract_charge` | «Generar ahora»: el cargo pendiente sin esperar al proceso |
| `regenerate_service_contract_charge` | Vuelve a crear la orden de un cargo cancelado, con la tarifa vigente en ese periodo |

Al activar quedan fijos cliente, vigencia, periodicidad y moneda. Los textos, el tipo, los días
para pagar y los días de aviso sí se editan.

## Permisos

- Todo el equipo lee los servicios de la empresa (RLS con `my_company_ids()`).
- Un miembro crea servicios en borrador y edita los borradores que creó. El vendedor es quien
  crea el servicio; solo owner/admin lo reasignan.
- Owner/admin hacen todo lo demás, por los RPC de arriba.

## Generación de cargos

- `pg_cron` llama cada hora (`service-charges`, minuto 17) a `generate_service_charges()`. Es cada
  hora para que el cargo salga en las primeras horas del día de cada empresa; repetirlo no duplica nada.
- «Hoy» se calcula con la zona horaria de la empresa (la de sus ajustes de RR. HH.; si no tiene, la
  de Ciudad de México): `service_contract_today()`.
- Por cada servicio activo con `next_charge_date <= hoy` y dentro de vigencia: crea el renglón de
  `service_contract_charge`, crea la orden de venta **en borrador** (cliente y vendedor del servicio,
  una línea por concepto, fecha = inicio del periodo, vencimiento según `payment_term_days`) y
  avanza `next_charge_date`.
- Los periodos corren desde la fecha de inicio, sin prorrateo. Un contrato que inicia el 31 corta
  el último día de los meses más cortos. El último periodo se cobra completo aunque el contrato
  termine antes.
- Si el proceso no corrió unos días, recupera los periodos atrasados (hasta 12 por servicio en cada corrida).
- Un servicio que falla no detiene a los demás: el error queda en el historial (`charge_failed`) y la ficha lo muestra.
- Si la orden de un cargo se cancela o se borra, el cargo pasa a `cancelled`
  (`service_contract_charge_follow_order`) y la ficha ofrece «Regenerar».
- Cobrado el último periodo, al pasar `end_date` el mismo proceso deja el servicio en `ended`.
- El precio del contrato manda: estas órdenes no aplican listas de precios ni cupones.

El cálculo de periodos es puro y probado en `app/utils/serviceContract.ts`
(`tests/utils/serviceContract.test.ts`), con su espejo en SQL
(`service_contract_period_start`, `service_contract_period_index_from`).

## CRM

- Al pasar un lead a una etapa ganada, desde la ficha o el tablero Kanban, se abre
  «¿Crear el servicio de este cliente?». Solo en empresas que ya usan Servicios (tienen un tipo o
  un contrato); el botón «Crear servicio» de la ficha del lead ganado está siempre.
- El alta llega con cliente, nombre y descripción del lead. El responsable del lead pasa como
  vendedor solo si quien crea es owner/admin.
- Si el lead no tiene contacto, el alta pide elegirlo o crearlo y el lead se queda con ese contacto.
- Un lead puede dar origen a varios servicios; la ficha del lead los lista.
- Un lead que pasa a ganado porque se confirmó su cotización no abre la pregunta.

## Resumen y avisos

El RPC `service_contract_summary(p_company_id, p_today, p_salesperson_partner_id)` es la única
fuente del listado, el dashboard y la campana. Corre con los permisos de quien consulta (sin
`SECURITY DEFINER`).

- **Ingreso recurrente mensual:** conceptos vigentes de los servicios **activos**, sin impuestos,
  llevados a un mes (semanal × 52 ÷ 12, anual ÷ 12, todo entre `billing_interval`). Una cifra por moneda.
- **Cargo por revisar:** cargo cuya orden sigue en borrador.
- **Por vencer:** servicio activo o pausado al que le quedan `expiry_notice_days` o menos.
- **Campana:** owner/admin ven lo de toda la empresa; un miembro, lo de los servicios que vende.

Correos (`docs/notifications.md`): `service_charge_generated` (uno por cargo) y
`service_contract_expiring` (uno por servicio y fecha de fin; lo encola
`enqueue_expiring_service_contract_notifications()` con `pg_cron`, trabajo `service-expiry-notices`).
Las empresas que ya tenían su configuración de avisos los activan en `/admin/notifications`.

## Integración con el resto

- Fusión de contactos: `service_contract.partner_id` se mueve; vendedor y actor del historial se
  conservan (`scripts/ci/check-partner-merge.sql`).
- Auditoría: `service_contract` está en `AUDITED_TABLES`.
- Exportación: las cinco tablas están en `DATA_EXPORT_ENTITIES`.
- Metas de venta: las órdenes generadas llevan al vendedor del servicio; lo cobrado cuenta para su meta.
- CI: `scripts/ci/check-service-contracts.sql`, `check-service-charges.sql` y
  `check-service-notifications.sql` (corren en `npm run db:check`).

## Fuera de alcance

Propuestas que no se implementaron: cargo único de instalación en la primera orden, incremento
anual programado, renovación automática, suspensión por falta de pago, contrato firmado adjunto,
confirmación automática de la orden, prorrateo y día de cobro fijo, canal «Servicios» en el
reporte de ventas por canal, y reporte de ingresos recurrentes con bajas y proyección en el flujo
de efectivo.
