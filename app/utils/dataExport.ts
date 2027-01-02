/**
 * Exportación completa de los datos de una empresa (ZIP con un CSV por entidad).
 *
 * Aquí vive solo la parte pura: el catálogo de entidades, la conversión de
 * filas a CSV y el README que acompaña al ZIP. La lectura de Supabase está en
 * `useCompanyDataExport` y el ZIP se arma con `app/utils/zip.ts`.
 *
 * Al agregar un módulo con tablas propias, súmalo a `DATA_EXPORT_ENTITIES` o,
 * si no debe salir en el ZIP, a `DATA_EXPORT_EXCLUDED` con su motivo. La prueba
 * `tests/utils/dataExportCoverage.test.ts` recorre las migraciones y falla si
 * una tabla de `public` no está en ninguna de las dos listas.
 */

import { buildCsv, CSV_BOM, type CsvCell } from './csv'

export type DataExportGroup =
  | 'general'
  | 'crm'
  | 'sales'
  | 'inventory'
  | 'projects'
  | 'pos'
  | 'approvals'
  | 'web'
  | 'hr'
  | 'payroll'

export interface DataExportEntity {
  /** Tabla o vista de Supabase. Debe tener `company_id` e `id`. */
  source: string
  /** Ruta del CSV dentro del ZIP. */
  file: string
  label: string
  group: DataExportGroup
  /** Datos personales sensibles: solo se exportan con confirmación explícita. */
  sensitive?: boolean
  /**
   * Cómo se lee: `company` (filtro por `company_id`, por omisión),
   * `partners` (contactos vía `rel_partner_company`) o `self` (la propia empresa).
   */
  strategy?: 'company' | 'partners' | 'self'
  /**
   * Columnas para ordenar al leer por bloques (por omisión `['id']`). Juntas
   * deben ser únicas, o la paginación puede repetir o saltar filas.
   */
  orderBy?: string[]
}

export const DATA_EXPORT_GROUP_LABELS: Record<DataExportGroup, string> = {
  general: 'General',
  crm: 'CRM',
  sales: 'Ventas, compras y gastos',
  inventory: 'Inventario',
  projects: 'Proyectos',
  pos: 'Punto de venta',
  approvals: 'Aprobaciones',
  web: 'Tienda en línea y sitio web',
  hr: 'Recursos Humanos',
  payroll: 'Nómina y datos privados'
}

export const DATA_EXPORT_ENTITIES: DataExportEntity[] = [
  { source: 'company', file: 'general/empresa.csv', label: 'Empresa', group: 'general', strategy: 'self' },
  { source: 'partner', file: 'general/contactos.csv', label: 'Contactos', group: 'general', strategy: 'partners' },
  { source: 'rel_partner_company', file: 'general/relaciones_contacto_empresa.csv', label: 'Relaciones contacto–empresa', group: 'general' },
  { source: 'partner_merge', file: 'general/contactos_fusionados.csv', label: 'Fusiones de contactos duplicados', group: 'general' },
  { source: 'notification_settings', file: 'general/notificaciones_ajustes.csv', label: 'Ajustes de notificaciones por correo', group: 'general' },
  { source: 'notification_outbox', file: 'general/notificaciones_historial.csv', label: 'Historial de notificaciones por correo', group: 'general' },
  // Puede contener salarios y montos de nómina (los datos personales van protegidos): solo con confirmación.
  { source: 'audit_log', file: 'privado/bitacora_auditoria.csv', label: 'Bitácora de auditoría (quién cambió qué)', group: 'payroll', sensitive: true },

  { source: 'crm_lead', file: 'crm/leads.csv', label: 'Leads', group: 'crm' },
  { source: 'crm_lead_stage', file: 'crm/etapas.csv', label: 'Etapas del pipeline', group: 'crm' },
  { source: 'crm_activity', file: 'crm/actividades.csv', label: 'Actividades', group: 'crm' },
  { source: 'crm_lost_reason', file: 'crm/motivos_perdida.csv', label: 'Motivos de pérdida', group: 'crm' },

  { source: 'order', file: 'ventas/ordenes.csv', label: 'Órdenes de venta y compra', group: 'sales' },
  { source: 'v_order_lines', file: 'ventas/lineas_orden.csv', label: 'Líneas de orden', group: 'sales' },
  { source: 'order_payment', file: 'ventas/pagos.csv', label: 'Pagos y cobros', group: 'sales' },
  { source: 'order_refund', file: 'ventas/devoluciones.csv', label: 'Devoluciones', group: 'sales' },
  { source: 'order_refund_line', file: 'ventas/lineas_devolucion.csv', label: 'Líneas de devolución', group: 'sales' },
  { source: 'payment_method', file: 'ventas/metodos_pago.csv', label: 'Métodos de pago', group: 'sales' },
  { source: 'expense', file: 'ventas/gastos.csv', label: 'Gastos', group: 'sales' },
  { source: 'expense_category', file: 'ventas/categorias_gasto.csv', label: 'Categorías de gasto', group: 'sales' },
  { source: 'order_quote_event', file: 'ventas/bitacora_cotizaciones.csv', label: 'Bitácora de cotizaciones en línea', group: 'sales' },
  { source: 'order_supplier_email', file: 'ventas/envios_ordenes_compra.csv', label: 'Órdenes de compra enviadas por correo', group: 'sales' },
  { source: 'expense_budget', file: 'ventas/presupuestos_gasto.csv', label: 'Presupuestos de gasto', group: 'sales' },
  { source: 'sales_target', file: 'ventas/metas_venta.csv', label: 'Metas de venta', group: 'sales' },
  { source: 'service_type', file: 'ventas/servicios_tipos.csv', label: 'Tipos de servicio', group: 'sales' },
  { source: 'service_contract', file: 'ventas/servicios.csv', label: 'Servicios (contratos con cobro recurrente)', group: 'sales' },
  { source: 'service_contract_line', file: 'ventas/servicios_conceptos.csv', label: 'Conceptos de servicios', group: 'sales' },
  { source: 'service_contract_charge', file: 'ventas/servicios_cargos.csv', label: 'Cargos por periodo de servicios', group: 'sales' },
  { source: 'service_contract_event', file: 'ventas/servicios_historial.csv', label: 'Historial de servicios', group: 'sales' },
  { source: 'sales_settings', file: 'ventas/ajustes_ventas.csv', label: 'Ajustes de ventas (límite de crédito)', group: 'sales' },

  { source: 'product', file: 'inventario/productos.csv', label: 'Productos', group: 'inventory' },
  { source: 'product_category', file: 'inventario/categorias_producto.csv', label: 'Categorías de producto', group: 'inventory' },
  { source: 'product_uom', file: 'inventario/unidades_medida.csv', label: 'Unidades de medida', group: 'inventory' },
  { source: 'product_pricelist', file: 'inventario/listas_precio.csv', label: 'Listas de precio', group: 'inventory' },
  { source: 'partner_pricelist', file: 'inventario/listas_precio_por_contacto.csv', label: 'Listas de precio por contacto', group: 'inventory' },
  { source: 'product_supplier', file: 'inventario/proveedores_producto.csv', label: 'Proveedores por producto', group: 'inventory' },
  { source: 'warehouse', file: 'inventario/almacenes.csv', label: 'Almacenes', group: 'inventory' },
  { source: 'picking', file: 'inventario/movimientos.csv', label: 'Movimientos (pickings)', group: 'inventory' },
  { source: 'picking_line', file: 'inventario/lineas_movimiento.csv', label: 'Líneas de movimiento', group: 'inventory' },
  { source: 'stock_move', file: 'inventario/kardex.csv', label: 'Kardex (movimientos de stock)', group: 'inventory' },
  { source: 'v_product_stock', file: 'inventario/existencias.csv', label: 'Existencias por producto', group: 'inventory' },
  { source: 'stock_count', file: 'inventario/conteos_fisicos.csv', label: 'Conteos físicos', group: 'inventory' },
  { source: 'stock_count_line', file: 'inventario/lineas_conteo.csv', label: 'Líneas de conteo físico', group: 'inventory' },
  { source: 'inventory_settings', file: 'inventario/ajustes_inventario.csv', label: 'Ajustes de inventario', group: 'inventory' },

  { source: 'project', file: 'proyectos/proyectos.csv', label: 'Proyectos', group: 'projects' },
  { source: 'project_task', file: 'proyectos/tareas.csv', label: 'Tareas', group: 'projects' },
  { source: 'project_type', file: 'proyectos/tipos_proyecto.csv', label: 'Tipos de proyecto', group: 'projects' },
  { source: 'project_timesheet', file: 'proyectos/registro_horas.csv', label: 'Registro de horas', group: 'projects' },
  { source: 'valle_mission', file: 'proyectos/misiones_valle_bit.csv', label: 'Misiones de Valle Bit', group: 'projects' },
  { source: 'valle_xp_event', file: 'proyectos/experiencia_valle_bit.csv', label: 'Experiencia ganada en Valle Bit', group: 'projects' },
  { source: 'valle_guide_completion', file: 'proyectos/guias_completadas_valle_bit.csv', label: 'Guías completadas en Valle Bit', group: 'projects' },
  { source: 'valle_settings', file: 'proyectos/ajustes_valle_bit.csv', label: 'Ajustes de Valle Bit', group: 'projects' },

  { source: 'pos_register', file: 'pos/cajas.csv', label: 'Cajas', group: 'pos' },
  { source: 'pos_session', file: 'pos/sesiones.csv', label: 'Sesiones de caja', group: 'pos' },
  { source: 'pos_payment', file: 'pos/pagos.csv', label: 'Pagos del POS', group: 'pos' },
  { source: 'pos_cash_movement', file: 'pos/movimientos_efectivo.csv', label: 'Movimientos de efectivo', group: 'pos' },
  { source: 'pos_session_count', file: 'pos/arqueos.csv', label: 'Arqueos por método de pago', group: 'pos' },

  { source: 'approval_request', file: 'aprobaciones/solicitudes.csv', label: 'Solicitudes de aprobación', group: 'approvals' },
  { source: 'approval_request_line', file: 'aprobaciones/lineas_solicitud.csv', label: 'Líneas de solicitud', group: 'approvals' },
  { source: 'approval_request_step', file: 'aprobaciones/niveles_solicitud.csv', label: 'Niveles de cada solicitud', group: 'approvals' },
  { source: 'approval_request_event', file: 'aprobaciones/bitacora.csv', label: 'Bitácora de aprobaciones', group: 'approvals' },
  { source: 'approval_request_approver', file: 'aprobaciones/aprobadores_solicitud.csv', label: 'Aprobadores de cada solicitud', group: 'approvals' },
  { source: 'approval_request_comment', file: 'aprobaciones/comentarios.csv', label: 'Comentarios de solicitudes', group: 'approvals' },
  { source: 'approval_request_attachment', file: 'aprobaciones/adjuntos.csv', label: 'Adjuntos de solicitudes (registros, sin archivos)', group: 'approvals' },
  { source: 'approval_request_template', file: 'aprobaciones/plantillas.csv', label: 'Plantillas y solicitudes recurrentes', group: 'approvals' },
  { source: 'approval_category', file: 'aprobaciones/categorias.csv', label: 'Categorías', group: 'approvals' },
  { source: 'approval_flow', file: 'aprobaciones/flujos.csv', label: 'Flujos', group: 'approvals' },
  { source: 'approval_flow_step', file: 'aprobaciones/niveles_flujo.csv', label: 'Niveles de flujo', group: 'approvals' },
  { source: 'approval_flow_step_approver', file: 'aprobaciones/aprobadores_nivel.csv', label: 'Aprobadores de cada nivel', group: 'approvals' },
  { source: 'approval_manager', file: 'aprobaciones/aprobadores.csv', label: 'Aprobadores', group: 'approvals' },
  { source: 'approval_delegation', file: 'aprobaciones/delegaciones.csv', label: 'Delegaciones', group: 'approvals' },
  { source: 'approval_rejection_reason', file: 'aprobaciones/motivos_rechazo.csv', label: 'Motivos de rechazo', group: 'approvals' },
  { source: 'approval_settings', file: 'aprobaciones/ajustes.csv', label: 'Ajustes de aprobaciones', group: 'approvals' },

  { source: 'storefront_settings', file: 'web/tienda_ajustes.csv', label: 'Ajustes de la tienda', group: 'web' },
  { source: 'storefront_coupon', file: 'web/cupones.csv', label: 'Cupones', group: 'web' },
  { source: 'storefront_shipping_method', file: 'web/metodos_envio.csv', label: 'Métodos de envío', group: 'web' },
  { source: 'storefront_payment_event', file: 'web/tienda_pagos_en_linea.csv', label: 'Bitácora de pagos en línea (Stripe)', group: 'web' },
  { source: 'website_settings', file: 'web/sitio_ajustes.csv', label: 'Ajustes del sitio', group: 'web' },
  { source: 'website_page', file: 'web/paginas.csv', label: 'Páginas', group: 'web' },
  { source: 'website_page_revision', file: 'web/paginas_revisiones.csv', label: 'Revisiones de páginas', group: 'web' },
  { source: 'website_menu', file: 'web/menus.csv', label: 'Menús', group: 'web' },
  { source: 'website_menu_item', file: 'web/elementos_menu.csv', label: 'Elementos de menú', group: 'web' },
  { source: 'website_post', file: 'web/posts.csv', label: 'Posts del blog', group: 'web' },
  { source: 'website_post_revision', file: 'web/posts_revisiones.csv', label: 'Revisiones de posts', group: 'web' },
  { source: 'website_post_tag', file: 'web/posts_etiquetas.csv', label: 'Etiquetas de cada post', group: 'web', orderBy: ['post_id', 'tag_id'] },
  { source: 'website_category', file: 'web/categorias_blog.csv', label: 'Categorías del blog', group: 'web' },
  { source: 'website_tag', file: 'web/etiquetas_blog.csv', label: 'Etiquetas del blog', group: 'web' },
  { source: 'website_author', file: 'web/autores.csv', label: 'Autores', group: 'web' },
  { source: 'website_comment', file: 'web/comentarios.csv', label: 'Comentarios', group: 'web' },
  { source: 'website_media', file: 'web/medios.csv', label: 'Medios (registros, sin archivos)', group: 'web' },
  { source: 'website_gallery', file: 'web/galerias.csv', label: 'Galerías', group: 'web' },
  { source: 'website_gallery_item', file: 'web/galerias_imagenes.csv', label: 'Imágenes de galerías', group: 'web' },
  { source: 'website_contact_submission', file: 'web/mensajes_contacto.csv', label: 'Mensajes de contacto', group: 'web' },
  { source: 'website_redirect', file: 'web/redirecciones.csv', label: 'Redirecciones', group: 'web' },

  { source: 'employee', file: 'rrhh/empleados.csv', label: 'Empleados (datos laborales)', group: 'hr' },
  { source: 'employee_department', file: 'rrhh/departamentos.csv', label: 'Departamentos', group: 'hr' },
  { source: 'hr_work_schedule', file: 'rrhh/horarios.csv', label: 'Horarios de trabajo', group: 'hr' },
  { source: 'hr_work_schedule_line', file: 'rrhh/horarios_turnos.csv', label: 'Turnos de cada horario', group: 'hr' },
  { source: 'hr_attendance', file: 'rrhh/asistencias.csv', label: 'Asistencias', group: 'hr' },
  { source: 'hr_absence', file: 'rrhh/inasistencias.csv', label: 'Inasistencias', group: 'hr' },
  { source: 'hr_leave_type', file: 'rrhh/tipos_ausencia.csv', label: 'Tipos de ausencia', group: 'hr' },
  { source: 'hr_leave_request', file: 'rrhh/solicitudes_ausencia.csv', label: 'Vacaciones y permisos', group: 'hr' },
  { source: 'hr_leave_allocation', file: 'rrhh/saldos_vacaciones.csv', label: 'Saldos de vacaciones', group: 'hr' },
  { source: 'hr_holiday', file: 'rrhh/dias_festivos.csv', label: 'Días festivos', group: 'hr' },
  { source: 'hr_settings', file: 'rrhh/ajustes_rrhh.csv', label: 'Ajustes de asistencia y RR. HH.', group: 'hr' },

  { source: 'employee_private', file: 'privado/empleados_privado.csv', label: 'Datos privados de empleados (CURP, NSS, banco)', group: 'payroll', sensitive: true },
  { source: 'hr_salary', file: 'privado/salarios.csv', label: 'Salarios', group: 'payroll', sensitive: true },
  { source: 'payroll_period', file: 'privado/periodos_nomina.csv', label: 'Periodos de nómina', group: 'payroll', sensitive: true },
  { source: 'payroll_slip', file: 'privado/recibos_nomina.csv', label: 'Recibos de nómina', group: 'payroll', sensitive: true },
  { source: 'payroll_slip_line', file: 'privado/recibos_nomina_conceptos.csv', label: 'Conceptos de cada recibo (percepciones y deducciones)', group: 'payroll', sensitive: true },
  { source: 'payroll_adjustment', file: 'privado/ajustes_nomina.csv', label: 'Incidencias y ajustes de nómina', group: 'payroll', sensitive: true },
  { source: 'payroll_fiscal_config', file: 'privado/configuracion_fiscal.csv', label: 'Configuración fiscal de nómina (ISR, IMSS, ISN)', group: 'payroll', sensitive: true }
]

export type DataExportExclusionKind = 'secret' | 'derived' | 'technical' | 'covered' | 'global' | 'pending'

export interface DataExportExclusion {
  kind: DataExportExclusionKind
  /** Motivo en español, visible en `docs/data-export.md`. */
  reason: string
}

/**
 * Tablas de `public` que **no** salen en el ZIP, cada una con su motivo.
 *
 * - `secret`: guarda credenciales o tokens; exportarlas abriría un acceso.
 * - `derived`: la base la recalcula a partir de otras tablas que sí se exportan.
 * - `technical`: ruido operativo o analítica cruda sin valor para la empresa.
 * - `covered`: sus datos ya salen por otra entidad (una vista o una estrategia).
 * - `global`: no pertenece a una empresa (plataforma o datos por usuario).
 * - `pending`: datos de negocio sin `company_id` que aún no se pueden leer por
 *   empresa; deben sumarse en cuanto el exportador sepa leerlos por su tabla padre.
 */
export const DATA_EXPORT_EXCLUDED: Record<string, DataExportExclusion> = {
  hr_kiosk: { kind: 'secret', reason: 'Guarda el hash del token que abre el kiosco público de asistencia.' },
  hr_kiosk_pin: { kind: 'secret', reason: 'NIP de cada empleado para checar en el kiosco.' },
  notification_smtp_secret: { kind: 'secret', reason: 'Contraseña SMTP cifrada de la empresa.' },

  hr_attendance_day: { kind: 'derived', reason: 'Resumen diario que la base recalcula a partir de las checadas (rrhh/asistencias.csv) y del horario.' },
  stock_quant: { kind: 'derived', reason: 'Existencia por almacén que la base recalcula con el kardex (inventario/kardex.csv); el resumen sale en existencias.csv.' },
  storefront_analytics_daily: { kind: 'derived', reason: 'Resumen diario de la analítica de la tienda, recalculado a partir de los eventos.' },
  storefront_analytics_daily_dim: { kind: 'derived', reason: 'Resumen diario por dispositivo y origen de la analítica de la tienda.' },
  approval_activity: { kind: 'derived', reason: 'Avisos de la campana y la agenda; la historia completa está en aprobaciones/bitacora.csv.' },
  approval_request_serial: { kind: 'derived', reason: 'Contador interno del folio de las solicitudes; el folio ya sale en cada solicitud.' },

  hr_kiosk_attempt: { kind: 'technical', reason: 'Registro de intentos de NIP para frenar ataques de fuerza bruta.' },
  storefront_event: { kind: 'technical', reason: 'Eventos crudos de navegación de visitantes anónimos de la tienda.' },
  storefront_session: { kind: 'technical', reason: 'Sesiones anónimas de visitantes de la tienda.' },
  storefront_analytics_job_run: { kind: 'technical', reason: 'Bitácora interna del proceso que arma los resúmenes de analítica (sin company_id).' },
  website_post_view: { kind: 'technical', reason: 'Visitas anónimas a los posts, con identificador de visitante.' },
  website_reaction: { kind: 'technical', reason: 'Reacciones anónimas a los posts, con identificador de visitante.' },

  order_line: { kind: 'covered', reason: 'Sale en ventas/lineas_orden.csv a través de la vista v_order_lines, que agrega company_id.' },

  platform_heartbeat: { kind: 'global', reason: 'Latido de la plataforma contra la pausa de Supabase; no pertenece a ninguna empresa.' },
  valle_avatar: { kind: 'global', reason: 'Avatar de Valle Bit por usuario, compartido entre todas sus empresas.' },

  approval_manager_category: { kind: 'pending', reason: 'Categorías que puede aprobar cada aprobador; no tiene company_id y se lee por approval_manager.' },
  crm_history: { kind: 'pending', reason: 'Historial de cambios de los leads; no tiene company_id y se lee por crm_lead.' },
  crm_lead_order: { kind: 'pending', reason: 'Órdenes ligadas a cada lead; no tiene company_id y se lee por crm_lead.' },
  partner_category: { kind: 'pending', reason: 'Etiquetas de contactos; hoy es un catálogo sin company_id, hay que decidir si pasa a ser por empresa.' },
  partner_category_rel: { kind: 'pending', reason: 'Etiquetas asignadas a cada contacto; no tiene company_id y se lee por partner.' },
  product_pricelist_item: { kind: 'pending', reason: 'Reglas de cada lista de precio; no tiene company_id y se lee por product_pricelist.' }
}

/** Entidades que se exportan según la confirmación de datos sensibles. */
export const selectExportEntities = (includeSensitive: boolean): DataExportEntity[] =>
  DATA_EXPORT_ENTITIES.filter(entity => includeSensitive || !entity.sensitive)

/**
 * Columnas del CSV: la unión de las llaves de todas las filas, en el orden en
 * que aparecen por primera vez (así una columna que solo traen algunas filas no
 * se pierde).
 */
export const collectColumns = (rows: Record<string, unknown>[]): string[] => {
  const seen = new Set<string>()
  const columns: string[] = []
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key)
        columns.push(key)
      }
    }
  }
  return columns
}

/** Filas de Supabase → CSV con BOM (escape seguro de `buildCsv`). */
export const rowsToCsv = (rows: Record<string, unknown>[]): string => {
  const columns = collectColumns(rows)
  const body = rows.map(row => columns.map(column => row[column] as CsvCell))
  return CSV_BOM + buildCsv(columns, body)
}

export interface DataExportResult {
  entity: DataExportEntity
  rows: number
  /** `true` si se alcanzó el tope de filas y pudo quedar información fuera. */
  truncated: boolean
  /** Mensaje si la entidad no se pudo leer (por ejemplo, migración pendiente). */
  error: string | null
}

/** Nombre del ZIP: `flowbit-{empresa}-{AAAA-MM-DD}.zip`. */
export const buildExportFilename = (companyName: string, date: Date = new Date()): string => {
  const slug = companyName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'empresa'
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `flowbit-${slug}-${y}-${m}-${d}.zip`
}

/** `LEEME.txt` del ZIP: qué contiene cada archivo y cómo leerlo. */
export const buildExportReadme = (input: {
  companyName: string
  generatedAt: Date
  results: DataExportResult[]
  includeSensitive: boolean
}): string => {
  const lines: string[] = [
    'EXPORTACIÓN DE DATOS — FLOWBIT',
    '==============================',
    '',
    `Empresa: ${input.companyName}`,
    `Generado: ${input.generatedAt.toISOString()} (UTC)`,
    `Datos privados de empleados y nómina: ${input.includeSensitive ? 'incluidos' : 'no incluidos'}`,
    '',
    'Cómo leer estos archivos',
    '------------------------',
    '- Cada CSV es una tabla de Flowbit. La primera fila trae los nombres de columna tal',
    '  como están en la base de datos, para que puedas reimportarlos o cruzarlos.',
    '- Codificación UTF-8 con BOM, separador coma y saltos de línea CRLF (RFC 4180).',
    '  Excel, Google Sheets, LibreOffice y cualquier lenguaje los abren directo.',
    '- Las columnas `id` y `*_id` son UUID: sirven para relacionar archivos',
    '  (por ejemplo, `ventas/lineas_orden.csv` → `order_id` → `ventas/ordenes.csv`).',
    '- Fechas en ISO 8601. Importes en la moneda de cada registro (`currency`).',
    '- Booleanos como «Sí» / «No». Columnas JSON como texto JSON.',
    '- Un texto que empezaba con = + - @ lleva un apóstrofo al inicio para que las',
    '  hojas de cálculo no lo ejecuten como fórmula.',
    '- Solo se exporta lo que tu usuario puede leer (las reglas de acceso de la base',
    '  se aplican también aquí).',
    '',
    'Archivos',
    '--------'
  ]

  const width = Math.max(...input.results.map(r => r.entity.file.length), 10)
  for (const result of input.results) {
    const status = result.error
      ? `NO EXPORTADO: ${result.error}`
      : `${result.rows} fila${result.rows === 1 ? '' : 's'}${result.truncated ? ' (INCOMPLETO: se alcanzó el tope de filas)' : ''}`
    lines.push(`${result.entity.file.padEnd(width)}  ${result.entity.label} — ${status}  [origen: ${result.entity.source}]`)
  }

  lines.push(
    '',
    'Flowbit es software libre (licencia MIT). Tus datos son tuyos: puedes llevarlos',
    'a otra herramienta cuando quieras.',
    ''
  )
  return lines.join('\r\n')
}
