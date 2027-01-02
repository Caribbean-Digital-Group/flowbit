# SPEC — Módulo Servicios (contratos con cobro recurrente)

> Estado: **implementado** (TRY-168 a TRY-173, enero de 2027). Este documento queda como registro del plan y de sus
> decisiones; la referencia vigente del módulo es `docs/services.md`.
> Fecha del plan: 2026-12-31.

## 1. Qué es

Un **servicio** es un contrato entre la empresa y un cliente por el que la empresa cobra de forma
recurrente (semanal, mensual o anual) mientras dure el contrato. Cada cobro se materializa como
una **orden de venta** ligada al servicio, así que entrega, pagos, cuentas por cobrar, metas de
venta y reportes siguen funcionando sin lógica nueva.

Un servicio nace de dos formas:

- a mano, desde `/admin/services/create`;
- al ganar un lead del CRM, que ofrece «Crear servicio» con los datos del lead ya puestos.

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Estado de la orden generada | Nace en **borrador**; una persona la revisa y la confirma |
| Momento del cobro | **Por adelantado**: la orden se genera el primer día de cada periodo |
| Número de contrato | **Folio automático editable** (`CT-000001`), único por empresa |
| Qué se cobra | **Tarifa base obligatoria + cargos extra** recurrentes opcionales |
| Fin del contrato | Termina; **aviso previo** y **renovación manual** con historial |
| Permisos | Todo el equipo ve y crea en borrador; **solo owner/admin** activa, cambia tarifa, pausa, cancela y renueva |
| Periodos | Corren **desde la fecha de inicio** (del 15 al 14); tarifa completa, sin prorrateo |
| Cambio de tarifa | La tarifa se **copia al servicio**; owner/admin la cambia con fecha de vigencia e historial |

## 3. Supuestos que tomo salvo que digas otra cosa

1. **El lead necesita un contacto.** Un servicio exige cliente (`partner`). Si el lead ganado no
   tiene contacto ligado, el asistente pide elegirlo o crearlo antes de continuar.
2. **Un lead puede dar origen a varios servicios** (por ejemplo, internet y soporte).
3. **Fecha de fin obligatoria**, como pediste. Los contratos «hasta nuevo aviso» se manejan con
   una fecha lejana y renovación. Si prefieres permitir contratos sin fecha de fin, es un cambio pequeño.
4. **El último periodo se cobra completo** aunque el contrato termine antes de que acabe
   (consecuencia de no prorratear). El formulario avisa cuando la fecha de fin no cae en un corte de periodo.
5. **El precio del contrato manda.** Las órdenes generadas no aplican listas de precios ni
   cupones: usan el precio pactado en el servicio.
6. **Sin inventario.** Una tarifa es un producto no almacenable; sus órdenes no generan entregas.
7. **Moneda e impuestos:** el servicio tiene una moneda; cada concepto guarda su precio sin
   impuestos y la tasa de IVA, tomada del producto al agregarlo y editable.
8. **El día se calcula en la zona horaria de la empresa** (la de sus ajustes de RR. HH.; si no los tiene, la de Ciudad de México), no en UTC.

## 4. Modelo de datos

Nombres en inglés y con prefijo `service_contract`, para no chocar con `product_type = 'service'`
(«producto de tipo servicio»), que ya existe y es otra cosa.

### `product.is_rate` (columna nueva)

`BOOLEAN NOT NULL DEFAULT false`. Marca un producto como **tarifa**. Solo se permite en productos
no almacenables. El selector de tarifa del servicio muestra solo productos con `is_rate`; el
formulario de producto gana el interruptor «Es una tarifa de servicio».

### `service_type` — catálogo de tipos de servicio

Estructura estándar más: `name`, `description`, `color`, `default_billing_period`,
`default_rate_product_id` (tarifa sugerida al elegir el tipo). Escritura solo owner/admin.

### `service_contract` — el servicio

| Campo | Notas |
|---|---|
| `contract_number` | Folio propuesto por secuencia de la empresa; editable; `UNIQUE (company_id, contract_number)` |
| `name` | Título corto del servicio |
| `partner_id` | Cliente (obligatorio) |
| `salesperson_partner_id` | Vendedor; debe ser del equipo. Al crear, quien lo crea; solo owner/admin lo reasignan |
| `service_type_id` | Tipo de servicio |
| `lead_id` | Lead de origen (opcional) |
| `start_date`, `end_date` | Vigencia del contrato (`DATE`) |
| `billing_period` | `weekly` · `monthly` · `yearly` |
| `billing_interval` | Cada cuántos periodos, 1 por defecto (ver §9: bimestral, trimestral…) |
| `next_charge_date` | Próximo corte; lo mueve solo la base |
| `payment_term_days` | Días para pagar cada orden; fija su fecha de vencimiento |
| `currency` | Moneda del contrato |
| `description`, `terms`, `internal_notes` | Descripción para el cliente, condiciones y notas internas |
| `status` | `draft` · `active` · `paused` · `ended` · `cancelled`; **solo cambia por RPC** |
| `cancel_reason`, `cancelled_at`, `paused_at` | Bitácora del estado |
| estándar | `company_id`, `active`, auditoría |

### `service_contract_line` — conceptos que se cobran cada periodo

`service_contract_id`, `product_id`, `description`, `quantity`, `unit_price` (sin impuestos),
`tax_rate`, `is_base_rate`, `sequence`. Exactamente una línea con `is_base_rate = true` por
servicio, y su producto debe tener `is_rate`.

### `service_contract_charge` — un renglón por periodo cobrado

`service_contract_id`, `period_start`, `period_end`, `order_id`, `amount_untaxed`,
`status` (`generated` · `cancelled`). `UNIQUE (service_contract_id, period_start)` hace la
generación **idempotente**: correr dos veces el proceso nunca duplica un cobro.

### `service_contract_event` — historial

Bitácora de solo lectura: activación, cambio de tarifa (antes → después, vigencia), pausa,
reanudación, renovación (vigencia anterior → nueva), cancelación con motivo. La escriben los RPC.

### `order.service_contract_id` (columna nueva)

FK opcional al servicio. Una orden puede ligarse de dos formas: la genera el cargo recurrente, o
alguien liga a mano una orden normal al servicio (instalación, un extra). La orden de un cargo se
reconoce por su renglón en `service_contract_charge` y no se desliga. No hay un canal
`origin = 'service'`: `order.origin` alimenta el reporte de ventas por canal y el libro de ingresos,
y un canal nuevo se decide aparte (ver §9, propuestas).

## 5. Reglas de negocio

### Ciclo de vida

```
borrador ──activar──▶ activo ──pausar──▶ pausado
                        │  ◀──reanudar──┘
                        ├──llega end_date──▶ terminado ──renovar──▶ activo
                        └──cancelar (motivo)──▶ cancelado
```

- En **borrador** todo es editable y no se genera nada.
- **Activar** valida cliente, tarifa base, fechas y periodicidad; fija `next_charge_date = start_date`.
- **Pausar** detiene la generación; al **reanudar**, los periodos pausados no se cobran.
- **Cancelar** pide motivo y detiene la generación. No toca órdenes ya generadas: se listan para
  que la persona decida cuáles cancelar.
- **Renovar** extiende `end_date`, permite ajustar la tarifa y deja el contrato activo.
- Un servicio activo solo cambia por sus acciones (RPC); los campos descriptivos sí se editan.

### Generación de cargos

- Un proceso programado (`pg_cron`, mismo patrón que el motor de aprobaciones) llama cada hora a
  `generate_service_charges()`. Cada hora y no cada día, para que el cargo salga en las primeras
  horas del día de cada empresa sin importar su zona horaria; repetirlo no duplica nada.
- Para cada servicio activo con `next_charge_date <= hoy` y dentro de vigencia:
  1. crea el renglón de `service_contract_charge` del periodo;
  2. crea la orden de venta en **borrador**: cliente y vendedor del servicio, una línea por
     concepto, `order_date` = inicio del periodo, vencimiento según `payment_term_days`,
     referencia = número de contrato, nota «Servicio CT-000012 · periodo del 15 ene al 14 feb 2027»;
  3. avanza `next_charge_date` al siguiente corte.
- **Fechas de fin de mes:** un contrato que inicia el 31 corta el último día de los meses más cortos.
- **Recuperación:** si el proceso no corrió unos días, genera los periodos atrasados (hasta 12
  por servicio en cada corrida), nunca los pierde.
- **Aislamiento de fallos:** un servicio que falla no detiene a los demás; el error queda
  registrado y visible en la ficha.
- **Generar ahora:** owner/admin pueden disparar el cargo pendiente desde la ficha, sin esperar al proceso.
- **Orden cancelada o borrada:** su cargo pasa a `cancelled` y la ficha ofrece regenerarlo
  (`regenerate_service_contract_charge`), con la tarifa vigente en ese periodo.
- **Fin del contrato:** cobrado el último periodo ya no hay próximo corte; al pasar `end_date` el
  mismo proceso deja el servicio en `ended`.
- **Cambio de tarifa:** con fecha de vigencia; aplica a los cargos cuyo periodo inicia en esa
  fecha o después. Las órdenes ya generadas no cambian.

### Vendedor y metas de venta

Las órdenes generadas llevan al vendedor del servicio, por la misma ruta de confianza que ya usa
`create_quotation_from_lead`. Lo cobrado cuenta para sus metas de venta sin trabajo adicional.

## 6. CRM: del lead ganado al servicio

- Al pasar un lead a una etapa ganada —desde la ficha («Marcar como Ganado») o al soltarlo en el
  tablero Kanban— se abre «¿Crear el servicio de este cliente?».
- El asistente llega con: cliente (contacto del lead), vendedor (responsable del lead), nombre
  (el del lead), descripción y número de contrato propuesto. La persona completa tipo, vigencia,
  periodicidad y tarifa.
- Se puede omitir. La ficha del lead ganado conserva el botón «Crear servicio» y una sección
  «Servicios» con los que nacieron de él.
- El servicio creado así queda en **borrador** si lo crea un miembro; owner/admin pueden activarlo ahí mismo.

Decisiones de la fase 4 (TRY-171):

- **La pregunta solo aparece en empresas que usan Servicios** (tienen al menos un tipo de servicio o un
  contrato). A quien no usa el módulo no se le interrumpe al ganar un lead; el botón «Crear servicio»
  de la ficha del lead ganado está siempre.
- El alta es la misma pantalla `/admin/services/create`, con `?lead=<id>`; no hay un formulario aparte.
  También acepta `?partner=<id>`, que usa la tarjeta «Servicios» del contacto.
- El responsable del lead pasa como vendedor solo si quien crea es owner/admin; el servicio de un
  miembro queda a su nombre (la base no le deja asignarlo a otra persona).
- Si el lead no tiene contacto, el alta ofrece elegirlo o crearlo con los datos del lead (con el aviso
  de contactos parecidos) y, al guardar, el lead se queda con ese contacto.
- Owner/admin tienen «Activar al guardar» en el alta cuando ya eligieron la tarifa.
- Un lead que pasa a ganado porque se confirmó su cotización no abre la pregunta: ese cambio lo hace
  la base, no la pantalla.

## 7. Pantallas

| Ruta | Contenido |
|---|---|
| `/admin/services` | Listado: contrato, cliente, tipo, vendedor, tarifa, periodicidad, próximo cargo, vence, estado. Filtros por estado, tipo, vendedor y «por vencer» |
| `/admin/services/create` | Alta (acepta `?lead=<id>`) |
| `/admin/services/[id]` | Ficha: datos, conceptos, **órdenes del servicio** (con estado de pago), cargos por periodo, historial y acciones (activar, generar ahora, cambiar tarifa, pausar, renovar, cancelar) |
| `/admin/service-types` | Catálogo de tipos de servicio |
| `/admin/orders/[id]` | Muestra el servicio ligado, con enlace; permite ligar una orden manual |
| `/admin/partners/[id]` | Tarjeta «Servicios» del contacto |
| `/admin/products/[id]` | Interruptor «Es una tarifa de servicio» |

Sidebar: grupo **Ventas/Compras** → «Servicios» y «Tipos de servicio» (la paleta de comandos los toma sola).

## 8. Permisos y seguridad

- RLS con `my_company_ids()` para leer; todo el equipo ve los servicios de la empresa.
- Miembro: crea servicios en borrador y edita los borradores que creó.
- Owner/admin: todo lo demás, por RPC `SECURITY DEFINER` con el patrón del proyecto
  (`activate_service_contract`, `change_service_contract_rate`, `pause_…`, `resume_…`,
  `renew_…`, `cancel_…`, `generate_service_contract_charge`).
- `status`, `next_charge_date`, cargos e historial no se escriben desde el cliente.
- El proceso programado es una función interna: sin `EXECUTE` para `authenticated`.

## 9. Funcionalidades que agrego a tu base

**Incluidas en este plan**

- **Periodicidades intermedias** (quincenal, bimestral, trimestral, semestral) con `billing_interval`: mismo motor, sin costo extra.
- **Pausar y reanudar** un servicio sin cancelarlo.
- **Renovación con historial** y cancelación con motivo.
- **Aviso de contrato por vencer** (30 días antes, configurable) en la campana y por correo.
- **Aviso de cargo generado** («hay una orden por revisar») en la campana y por correo, activable en Notificaciones.
- **Ingreso recurrente mensual (MRR)** y contratos por vencer en el listado y en el dashboard.
- **Historial de cambios** del servicio y registro en la bitácora de auditoría.
- **Generar ahora** y **regenerar** un cargo cancelado.

**Propuestas para después (no entran en este plan)**

- Cargo único de instalación o alta dentro de la primera orden.
- Incremento anual programado de la tarifa (por ejemplo, por inflación).
- Renovación automática.
- Suspensión automática del servicio por falta de pago.
- Contrato firmado adjunto (PDF) y envío del contrato al cliente.
- Confirmación automática de la orden y envío de la cotización al cliente en el mismo paso.
- Prorrateo y día de cobro fijo.
- Canal «Servicios» en el reporte de ventas por canal (`order.origin`).
- Reporte de ingresos recurrentes, bajas (churn) y proyección en el flujo de efectivo.

### Decisiones de la fase 5 (TRY-172)

- **Ingreso recurrente mensual:** suma de los conceptos vigentes hoy de los servicios **activos**, sin impuestos,
  llevada a un mes: semanal × 52 ÷ 12, anual ÷ 12, y todo entre `billing_interval`. Los pausados no cuentan. Si hay
  servicios en varias monedas se muestra una cifra por moneda, sin convertir.
- **Cargo por revisar:** un cargo cuya orden sigue en borrador. Sale de la lista al confirmar o cancelar la orden.
- **Una sola fuente:** el RPC `service_contract_summary` da las tres cifras al listado, al dashboard y a la campana. Se
  ejecuta con los permisos de quien consulta (RLS), sin `SECURITY DEFINER`.
- **Campana:** owner/admin ven los cargos y vencimientos de toda la empresa; un miembro, solo los de los servicios que
  vende. El dashboard y el listado muestran siempre los de la empresa.
- **Dashboard:** la tarjeta «Servicios» solo aparece si la empresa tiene servicios activos o algo pendiente.
- **Correos:** `service_charge_generated` (uno por cargo, abre la orden) y `service_contract_expiring` (uno por
  servicio y fecha de fin, con los días de aviso del propio servicio). Detalle en `docs/notifications.md`.
- **El aviso de vencimiento corre en la base** (`pg_cron`, cada hora), no en el despacho de correos: así usa el día
  de cada empresa y no depende de que el sitio esté desplegado.

## 10. Integración con lo que ya existe

Obligaciones del repositorio que este módulo debe cumplir:

- Tablas con `company_id`, RLS, auditoría, soft delete y trigger de `updated_at`.
- `scripts/ci/check-partner-merge.sql`: clasificar las llaves hacia `partner` (cliente y vendedor) como `moved`.
- `AUDITED_TABLES` y trigger de auditoría para `service_contract`.
- `DATA_EXPORT_ENTITIES`: las cinco tablas nuevas.
- Catálogo de notificaciones (`app/utils/notifications.ts`) y CHECK de eventos.
- Guardas de funciones `SECURITY DEFINER` y lista de funciones anónimas (no habrá ninguna pública).
- Manual (`app/utils/manual/`), lugar en Valle Bit (`MODULE_LOCATIONS`), `app/utils/features.ts`,
  `docs/services.md` y `CLAUDE.md`.
- Cálculo de periodos **puro y probado** en `app/utils/serviceContract.ts`, con su espejo en SQL
  verificado por un script de CI (`scripts/ci/check-service-contracts.sql`).
- Tipos generados sin casts; `types/service.types.ts` solo estrecha estado y periodicidad.

## 11. Plan de trabajo

Cada fase es una tarea de Linear con su rama y su PR hacia `develop`. El módulo no aparece en el
menú hasta la fase 2.

| Fase | Entrega | Se puede usar al terminar |
|---|---|---|
| **1. Base de datos** | Migración: `product.is_rate`, las cinco tablas, `order.service_contract_id`, RLS, folio, RPC de ciclo de vida, auditoría, script de CI | No (sin pantallas) |
| **2. Catálogo y contratos** | Tipos de servicio, interruptor de tarifa en producto, listado, alta y ficha del servicio, acciones de owner/admin, exportación de datos | Sí: registrar y administrar contratos |
| **3. Cargos recurrentes** | `generate_service_charges`, `pg_cron`, «Generar ahora», órdenes ligadas en la ficha y en la orden, regenerar cargo | Sí: el sistema genera las órdenes |
| **4. CRM** | Asistente al ganar un lead (ficha y Kanban), sección «Servicios» en el lead y en el contacto | Sí: flujo completo lead → servicio |
| **5. Avisos y métricas** | Avisos de cargo generado y de contrato por vencer (campana y correo), MRR y «por vencer» en listado y dashboard | Sí |
| **6. Documentación** | Manual, Valle Bit, página de funcionalidades, `docs/services.md` | Sí |

### Cómo se verifica

- Pruebas unitarias del cálculo de periodos: fin de mes, año bisiesto, cada periodicidad, pausa,
  cambio de tarifa a mitad de contrato, recuperación de periodos atrasados.
- Script de CI sobre PostgreSQL limpio: idempotencia de la generación, permisos por rol,
  aislamiento entre empresas, vendedor de la orden generada.
- `npm run typecheck`, build y E2E de humo en cada PR.
- Prueba con sesión real (`/prueba-sesion`) en la empresa de pruebas al terminar las fases 3 y 4.

## 12. Riesgos

- **`pg_cron` en Supabase Cloud:** el motor de aprobaciones ya lo usa; en la fase 3 confirmo que
  el trabajo queda programado y dejo «Generar ahora» como respaldo manual.
- **Órdenes en borrador sin revisar:** si nadie las confirma, no se cobra. Lo cubren el aviso y
  un contador «cargos por revisar» en el listado.
- **Volumen:** la generación procesa por lotes y con tope por corrida.
