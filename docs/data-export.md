# Exportar todos los datos de la empresa

Flowbit es software libre y su promesa es «sin candados»: una empresa puede llevarse
toda su información cuando quiera. La página **Configuración → Exportar datos**
(`/admin/data-export`) genera un ZIP con un CSV por tabla y un `LEEME.txt`.

## Quién puede usarla

- Solo **owner** y **admin** de la empresa seleccionada (`isSelectedCompanyAdmin`).
  Para el resto, la página muestra un aviso y no ofrece el botón.
- Todas las consultas pasan por RLS: aunque alguien forzara la descarga, solo
  obtendría lo que ya puede leer en el panel.
- Los datos privados de empleados y nómina (`employee_private`, `hr_salary`,
  `payroll_period`, `payroll_slip`) se incluyen **solo** si se marca la casilla.

## Qué contiene el ZIP

| Carpeta | Archivos |
|---|---|
| `general/` | empresa, contactos (solo contactos de negocio, no miembros del equipo), relaciones contacto–empresa |
| `crm/` | leads, etapas, actividades, motivos de pérdida |
| `ventas/` | órdenes (incluidas las archivadas, con `active = false`), líneas de orden, pagos, devoluciones, métodos de pago, gastos, categorías y presupuestos de gasto, ajustes de ventas, bitácora de cotizaciones en línea |
| `inventario/` | productos, categorías, unidades, listas de precio, almacenes, pickings, kardex, existencias, conteos físicos y sus líneas, ajustes de inventario |
| `proyectos/` | proyectos, tareas, tipos; misiones, experiencia, guías completadas y ajustes de Valle Bit |
| `pos/` | cajas, sesiones, pagos, movimientos de efectivo y arqueos |
| `aprobaciones/` | solicitudes, líneas, niveles, aprobadores, comentarios, adjuntos (registros), bitácora, plantillas, categorías, flujos, aprobadores por nivel, delegaciones, motivos de rechazo y ajustes |
| `web/` | ajustes de tienda, cupones, envíos; páginas y sus revisiones, menús, posts, sus revisiones y etiquetas, categorías, etiquetas, autores, comentarios, medios (registros), galerías, mensajes, redirecciones |
| `rrhh/` | empleados (datos laborales), departamentos, horarios y turnos, asistencias, inasistencias, ausencias, saldos, festivos, ajustes |
| `privado/` | (opcional) datos privados de empleados, salarios, periodos, recibos y sus conceptos, incidencias y configuración fiscal de nómina |

`LEEME.txt` lista cada archivo con su tabla de origen y el número de filas, y
anota las tablas que no se pudieron leer (por ejemplo, una migración pendiente)
o que llegaron al tope de filas.

## Formato

- CSV UTF-8 con BOM, coma y CRLF, escapado con `buildCsv` (`app/utils/csv.ts`),
  que neutraliza la inyección de fórmulas.
- Los encabezados son los nombres reales de las columnas: sirven para reimportar o
  cruzar archivos por `id` / `*_id`.
- El ZIP usa el método *store* (sin compresión) y nombres UTF-8. Lo arma
  `createZip` en `app/utils/zip.ts`, sin dependencias, con pruebas en
  `tests/utils/zip.test.ts`.

## Cómo funciona

1. `useCompanyDataExport` recorre `DATA_EXPORT_ENTITIES` (`app/utils/dataExport.ts`).
2. Cada tabla se lee completa con `fetchAllRows` (bloques de 1000, orden por `id`,
   tope de 50 000 filas por tabla). Los contactos se leen vía `rel_partner_company`
   en bloques de 200 ids.
3. Una tabla que falla no detiene la exportación: se omite y se anota en `LEEME.txt`.
4. El ZIP se arma en memoria en el navegador y se descarga como
   `flowbit-{empresa}-{AAAA-MM-DD}.zip`.

## Qué no se exporta y por qué

Cada tabla que no sale en el ZIP está en `DATA_EXPORT_EXCLUDED`
(`app/utils/dataExport.ts`) con su motivo:

| Tipo | Tablas | Motivo |
|---|---|---|
| `secret` | `hr_kiosk`, `hr_kiosk_pin`, `notification_smtp_secret` | Tokens, NIP y contraseñas: exportarlos abriría un acceso. |
| `derived` | `hr_attendance_day`, `stock_quant`, `storefront_analytics_daily(_dim)`, `approval_activity`, `approval_request_serial` | La base los recalcula a partir de tablas que sí se exportan. |
| `technical` | `hr_kiosk_attempt`, `storefront_event`, `storefront_session`, `storefront_analytics_job_run`, `website_post_view`, `website_reaction` | Analítica cruda de visitantes anónimos o bitácoras internas. |
| `covered` | `order_line` | Sale por la vista `v_order_lines`. |
| `global` | `platform_heartbeat`, `valle_avatar` | No pertenecen a una empresa. |
| `pending` | `approval_manager_category`, `crm_history`, `crm_lead_order`, `partner_category`, `partner_category_rel`, `product_pricelist_item` | Datos de negocio sin `company_id`: el exportador aún no los lee por su tabla padre. |

Las tablas `pending` son una deuda conocida: deben entrar al ZIP en cuanto el
exportador sepa leer tablas hijas por su padre.

## Al agregar un módulo

Agrega sus tablas a `DATA_EXPORT_ENTITIES`. Cada entrada necesita `company_id` e
`id`, o una estrategia especial; si la tabla no tiene `id`, indica en `orderBy`
columnas que juntas sean únicas. Marca `sensitive: true` si guarda datos
personales que no todos deberían descargar.

Si la tabla no debe salir en el ZIP, agrégala a `DATA_EXPORT_EXCLUDED` con su
motivo. La prueba `tests/utils/dataExportCoverage.test.ts` recorre
`supabase/migrations/` y hace fallar `npm test` (y la CI) si una tabla de `public`
no está en ninguna de las dos listas, si una tabla exportada por empresa no tiene
`company_id` o si queda una exclusión de una tabla que ya no existe.

## Límites conocidos

- Todo ocurre en el navegador: empresas con cientos de miles de filas pueden
  tardar o consumir mucha memoria. Si se vuelve un problema, el siguiente paso es
  una ruta de servidor que genere el ZIP por streaming.
- No se exportan archivos binarios (medios del sitio web, adjuntos de
  aprobaciones); solo sus registros.
