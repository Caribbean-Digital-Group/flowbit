import type { DocArticle } from './types'

/**
 * Catálogo de artículos de la documentación de Flowbit.
 * Fuente única para el manual público (/manual), el asistente Bit
 * y los botones de compartir. Al agregar un módulo nuevo, agrega aquí su artículo.
 */
export const ARTICLES: DocArticle[] = [
  // ─── PRIMEROS PASOS ──────────────────────────────────────────────────────────
  {
    id: 'getting-started',
    routePatterns: [],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Primeros pasos en Flowbit',
    viewType: 'config',
    level: 'basico',
    summary: 'Configura tu empresa, invita a tu equipo y registra tu primera operación en Flowbit en menos de 15 minutos.',
    description: 'Guía de arranque para una empresa nueva: qué configurar primero, en qué orden y qué puedes ignorar hasta más adelante. Sigue el asistente paso a paso y tendrás la plataforma lista para operar.',
    importance: 'El orden en que configuras Flowbit importa: los contactos, productos y almacenes son la base sobre la que se apoyan órdenes, pickings, proyectos y la tienda en línea. Configurarlos primero evita tener que corregir datos después.',
    tips: [
      'No intentes configurar todo el primer día. Empieza por el módulo que resuelve tu dolor más urgente (ventas, inventario o proyectos) y crece desde ahí.',
      'Todos los datos están separados por empresa. Si administras varias, usa el selector de empresa del header antes de capturar información.',
      'Registra tus contactos reales desde el inicio: clientes, proveedores y empleados viven en el mismo módulo diferenciados por su rol.',
      'Invita a tu equipo cuando ya tengas la estructura básica: así encuentran el sistema listo para usar y no vacío.',
      'En el Dashboard verás la tarjeta «Primeros pasos»: se marca sola conforme completas datos fiscales, primer producto, método de pago, equipo y primera venta, y desaparece al terminar. Solo la ven owners y admins, y puedes ocultarla con «Ocultar».'
    ],
    wizard: {
      id: 'wz-onboarding',
      title: 'Pon a operar tu empresa',
      description: 'Cinco pasos para pasar de una cuenta vacía a un sistema funcionando.',
      estimatedMinutes: 15,
      steps: [
        {
          id: 'company',
          title: 'Completa los datos de tu empresa',
          description: 'Nombre comercial, identificación fiscal, moneda y datos de contacto. Estos datos aparecen en documentos, tickets y en tu tienda en línea.',
          action: { label: 'Ir a Configuración', route: '/admin/settings' },
          checklist: ['Nombre y razón social', 'Identificación fiscal', 'Moneda y datos de contacto']
        },
        {
          id: 'contacts',
          title: 'Registra tus primeros contactos',
          description: 'Da de alta al menos un cliente y un proveedor. Todo documento del sistema (orden, proyecto, picking) se asocia a un contacto.',
          action: { label: 'Crear contacto', route: '/admin/partners/create' },
          tip: 'Puedes marcar un mismo contacto como cliente y proveedor si te compra y te vende.'
        },
        {
          id: 'catalog',
          title: 'Carga tu catálogo y tu almacén',
          description: 'Crea los productos o servicios que vendes y al menos un almacén donde se guarda el inventario físico.',
          action: { label: 'Crear producto', route: '/admin/products/create' },
          checklist: ['Al menos un almacén activo', 'Productos con precio de venta', 'Stock inicial cargado con un picking de entrada'],
          tip: 'Los servicios no necesitan almacén: márcalos como tipo servicio y no manejarán stock.'
        },
        {
          id: 'operation',
          title: 'Registra tu primera operación',
          description: 'Crea una orden de venta real de principio a fin: cliente, líneas de producto, confirmación y entrega. Así ves cómo se conecta todo el sistema.',
          action: { label: 'Crear orden', route: '/admin/orders/create' },
          tip: 'Al confirmar la orden usa «Preparar entrega»: se crea el picking de salida y se aparta el stock; el inventario se descuenta cuando el almacén lo confirma.'
        },
        {
          id: 'team',
          title: 'Invita a tu equipo',
          description: 'Agrega a las personas que operarán contigo y asígnales su rol: propietario, administrador o miembro.',
          action: { label: 'Ir a Equipo', route: '/admin/team' },
          tip: 'Los miembros ven y operan los módulos; los administradores además configuran catálogos, cajas y aprobaciones.'
        }
      ]
    },
    faqs: [
      {
        question: '¿Puedo manejar varias empresas con una sola cuenta?',
        answer: 'Sí. Cada empresa tiene sus propios datos y usuarios. Cambia entre ellas con el selector del header; la empresa seleccionada se recuerda entre sesiones.'
      },
      {
        question: '¿Qué pasa si capturo algo mal?',
        answer: 'Casi todo es editable y nada se borra de verdad: los registros se archivan (quedan inactivos) para conservar la trazabilidad de las operaciones que los usaron.'
      },
      {
        question: '¿Necesito configurar todos los módulos?',
        answer: 'No. Los módulos son independientes: puedes usar solo Proyectos, solo Ventas o solo el Punto de Venta. Configura el resto cuando lo necesites.'
      }
    ],
    relatedModules: [
      { label: 'Configuración', route: '/admin/settings' },
      { label: 'Contactos', route: '/admin/partners' },
      { label: 'Equipo', route: '/admin/team' }
    ],
    relatedArticles: ['settings', 'partners-create', 'team-list'],
    tags: ['inicio', 'onboarding', 'primeros pasos', 'configuración', 'empezar', 'tutorial']
  },
  // ─── DASHBOARD ───────────────────────────────────────────────────────────────
  {
    id: 'dashboard',
    routePatterns: ['/admin'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Dashboard Principal',
    viewType: 'dashboard',
    description: 'El dashboard es tu vista general de la empresa. Muestra métricas clave, accesos rápidos y el estado actual de los módulos principales.',
    importance: 'Es el punto de partida del panel. Permite tener una visión rápida del estado del negocio sin necesidad de navegar a cada módulo. Revísalo al inicio de cada jornada.',
    tips: [
      'Revisa el dashboard al inicio de cada jornada para identificar alertas y pendientes.',
      'Las métricas se actualizan en tiempo real conforme se realizan operaciones en la plataforma.',
      'Desde el header puedes acceder rápidamente a tus tareas asignadas, solicitudes por aprobar y actividades de seguimiento CRM.',
      'El ícono de campana en el header muestra notificaciones de tareas y aprobaciones pendientes.',
      'Si eres owner o admin de una empresa nueva, la tarjeta «Primeros pasos» te indica qué configurar primero y enlaza a cada pantalla y a su guía. Se completa sola con los datos reales de la empresa.',
      '«Actividad reciente» muestra lo último que se registró en la empresa (contactos, órdenes, proyectos), ordenado por la fecha en que se creó cada registro. Una orden capturada hoy con fecha de la semana pasada aparece arriba.',
      'El tablero carga igual de rápido sin importar cuántas órdenes o contactos tengas: las cifras se calculan en el servidor y llegan ya resumidas.'
    ],
    relatedModules: [
      { label: 'Agenda', route: '/admin/agenda' },
      { label: 'Tareas', route: '/admin/tasks' },
      { label: 'Solicitudes de Aprobación', route: '/admin/approval-requests' }
    ],
    tags: ['inicio', 'resumen', 'métricas', 'estadísticas', 'dashboard', 'primeros pasos', 'onboarding']
  },

  {
    id: 'command-palette',
    routePatterns: [],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Búsqueda global y atajo Ctrl+K',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Pulsa Ctrl+K (⌘K en Mac) en cualquier pantalla del panel para saltar a un módulo, crear un registro o abrir un contacto o producto escribiendo unas letras.',
    description: 'La búsqueda global es una caja de texto que abre desde cualquier pantalla del panel con Ctrl+K (⌘K en Mac) o con el botón «Buscar» del encabezado. Encuentra todas las pantallas del menú lateral, las acciones de creación más usadas y los contactos y productos de la empresa seleccionada.',
    importance: 'Flowbit crece con cada módulo y el menú lateral tiene ya decenas de pantallas. La búsqueda global te lleva a cualquiera en dos segundos sin recordar en qué grupo está, y te deja abrir la ficha de un cliente o producto sin pasar por su listado.',
    tips: [
      'No importan los acentos ni las mayúsculas: «nomina» encuentra «Nómina» y «configuracion» encuentra «Configuración».',
      'Puedes escribir varias palabras: «reporte ventas» va directo al reporte de ventas.',
      'Busca un contacto por nombre, nombre comercial o email, y un producto por nombre, SKU, referencia interna o código de barras.',
      'Solo verás contactos y productos de la empresa seleccionada en el encabezado.',
      'Sin escribir nada, la paleta muestra las acciones rápidas: nuevo contacto, producto, orden, lead, proyecto, empleado o solicitud de aprobación.'
    ],
    shortcuts: [
      { keys: 'Ctrl + K / ⌘ + K', action: 'Abrir o cerrar la búsqueda global' },
      { keys: '↑ / ↓', action: 'Moverse entre resultados' },
      { keys: 'Enter', action: 'Abrir el resultado seleccionado' },
      { keys: 'Esc', action: 'Cerrar la búsqueda' }
    ],
    faqs: [
      {
        question: '¿Por qué no aparece un contacto que sí existe?',
        answer: 'La búsqueda solo muestra contactos activos de la empresa seleccionada. Revisa que tengas elegida la empresa correcta en el encabezado y que el contacto no esté archivado. Escribe al menos dos letras.'
      },
      {
        question: '¿Funciona en el celular?',
        answer: 'Sí. Toca el ícono de lupa del encabezado para abrirla y elige el resultado con el dedo.'
      }
    ],
    relatedArticles: ['dashboard', 'getting-started'],
    tags: ['buscar', 'búsqueda', 'atajo', 'teclado', 'ctrl k', 'paleta de comandos', 'navegación']
  },

  // ─── SOCIOS (PARTNERS) ───────────────────────────────────────────────────────
  {
    id: 'partners-list',
    routePatterns: ['/admin/partners'],
    module: 'partners',
    moduleLabel: 'Contactos / Socios',
    moduleEmoji: '👥',
    title: 'Lista de Socios',
    viewType: 'list',
    description: 'Los socios son las personas o empresas con las que mantienes relaciones comerciales: clientes, proveedores, contactos y colaboradores.',
    importance: 'El catálogo de socios es el núcleo del sistema. Sin socios correctamente registrados no es posible crear órdenes, asignar proyectos, gestionar el equipo o llevar seguimiento CRM. Toda operación en Flowbit está vinculada a un socio.',
    tips: [
      'Si un cliente quedó repetido, owner y admin pueden unirlo con «Buscar duplicados».',
      'Un socio puede tener múltiples roles: cliente, proveedor y contacto al mismo tiempo.',
      'Usa las categorías para segmentar socios (Cliente Premium, Proveedor Estratégico, etc.).',
      'Para traer tu cartera desde otro sistema, owner y admin pueden usar «Importar CSV»: descarga la plantilla, llénala y súbela. Marca los contactos que ya tienes y los omite si lo dejas activado.',
      'Los socios archivados se marcan como «Inactivo» en la lista, no se ofrecen al crear órdenes, leads, proyectos o tickets, y conservan su historial completo.',
      'La búsqueda localiza socios por nombre, email o RFC en tiempo real.',
      'La columna «Cobranza» marca con «Vencido» a los clientes con saldo atrasado; haz clic en el badge para abrir su estado de cuenta. Escribe «vencido» en la búsqueda para listar solo a esos clientes.'
    ],
    relatedModules: [
      { label: 'Crear Socio', route: '/admin/partners/create' },
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Proyectos', route: '/admin/projects' },
      { label: 'CRM Leads', route: '/admin/crm/leads' }
    ],
    tags: ['socios', 'clientes', 'proveedores', 'contactos', 'personas', 'empresas', 'partners']
  },
  {
    id: 'partners-create',
    routePatterns: ['/admin/partners/create'],
    module: 'partners',
    moduleLabel: 'Contactos / Socios',
    moduleEmoji: '👥',
    title: 'Crear Nuevo Socio',
    viewType: 'create',
    description: 'Registra un nuevo socio en el sistema. Un socio puede ser una persona física o moral con la que mantienes relaciones comerciales.',
    importance: 'El registro correcto de socios garantiza la trazabilidad de todas las operaciones relacionadas (órdenes, proyectos, actividades CRM). Un socio mal registrado puede causar errores en facturación y reportes.',
    tips: [
      'El nombre es el campo más importante: usa el nombre completo o razón social oficial.',
      'El RFC es fundamental para la generación de documentos fiscales; verifica que sea correcto.',
      'Agrega la dirección completa para facilitar los pickings y envíos.',
      'Las categorías permiten filtrar y segmentar socios en reportes; asígnalas desde el inicio.',
      'Si ya tienes un contacto con el mismo correo, RFC, teléfono o nombre, verás un aviso con el enlace a su ficha. Solo avisa: si es otra persona, guarda sin problema.'
    ],
    fields: [
      { label: 'Nombre / Razón Social', required: true, type: 'text', description: 'Nombre completo de la persona o razón social de la empresa.', tip: 'Usa el nombre oficial que aparece en sus documentos legales para evitar problemas fiscales.' },
      { label: 'Tipo de Socio', required: false, type: 'select', description: 'Clasifica al socio como persona física o moral (empresa).', tip: 'Esta clasificación afecta los requisitos fiscales y formatos de documentos.' },
      { label: 'Email', required: false, type: 'text', description: 'Correo electrónico principal de contacto.', tip: 'Este email se usa para invitaciones al equipo y comunicaciones; asegúrate de que sea válido.' },
      { label: 'Teléfono', required: false, type: 'text', description: 'Número telefónico de contacto.', tip: 'Incluye el código de área y país para contactos internacionales (ej. +52 55 1234 5678).' },
      { label: 'RFC / Identificación Fiscal', required: false, type: 'text', description: 'Registro Federal de Contribuyentes u otro identificador fiscal.', tip: 'Requerido para emitir facturas; verifica el formato correcto (13 caracteres para personas físicas, 12 para morales).' },
      { label: 'Dirección', required: false, type: 'textarea', description: 'Dirección física del socio.', tip: 'La dirección completa facilita los envíos, pickings y documentos de entrega.' },
      { label: 'Categorías', required: false, type: 'relation', description: 'Etiquetas para clasificar al socio (Cliente, Proveedor, VIP, etc.).', tip: 'Puedes asignar múltiples categorías; úsalas para segmentar en reportes.' },
      { label: 'Notas', required: false, type: 'textarea', description: 'Información adicional relevante sobre el socio.', tip: 'Documenta condiciones especiales, preferencias de contacto o contexto de la relación.' }
    ],
    relatedModules: [
      { label: 'Lista de Socios', route: '/admin/partners' }
    ],
    tags: ['socio', 'crear', 'nuevo', 'registro', 'cliente', 'proveedor', 'contacto']
  },
  {
    id: 'partners-detail',
    routePatterns: ['/admin/partners/:id'],
    module: 'partners',
    moduleLabel: 'Contactos / Socios',
    moduleEmoji: '👥',
    title: 'Detalle de Socio',
    viewType: 'detail',
    description: 'Vista completa de un socio con toda su información, datos de contacto, categorías asignadas y acciones disponibles.',
    importance: 'Esta vista centraliza toda la información de un socio. Es el punto de partida para ver su historial de órdenes, proyectos y actividades CRM asociadas.',
    tips: [
      'Si el socio está repetido, «Fusionar en otro contacto» (menú de tres puntos) pasa sus órdenes, leads y gastos al que conserves. Solo owner y admin.',
      'Usa el botón "Editar" para modificar los datos del socio.',
      'Para archivar al socio usa «Archivar» en el menú de opciones (tres puntos). El mismo menú muestra «Restaurar» cuando está archivado. Solo owner y admin pueden hacerlo.',
      'Un socio archivado conserva todo su historial, pero ya no se ofrece al crear órdenes, leads, proyectos ni tickets de punto de venta.',
      'Verifica las categorías asignadas para asegurarte de que la segmentación sea correcta.'
    ],
    relatedModules: [
      { label: 'Lista de Socios', route: '/admin/partners' },
      { label: 'CRM Leads', route: '/admin/crm/leads' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    tags: ['socio', 'detalle', 'editar', 'historial', 'información']
  },
  {
    id: 'partners-duplicates',
    routePatterns: ['/admin/partners/duplicates'],
    module: 'partners',
    moduleLabel: 'Contactos / Socios',
    moduleEmoji: '👥',
    title: 'Fusionar contactos duplicados',
    viewType: 'list',
    description: 'Encuentra contactos con el mismo correo, RFC, teléfono o nombre y únelos en uno solo, con todas sus órdenes, pagos, leads y gastos.',
    importance: 'Un cliente registrado dos veces reparte su saldo entre dos fichas: el estado de cuenta sale incompleto y puede rebasar su límite de crédito sin que nadie lo note.',
    tips: [
      'Abre «Buscar duplicados» desde la lista de Contactos. Solo owner y admin pueden fusionar.',
      'Marca el contacto que se conserva y pulsa «Revisar fusión» en el otro: antes de confirmar verás cuántas órdenes, leads y gastos se mueven.',
      'La fusión no se puede deshacer. Si dos contactos comparten teléfono pero son personas distintas, déjalos como están.',
      'Los datos que le falten al contacto que conservas se completan con los del otro. Las notas se juntan y el límite de crédito no cambia: revísalo al terminar.',
      'Un contacto con cuenta en Flowbit o que sea empleado no se puede retirar. Consérvalo y fusiona el otro en él.',
      'Cada fusión queda en la Bitácora de auditoría con quién la hizo y cuándo.'
    ],
    relatedModules: [
      { label: 'Lista de Socios', route: '/admin/partners' },
      { label: 'Cuentas por cobrar', route: '/admin/reports/receivables' },
      { label: 'Bitácora de auditoría', route: '/admin/audit-log' }
    ],
    tags: ['duplicados', 'repetidos', 'fusionar', 'unir', 'combinar', 'contactos', 'clientes', 'limpiar']
  },

  // ─── PRODUCTOS ───────────────────────────────────────────────────────────────
  {
    id: 'products-list',
    routePatterns: ['/admin/products'],
    module: 'products',
    moduleLabel: 'Productos',
    moduleEmoji: '📦',
    title: 'Catálogo de Productos',
    viewType: 'list',
    description: 'El catálogo de productos incluye todos los artículos, materiales y servicios que tu empresa maneja, vende o compra.',
    importance: 'Sin un catálogo de productos actualizado no es posible crear líneas de órdenes ni gestionar el inventario mediante pickings. Es la base del módulo de ventas y almacén.',
    tips: [
      'Mantén el SKU único por producto para evitar confusiones en pickings y reportes.',
      'El precio de lista es el precio base; puede modificarse en cada línea de orden individual.',
      'Activa el control de stock para recibir alertas cuando el inventario esté bajo.',
      'Usa categorías para organizar el catálogo (Electrónicos, Ropa, Servicios, etc.).',
      'El código de barras es necesario para usar el escáner QR en el módulo de pickings.',
      'Para migrar desde otro sistema usa «Importar CSV»: descarga la plantilla, llénala y súbela. Se revisa todo antes de guardar y se te indica la fila de cada error.',
      'Selecciona productos y usa «Imprimir etiquetas» para sacar etiquetas con código de barras, nombre y precio.'
    ],
    process: [
      { step: 1, title: 'Crear producto en catálogo', description: 'Registra el producto con SKU, nombre, precio y unidad de medida.' },
      { step: 2, title: 'Clasificar y configurar', description: 'Asigna categoría, activa control de stock y registra código de barras si aplica.' },
      { step: 3, title: 'Usar en órdenes', description: 'El producto ya está disponible para agregar a líneas de órdenes.' },
      { step: 4, title: 'Movimientos de inventario', description: 'El stock se actualiza automáticamente al completar pickings.' }
    ],
    relatedModules: [
      { label: 'Crear Producto', route: '/admin/products/create' },
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Pickings', route: '/admin/pickings' },
      { label: 'Almacenes', route: '/admin/warehouses' }
    ],
    tags: ['productos', 'catálogo', 'inventario', 'artículos', 'servicios', 'SKU', 'stock']
  },
  {
    id: 'products-create',
    routePatterns: ['/admin/products/create'],
    module: 'products',
    moduleLabel: 'Productos',
    moduleEmoji: '📦',
    title: 'Crear Producto',
    viewType: 'create',
    description: 'Registra un nuevo producto o servicio en el catálogo de la empresa para usarlo en órdenes y pickings.',
    importance: 'Un producto bien registrado garantiza la precisión en órdenes, pickings y reportes de inventario. Los campos SKU y código de barras son especialmente críticos para la operación del almacén.',
    tips: [
      'El SKU debe ser único; usa un sistema de codificación consistente (ej. CAT-001, SERV-012).',
      'Si el producto no tiene control de stock (es un servicio), desmarca la opción de inventario.',
      'La unidad de medida debe corresponder a cómo vendes: pieza, caja, kg, hora, etc.',
      'El código de barras EAN/UPC es imprescindible para el escaneo en pickings.'
    ],
    fields: [
      { label: 'Nombre del Producto', required: true, type: 'text', description: 'Nombre descriptivo y claro del producto o servicio.', tip: 'Sé específico: "Laptop Dell XPS 15 i7 2023" es mucho mejor que "Laptop".' },
      { label: 'SKU / Código Interno', required: true, type: 'text', description: 'Código único de identificación del producto en tu sistema.', tip: 'Una vez asignado no debe cambiarse; defínelo con un estándar consistente desde el inicio.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Descripción detallada: especificaciones técnicas, características y usos.', tip: 'Una buena descripción facilita la identificación correcta en órdenes y durante el picking.' },
      { label: 'Precio de Lista', required: false, type: 'number', description: 'Precio base de venta o compra del producto.', tip: 'Este es el precio predeterminado en órdenes; puede modificarse línea a línea.' },
      { label: 'Unidad de Medida (UOM)', required: false, type: 'select', description: 'Unidad en que se cuantifica: pieza, kg, litro, caja, hora, etc.', tip: 'Selecciona la UOM correcta; un error aquí afecta cantidades en todos los documentos.' },
      { label: 'Código de Barras', required: false, type: 'text', description: 'Código de barras EAN-13/UPC para escaneo en pickings.', tip: 'Si el producto tiene código de barras en el empaque, úsalo. Si no, asigna uno interno.' },
      { label: 'Categoría', required: false, type: 'select', description: 'Clasificación del producto dentro del catálogo.', tip: 'Las categorías facilitan la búsqueda y la generación de reportes por tipo de producto.' },
      { label: 'Control de Stock', required: false, type: 'boolean', description: 'Indica si se gestiona el inventario físico de este producto.', tip: 'Activa para productos físicos (afectan inventario); desactiva para servicios o digitales.' }
    ],
    relatedModules: [
      { label: 'Lista de Productos', route: '/admin/products' },
      { label: 'Almacenes', route: '/admin/warehouses' }
    ],
    tags: ['producto', 'crear', 'SKU', 'catálogo', 'inventario', 'código de barras']
  },
  {
    id: 'products-detail',
    routePatterns: ['/admin/products/:id'],
    module: 'products',
    moduleLabel: 'Productos',
    moduleEmoji: '📦',
    title: 'Detalle de Producto',
    viewType: 'detail',
    description: 'Vista completa de un producto con su información, configuración de inventario y disponibilidad para uso en órdenes.',
    importance: 'Permite verificar la información del producto antes de crear órdenes y monitorear su disponibilidad en el catálogo.',
    tips: [
      'El stock actual refleja los movimientos procesados mediante pickings completados.',
      'Si el stock es incorrecto, verifica que todos los pickings relacionados estén en estado "Completado".',
      'Puedes editar el precio de lista sin afectar órdenes ya confirmadas.',
      'El código de barras puede actualizarse si cambias de proveedor o presentación del producto.',
      'En la sección «Proveedores» registra a quién le compras el producto, con su costo, días de entrega, cantidad mínima y SKU. Marca uno como preferido para que «Por reabastecer» lo sugiera primero.'
    ],
    relatedModules: [
      { label: 'Lista de Productos', route: '/admin/products' },
      { label: 'Pickings', route: '/admin/pickings' }
    ],
    tags: ['producto', 'detalle', 'stock', 'inventario', 'precio']
  },
  {
    id: 'products-labels',
    routePatterns: [],
    module: 'products',
    moduleLabel: 'Productos',
    moduleEmoji: '📦',
    title: 'Imprimir etiquetas de productos',
    viewType: 'list',
    level: 'basico',
    isNew: true,
    summary: 'Imprime etiquetas con código de barras, nombre y precio para tu anaquel y tu punto de venta, sin otra herramienta.',
    description: 'Desde el listado de productos eliges uno o varios, indicas cuántas copias quieres de cada uno y Flowbit arma una hoja lista para imprimir. Cada etiqueta lleva el código de barras, el nombre y el precio de venta.',
    importance: 'Con la mercancía etiquetada, el escáner del punto de venta lee el producto al instante y no tienes que buscarlo a mano. Sirve para productos sin código de fabricante, para reetiquetar precios y para identificar anaqueles.',
    tips: [
      'En «Productos», marca las casillas de los productos y usa «Imprimir etiquetas» en la barra que aparece arriba. En el detalle de un producto, la opción está en el menú de los tres puntos.',
      '¿Acaba de llegar mercancía? Abre el picking de entrada ya confirmado y usa «Imprimir etiquetas» en su menú: las copias vienen listas con la cantidad que recibiste de cada producto.',
      'Se imprime el código de barras del producto. Si no tiene, se usa su SKU. Si no tiene ninguno de los dos, Flowbit te avisa y lo deja fuera.',
      'Un código de 13 dígitos válido (el de los empaques) se imprime como EAN-13. Cualquier otro valor se imprime como Code 128, que leen todos los escáneres del POS.',
      'Los acentos y la ñ no caben en un código de barras: usa letras sin acento, números y guiones en el SKU (por ejemplo, CAF-500).',
      'Entre más corto el código, más anchas salen las barras y mejor las lee el escáner. En la etiqueta térmica de 50 mm procura códigos de 12 caracteres o menos.',
      'En el diálogo de impresión del navegador elige escala 100 % y márgenes «Ninguno». Si cambias la escala, las etiquetas no coinciden con la hoja precortada.',
      'Haz primero una prueba en papel normal y ponla encima de la hoja de etiquetas a contraluz para comprobar que cuadra.',
      'Flowbit recuerda el último formato que usaste en ese navegador.'
    ],
    process: [
      { step: 1, title: 'Selecciona los productos', description: 'Marca las casillas en el listado de productos o abre el detalle de uno.' },
      { step: 2, title: 'Elige formato y copias', description: 'Hoja carta 3 × 10, A4 3 × 8 o rollo térmico de 50 × 25 mm, y cuántas etiquetas de cada producto.' },
      { step: 3, title: 'Revisa los avisos', description: 'Si algún producto no tiene código, agrégale un código de barras o un SKU.' },
      { step: 4, title: 'Imprime', description: 'Se abre una ventana con la hoja y el diálogo de impresión.' },
      { step: 5, title: 'Escanea en el POS', description: 'Pega la etiqueta y prueba el escáner en la terminal: el producto entra al carrito.' }
    ],
    faqs: [
      {
        question: '¿Qué impresora necesito?',
        answer: 'Cualquiera. Con una impresora normal usa hojas de etiquetas precortadas carta o A4. Con una impresora térmica de etiquetas usa el formato de rollo 50 × 25 mm.'
      },
      {
        question: '¿Puedo inventar el código de barras?',
        answer: 'Sí, para uso interno. Usa el SKU o un código propio sin acentos. Si vas a vender en cadenas comerciales, ellas suelen pedir un código EAN registrado ante GS1.'
      },
      {
        question: '¿El precio de la etiqueta se actualiza solo?',
        answer: 'No. La etiqueta muestra el precio de venta al momento de imprimirla. Si cambias el precio, vuelve a imprimirla.'
      },
      {
        question: '¿Cuántas etiquetas puedo imprimir a la vez?',
        answer: 'Hasta 1000 por impresión. Si necesitas más, imprime por partes.'
      }
    ],
    relatedModules: [
      { label: 'Productos', route: '/admin/products' },
      { label: 'Pickings', route: '/admin/pickings' },
      { label: 'Terminal POS', route: '/pos' }
    ],
    relatedArticles: ['products-list', 'products-create', 'pickings-detail'],
    tags: ['etiquetas', 'código de barras', 'imprimir', 'EAN-13', 'Code 128', 'SKU', 'precio', 'anaquel', 'POS', 'escáner']
  },

  // ─── ALMACENES ────────────────────────────────────────────────────────────────
  {
    id: 'warehouses-list',
    routePatterns: ['/admin/warehouses'],
    module: 'warehouses',
    moduleLabel: 'Almacenes',
    moduleEmoji: '🏭',
    title: 'Almacenes',
    viewType: 'list',
    description: 'Los almacenes son las ubicaciones físicas donde se almacenan y gestionan los productos de la empresa. Cada almacén es un punto de origen o destino en los movimientos de inventario.',
    importance: 'Cada picking está asociado a un almacén de origen. Una correcta configuración garantiza la trazabilidad del inventario y permite saber exactamente qué hay en cada ubicación.',
    tips: [
      'Crea un almacén por cada ubicación física real: sucursal, bodega, piso de producción.',
      'El almacén principal suele ser el origen de la mayoría de los pickings de venta.',
      'Asigna un responsable a cada almacén para facilitar la coordinación operativa.',
      'Si manejas múltiples almacenes, verifica siempre que el picking apunte al almacén correcto.'
    ],
    relatedModules: [
      { label: 'Crear Almacén', route: '/admin/warehouses/create' },
      { label: 'Pickings', route: '/admin/pickings' },
      { label: 'Productos', route: '/admin/products' }
    ],
    tags: ['almacén', 'bodega', 'inventario', 'ubicación', 'logística']
  },
  {
    id: 'warehouses-create',
    routePatterns: ['/admin/warehouses/create'],
    module: 'warehouses',
    moduleLabel: 'Almacenes',
    moduleEmoji: '🏭',
    title: 'Crear Almacén',
    viewType: 'create',
    description: 'Registra una nueva ubicación de almacenamiento para gestionar los movimientos de inventario.',
    importance: 'Los almacenes son el origen de los pickings. Sin al menos un almacén registrado no es posible procesar movimientos de inventario.',
    tips: [
      'Usa nombres descriptivos que identifiquen claramente la ubicación: "Bodega Principal CDMX".',
      'La dirección del almacén es importante para la logística de pickings y envíos a clientes.',
      'Si tienes un solo almacén, igualmente debes crearlo para poder asignarlo a los pickings.'
    ],
    fields: [
      { label: 'Nombre del Almacén', required: true, type: 'text', description: 'Nombre identificador de la bodega o almacén.', tip: 'Incluye la ciudad o referencia: "Bodega Norte MTY", "Almacén Central CDMX".' },
      { label: 'Código', required: false, type: 'text', description: 'Código abreviado para identificar el almacén en reportes y pickings.', tip: 'Usa un código corto y consistente: BDG-MTY, ALM-CDMX, BOD-01.' },
      { label: 'Dirección', required: false, type: 'textarea', description: 'Dirección física completa del almacén.', tip: 'Incluye calle, número, colonia, ciudad y código postal.' },
      { label: 'Responsable', required: false, type: 'relation', description: 'Socio o miembro del equipo encargado del almacén.', tip: 'El responsable es el punto de contacto para operaciones y discrepancias de inventario.' },
      { label: 'Notas', required: false, type: 'textarea', description: 'Información adicional: horarios, instrucciones de acceso, capacidad.', tip: 'Documenta restricciones de acceso, horarios de operación y capacidad máxima.' }
    ],
    relatedModules: [
      { label: 'Lista de Almacenes', route: '/admin/warehouses' },
      { label: 'Pickings', route: '/admin/pickings' }
    ],
    tags: ['almacén', 'crear', 'bodega', 'inventario', 'ubicación']
  },
  {
    id: 'warehouses-detail',
    routePatterns: ['/admin/warehouses/:id'],
    module: 'warehouses',
    moduleLabel: 'Almacenes',
    moduleEmoji: '🏭',
    title: 'Detalle de Almacén',
    viewType: 'detail',
    description: 'Vista completa de un almacén con su información, responsable y configuración.',
    importance: 'Permite verificar y actualizar la información del almacén para garantizar que los pickings se asignen correctamente.',
    tips: [
      'Mantén la dirección actualizada especialmente para notificaciones de entrega.',
      'Si cambias el responsable del almacén, actualiza este campo para reflejar la situación actual.',
      'Un almacén archivado ya no está disponible para nuevos pickings pero conserva su historial.'
    ],
    relatedModules: [
      { label: 'Lista de Almacenes', route: '/admin/warehouses' },
      { label: 'Pickings', route: '/admin/pickings' }
    ],
    tags: ['almacén', 'detalle', 'bodega', 'responsable']
  },

  // ─── MÉTODOS DE PAGO ─────────────────────────────────────────────────────────
  {
    id: 'payment-methods-list',
    routePatterns: ['/admin/payment-methods'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Métodos de Pago',
    viewType: 'list',
    description: 'Los métodos de pago definen las formas en que recibes o realizas pagos en las órdenes: transferencia SPEI, efectivo, tarjeta, crédito, cheque, etc.',
    importance: 'Sin métodos de pago configurados no es posible especificar las condiciones de cobro o pago en las órdenes. Es un catálogo fundamental antes de operar el módulo de ventas.',
    tips: [
      'Crea un método por cada forma de pago que aceptes o uses regularmente.',
      'El nombre debe ser claro y reconocible para quien crea las órdenes.',
      'Considera métodos diferenciados por plazo: "Contado", "Crédito 30 días", "Crédito 60 días".',
      'Los métodos archivados ya no aparecen en los selectores de órdenes nuevas.'
    ],
    fields: [
      { label: 'Nombre del Método', required: true, type: 'text', description: 'Nombre del método de pago.', tip: 'Ejemplos: "Transferencia SPEI", "Tarjeta Crédito", "Efectivo", "Cheque", "Crédito 30 días".' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Detalles adicionales del método.', tip: 'Incluye instrucciones bancarias, condiciones de pago o términos especiales si es necesario.' }
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    tags: ['pago', 'métodos', 'transferencia', 'efectivo', 'crédito', 'facturación']
  },
  {
    id: 'payment-methods-detail',
    routePatterns: ['/admin/payment-methods/:id'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Detalle de Método de Pago',
    viewType: 'detail',
    description: 'Vista y edición de un método de pago específico.',
    importance: 'Permite actualizar la información de un método de pago cuando cambian las condiciones comerciales.',
    tips: [
      'Cambiar el nombre de un método afecta cómo se muestra en órdenes existentes.',
      'Si ya no usas un método de pago, archívalo en lugar de eliminarlo.'
    ],
    relatedModules: [
      { label: 'Lista de Métodos de Pago', route: '/admin/payment-methods' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    tags: ['pago', 'método', 'detalle', 'editar']
  },

  // ─── ÓRDENES ─────────────────────────────────────────────────────────────────
  {
    id: 'orders-list',
    routePatterns: ['/admin/orders'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Órdenes de Venta / Compra',
    viewType: 'list',
    description: 'Las órdenes son los documentos principales de transacción comercial. Registran ventas, compras y servicios vinculando un socio, productos y condiciones de pago.',
    importance: 'Las órdenes son el eje del negocio en Flowbit. Generan pickings de inventario, alimentan los reportes financieros y crean el historial de transacciones con cada socio.',
    tips: [
      'Una orden en "Borrador" puede modificarse libremente; una vez "Confirmada" sus líneas quedan fijas.',
      'Una orden confirmada genera automáticamente un picking en estado borrador.',
      'Las órdenes canceladas conservan su historial pero no generan movimientos de inventario.',
      'Filtra por estado (Borrador, Confirmada, Cancelada) para encontrar las órdenes relevantes rápidamente.',
      'El número de orden se asigna automáticamente al confirmar; en borrador es temporal.'
    ],
    process: [
      { step: 1, title: 'Crear Orden (Borrador)', description: 'Selecciona el socio, agrega líneas de productos y configura condiciones de pago.' },
      { step: 2, title: 'Revisar y Confirmar', description: 'Verifica totales, precios y cantidades. La confirmación es irreversible.' },
      { step: 3, title: 'Picking Generado', description: 'Al confirmar, se crea automáticamente un picking para la entrega de productos.' },
      { step: 4, title: 'Procesar Picking', description: 'El equipo de almacén prepara y verifica las líneas del picking.' },
      { step: 5, title: 'Inventario Actualizado', description: 'Al completar el picking, el stock de productos se actualiza automáticamente.' }
    ],
    relatedModules: [
      { label: 'Crear Orden', route: '/admin/orders/create' },
      { label: 'Pickings', route: '/admin/pickings' },
      { label: 'Socios', route: '/admin/partners' },
      { label: 'Productos', route: '/admin/products' }
    ],
    tags: ['órdenes', 'ventas', 'compras', 'pedidos', 'facturas', 'transacciones']
  },
  {
    id: 'orders-create',
    routePatterns: ['/admin/orders/create'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Crear Orden',
    viewType: 'create',
    description: 'Crea un nuevo documento de transacción comercial vinculando un socio, productos o servicios y condiciones de negocio.',
    importance: 'Una orden bien registrada garantiza la trazabilidad financiera y de inventario de cada transacción. Los errores en la creación pueden causar discrepancias en el inventario.',
    tips: [
      'Selecciona el socio correcto antes de agregar líneas: define la relación comercial de la orden.',
      'El método de pago determina las condiciones de cobro o pago que deben respetarse.',
      'Las líneas de producto se pueden agregar, modificar o eliminar solo mientras la orden esté en Borrador.',
      'Verifica los precios antes de confirmar: no podrás cambiarlos después de la confirmación.',
      'Usa el campo "Notas" para instrucciones especiales de entrega o condiciones particulares.',
      'Los «Términos y condiciones» se llenan solos con el texto predeterminado de tu empresa (Configuración → Órdenes: términos y condiciones). Si cambias de venta a compra, cambian al texto de compras; lo que escribas tú no se reemplaza.',
      'Al duplicar una orden se conservan los términos de la orden original, no los predeterminados.'
    ],
    fields: [
      { label: 'Socio', required: true, type: 'relation', description: 'Cliente o proveedor vinculado a esta orden.', tip: 'Busca por nombre o email; el socio debe estar registrado previamente en el catálogo.' },
      { label: 'Fecha de Orden', required: true, type: 'date', description: 'Fecha en que se emite la orden.', tip: 'Por defecto es la fecha actual; cámbiala solo para registros históricos con justificación.' },
      { label: 'Fecha de Entrega', required: false, type: 'date', description: 'Fecha comprometida de entrega al cliente.', tip: 'Usa esta fecha para programar el picking y coordinar con el almacén.' },
      { label: 'Método de Pago', required: false, type: 'select', description: 'Forma de pago acordada con el socio.', tip: 'Si no existe el método, créalo primero en el módulo de Métodos de Pago.' },
      { label: 'Vendedor', required: false, type: 'select', description: 'Quién hizo la venta; a esa persona le suma en sus metas. Solo en órdenes de venta.', tip: 'Por defecto eres tú. Solo el owner y los administradores pueden elegir a alguien más del equipo.' },
      { label: 'Moneda', required: false, type: 'select', description: 'Divisa en que se expresa la orden.', tip: 'Por defecto es MXN; cámbiala para clientes internacionales.' },
      { label: 'Notas', required: false, type: 'textarea', description: 'Instrucciones especiales, referencias o condiciones particulares de esta orden.', tip: 'Documenta todo lo que el almacén y el socio necesitan saber para procesar correctamente.' },
      { label: 'Términos y condiciones', required: false, type: 'textarea', description: 'Condiciones que ve el cliente o proveedor en la orden impresa y en la cotización en línea: vigencia, anticipo, garantía, devoluciones o reglas de entrega.', tip: 'Llega precargado con el texto predeterminado de tu empresa. Edítalo solo si esta orden tiene condiciones especiales.' }
    ],
    relatedModules: [
      { label: 'Lista de Órdenes', route: '/admin/orders' },
      { label: 'Socios', route: '/admin/partners' },
      { label: 'Productos', route: '/admin/products' },
      { label: 'Métodos de Pago', route: '/admin/payment-methods' }
    ],
    tags: ['orden', 'crear', 'venta', 'compra', 'pedido', 'nueva orden']
  },
  {
    id: 'orders-detail',
    routePatterns: ['/admin/orders/:id'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Detalle de Orden',
    viewType: 'detail',
    isNew: true,
    summary: 'Una orden cuenta su propia historia: qué se entregó, qué se cobró, qué se devolvió y cuánto falta.',
    description: 'Vista completa de una orden: líneas, totales y, una vez confirmada, el panel de seguimiento con la entrega (movimientos de almacén y pendiente por línea), la cobranza (cada cobro o abono) y las devoluciones.',
    importance: 'Entrega y pago ya no se marcan a mano: los calcula Flowbit a partir de lo que realmente pasó en el almacén y en caja. Por eso el estado de la orden siempre coincide con el inventario y con el dinero cobrado.',
    tips: [
      '«Preparar entrega» crea el picking de salida con lo pendiente y aparta el stock en el almacén de la orden. Si falta mercancía, el panel te dice cuánta.',
      'La orden queda «Entregada» cuando el almacén confirma el picking. Si se surtió parcialmente, Flowbit crea solo un backorder con lo que faltó.',
      '«Registrar cobro» admite abonos: captura monto, fecha, método y referencia. El estado pasa a «Pago parcial» o «Pagado» según el saldo.',
      'Una devolución acredita al cliente y, si eliges cuántas unidades regresan, las reingresa al almacén al mismo costo con que salieron.',
      'Solo puedes cancelar una orden si nada salió del almacén ni se cobró; si no, registra una devolución.',
      'Elige el almacén de salida en la orden si no es el predeterminado.',
      '«Cambiar vendedor» (menú de opciones, solo owner y administradores) pasa la venta a otra persona del equipo, aunque ya esté confirmada o cobrada. El cambio queda en el historial de la orden.',
      '«Duplicar» (menú de opciones) abre una orden nueva en borrador con el mismo contacto, almacén, condiciones y líneas. Eliges si usar los precios de la orden original o los actuales del catálogo; las líneas de productos archivados se omiten con un aviso.'
    ],
    process: [
      { step: 1, title: 'Confirmar', description: 'La orden queda en firme (una compra queda lista para recibir).' },
      { step: 2, title: 'Preparar entrega', description: 'Se crea el picking y se aparta el stock.' },
      { step: 3, title: 'Surtir', description: 'El almacén confirma el picking; se descuenta el inventario.' },
      { step: 4, title: 'Cobrar', description: 'Registra cobros o abonos hasta liquidar el saldo.' },
      { step: 5, title: 'Devolver (si aplica)', description: 'Crédito al cliente, reingreso al almacén y reembolso.' }
    ],
    faqs: [
      {
        question: '¿Por qué ya no puedo marcar la orden como pagada o entregada?',
        answer: 'Porque ahora se calculan solos. «Entregada» depende de los pickings confirmados y «Pagado» de los cobros registrados. Así el reporte de ventas, el inventario y la orden nunca se contradicen.'
      },
      {
        question: '¿Cuándo cuenta una venta como ingreso?',
        answer: 'Cuando se cobra. El reporte de ventas trabaja en base de caja: suma los cobros en la fecha en que entraron, no la fecha en que se confirmó la orden.'
      },
      {
        question: '¿Cómo repito un pedido o armo una cotización parecida a otra?',
        answer: 'Abre la orden original y elige «Duplicar» en el menú de opciones. Se abre el formulario de nueva orden con todo precargado para que lo revises antes de guardar. La copia nace en borrador, con folio nuevo y fecha de hoy, sin cobros, entregas ni enlace de cotización.'
      },
      {
        question: 'Registré un cobro por error, ¿cómo lo corrijo?',
        answer: 'Un administrador puede anularlo desde la tabla de cobros indicando el motivo; queda en el historial marcado como anulado. Los cobros del punto de venta y de Stripe se corrigen con una devolución.'
      }
    ],
    relatedModules: [
      { label: 'Lista de Órdenes', route: '/admin/orders' },
      { label: 'Por surtir', route: '/admin/orders?delivery=pending' },
      { label: 'Pickings', route: '/admin/pickings' },
      { label: 'Reporte de ventas', route: '/admin/reports/sales' }
    ],
    relatedArticles: ['sales-report', 'pickings-detail', 'storefront-fulfillment'],
    tags: ['orden', 'detalle', 'estado', 'picking', 'entrega', 'cobro', 'abono', 'devolución', 'backorder', 'reserva', 'duplicar', 'recompra']
  },

  {
    id: 'orders-quote-share',
    routePatterns: [],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Cotizaciones en línea',
    viewType: 'detail',
    level: 'basico',
    isNew: true,
    summary: 'Manda un enlace y deja que tu cliente acepte la cotización con un clic, sin crear cuenta.',
    description: 'Desde una orden de venta en borrador generas un enlace privado. Tu cliente ve la cotización con tus datos, líneas, totales y condiciones; puede imprimirla o guardarla en PDF, y la acepta o la rechaza desde ahí mismo.',
    importance: 'Ya no tienes que mandar PDFs por fuera ni confirmar la orden a mano cuando el cliente contesta. Al aceptar, la orden se confirma sola, el lead del CRM pasa a ganado y tú te enteras en la campana.',
    tips: [
      'Abre la orden de venta en borrador y usa «Compartir cotización» en el panel «Cotización en línea». El enlace se copia solo.',
      'La vigencia es opcional y cuenta el último día completo. Después de esa fecha el cliente ve la cotización como vencida y ya no puede aceptarla.',
      'El botón «WhatsApp» abre el mensaje listo para enviar con el enlace.',
      'El botón «Correo» manda la cotización desde Flowbit con el nombre, el logo y el color de tu empresa. Sugiere el correo del contacto y puedes ajustar el mensaje; el total, la vigencia y el enlace se agregan solos.',
      'Si cambias precios o líneas después de compartir, el cliente verá la versión nueva al recargar: el enlace siempre muestra la orden actual.',
      '«Revocar enlace» invalida el enlace enviado, también el que mandaste por correo. Si vuelves a compartir se genera uno nuevo.',
      'El historial muestra cuándo se compartió, a qué correo se envió, cuándo la abrió el cliente por primera vez y qué respondió.',
      'Tres días antes de que venza una cotización sin respuesta, la campana la muestra en «Cotizaciones por vencer», con si el cliente ya la abrió. Es tu señal para escribirle o extender la vigencia.',
      '¿Quieres enterarte por correo? En Sistema → Notificaciones activa «Cotización aceptada», «Cotización rechazada» y «Cotización por vencer» en el grupo «Ventas».'
    ],
    process: [
      { step: 1, title: 'Arma la cotización', description: 'Crea una orden de venta (o «Crear cotización» desde un lead) y agrega las líneas.' },
      { step: 2, title: 'Comparte el enlace', description: 'Elige la vigencia y copia el enlace, o envíalo por WhatsApp o por correo.' },
      { step: 3, title: 'El cliente responde', description: 'Acepta (la orden se confirma) o rechaza indicando el motivo.' },
      { step: 4, title: 'Recibe el aviso', description: 'La respuesta aparece en la campana (y por correo si lo activaste); al abrir la orden se marca como vista.' },
      { step: 5, title: 'Surte y cobra', description: 'Sigue con «Preparar entrega» y «Registrar cobro» como en cualquier orden.' }
    ],
    faqs: [
      {
        question: '¿El cliente puede ver otras órdenes o mis costos?',
        answer: 'No. El enlace solo abre esa cotización y muestra lo que el cliente necesita: conceptos, cantidades, precios, descuentos, impuestos y condiciones. Nunca muestra costos ni márgenes.'
      },
      {
        question: '¿Aceptar aparta el inventario?',
        answer: 'No. Aceptar confirma la orden, igual que el botón «Confirmar orden». El stock se aparta cuando usas «Preparar entrega».'
      },
      {
        question: '¿Qué pasa si el cliente rechaza?',
        answer: 'La orden sigue en borrador para que ajustes la propuesta y la vuelvas a compartir. Si viene de un lead, el responsable recibe una actividad de seguimiento con el motivo.'
      },
      {
        question: '¿Por qué no puedo enviarla por correo?',
        answer: 'Un propietario o administrador debe activar «Avisos por correo» en Sistema → Notificaciones. Además, la cotización tiene que estar compartida y vigente, y puedes enviar la misma hasta 3 veces por hora. Si el correo falla, el panel te dice el motivo.'
      },
      {
        question: '¿A dónde llegan las respuestas del cliente al correo?',
        answer: 'Al correo de respuesta configurado en Notificaciones o, si no hay uno, al correo de tu empresa. Si usas tu propio servidor (SMTP) sin correo de respuesta, llegan al remitente.'
      },
      {
        question: '¿Se envía algún correo automático?',
        answer: 'Al cliente no: solo recibe la cotización si tú se la mandas con el botón «Correo». A tu equipo sí, si lo activas en Sistema → Notificaciones: un correo cuando el cliente acepta o rechaza, y otro, una sola vez, cuando a la cotización le quedan 3 días o menos sin respuesta. Sin activarlo, los avisos llegan solo a la campana.'
      }
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Nueva orden', route: '/admin/orders/create' },
      { label: 'Leads', route: '/admin/crm/leads' }
    ],
    relatedArticles: ['orders-detail', 'orders-create', 'crm-leads-detail'],
    tags: ['cotización', 'presupuesto', 'enlace', 'compartir', 'aceptar', 'whatsapp', 'cliente', 'vigencia', 'propuesta', 'por vencer', 'aviso', 'correo']
  },

  {
    id: 'orders-archived',
    routePatterns: ['/admin/orders/archived'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Archivar órdenes',
    viewType: 'list',
    level: 'basico',
    isNew: true,
    summary: 'Saca de tus listados y reportes las órdenes que ya no quieres ver, sin borrarlas.',
    description: 'Archivar oculta una orden de venta o compra del listado de órdenes, del tablero y de los reportes. La orden no se borra: la consultas en «Órdenes archivadas» y la puedes restaurar cuando quieras.',
    importance: 'Sirve para limpiar pruebas, borradores viejos o ventas que no quieres que cuenten en tus números, sin perder el historial. Flowbit solo deja archivar órdenes cerradas, así que nunca escondes un cobro pendiente ni mercancía apartada.',
    tips: [
      'Archiva desde el detalle de la orden (menú de opciones → «Archivar») o selecciona varias en el listado y usa «Archivar».',
      'Solo se archivan borradores, órdenes canceladas y órdenes confirmadas que ya se entregaron y se pagaron (o se condonaron). Si una orden no se puede, el botón te dice por qué.',
      'Una orden con movimientos de almacén abiertos tampoco se archiva: confirma o cancela el picking primero.',
      'Una orden archivada no cuenta en el reporte de ventas, el estado de resultados, cuentas por cobrar ni el estado de cuenta del contacto.',
      'El inventario no cambia: lo que salió o entró del almacén sigue registrado en los movimientos.',
      'Una orden archivada es de solo lectura. Para editarla, cobrarla o registrar una devolución, restáurala primero.',
      'Solo el owner o un admin pueden archivar y restaurar, porque cambia lo que ven todos en los reportes.'
    ],
    process: [
      { step: 1, title: 'Cierra la orden', description: 'Cancélala, o entrégala y cóbrala por completo.' },
      { step: 2, title: 'Archívala', description: 'Desde su detalle o en bloque desde el listado de órdenes.' },
      { step: 3, title: 'Consúltala', description: 'Entra a «Órdenes archivadas» para verla con quién y cuándo la archivó.' },
      { step: 4, title: 'Restáurala (si hace falta)', description: 'Vuelve al listado y a los reportes con todo su historial.' }
    ],
    faqs: [
      {
        question: '¿Archivar es lo mismo que cancelar?',
        answer: 'No. Cancelar anula una orden que no se entregó ni se cobró, y la orden sigue en el listado. Archivar solo la oculta de las vistas y los reportes; una venta entregada y cobrada se puede archivar, pero no cancelar.'
      },
      {
        question: '¿Por qué bajaron mis ventas en el reporte después de archivar?',
        answer: 'Porque los cobros de una orden archivada dejan de contar como ingreso. Si la archivaste por error, restáurala y el reporte vuelve a sumarla.'
      },
      {
        question: '¿Puedo borrar una orden para siempre?',
        answer: 'No. Flowbit nunca borra órdenes para conservar la trazabilidad con el inventario y los pagos. Archivar es la forma de quitarla de en medio.'
      }
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Órdenes archivadas', route: '/admin/orders/archived' },
      { label: 'Reporte de ventas', route: '/admin/reports/sales' }
    ],
    relatedArticles: ['orders-list', 'orders-detail', 'sales-report'],
    tags: ['archivar', 'archivadas', 'ocultar', 'restaurar', 'limpiar', 'eliminar', 'borrar', 'órdenes', 'reportes']
  },

  {
    id: 'sales-report',
    routePatterns: ['/admin/reports/sales'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Reporte de ventas',
    viewType: 'analytics',
    level: 'intermedio',
    isNew: true,
    summary: 'Cuánto cobraste, cuánto te costó lo que vendiste y cuánto te deben, por canal, producto y campaña.',
    description: 'Indicadores de ventas en base de caja para el periodo que elijas: cobrado neto, ingreso sin IVA, costo de lo vendido, margen bruto, cuentas por cobrar con antigüedad, entregas pendientes, devoluciones, desglose por canal, método de pago, producto y campaña, y exportación del libro de ingresos.',
    importance: 'Es la única fuente de ingresos confiable del sistema: suma cobros reales (no órdenes confirmadas), resta devoluciones y compara contra el costo real con que salió la mercancía del almacén.',
    tips: [
      'El ingreso cuenta en la fecha del cobro. Una venta confirmada pero no cobrada aparece en «Por cobrar», no como ingreso.',
      'El IVA se separa en proporción al de cada orden; «Ingreso sin IVA» es la base para el margen.',
      'El costo de lo vendido se toma del libro de inventario: es el costo promedio real al momento de la salida, y las devoluciones lo revierten.',
      'Las campañas salen de la sesión de la tienda en línea o del lead del CRM (formularios del sitio con utm_source y utm_campaign).',
      'Exporta el libro en CSV para conciliar con tu contabilidad: cada fila es un cobro, reembolso o costo con su orden.'
    ],
    faqs: [
      {
        question: '¿Por qué el reporte no coincide con la suma de mis órdenes?',
        answer: 'Porque suma lo cobrado, no lo vendido. Al pie del reporte verás como referencia el total de ventas confirmadas en el periodo, cobradas o no.'
      },
      {
        question: '¿Qué pasa con las ventas en otra moneda?',
        answer: 'Se convierten a la moneda de la empresa con el tipo de cambio capturado en la orden.'
      }
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Inventario', route: '/admin/inventory' },
      { label: 'Analítica de la tienda', route: '/admin/storefront/analytics' }
    ],
    relatedArticles: ['orders-detail', 'inventory-report', 'storefront-analytics'],
    tags: ['reporte', 'ventas', 'ingresos', 'cobranza', 'margen', 'costo', 'cartera', 'campañas', 'kpi']
  },

  // ─── GASTOS Y ESTADO DE RESULTADOS ───────────────────────────────────────────
  {
    id: 'expenses-list',
    routePatterns: ['/admin/expenses'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Gastos',
    viewType: 'list',
    level: 'basico',
    isNew: true,
    summary: 'Registra la renta, los servicios y demás gastos de operación para saber cuánto gana tu negocio cada mes.',
    description: 'Listado de los gastos de operación de la empresa: renta, luz, internet, publicidad, honorarios y cualquier pago que no pase por una orden de compra. Muestra totales por estado, filtros por estado, categoría y fechas, y exportación a CSV.',
    importance: 'Las órdenes de compra solo registran lo que compras para vender o para tu inventario. Sin los gastos de operación, el estado de resultados mostraría una utilidad mayor a la real.',
    tips: [
      'Las compras de mercancía van en una orden de compra, no como gasto: así alimentan el inventario y no se cuentan dos veces.',
      'Un gasto pasa por Borrador → Aprobado → Pagado. Solo los pagados cuentan en el estado de resultados.',
      'Usa «Marcar pagado» en el listado para registrar el pago sin abrir el gasto; la fecha de pago será la del gasto.',
      'Filtra por categoría y exporta el CSV para entregar a tu contador el detalle de un concepto.',
      'Archivar un gasto lo saca del listado y de los reportes; si fue un error de captura, cancélalo para dejar constancia.'
    ],
    relatedModules: [
      { label: 'Nuevo gasto', route: '/admin/expenses/create' },
      { label: 'Categorías de gasto', route: '/admin/expense-categories' },
      { label: 'Presupuestos de gasto', route: '/admin/expense-budgets' },
      { label: 'Estado de resultados', route: '/admin/reports/profit-loss' }
    ],
    relatedArticles: ['expenses-create', 'expense-categories-list', 'expense-budgets', 'profit-loss-report'],
    tags: ['gastos', 'egresos', 'renta', 'servicios', 'proveedores', 'comprobante', 'csv']
  },
  {
    id: 'expenses-create',
    routePatterns: ['/admin/expenses/create', '/admin/expenses/:id'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Registrar un gasto',
    viewType: 'create',
    level: 'basico',
    isNew: true,
    summary: 'Captura un gasto con su categoría, proveedor, IVA y folio, y márcalo como pagado para que cuente en tu resultado.',
    description: 'Formulario para registrar o editar un gasto: descripción, fecha, categoría, proveedor, proyecto, método de pago, subtotal, IVA, moneda, folio del comprobante, estado y notas. Desde el menú del detalle se aprueba, se marca como pagado, se cancela o se regresa a borrador.',
    importance: 'Cada gasto bien clasificado hace que el estado de resultados muestre en qué se va el dinero. La fecha de pago decide en qué mes cuenta.',
    tips: [
      'El total es subtotal + IVA. El botón «Calcular IVA 16 %» llena el impuesto a partir del subtotal.',
      'Si marcas el gasto como pagado y no capturas la fecha de pago, se usa la fecha del gasto.',
      'Liga el gasto a un proyecto para conocer cuánto te costó cada proyecto.',
      'Captura el folio de la factura del proveedor en «Folio o comprobante» para encontrarla después.',
      'Regresar un gasto pagado a borrador borra su fecha de pago y lo saca del estado de resultados.'
    ],
    fields: [
      { label: 'Descripción', required: true, type: 'text', description: 'Qué se pagó.', tip: 'Ejemplo: «Renta de oficina de marzo».' },
      { label: 'Fecha del gasto', required: true, type: 'date', description: 'Fecha del comprobante o del cargo.' },
      { label: 'Categoría', required: false, type: 'relation', description: 'Concepto con que se agrupa en el estado de resultados.', tip: 'Sin categoría, el gasto aparece como «Sin categoría».' },
      { label: 'Proveedor', required: false, type: 'relation', description: 'Contacto al que se le pagó.' },
      { label: 'Proyecto', required: false, type: 'relation', description: 'Proyecto al que se carga el gasto.' },
      { label: 'Método de pago', required: false, type: 'relation', description: 'Cómo se pagó: transferencia, efectivo, tarjeta…' },
      { label: 'Subtotal', required: true, type: 'number', description: 'Importe sin impuestos. No puede ser negativo.' },
      { label: 'Impuestos (IVA)', required: false, type: 'number', description: 'IVA del gasto.' },
      { label: 'Moneda', required: false, type: 'text', description: 'Código de tres letras. Por omisión, la moneda de la empresa.' },
      { label: 'Estado', required: true, type: 'select', description: 'Borrador, Aprobado, Pagado o Cancelado.' },
      { label: 'Fecha de pago', required: false, type: 'date', description: 'Solo para gastos pagados; decide el mes en que cuentan.' },
      { label: 'Folio o comprobante', required: false, type: 'text', description: 'Número de factura, ticket o recibo.' }
    ],
    process: [
      { step: 1, title: 'Captura el gasto', description: 'Descripción, fecha, importe y categoría. Queda en borrador.' },
      { step: 2, title: 'Apruébalo', description: 'Opcional: márcalo como aprobado cuando alguien autorice el pago.' },
      { step: 3, title: 'Márcalo como pagado', description: 'Desde el menú del detalle o desde el listado. Desde ese momento cuenta en el estado de resultados.' }
    ],
    faqs: [
      { question: '¿Puedo registrar un gasto en dólares?', answer: 'Puedes capturar la moneda en el gasto, pero el estado de resultados suma los importes tal como se capturaron, sin convertirlos. Conviene registrar el gasto en la moneda de la empresa.' },
      { question: '¿Quién puede registrar gastos?', answer: 'Cualquier miembro del equipo de la empresa puede registrar y editar gastos.' }
    ],
    relatedModules: [
      { label: 'Gastos', route: '/admin/expenses' },
      { label: 'Categorías de gasto', route: '/admin/expense-categories' }
    ],
    relatedArticles: ['expenses-list', 'profit-loss-report'],
    tags: ['gasto', 'registrar', 'iva', 'factura', 'folio', 'pagado', 'aprobar']
  },
  {
    id: 'expense-categories-list',
    routePatterns: ['/admin/expense-categories', '/admin/expense-categories/create', '/admin/expense-categories/:id'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Categorías de gasto',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Define los conceptos con que agrupas tus gastos: renta, servicios, publicidad, honorarios.',
    description: 'Catálogo de categorías de gasto de la empresa, con nombre, descripción y un color para identificarlas. El estado de resultados desglosa los gastos pagados por categoría.',
    importance: 'Con pocas categorías bien elegidas, el estado de resultados muestra de un vistazo qué conceptos pesan más en tu gasto.',
    tips: [
      'Empieza con pocas categorías (Renta, Servicios, Publicidad, Honorarios, Otros) y crea más solo cuando las necesites.',
      'El nombre no se puede repetir entre las categorías activas de la empresa.',
      'Archivar una categoría no cambia los gastos que ya la usan; solo deja de aparecer al capturar gastos nuevos.',
      'Desde el menú del detalle, «Ver gastos de esta categoría» abre el listado ya filtrado.'
    ],
    fields: [
      { label: 'Nombre', required: true, type: 'text', description: 'Nombre del concepto.', tip: 'Ejemplos: «Renta», «Luz y agua», «Publicidad digital».' },
      { label: 'Color', required: false, type: 'select', description: 'Color con que se identifica en el listado.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Qué gastos agrupa.' }
    ],
    relatedModules: [
      { label: 'Gastos', route: '/admin/expenses' },
      { label: 'Estado de resultados', route: '/admin/reports/profit-loss' }
    ],
    relatedArticles: ['expenses-list', 'profit-loss-report'],
    tags: ['categorías', 'gastos', 'conceptos', 'catálogo']
  },
  {
    id: 'profit-loss-report',
    routePatterns: ['/admin/reports/profit-loss'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Estado de resultados',
    viewType: 'analytics',
    level: 'intermedio',
    isNew: true,
    summary: 'Cuánto cobraste, cuánto pagaste a proveedores y en gastos, y cuánto te quedó, mes por mes.',
    description: 'Estado de resultados en base de caja para el periodo que elijas: ingresos cobrados, compras pagadas a proveedores, gastos pagados y resultado por mes, con totales, desglose de gastos por categoría y exportación a CSV.',
    importance: 'Es la forma más rápida de saber si el negocio gana o pierde dinero y en qué conceptos se va el gasto, sin esperar el cierre contable.',
    tips: [
      'Ingresos = cobrado neto de devoluciones (con IVA), igual que en el reporte de ventas.',
      'Compras = pagos registrados en órdenes de compra, en la fecha del pago.',
      'Gastos = gastos en estado «Pagado», por su total con IVA, en el mes de su fecha de pago.',
      'Si el reporte de ventas no está disponible, el estado de resultados muestra solo los gastos y avisa.',
      'Exporta el CSV para compartirlo con tu contador: incluye una columna por categoría de gasto.'
    ],
    faqs: [
      { question: '¿Por qué no aparece un gasto que capturé?', answer: 'Solo cuentan los gastos pagados. Revisa que esté en estado «Pagado» y que su fecha de pago caiga en el periodo.' },
      { question: '¿Es lo mismo que mi estado de resultados contable?', answer: 'No. Es un reporte en base de caja: cuenta el dinero cuando entra o sale. La contabilidad fiscal usa otros criterios (devengado, depreciaciones, IVA acreditable).' }
    ],
    relatedModules: [
      { label: 'Gastos', route: '/admin/expenses' },
      { label: 'Reporte de ventas', route: '/admin/reports/sales' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    relatedArticles: ['sales-report', 'expenses-list', 'expense-categories-list', 'expense-budgets'],
    tags: ['estado de resultados', 'utilidad', 'pérdidas y ganancias', 'gastos', 'ingresos', 'reporte']
  },
  {
    id: 'sales-targets',
    routePatterns: ['/admin/sales-targets'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Metas de venta',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Define cuánto quieres vender cada mes y sabe a tiempo si vas a llegar.',
    description: 'Una meta mensual para toda la empresa y otra para cada persona del equipo. Junto a cada una ves lo vendido, el porcentaje de avance, cuánto falta y cuánto hay que vender por día hábil para llegar. La meta de la empresa y la tuya aparecen también en el dashboard.',
    importance: 'El reporte de ventas te dice cuánto llevas; la meta te dice si es suficiente. Ver el ritmo necesario por día permite corregir a mitad de mes, no cuando ya cerró.',
    tips: [
      'Lo vendido es lo cobrado menos reembolsos, con IVA: la misma cifra «Cobrado neto» del reporte de ventas. Captura la meta también con IVA.',
      'Una venta cuenta para el «Vendedor» de la orden, que al crearla es quien la captura. Si capturaste la venta de otra persona, un owner o administrador la reasigna con «Cambiar vendedor» en la orden.',
      'Los pedidos de la tienda en línea suman a la empresa, pero a ningún vendedor.',
      'Usa «Copiar del mes anterior» y ajusta solo lo que cambia, por ejemplo en temporada alta.',
      'La meta de la empresa no se calcula sumando las del equipo: puedes pedir un poco más en las individuales para tener margen.'
    ],
    process: [
      { step: 1, title: 'Elige el mes', description: 'Abre Ventas/Compras → Metas de venta. Empieza en el mes en curso; con las flechas cambias de mes.' },
      { step: 2, title: 'Captura las metas', description: 'Escribe la de «Toda la empresa» y, si quieres, la de cada persona. Déjala vacía para no ponerle meta.' },
      { step: 3, title: 'Guarda', description: 'Desde ese momento cada quien ve su avance en el dashboard.' },
      { step: 4, title: 'Revisa el ritmo', description: '«Por debajo del ritmo» significa que lo vendido no alcanza lo que tocaba a los días hábiles que ya pasaron.' }
    ],
    faqs: [
      { question: '¿Quién ve las metas?', answer: 'El owner y los administradores ven y editan todas. Cada miembro ve la de la empresa y la suya, no las de sus compañeros.' },
      { question: '¿Por qué una venta confirmada no suma?', answer: 'Porque todavía no se cobra. Suma en el mes en que registras el cobro, igual que en el reporte de ventas.' },
      { question: '¿Cuentan los sábados?', answer: 'Las ventas del fin de semana sí suman. El ritmo por día se calcula de lunes a viernes, sin descontar días festivos.' },
      { question: 'Cambié el vendedor de una orden ya cobrada, ¿qué pasa con las metas?', answer: 'Todo lo cobrado de esa orden pasa al vendedor nuevo, también el de meses anteriores. La meta de la empresa no cambia.' },
      { question: '¿Calcula comisiones?', answer: 'No. Solo compara lo vendido contra la meta.' }
    ],
    relatedModules: [
      { label: 'Reporte de ventas', route: '/admin/reports/sales' },
      { label: 'Dashboard', route: '/admin' },
      { label: 'Equipo', route: '/admin/team' }
    ],
    relatedArticles: ['sales-report', 'orders-list', 'receivables-aging'],
    tags: ['metas', 'objetivos', 'vendedores', 'ventas', 'avance', 'ritmo', 'cuota']
  },
  {
    id: 'expense-budgets',
    routePatterns: ['/admin/expense-budgets'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Presupuestos de gasto',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Define cuánto puedes gastar por categoría cada mes y entérate antes de pasarte.',
    description: 'Cuadrícula de categorías de gasto por los doce meses del año. En cada celda capturas el presupuesto del mes y debajo ves lo ejercido (gastos pagados con IVA) con el porcentaje usado. El botón «Copiar del mes anterior» repite los montos del mes previo en el mes que elijas.',
    importance: 'El estado de resultados te dice cuánto gastaste; el presupuesto te dice si eso estuvo bien. Con un tope por categoría sabes a mitad de mes cuánto te queda para publicidad, papelería o mantenimiento, y no te enteras de que te pasaste hasta el cierre.',
    tips: [
      'Lo ejercido es la misma cifra del estado de resultados: gastos en estado «Pagado», con IVA, en el mes de su fecha de pago. Captura el presupuesto también con IVA.',
      'Verde es menos del 80 %, ámbar desde el 80 % y rojo al llegar al 100 % del presupuesto del mes.',
      'La campana avisa al owner y a los administradores cuando una categoría llega al 80 % y otra vez al 100 % del mes en curso.',
      'Empieza por las categorías que más se te van de las manos (publicidad, viáticos, mantenimiento); no hace falta presupuestar todas.',
      'Captura enero, revisa los montos y usa «Copiar del mes anterior» mes por mes: en pocos clics tienes el año completo.',
      'Para quitar un presupuesto deja la celda vacía y guarda.'
    ],
    process: [
      { step: 1, title: 'Crea tus categorías', description: 'Si todavía no las tienes, da de alta renta, servicios, publicidad… en Categorías de gasto.' },
      { step: 2, title: 'Captura los montos', description: 'Escribe el presupuesto de cada categoría en el mes que corresponde. Las celdas con cambios se marcan en azul.' },
      { step: 3, title: 'Guarda', description: 'Pulsa «Guardar cambios». Desde ese momento el estado de resultados muestra la columna de presupuesto.' },
      { step: 4, title: 'Da seguimiento', description: 'Revisa el porcentaje usado debajo de cada monto o en el estado de resultados, y atiende los avisos de la campana.' }
    ],
    faqs: [
      { question: '¿Quién puede editar el presupuesto?', answer: 'Solo el owner y los administradores de la empresa. El resto del equipo puede consultarlo.' },
      { question: '¿Cuentan los gastos aprobados que aún no pago?', answer: 'No. Igual que en el estado de resultados, solo cuentan los gastos pagados. Un gasto aprobado es un compromiso, todavía no sale dinero.' },
      { question: '¿El presupuesto bloquea nuevos gastos?', answer: 'No. Es una herramienta de control: avisa, pero nunca impide registrar un gasto.' }
    ],
    relatedModules: [
      { label: 'Estado de resultados', route: '/admin/reports/profit-loss' },
      { label: 'Gastos', route: '/admin/expenses' },
      { label: 'Categorías de gasto', route: '/admin/expense-categories' }
    ],
    relatedArticles: ['profit-loss-report', 'expenses-list', 'expense-categories-list'],
    tags: ['presupuesto', 'gastos', 'control', 'tope', 'categorías', 'aviso', 'ejercido']
  },
  {
    id: 'pricelists',
    routePatterns: ['/admin/pricelists', '/admin/pricelists/create', '/admin/pricelists/:id'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Listas de precios por cliente y por volumen',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Da a cada cliente su precio y premia las compras grandes con escalones por volumen, sin cambiar el precio a mano en cada orden.',
    description: 'Una lista de precios guarda, por producto, el precio que aplica desde cierta cantidad (por ejemplo: 1 a 9 piezas a $100, desde 10 a $90 y desde 50 a $80). La asignas a un cliente desde su ficha en Contactos, o marcas una como predeterminada para todos los clientes sin lista. Al capturar una orden de venta, la línea toma el precio de la lista en cuanto eliges el producto y lo ajusta si cambias la cantidad.',
    importance: 'Distribuidores, mayoristas y negocios con clientes frecuentes suelen tener precios distintos para cada tipo de cliente. Sin listas, cada vendedor recuerda o calcula el precio a mano y se cuelan errores y descuentos de más. Con la lista, el precio correcto sale solo y queda igual para todo el equipo.',
    tips: [
      'El precio de la línea sigue este orden: lista asignada al cliente, luego la lista predeterminada de la empresa y, si ninguna tiene el producto, el precio de venta del producto.',
      'Cada renglón es un escalón: el precio aplica desde la cantidad mínima. Si la orden lleva 25 piezas y tienes escalones desde 1, 10 y 50, se usa el de 10.',
      'La lista sugiere, no obliga: si cambias el precio o el descuento a mano en la línea, Flowbit ya no lo sobrescribe al cambiar la cantidad.',
      'Usa la vigencia para promociones: un escalón con fechas solo aplica en órdenes cuya fecha cae dentro de ese rango.',
      'Solo el owner y los administradores crean listas, capturan precios y las asignan a clientes. El resto del equipo las ve aplicadas en sus órdenes.',
      'Las listas aplican en órdenes de venta del panel. El punto de venta y la tienda en línea siguen usando el precio del producto.'
    ],
    process: [
      { step: 1, title: 'Crea la lista', description: 'En Ventas / Compras › Listas de precios, pulsa «Nueva lista» y ponle un nombre como «Mayoreo».' },
      { step: 2, title: 'Captura los precios', description: 'Dentro de la lista, pulsa «Editar precios», agrega un renglón por producto y cantidad mínima, y guarda.' },
      { step: 3, title: 'Asígnala', description: 'Abre al cliente en Contactos y elige la lista en la tarjeta «Lista de precios». O marca la lista como predeterminada.' },
      { step: 4, title: 'Vende', description: 'Crea una orden de venta para ese cliente: al agregar el producto, el precio sale de su lista y debajo verás de qué lista vino.' }
    ],
    faqs: [
      { question: '¿Qué pasa con las órdenes que ya capturé?', answer: 'Nada. La lista solo sugiere el precio al agregar o editar una línea; las líneas guardadas conservan su precio.' },
      { question: '¿Puedo dar un descuento en lugar de un precio fijo?', answer: 'Sí. Cada renglón tiene precio y % de descuento; la línea de la orden toma los dos. Si solo quieres descuento, deja el precio base y captura el porcentaje.' },
      { question: '¿Un cliente puede tener dos listas?', answer: 'No. Cada cliente tiene una lista por empresa. Si quieres combinar precios, agrégalos a la misma lista.' },
      { question: '¿Y si archivo una lista?', answer: 'Deja de aplicarse en órdenes nuevas y sus clientes vuelven a la predeterminada. Puedes restaurarla cuando quieras.' }
    ],
    relatedModules: [
      { label: 'Listas de precios', route: '/admin/pricelists' },
      { label: 'Contactos', route: '/admin/partners' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    relatedArticles: ['orders-create', 'partners-detail', 'products-list'],
    tags: ['lista de precios', 'mayoreo', 'precio por cliente', 'descuento por volumen', 'escalones', 'tarifa']
  },
  {
    id: 'services',
    routePatterns: ['/admin/services', '/admin/services/create', '/admin/services/:id'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Servicios: contratos con cobro recurrente',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Registra el contrato de cada cliente una vez y deja que Flowbit prepare la orden de venta de cada periodo: semanal, mensual, anual o lo que hayan pactado.',
    description: 'Un servicio es el contrato de un cliente con tu empresa: tiene número de contrato, vigencia, vendedor, tipo de servicio y una tarifa base que se cobra cada periodo. Mientras el servicio está activo, Flowbit genera el primer día de cada periodo una orden de venta en borrador con la tarifa y los cargos extra del contrato. Tú la revisas, la confirmas y la cobras como cualquier otra orden. La ficha del servicio reúne los conceptos, los cargos por periodo con su orden y el historial de activaciones, cambios de tarifa, pausas, renovaciones y cancelaciones.',
    importance: 'Quien cobra una iguala, una renta, un plan de soporte o una suscripción repite la misma orden cada mes, y basta un olvido para dejar de cobrar un periodo. Con el contrato registrado, el cargo sale solo, con el precio pactado y a nombre del vendedor correcto. Además sabes cuánto ingreso recurrente tienes y qué contratos están por terminar, a tiempo para renovarlos.',
    tips: [
      'Antes del primer servicio crea su tarifa: en Productos, marca «Es una tarifa de servicio». Solo esos productos aparecen como tarifa base, y una tarifa no lleva inventario.',
      'El precio se copia al contrato. Cambiar después el precio del producto no mueve los servicios que ya existen: para eso está «Cambiar tarifa», con fecha de vigencia.',
      'Los periodos corren desde la fecha de inicio: un contrato mensual que empieza el 15 cobra del 15 al 14. No hay prorrateo; si la fecha de fin cae a medio periodo, el formulario te avisa que el último se cobra completo.',
      'La orden de cada periodo nace en borrador y no se cobra hasta que alguien la confirma. Revisa «Cargos por revisar» en el listado, en el dashboard o en la campana.',
      'Deja vacío el número de contrato para usar el folio consecutivo (CT-000001), o escribe el del contrato firmado. No se repite dentro de la empresa.',
      'Al pausar un servicio se detienen los cargos; al reanudarlo, los periodos que pasaron en pausa no se cobran.',
      'Cancelar pide un motivo y no toca las órdenes ya generadas: revísalas en la ficha y cancela las que no correspondan.',
      'Todo el equipo ve los servicios y puede crearlos en borrador. Solo el owner y los administradores activan, cambian la tarifa, pausan, renuevan, cancelan y usan «Generar ahora».',
      'Una orden normal del mismo cliente (una instalación, un extra) se liga al servicio desde la propia orden, en la tarjeta «Servicio».',
      'El precio del contrato manda: las órdenes de un servicio no aplican listas de precios ni cupones.'
    ],
    fields: [
      { label: 'Nombre del servicio', required: true, type: 'text', description: 'Título corto para reconocerlo en listados y avisos.', tip: 'Incluye qué es y dónde: «Internet oficina matriz».' },
      { label: 'Número de contrato', required: false, type: 'text', description: 'Folio del contrato. Vacío, Flowbit asigna el consecutivo de la empresa.' },
      { label: 'Cliente', required: true, type: 'relation', description: 'Contacto al que se le cobra. Queda fijo al activar el servicio.' },
      { label: 'Tipo de servicio', required: false, type: 'relation', description: 'Clasificación del catálogo Tipos de servicio. Al elegirlo propone su periodicidad y su tarifa sugeridas.' },
      { label: 'Vendedor', required: false, type: 'relation', description: 'A quién se atribuyen las órdenes del servicio. Al crear es quien lo registra; solo owner y administradores lo reasignan.' },
      { label: 'Inicio y fin del contrato', required: true, type: 'date', description: 'Vigencia. El primer cargo sale en la fecha de inicio; la vigencia se extiende con «Renovar contrato».' },
      { label: 'Se cobra', required: true, type: 'select', description: 'Periodicidad: semanal, quincenal, mensual, bimestral, trimestral, semestral o anual.' },
      { label: 'Días para pagar', required: false, type: 'number', description: 'Plazo de pago de cada orden; define su fecha de vencimiento.' },
      { label: 'Tarifa y cargos extra', required: true, type: 'relation', description: 'Conceptos que se cobran cada periodo, con precio sin impuestos e IVA. Exactamente uno es la tarifa base.' },
      { label: 'Avisar del vencimiento (días antes)', required: false, type: 'number', description: 'Con cuánta anticipación avisa Flowbit que el contrato está por terminar. Por defecto, 30 días.' }
    ],
    process: [
      { step: 1, title: 'Crea la tarifa', description: 'En Inventario › Productos, crea el producto del plan (por ejemplo «Plan soporte mensual»), ponle su precio y marca «Es una tarifa de servicio».' },
      { step: 2, title: 'Registra el servicio', description: 'En Ventas / Compras › Servicios, pulsa «Nuevo servicio» y captura cliente, vigencia, periodicidad y tarifa. Agrega cargos extra si el contrato los incluye.' },
      { step: 3, title: 'Actívalo', description: 'Un owner o administrador elige «Activar servicio» en el menú de la ficha (o «Activar al guardar» en el alta). Desde ese momento se generan los cargos.' },
      { step: 4, title: 'Revisa y confirma cada cargo', description: 'El primer día de cada periodo aparece una orden en borrador en «Cargos por periodo». Ábrela, confírmala y registra el cobro.' },
      { step: 5, title: 'Renueva o cancela', description: 'Cuando el contrato se acerque a su fin, usa «Renovar contrato» para poner una nueva fecha de fin. Si el cliente se va, «Cancelar servicio» pide el motivo y detiene los cargos.' }
    ],
    wizard: {
      id: 'wizard-first-service',
      title: 'Tu primer servicio con cobro recurrente',
      description: 'De la tarifa al primer cargo confirmado.',
      estimatedMinutes: 10,
      steps: [
        {
          id: 'rate',
          title: 'Crea la tarifa',
          description: 'La tarifa es un producto marcado como tarifa de servicio. Su precio de venta es el que se propone al agregarla a un contrato.',
          action: { label: 'Ir a Productos', route: '/admin/products' },
          checklist: ['Crea el producto con su precio sin impuestos', 'Marca «Es una tarifa de servicio»'],
          tip: 'Una tarifa por plan: «Plan básico», «Plan empresarial». El precio de cada cliente se ajusta en su contrato.'
        },
        {
          id: 'type',
          title: 'Define el tipo de servicio (opcional)',
          description: 'Los tipos agrupan tus servicios y sugieren periodicidad y tarifa al capturar.',
          action: { label: 'Ir a Tipos de servicio', route: '/admin/service-types' },
          checklist: ['Crea un tipo como «Soporte técnico»', 'Elige su periodicidad y tarifa sugeridas']
        },
        {
          id: 'contract',
          title: 'Registra el contrato',
          description: 'Captura cliente, vigencia, periodicidad y tarifa. Revisa el aviso de cuántos cargos generará el contrato.',
          action: { label: 'Nuevo servicio', route: '/admin/services/create' },
          checklist: ['Elige cliente y fechas de inicio y fin', 'Elige cómo se cobra', 'Agrega la tarifa base y, si aplica, cargos extra'],
          warning: 'Cliente, vigencia, periodicidad y moneda quedan fijos al activar. Revísalos antes.'
        },
        {
          id: 'activate',
          title: 'Activa el servicio',
          description: 'Solo el owner y los administradores activan. Si la fecha de inicio ya llegó, el primer cargo se genera en la siguiente hora o de inmediato con «Generar ahora».',
          checklist: ['Abre la ficha y elige «Activar servicio»', 'Comprueba «Próximo cargo» en la ficha']
        },
        {
          id: 'charge',
          title: 'Confirma el primer cargo',
          description: 'En «Cargos por periodo» verás la orden en borrador. Ábrela, revísala y confírmala para poder cobrarla.',
          action: { label: 'Ver servicios', route: '/admin/services' },
          checklist: ['Abre la orden del periodo', 'Confírmala', 'Registra el cobro cuando el cliente pague'],
          tip: 'Activa los avisos «Cargo de un servicio por revisar» y «Servicio por vencer» en Sistema › Notificaciones para recibirlos por correo.'
        }
      ]
    },
    faqs: [
      { question: '¿Flowbit cobra solo al cliente?', answer: 'No. Flowbit prepara la orden de venta de cada periodo en borrador. Una persona la confirma y registra el cobro cuando el cliente paga, igual que en cualquier orden.' },
      { question: '¿Qué pasa si nadie confirma la orden?', answer: 'Se queda en borrador y cuenta como «cargo por revisar» en el listado, el dashboard y la campana hasta que se confirma o se cancela.' },
      { question: '¿Cómo cambio el precio de un contrato activo?', answer: 'Con «Cambiar tarifa» en el menú de la ficha: capturas el nuevo precio y desde cuándo aplica. Vale para los cargos cuyo periodo inicia en esa fecha o después; las órdenes ya generadas no cambian.' },
      { question: 'Cancelé por error la orden de un periodo, ¿se pierde el cargo?', answer: 'No. El cargo queda como cancelado y un owner o administrador puede usar «Regenerar» en la ficha para crear de nuevo su orden, con la tarifa vigente en ese periodo.' },
      { question: '¿Qué pasa cuando llega la fecha de fin?', answer: 'Cobrado el último periodo ya no se generan cargos y el servicio pasa a «Terminado». Se puede renovar en cualquier momento con una nueva fecha de fin.' },
      { question: '¿Se renueva solo?', answer: 'No. Flowbit avisa antes del vencimiento y la renovación la hace un owner o administrador. Cada renovación queda en el historial.' },
      { question: '¿Cómo se calcula el ingreso recurrente mensual?', answer: 'Suma los conceptos de los servicios activos, sin impuestos, llevados a un mes: lo semanal se multiplica por 52 y se divide entre 12, y lo anual se divide entre 12. Los servicios pausados no cuentan y cada moneda se muestra por separado.' },
      { question: '¿Puedo crear el servicio desde el CRM?', answer: 'Sí. Al marcar un lead como ganado, Flowbit pregunta si quieres crear el servicio y abre el alta con el cliente y el nombre del lead ya puestos. La ficha del lead ganado conserva el botón «Crear servicio».' }
    ],
    relatedModules: [
      { label: 'Servicios', route: '/admin/services' },
      { label: 'Tipos de servicio', route: '/admin/service-types' },
      { label: 'Productos', route: '/admin/products' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    relatedArticles: ['service-types', 'products-create', 'orders-detail', 'crm-leads-detail', 'email-notifications'],
    tags: ['servicios', 'contrato', 'cobro recurrente', 'suscripción', 'iguala', 'renta', 'mensualidad', 'tarifa', 'renovación', 'MRR', 'ingreso recurrente']
  },
  {
    id: 'service-types',
    routePatterns: ['/admin/service-types', '/admin/service-types/create', '/admin/service-types/:id'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Tipos de servicio',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Clasifica tus contratos (internet, soporte, renta de equipo) y ahorra captura con una periodicidad y una tarifa sugeridas.',
    description: 'El catálogo de tipos de servicio agrupa los contratos de la empresa. Cada tipo tiene nombre, descripción, una periodicidad sugerida y, si quieres, una tarifa sugerida. Al elegir el tipo en un servicio nuevo, Flowbit propone esos valores y tú los ajustas para ese cliente.',
    importance: 'Con tipos bien definidos filtras el listado de servicios por línea de negocio y todo el equipo captura los contratos de la misma forma, sin recordar qué tarifa o periodicidad lleva cada uno.',
    tips: [
      'Crea un tipo por línea de negocio, no por cliente: «Soporte técnico», «Hospedaje», «Renta de equipo».',
      'La periodicidad y la tarifa del tipo solo son una sugerencia: cada servicio guarda las suyas y cambiar el tipo después no altera los contratos que ya existen.',
      'En «Tarifa sugerida» solo aparecen los productos marcados como tarifa de servicio.',
      'Solo el owner y los administradores crean y editan tipos; todo el equipo los usa al registrar servicios.',
      'Un tipo archivado deja de ofrecerse en servicios nuevos; los que ya lo usan lo conservan.'
    ],
    fields: [
      { label: 'Nombre', required: true, type: 'text', description: 'Cómo se llama esta clase de servicio.', tip: 'Por ejemplo: Internet, Soporte técnico, Renta de equipo.' },
      { label: 'Periodicidad sugerida', required: false, type: 'select', description: 'Cada cuánto se cobra normalmente este tipo de servicio.' },
      { label: 'Tarifa sugerida (opcional)', required: false, type: 'relation', description: 'Producto tarifa que se propone como tarifa base al elegir el tipo.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Qué incluye este tipo de servicio.' }
    ],
    relatedModules: [
      { label: 'Tipos de servicio', route: '/admin/service-types' },
      { label: 'Servicios', route: '/admin/services' },
      { label: 'Productos', route: '/admin/products' }
    ],
    relatedArticles: ['services', 'products-create'],
    tags: ['tipos de servicio', 'catálogo', 'servicios', 'periodicidad', 'tarifa']
  },
  {
    id: 'receivables-aging',
    routePatterns: ['/admin/reports/receivables', '/admin/reports/receivables/:partnerId'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Cuentas por cobrar y por pagar',
    viewType: 'analytics',
    level: 'basico',
    isNew: true,
    summary: 'Quién te debe, cuánto y desde cuándo, con el estado de cuenta de cada cliente listo para enviar.',
    description: 'La antigüedad de saldos agrupa lo que te deben tus clientes (o lo que debes a tus proveedores) en columnas: al corriente, 1 a 30, 31 a 60, 61 a 90 y más de 90 días de atraso. Desde cada contacto abres su estado de cuenta: ventas, cobros, devoluciones y reembolsos en orden cronológico con el saldo acumulado.',
    importance: 'Cobrar a tiempo es tan importante como vender. Este reporte te dice a quién llamar primero: un saldo con más de 90 días es mucho más difícil de recuperar que uno de 15. El estado de cuenta evita discusiones con el cliente porque muestra cada cargo y cada abono.',
    tips: [
      'Captura la «Fecha de pago» al crear la orden: es la que define cuándo vence. Si la dejas vacía, la orden vence el día que se confirma.',
      'Usa «Solo con saldo vencido» para armar tu lista de cobranza del día.',
      'Cambia a «Por pagar (proveedores)» para ver tus compras pendientes de pago con la misma antigüedad.',
      'Imprime el estado de cuenta (o guárdalo como PDF) y envíalo al cliente antes de llamarle.',
      'Las cifras salen del libro de cobros: al registrar un abono en la orden, el reporte se actualiza solo.',
      'Captura el «Límite de crédito» en la ficha del cliente (0 = sin límite). La ficha y las órdenes de venta muestran el badge «Vencido» con el monto atrasado y un aviso ámbar cuando el saldo abierto más la venta nueva rebasa el límite.',
      'El badge «Vencido» también aparece en el listado de Contactos y en el selector de clientes del punto de venta: antes de venderle a crédito, revisa si ya te debe.',
      'Si quieres que el límite de crédito sea una regla y no solo un aviso, activa «Bloquear órdenes que excedan el límite de crédito» en Configuración (solo owner o admin). Un owner o admin puede autorizar una venta puntual con «Confirmar de todos modos».'
    ],
    process: [
      { step: 1, title: 'Revisa el total vencido', description: 'Las tarjetas superiores muestran cuánto está al corriente, cuánto vencido y cuánto tiene más de 90 días.' },
      { step: 2, title: 'Ordena tu cobranza', description: 'La tabla lista a los clientes de mayor a menor saldo. Las columnas en rojo son las más urgentes.' },
      { step: 3, title: 'Abre el estado de cuenta', description: 'Haz clic en el cliente para ver sus órdenes abiertas, sus movimientos y el saldo acumulado.' },
      { step: 4, title: 'Comparte y registra el cobro', description: 'Imprime o exporta el estado de cuenta. Cuando el cliente pague, registra el cobro en la orden.' }
    ],
    faqs: [
      {
        question: '¿Cómo se calcula el vencimiento de una orden?',
        answer: 'Con la «Fecha de pago» de la orden. Si no la tiene, se usa la fecha de confirmación. Los días de atraso se cuentan desde esa fecha hasta hoy.'
      },
      {
        question: '¿Por qué una orden no aparece en el reporte?',
        answer: 'Solo aparecen órdenes confirmadas que tienen saldo. Los borradores, las canceladas, las pagadas y las condonadas no cuentan como saldo pendiente.'
      },
      {
        question: '¿Qué pasa con las órdenes en dólares u otra moneda?',
        answer: 'Se convierten a la moneda de la empresa con el tipo de cambio capturado en la orden, igual que en el reporte de ventas.'
      },
      {
        question: '¿Por qué una devolución aparece como abono y luego un reembolso como cargo?',
        answer: 'La devolución reduce lo que el cliente debe. Si además le regresaste el dinero, ese reembolso se registra como cargo, así que el saldo queda igual que antes de la devolución.'
      },
      {
        question: '¿El límite de crédito impide venderle a un cliente?',
        answer: 'Por defecto no: es solo un aviso. Al capturar una venta, Flowbit suma el saldo abierto del cliente y el total de la orden; si rebasa su límite de crédito, muestra un aviso ámbar junto a los totales, pero puedes guardar y confirmar la orden. Si el owner o un admin activa «Bloquear órdenes que excedan el límite de crédito» en Configuración, esa venta ya no se puede confirmar: el sistema explica cuánto se pasa y solo un owner o admin puede autorizarla con «Confirmar de todos modos». Si el cliente tiene saldo vencido, verás además el badge «Vencido» con el monto, que abre su estado de cuenta.'
      },
      {
        question: '¿El bloqueo por límite de crédito afecta al punto de venta o a las compras?',
        answer: 'No. Solo aplica al confirmar órdenes de venta desde el panel. Los tickets del punto de venta se cobran al momento y no dejan saldo; las compras no generan cuentas por cobrar. Tampoco frena a un cliente que acepta en línea una cotización que ya le compartiste.'
      }
    ],
    relatedModules: [
      { label: 'Cuentas por cobrar', route: '/admin/reports/receivables' },
      { label: 'Cuentas por pagar', route: '/admin/reports/receivables?kind=purchase' },
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Reporte de ventas', route: '/admin/reports/sales' }
    ],
    relatedArticles: ['sales-report', 'orders-detail', 'partners-list'],
    tags: ['cobranza', 'cuentas por cobrar', 'cuentas por pagar', 'antigüedad de saldos', 'estado de cuenta', 'cartera', 'vencido', 'proveedores', 'clientes', 'límite de crédito', 'bloqueo']
  },
  {
    id: 'cash-flow-forecast',
    routePatterns: ['/admin/reports/cash-flow'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '🛒',
    title: 'Flujo de efectivo proyectado',
    viewType: 'analytics',
    level: 'intermedio',
    isNew: true,
    summary: '¿Te alcanza el dinero las próximas semanas? Cobros y pagos esperados, semana por semana, con el saldo que te quedaría.',
    description: 'Proyección de las próximas 4, 8, 12 o 26 semanas a partir de lo que ya registraste: lo que te deben tus clientes en la fecha en que vence, lo que debes a proveedores, los gastos aprobados que aún no pagas y las nóminas calculadas o aprobadas por pagar. Escribes cuánto dinero tienes hoy y Flowbit calcula el saldo al cierre de cada semana, marca en rojo las semanas en que no alcanza y muestra aparte lo que ya venció.',
    importance: 'Un negocio puede tener utilidad y aun así quedarse sin efectivo: basta una venta grande a 60 días y una quincena en medio. El estado de resultados te dice qué pasó; el flujo proyectado te avisa con semanas de anticipación para que adelantes cobros, negocies plazos o pospongas un gasto antes de que sea urgente.',
    tips: [
      'Escribe el saldo inicial sumando bancos y caja. No se guarda en Flowbit, solo se recuerda en tu navegador.',
      'Captura la «Fecha de pago» en tus órdenes de venta y de compra: es la fecha en que el reporte espera el cobro o el pago. Sin ella se usa la fecha de confirmación.',
      'Lo vencido aparece aparte y no se suma a ninguna semana, porque no sabes cuándo lo vas a cobrar. Trabájalo desde Cuentas por cobrar.',
      'Solo cuentan los gastos en estado «Aprobado»: los borradores todavía no son un compromiso y los pagados ya salieron.',
      'La nómina entra por su neto a pagar en la fecha de pago del periodo. Las cuotas del IMSS e INFONAVIT no se incluyen todavía.',
      'Pulsa una semana para ver cada cobro y pago con enlace a su orden, gasto o nómina.',
      'Exporta el CSV y compártelo con tu contador o tu banco cuando pidas una línea de crédito.'
    ],
    process: [
      { step: 1, title: 'Escribe tu saldo de hoy', description: 'Suma lo que tienes en bancos y caja y escríbelo en «Saldo inicial».' },
      { step: 2, title: 'Elige el horizonte', description: '12 semanas es un buen punto de partida; usa 4 para el día a día y 26 para planear.' },
      { step: 3, title: 'Busca la primera semana en rojo', description: 'El aviso superior te dice cuándo el saldo quedaría negativo.' },
      { step: 4, title: 'Actúa con tiempo', description: 'Abre las partidas de esa semana: llama a los clientes, mueve el pago a un proveedor o pospone un gasto aprobado.' }
    ],
    faqs: [
      { question: '¿Por qué una venta no aparece?', answer: 'Solo cuentan las órdenes confirmadas con saldo pendiente. Los borradores, las canceladas, las archivadas, las pagadas y las condonadas no se proyectan.' },
      { question: '¿Usa los presupuestos de gasto?', answer: 'Todavía no. Sumar el presupuesto y además los gastos aprobados contaría dos veces lo mismo. Por ahora el reporte usa solo lo que ya está aprobado.' },
      { question: '¿Quién puede verlo?', answer: 'Solo el owner y los administradores de la empresa.' },
      { question: '¿Qué pasa con las órdenes en otra moneda?', answer: 'Se convierten a la moneda de la empresa con el tipo de cambio de la orden, igual que en Cuentas por cobrar.' }
    ],
    relatedModules: [
      { label: 'Cuentas por cobrar', route: '/admin/reports/receivables' },
      { label: 'Gastos', route: '/admin/expenses' },
      { label: 'Nómina', route: '/admin/payroll' },
      { label: 'Estado de resultados', route: '/admin/reports/profit-loss' }
    ],
    relatedArticles: ['receivables-aging', 'profit-loss-report', 'expenses-list'],
    tags: ['flujo de efectivo', 'liquidez', 'caja', 'proyección', 'cobros', 'pagos', 'tesorería', 'semanas']
  },

  // ─── PICKINGS ─────────────────────────────────────────────────────────────────
  {
    id: 'pickings-list',
    routePatterns: ['/admin/pickings'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '📋',
    title: 'Pickings (Preparación de Pedidos)',
    viewType: 'list',
    description: 'Los pickings son las órdenes de trabajo para preparar y despachar productos de una orden comercial. Representan el proceso físico de selección y verificación de productos en el almacén.',
    importance: 'El módulo de pickings conecta las órdenes comerciales con el inventario físico. Sin completar el picking, el inventario no se actualiza y el pedido no se considera despachado.',
    tips: [
      'Un picking puede estar en: Borrador → En Proceso → Completado.',
      'Asigna el picking al operador de almacén responsable de prepararlo.',
      'Usa el escáner QR/código de barras en la vista de escaneo para verificar líneas rápidamente.',
      'Un picking parcial indica que no se completaron todas las líneas por falta de stock.',
      'Los pickings completados no pueden editarse; si hay un error, contacta al administrador.'
    ],
    process: [
      { step: 1, title: 'Picking Generado (Borrador)', description: 'Se crea automáticamente al confirmar una orden comercial.' },
      { step: 2, title: 'Iniciar Preparación', description: 'El operador cambia el estado a "En Proceso" y comienza a preparar productos.' },
      { step: 3, title: 'Verificar Líneas', description: 'Escanea el código de barras de cada producto para confirmar las cantidades.' },
      { step: 4, title: 'Confirmar o Marcar Parcial', description: 'Si todas las líneas están completas, confirma. Si hay faltantes, registra como parcial.' },
      { step: 5, title: 'Picking Completado', description: 'El inventario se actualiza automáticamente con los movimientos registrados.' }
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Productos', route: '/admin/products' },
      { label: 'Almacenes', route: '/admin/warehouses' }
    ],
    tags: ['picking', 'almacén', 'inventario', 'despacho', 'preparación', 'stock', 'movimientos']
  },
  {
    id: 'pickings-detail',
    routePatterns: ['/admin/pickings/:id'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '📋',
    title: 'Detalle de Picking',
    viewType: 'detail',
    description: 'Vista de un picking específico con sus líneas de productos, cantidades planificadas vs. reales, estado actual y código QR de verificación.',
    importance: 'Permite supervisar el avance de la preparación de pedidos y gestionar excepciones como productos faltantes o cantidades incorrectas.',
    tips: [
      'La columna "Planificado" muestra lo que la orden solicitó; "Real" muestra lo que se preparó.',
      'Si hay diferencia entre planificado y real, el picking se marcará como parcial.',
      'El código QR visible en esta pantalla puede imprimirse para facilitar el escaneo en almacén.',
      'Desde aquí puedes acceder a la vista de escaneo móvil para el operador de almacén.',
      'Los pickings completados no pueden editarse; registra cualquier discrepancia en notas.',
      'En una entrada confirmada, el menú tiene «Imprimir etiquetas»: propone una etiqueta por pieza recibida y puedes cambiar las copias antes de imprimir.'
    ],
    relatedModules: [
      { label: 'Escanear Picking', route: '/admin/pickings/:id/scan' },
      { label: 'Lista de Pickings', route: '/admin/pickings' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    tags: ['picking', 'detalle', 'QR', 'líneas', 'estado', 'cantidades']
  },
  {
    id: 'pickings-scan',
    routePatterns: ['/admin/pickings/:id/scan'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '📋',
    title: 'Escaneo de Picking',
    viewType: 'scan',
    description: 'Vista de escaneo optimizada para dispositivos móviles. Permite verificar los productos de un picking mediante código QR o código de barras directamente en el almacén.',
    importance: 'El escaneo garantiza la precisión en la preparación de pedidos, elimina errores humanos y acelera significativamente el proceso de picking.',
    tips: [
      'Usa un dispositivo móvil para escanear directamente en el almacén.',
      'Escanea el código de barras del producto para localizarlo automáticamente en la lista.',
      'Si el escáner no reconoce el producto, verifica que el código de barras esté en el catálogo.',
      'Puedes ingresar la cantidad manualmente si el escáner no está disponible.',
      'Una vez escaneadas todas las líneas, usa "Confirmar Picking" para completar el proceso.'
    ],
    process: [
      { step: 1, title: 'Abrir vista de escaneo', description: 'Desde el detalle del picking, toca el botón "Escanear" en tu dispositivo móvil.' },
      { step: 2, title: 'Escanear producto', description: 'Apunta la cámara al código de barras del producto; se localiza automáticamente.' },
      { step: 3, title: 'Confirmar cantidad', description: 'Verifica o ajusta la cantidad real preparada del producto escaneado.' },
      { step: 4, title: 'Continuar con siguiente', description: 'Pasa al siguiente producto hasta completar todas las líneas del picking.' },
      { step: 5, title: 'Confirmar picking', description: 'Con todas las líneas verificadas, confirma el picking para actualizar el inventario.' }
    ],
    relatedModules: [
      { label: 'Detalle de Picking', route: '/admin/pickings/:id' },
      { label: 'Productos', route: '/admin/products' }
    ],
    tags: ['picking', 'escaneo', 'QR', 'código de barras', 'almacén', 'móvil', 'scanner']
  },

  // ─── PROYECTOS ────────────────────────────────────────────────────────────────
  {
    id: 'projects-list',
    routePatterns: ['/admin/projects'],
    module: 'projects',
    moduleLabel: 'Proyectos',
    moduleEmoji: '🎯',
    title: 'Proyectos',
    viewType: 'list',
    description: 'Los proyectos son contratos, iniciativas o trabajos que la empresa realiza para un cliente o internamente, con un alcance definido, fechas, responsable y tareas.',
    importance: 'El módulo de proyectos permite planificar, asignar y dar seguimiento a trabajos complejos. El porcentaje de avance se calcula automáticamente basándose en las tareas completadas.',
    tips: [
      'Cada proyecto debe tener un responsable principal y fechas definidas desde el inicio.',
      'Las tareas del proyecto definen el trabajo específico a realizar por el equipo.',
      'El porcentaje de avance se calcula automáticamente en base a tareas completadas.',
      'Vincula el proyecto a un socio (cliente) para mejor trazabilidad comercial.',
      'Usa los tipos de proyecto para clasificar: Desarrollo, Consultoría, Mantenimiento, Implementación.',
      '¿Repites el mismo trabajo con cada cliente? Abre un proyecto parecido y elige «Usar como plantilla» en su menú: se copian sus tareas con las fechas ajustadas.'
    ],
    process: [
      { step: 1, title: 'Crear Proyecto', description: 'Define nombre, tipo, cliente, fechas y responsable del proyecto.' },
      { step: 2, title: 'Agregar Tareas', description: 'Desglosa el trabajo en tareas específicas y asígnalas a los miembros del equipo.' },
      { step: 3, title: 'Activar Proyecto', description: 'Cambia el estado a "Activo" cuando inicie la ejecución real del proyecto.' },
      { step: 4, title: 'Seguimiento y Avance', description: 'Monitorea el progreso en el dashboard y la vista de Gantt.' },
      { step: 5, title: 'Completar y Cerrar', description: 'Marca el proyecto como completado cuando todas las tareas terminen, luego ciérralo.' }
    ],
    relatedModules: [
      { label: 'Crear Proyecto', route: '/admin/projects/create' },
      { label: 'Tareas', route: '/admin/tasks' },
      { label: 'Socios', route: '/admin/partners' }
    ],
    tags: ['proyectos', 'tareas', 'gestión', 'planificación', 'equipo', 'Gantt', 'avance']
  },
  {
    id: 'projects-create',
    routePatterns: ['/admin/projects/create'],
    module: 'projects',
    moduleLabel: 'Proyectos',
    moduleEmoji: '🎯',
    title: 'Crear Proyecto',
    viewType: 'create',
    description: 'Registra un nuevo proyecto definiendo su alcance, responsable, cliente y fechas de inicio y fin.',
    importance: 'Un proyecto bien definido desde el inicio facilita la gestión de tareas, el seguimiento del avance y la comunicación con el cliente. Las fechas son especialmente importantes para la vista de Gantt.',
    tips: [
      'El nombre del proyecto debe ser claro y único para facilitar su identificación en listados.',
      'Define las fechas de inicio y fin desde el principio, aunque sean estimadas; se pueden ajustar.',
      'El tipo de proyecto ayuda a clasificar y filtrar en reportes por categoría de servicio.',
      'Asigna un socio (cliente) para vincular el proyecto a la relación comercial correcta.',
      'Con «Partir de un proyecto existente» copias las tareas de otro proyecto en lugar de capturarlas una por una.',
      'Al cambiar la fecha de inicio, las fechas de las tareas copiadas se recorren los mismos días. Son días naturales: revisa que ninguna entrega caiga en fin de semana.',
      'Arma un proyecto modelo con tu proceso ideal (por ejemplo, «Instalación estándar») y úsalo como punto de partida de los demás.'
    ],
    fields: [
      { label: 'Partir de un proyecto existente', required: false, type: 'relation', description: 'Proyecto del que se copian los datos generales y las tareas con su descripción, prioridad, horas y costo estimados.', tip: 'Abre «tareas por crear» para revisar nombres, responsables y vencimientos antes de guardar.' },
      { label: 'Nombre del Proyecto', required: true, type: 'text', description: 'Nombre identificador del proyecto.', tip: 'Usa un nombre descriptivo: "Implementación ERP Empresa XYZ Q3-2024".' },
      { label: 'Tipo de Proyecto', required: false, type: 'select', description: 'Categoría del proyecto: Desarrollo, Consultoría, Mantenimiento, Implementación, etc.', tip: 'Los tipos se configuran en el catálogo de Tipos de Proyecto; crea los que necesites.' },
      { label: 'Socio / Cliente', required: false, type: 'relation', description: 'Socio para quien se realiza el proyecto (cliente).', tip: 'Vincula el proyecto al cliente para relacionarlo con órdenes y actividades CRM.' },
      { label: 'Responsable', required: false, type: 'relation', description: 'Miembro del equipo encargado de liderar el proyecto.', tip: 'El responsable es el punto de contacto principal y quien reporta el avance.' },
      { label: 'Fecha de Inicio', required: false, type: 'date', description: 'Fecha planificada de inicio del proyecto.', tip: 'Puede ser estimada; actualízala cuando se confirme la fecha real.' },
      { label: 'Fecha de Fin', required: false, type: 'date', description: 'Fecha planificada de entrega o cierre del proyecto.', tip: 'Esta fecha se usa como límite en la vista de Gantt; defínela con el cliente desde el inicio.' },
      { label: 'Descripción / Alcance', required: false, type: 'textarea', description: 'Alcance, objetivos, entregables y restricciones del proyecto.', tip: 'Documenta aquí los detalles del alcance: qué incluye, qué no incluye y criterios de aceptación.' }
    ],
    faqs: [
      { question: '¿Qué no se copia al partir de otro proyecto?', answer: 'El avance, las horas y los costos reales, las notas, las órdenes vinculadas, el enlace público y las tareas canceladas o archivadas. Todas las tareas nuevas quedan sin iniciar.' },
      { question: '¿Quién queda como responsable de las tareas copiadas?', answer: 'La misma persona que en el original. Si desmarcas «Conservar el responsable de cada tarea», o esa persona ya no está entre tus contactos, queda el responsable del proyecto nuevo.' },
      { question: '¿Cambia algo en el proyecto original?', answer: 'No. La copia es independiente: puedes editarla o archivarla sin afectar al original.' }
    ],
    relatedModules: [
      { label: 'Lista de Proyectos', route: '/admin/projects' },
      { label: 'Tareas', route: '/admin/tasks' },
      { label: 'Socios', route: '/admin/partners' }
    ],
    tags: ['proyecto', 'crear', 'nuevo', 'planificación', 'alcance', 'cliente', 'plantilla', 'duplicar', 'copiar']
  },
  {
    id: 'projects-detail',
    routePatterns: ['/admin/projects/:id'],
    module: 'projects',
    moduleLabel: 'Proyectos',
    moduleEmoji: '🎯',
    title: 'Detalle de Proyecto',
    viewType: 'detail',
    description: 'Vista completa de un proyecto con su avance, tareas, equipo asignado y vista de Gantt.',
    importance: 'Centraliza toda la información del proyecto: tareas, equipo, avance y cronograma. Es el centro de operaciones del proyecto.',
    tips: [
      'La vista de Gantt muestra las tareas en un cronograma visual para identificar retrasos.',
      'Cambia el estado del proyecto desde el menú de opciones (Activo, Pausado, Completado).',
      'El avance se recalcula automáticamente al completar tareas; no necesitas actualizarlo manualmente.',
      'Con «Usar como plantilla» en el menú de opciones creas un proyecto nuevo con las mismas tareas y fechas ajustadas.',
      'Agrega notas o comentarios para documentar decisiones importantes del proyecto.'
    ],
    relatedModules: [
      { label: 'Lista de Proyectos', route: '/admin/projects' },
      { label: 'Tareas', route: '/admin/tasks' }
    ],
    tags: ['proyecto', 'detalle', 'Gantt', 'avance', 'tareas', 'equipo']
  },

  // ─── TAREAS ───────────────────────────────────────────────────────────────────
  {
    id: 'tasks-list',
    routePatterns: ['/admin/tasks'],
    module: 'tasks',
    moduleLabel: 'Tareas',
    moduleEmoji: '✅',
    title: 'Tareas de Proyectos',
    viewType: 'list',
    description: 'Las tareas son las unidades de trabajo específicas dentro de un proyecto. Cada tarea tiene un responsable, fechas y un estado que refleja su avance.',
    importance: 'Las tareas son el motor de los proyectos. Su correcta gestión permite distribuir el trabajo entre el equipo, medir el avance y detectar retrasos a tiempo.',
    tips: [
      'Filtra las tareas por proyecto, responsable o estado para encontrar rápidamente lo que buscas.',
      'Las tareas asignadas a ti aparecen en el panel de notificaciones del header (campana).',
      'Una tarea "Atrasada" indica que su fecha de vencimiento pasó sin completarse.',
      'Usa la vista de Agenda para ver las tareas en un calendario semanal o mensual.',
      'El avance del proyecto se actualiza automáticamente al completar o cancelar tareas.'
    ],
    relatedModules: [
      { label: 'Proyectos', route: '/admin/projects' },
      { label: 'Agenda', route: '/admin/agenda' }
    ],
    tags: ['tareas', 'trabajo', 'responsable', 'estado', 'avance', 'proyecto', 'pendientes']
  },
  {
    id: 'tasks-detail',
    routePatterns: ['/admin/tasks/:id'],
    module: 'tasks',
    moduleLabel: 'Tareas',
    moduleEmoji: '✅',
    title: 'Detalle de Tarea',
    viewType: 'detail',
    description: 'Vista completa de una tarea con su descripción, estado actual, responsable, fechas y opciones de actualización.',
    importance: 'Permite al responsable y supervisores ver el detalle completo de una tarea, actualizar su estado y documentar el avance.',
    tips: [
      'Actualiza el estado conforme avances: Pendiente → En Proceso → Completada.',
      'Agrega notas o comentarios para documentar el avance, decisiones y obstáculos encontrados.',
      'Al completar la tarea, el porcentaje de avance del proyecto se actualiza automáticamente.',
      'Si la tarea tiene dependencias, completa primero las tareas previas relacionadas.',
      'En «Horas registradas» anota el tiempo que le dedicas: la suma reemplaza a las «Horas reales» y la barra la compara con lo estimado.'
    ],
    fields: [
      { label: 'Nombre de la Tarea', required: true, type: 'text', description: 'Descripción breve y accionable de lo que hay que hacer.', tip: 'Usa verbos de acción: "Desarrollar módulo de pagos", "Revisar propuesta con cliente XYZ".' },
      { label: 'Proyecto', required: true, type: 'relation', description: 'Proyecto al que pertenece esta tarea.', tip: 'Una tarea siempre debe pertenecer a un proyecto; no se pueden crear tareas huérfanas.' },
      { label: 'Responsable', required: false, type: 'relation', description: 'Miembro del equipo encargado de completar la tarea.', tip: 'El responsable la verá en su panel de notificaciones y en la Agenda.' },
      { label: 'Estado', required: true, type: 'select', description: 'Estado actual: Pendiente, En Proceso, Completada, Cancelada.', tip: 'Mantén el estado actualizado en tiempo real para que el equipo sepa el avance real.' },
      { label: 'Prioridad', required: false, type: 'select', description: 'Urgencia e importancia de la tarea: Baja, Media, Alta, Crítica.', tip: 'Las tareas de alta prioridad deberían resolverse antes; úsala para comunicar urgencia.' },
      { label: 'Fecha de Inicio', required: false, type: 'date', description: 'Fecha en que se planea iniciar el trabajo en esta tarea.', tip: 'Considera la disponibilidad del responsable y las dependencias con otras tareas.' },
      { label: 'Fecha de Vencimiento', required: false, type: 'date', description: 'Fecha límite para completar la tarea.', tip: 'Las tareas vencidas se marcan automáticamente como "Atrasadas"; define fechas realistas.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Detalle completo de lo que implica la tarea.', tip: 'Incluye criterios de aceptación claros: "La tarea está lista cuando X funcione correctamente".' }
    ],
    relatedModules: [
      { label: 'Lista de Tareas', route: '/admin/tasks' },
      { label: 'Proyectos', route: '/admin/projects' },
      { label: 'Agenda', route: '/admin/agenda' }
    ],
    tags: ['tarea', 'detalle', 'estado', 'responsable', 'avance', 'prioridad']
  },
  {
    id: 'project-timesheets',
    routePatterns: ['/admin/timesheets'],
    module: 'tasks',
    moduleLabel: 'Tareas',
    moduleEmoji: '✅',
    title: 'Registro de horas (Mis horas)',
    viewType: 'list',
    level: 'basico',
    isNew: true,
    summary: 'Registra cuántas horas dedicas a cada tarea y compara lo trabajado contra lo estimado.',
    description: 'Cada registro dice quién trabajó, en qué tarea, qué día y cuántas horas, con una descripción opcional y si el tiempo es facturable. «Mis horas» muestra tu semana de lunes a domingo en una cuadrícula tarea × día con totales por día y por tarea; en el detalle de cada tarea tienes el formulario «Registrar horas» y la lista de registros.',
    importance: 'Sin registro de horas, las «Horas reales» de una tarea son un número que alguien escribe de memoria al final. Registrando a diario sabes, a mitad del proyecto, si una tarea va a costar más de lo estimado, cuánto tiempo es facturable al cliente y en qué se le va la semana a cada persona.',
    tips: [
      'Registra al terminar cada bloque de trabajo o al final del día: es más preciso que reconstruir la semana el viernes.',
      'Las horas aceptan decimales o formato de reloj: «1.5», «1,5» y «1:30» significan lo mismo. Máximo 24 por registro.',
      'En «Mis horas» toca una celda de la cuadrícula para llenar el formulario con esa tarea y ese día.',
      'Cuando una tarea tiene registros, sus «Horas reales» son la suma de los registros y ya no se editan a mano. Las tareas sin registros conservan el valor capturado.',
      'La barra de horas se pone ámbar al llegar al 80 % de lo estimado y roja al pasarse: es la señal para ajustar la estimación o hablar con el cliente.',
      'Desmarca «Facturable» en reuniones internas, retrabajos o capacitación: así el total facturable de la semana refleja lo que puedes cobrar.',
      'Si eres owner o admin, en «Mis horas» elige a otra persona en «Persona» para revisar su semana o registrar horas a su nombre.'
    ],
    process: [
      { step: 1, title: 'Abre «Mis horas»', description: 'En el grupo Proyectos del menú. Verás la semana actual, de lunes a domingo.' },
      { step: 2, title: 'Elige tarea, fecha y horas', description: 'Busca la tarea por su nombre o el del proyecto, confirma la fecha y escribe las horas.' },
      { step: 3, title: 'Describe y marca si es facturable', description: 'Una línea basta: «Revisión de diseño con el cliente». Desmarca «Facturable» si no se cobra.' },
      { step: 4, title: 'Revisa el avance', description: 'En el detalle de la tarea y del proyecto, compara las horas registradas contra las estimadas.' }
    ],
    fields: [
      { label: 'Tarea', required: true, type: 'relation', description: 'Tarea del proyecto en la que trabajaste.', tip: 'En «Mis horas» la lista muestra las tareas activas que no están canceladas.' },
      { label: 'Fecha', required: true, type: 'date', description: 'Día en que hiciste el trabajo.', tip: 'Puedes registrar días pasados; la semana cambia sola para mostrar el registro.' },
      { label: 'Horas', required: true, type: 'number', description: 'Tiempo dedicado, mayor a 0 y de hasta 24 horas.', tip: 'Usa «0:45» para tres cuartos de hora.' },
      { label: 'Descripción', required: false, type: 'text', description: 'Qué hiciste en ese tiempo.', tip: 'Ayuda a explicar las horas al cliente o en la revisión del proyecto.' },
      { label: 'Facturable', required: false, type: 'boolean', description: 'Si ese tiempo se le puede cobrar al cliente. Viene marcado.', tip: 'El resumen semanal separa horas facturables y no facturables.' }
    ],
    faqs: [
      { question: '¿Quién ve mis horas?', answer: 'Tú ves tus registros. El owner y los administradores de la empresa ven los de todo el equipo; los demás miembros no ven los tuyos.' },
      { question: '¿Puedo borrar un registro?', answer: 'Puedes quitarlo con el ícono de archivo: deja de sumar en la tarea, pero queda en el historial (y en la exportación de datos).' },
      { question: '¿Por qué ya no puedo editar las «Horas reales» de una tarea?', answer: 'Porque la tarea tiene horas registradas: desde ese momento las horas reales son la suma de los registros y Flowbit las calcula solo.' },
      { question: '¿Calcula el costo de las horas o las factura?', answer: 'Todavía no. Por ahora registra tiempo y lo marca como facturable o no; el costo por hora y la facturación de horas no están disponibles.' }
    ],
    relatedModules: [
      { label: 'Mis horas', route: '/admin/timesheets' },
      { label: 'Tareas', route: '/admin/tasks' },
      { label: 'Proyectos', route: '/admin/projects' }
    ],
    relatedArticles: ['tasks-detail', 'tasks-list', 'projects-create'],
    tags: ['horas', 'registro de horas', 'timesheet', 'tiempo', 'facturable', 'estimado', 'semana', 'mis horas']
  },

  // ─── APROBACIONES ─────────────────────────────────────────────────────────────
  {
    id: 'approval-requests-list',
    routePatterns: ['/admin/approval-requests'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Solicitudes de aprobación',
    viewType: 'list',
    summary: 'Tus bandejas: lo que espera tu decisión, lo que pediste y todo lo que puedes ver, con aprobación masiva.',
    description: 'Las solicitudes de aprobación son trámites formales (compras, viáticos, gastos, permisos…) que necesitan autorización antes de proceder. La lista tiene tres bandejas: «Pendientes de mí», «Mis solicitudes» y «Todas las que puedo ver».',
    importance: 'Cada decisión queda registrada con quién, cuándo y por qué en una bitácora que no se puede alterar. Ves solo lo que te corresponde: tus solicitudes, las que te toca aprobar y, si eres owner o admin, todas.',
    tips: [
      '«Pendientes de mí» se ordena por prioridad y fecha límite. Marca varias y apruébalas o recházalas de una vez.',
      'La columna «Dónde está» dice en qué nivel va la solicitud y quién tiene que decidir.',
      'Las solicitudes «Devueltas» esperan correcciones del solicitante; las «Expiradas» vencieron sin resolverse.',
      'Filtra por categoría, estado, prioridad o solo las vencidas, y exporta la lista a CSV.',
      'Los avisos (por aprobar, recordatorios, resoluciones, menciones) llegan a la campana del panel y a tu agenda.'
    ],
    process: [
      { step: 1, title: 'Borrador', description: 'El solicitante captura la solicitud (o alguien en su nombre) y revisa la vista previa del flujo.' },
      { step: 2, title: 'En revisión', description: 'Al enviarla, el motor activa el primer nivel y avisa a sus aprobadores en la agenda.' },
      { step: 3, title: 'Niveles', description: 'Cada nivel aprueba según su modo (uno, todos o un mínimo). Los niveles paralelos corren al mismo tiempo.' },
      { step: 4, title: 'Resolución', description: 'Aprobada al completar el último nivel; rechazada en cuanto alguien rechaza con motivo. También puede devolverse para corrección.' },
      { step: 5, title: 'Evidencia', description: 'La bitácora encadenada y la evidencia imprimible quedan disponibles para auditoría.' }
    ],
    faqs: [
      { question: '¿Quién puede aprobar?', answer: 'Los aprobadores registrados en «Aprobadores» (para sus categorías) y los owners de la empresa. Si un nivel no encuentra a nadie, por ejemplo porque el solicitante no tiene jefe directo, pasa a los owners.' },
      { question: '¿Por qué no veo una solicitud de mi equipo?', answer: 'Solo la ven el solicitante, quien la capturó, los aprobadores que participan, el responsable del departamento (si no es confidencial) y los owners/admin.' }
    ],
    relatedModules: [
      { label: 'Nueva solicitud', route: '/admin/approval-requests/create' },
      { label: 'Flujos', route: '/admin/approval-flows' },
      { label: 'Tablero', route: '/admin/approval-dashboard' }
    ],
    tags: ['aprobación', 'solicitud', 'autorización', 'bandeja', 'aprobación masiva', 'pendientes', 'auditoría']
  },
  {
    id: 'approval-requests-create',
    routePatterns: ['/admin/approval-requests/create'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Crear una solicitud de aprobación',
    viewType: 'create',
    summary: 'Captura la solicitud, revisa en vivo quién la aprobará y envíala; puedes partir de una plantilla o pedir en nombre de otra persona.',
    description: 'Crea una solicitud formal. La categoría define el formulario (campos propios, partidas, adjunto obligatorio) y cómo se aprueba: con un flujo multinivel o, en modo simple, con el aprobador que elijas.',
    importance: 'La vista previa usa el mismo cálculo que hará el motor al enviar: sabes desde antes quién la aprobará y en qué orden.',
    tips: [
      'Si la categoría no tiene flujo, elige al aprobador (solo aparecen los que autorizan esa categoría).',
      'Con partidas, el importe es la suma automática de concepto × cantidad × precio.',
      'Si capturas en nombre de otra persona, elígela como «Solicitante»: tú quedas registrado como capturista.',
      'Guarda solicitudes frecuentes como plantilla (tuya o de la empresa). Las plantillas recurrentes crean un borrador cada semana o mes.',
      'Si la categoría exige adjunto, guarda el borrador, adjunta el archivo y envíala desde el detalle.'
    ],
    fields: [
      { label: 'Asunto', required: true, type: 'text', description: 'Qué se solicita, en una línea.' },
      { label: 'Categoría', required: true, type: 'select', description: 'Define el formulario, el flujo y las reglas.' },
      { label: 'Prioridad', required: false, type: 'select', description: 'Baja, normal, alta o urgente. Ordena las bandejas de los aprobadores.' },
      { label: 'Fecha requerida', required: false, type: 'date', description: 'Para cuándo necesitas la respuesta.' },
      { label: 'Campos de la categoría', required: false, type: 'text', description: 'Datos propios (destino, proveedor, RFC…). Los marcados como obligatorios se validan al enviar.' },
      { label: 'Aprobador', required: false, type: 'relation', description: 'Solo en categorías sin flujo (modo simple).' },
      { label: 'Importe y moneda', required: false, type: 'number', description: 'Monto en pesos u otra moneda. Las reglas por monto lo usan para decidir los niveles.' }
    ],
    relatedModules: [
      { label: 'Lista de solicitudes', route: '/admin/approval-requests' },
      { label: 'Categorías', route: '/admin/approval-categories' }
    ],
    tags: ['solicitud', 'aprobación', 'crear', 'plantilla', 'en nombre de', 'vista previa', 'partidas']
  },
  {
    id: 'approval-requests-detail',
    routePatterns: ['/admin/approval-requests/:id'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Detalle de una solicitud',
    viewType: 'detail',
    summary: 'Datos, adjuntos, conversación, línea de tiempo del flujo, bitácora verificada y todas las acciones según tu rol.',
    description: 'Todo en una pantalla: datos y partidas, adjuntos, conversación con menciones, la línea de tiempo de cada nivel, solicitudes anteriores del mismo solicitante, indicadores de riesgo y la bitácora.',
    importance: 'Las acciones dependen de tu papel y el motor las valida: nadie puede saltarse un nivel ni cambiar el estado a mano.',
    tips: [
      'Como aprobador: aprueba (con observaciones opcionales), rechaza con motivo, devuelve para corrección, agrega a otra persona o reasigna.',
      'Si ya aprobaste y la solicitud sigue en revisión, puedes revocar tu aprobación con motivo.',
      'Como solicitante, una devuelta se corrige y se reenvía. Editar una en revisión queda registrado; si cambias un dato crítico (como el monto), el flujo empieza de nuevo.',
      'Owners y admin pueden forzar la aprobación o el rechazo con motivo; queda en el reporte de cumplimiento.',
      'Los avisos de riesgo señalan montos fuera del promedio, posibles duplicados y contactos nuevos.',
      '«Evidencia imprimible» genera un documento con la cadena de aprobación y el hash de la bitácora para guardarlo como PDF.'
    ],
    faqs: [
      { question: '¿Qué significa «Integridad verificada»?', answer: 'Cada evento de la bitácora guarda el hash SHA-256 del anterior. Si alguien alterara un evento, la cadena se rompería y el sello lo mostraría.' },
      { question: 'Vengo de un permiso de RR. HH., ¿por qué no puedo devolverlo?', answer: 'Las solicitudes creadas desde otro módulo se aprueban o rechazan; para corregir fechas, el empleado cancela el permiso y crea uno nuevo.' }
    ],
    relatedModules: [
      { label: 'Lista de solicitudes', route: '/admin/approval-requests' },
      { label: 'Configuración', route: '/admin/approval-settings' }
    ],
    tags: ['solicitud', 'aprobación', 'detalle', 'devolver', 'revocar', 'reasignar', 'bitácora', 'evidencia']
  },
  {
    id: 'approval-flows',
    isNew: true,
    routePatterns: ['/admin/approval-flows', '/admin/approval-flows/create', '/admin/approval-flows/:id'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Flujos de aprobación multinivel',
    viewType: 'config',
    summary: 'Niveles secuenciales o paralelos, modos uno/todos/mínimo, condiciones por monto o campos, plazos y simulador.',
    description: 'Un flujo es la plantilla de niveles que sigue una categoría. Cada nivel define sus aprobadores (personas concretas, aprobadores de la categoría, owners, jefe directo, cadena de jefes o responsable del departamento), su modo, una condición opcional y un plazo en días hábiles.',
    importance: 'Al enviar, la solicitud guarda una copia del flujo: editarlo no afecta a las que ya están en curso.',
    tips: [
      'Niveles con la misma secuencia corren en paralelo (por ejemplo, Finanzas y Legal a la vez).',
      'Rangos de monto: crea niveles con condición «Monto es mayor o igual que…». Hasta $10,000 el jefe; de ahí, también Dirección.',
      '«Cadena de jefes hasta cubrir el monto» sube por el organigrama de RR. HH. hasta alguien cuyo límite alcance.',
      'Si un aprobador tiene un límite menor al monto, el motor escala solo a su jefe con límite suficiente o a los owners.',
      'Usa el simulador con datos hipotéticos antes de asignar el flujo a una categoría.',
      'Los niveles informativos avisan sin bloquear.'
    ],
    faqs: [
      { question: '¿Qué pasa si ninguna condición aplica?', answer: 'La solicitud la deciden los owners: nunca se aprueba sin que alguien decida, salvo la aprobación automática por monto de la categoría.' }
    ],
    relatedModules: [
      { label: 'Categorías', route: '/admin/approval-categories' },
      { label: 'Configuración', route: '/admin/approval-settings' }
    ],
    tags: ['flujo', 'multinivel', 'niveles', 'condiciones', 'monto', 'quórum', 'paralelo', 'simulador', 'jefe directo']
  },
  {
    id: 'approval-settings',
    isNew: true,
    routePatterns: ['/admin/approval-settings'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Configuración, delegaciones y plazos',
    viewType: 'config',
    summary: 'Suplencias por vacaciones, políticas del motor, plazos con recordatorios y escalamiento, motivos de rechazo y herramientas.',
    description: 'Cualquier aprobador registra aquí su suplente. Owners y admin ajustan las políticas (no aprobar lo propio, no pedir dos veces, motivo obligatorio), los plazos y el escalamiento, el catálogo de motivos de rechazo, y exportan o importan la configuración.',
    importance: 'Las delegaciones y el escalamiento por plazo evitan que una solicitud se quede detenida porque alguien está fuera.',
    tips: [
      'Una delegación con fechas cubre vacaciones o incapacidades; sin fechas es permanente. Puede limitarse a una categoría.',
      'Los plazos cuentan días hábiles: sin fines de semana ni los días festivos de RR. HH.',
      'Al vencer un plazo se recuerda a quien debe decidir y, según el ajuste, se escala a su jefe, a los owners o se resuelve sola.',
      'Las funciones avanzadas (flujos, aprobación automática, no aprobar lo propio) se activan aquí. Apagadas, la empresa trabaja en modo simple.',
      '«Cargar flujos de ejemplo» crea Compras, Viáticos, Gastos menores, Descuentos comerciales y Alta de proveedor.'
    ],
    wizard: {
        id: 'wizard-approvals-setup',
        title: 'Configura tus aprobaciones multinivel',
        description: 'De modo simple a flujos con reglas en cuatro pasos.',
        estimatedMinutes: 10,
        steps: [
          { id: 'managers', title: 'Registra a los aprobadores', description: 'Elige qué categorías autoriza cada uno y su límite de monto.', action: { label: 'Abrir aprobadores', route: '/admin/approval-managers' } },
          { id: 'advanced', title: 'Activa las funciones avanzadas', description: 'En Configuración, enciende «Funciones avanzadas» y define plazos y escalamiento.', action: { label: 'Abrir configuración', route: '/admin/approval-settings' } },
          { id: 'flow', title: 'Crea un flujo o carga los ejemplos', description: 'Define niveles, condiciones por monto y prueba con el simulador.', action: { label: 'Abrir flujos', route: '/admin/approval-flows' } },
          { id: 'category', title: 'Asigna el flujo a una categoría', description: 'Desde el flujo o desde la categoría. Las solicitudes nuevas ya lo usan.', action: { label: 'Abrir categorías', route: '/admin/approval-categories' } }
        ]
    },
    relatedModules: [
      { label: 'Flujos', route: '/admin/approval-flows' },
      { label: 'Tablero', route: '/admin/approval-dashboard' }
    ],
    tags: ['delegación', 'suplente', 'vacaciones', 'plazo', 'SLA', 'escalamiento', 'recordatorio', 'motivos de rechazo', 'importar', 'exportar']
  },
  {
    id: 'approval-dashboard',
    isNew: true,
    routePatterns: ['/admin/approval-dashboard'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Tablero de aprobaciones',
    viewType: 'dashboard',
    summary: 'Pendientes, tiempos de ciclo, cuellos de botella, gasto aprobado y cumplimiento del periodo.',
    description: 'Indicadores del módulo para owners y admin: pendientes y vencidas, tiempo promedio de resolución, tasa de aprobación, monto aprobado, aprobadores con más pendientes, niveles donde más se detienen, gasto por solicitante y departamento, y lo resuelto fuera de regla.',
    importance: 'Muestra dónde se atoran las solicitudes y qué decisiones se tomaron fuera del flujo normal.',
    tips: [
      'Cambia el periodo con las fechas de arriba; los pendientes siempre son los actuales.',
      'Un aprobador con muchos pendientes o respuesta lenta es candidato a una delegación o a un plazo con escalamiento.',
      '«Cumplimiento» lista las resoluciones forzadas, aprobaciones automáticas, niveles agregados, reasignaciones, delegaciones activas y cambios de flujos.',
      'Exporta las tablas a CSV para Excel.'
    ],
    relatedModules: [
      { label: 'Solicitudes', route: '/admin/approval-requests' },
      { label: 'Configuración', route: '/admin/approval-settings' }
    ],
    tags: ['tablero', 'reportes', 'cuellos de botella', 'tiempo de ciclo', 'cumplimiento', 'gasto']
  },
  {
    id: 'approval-categories-list',
    routePatterns: ['/admin/approval-categories'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Categorías de Aprobación',
    viewType: 'list',
    description: 'Las categorías de aprobación clasifican los tipos de solicitudes y determinan qué gestores son responsables de aprobarlas.',
    importance: 'Las categorías son fundamentales para el funcionamiento del módulo. Sin categorías no es posible crear solicitudes. Deben configurarse antes de que el equipo empiece a solicitar aprobaciones.',
    tips: [
      'Crea una categoría por cada tipo de solicitud recurrente: Gastos, Compras, RRHH, IT, etc.',
      'Cada categoría puede tener uno o más gestores asignados.',
      'El nombre de la categoría debe ser claro para que el solicitante sepa cuál usar.',
      'Puedes archivar categorías obsoletas sin perder el historial de solicitudes anteriores.'
    ],
    fields: [
      { label: 'Nombre de la Categoría', required: true, type: 'text', description: 'Nombre descriptivo del tipo de solicitud.', tip: 'Ejemplo: "Gastos de Viaje y Hospedaje", "Compras > $10,000", "Contrataciones de Personal".' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Criterios y casos de uso de esta categoría.', tip: 'Explica cuándo usar esta categoría y qué tipo de solicitudes aplican para ella.' },
      { label: 'Gestores Asignados', required: false, type: 'relation', description: 'Socios que pueden aprobar solicitudes de esta categoría.', tip: 'Asegúrate de que los gestores estén registrados en el módulo de Gestores de Aprobación.' }
    ],
    relatedModules: [
      { label: 'Solicitudes de Aprobación', route: '/admin/approval-requests' },
      { label: 'Gestores de Aprobación', route: '/admin/approval-managers' }
    ],
    tags: ['categoría', 'aprobación', 'clasificación', 'tipo', 'configuración']
  },
  {
    id: 'approval-managers-list',
    routePatterns: ['/admin/approval-managers'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Gestores de Aprobación',
    viewType: 'list',
    description: 'Los gestores de aprobación son socios designados para revisar y aprobar solicitudes de una o más categorías. Reciben notificaciones automáticas cuando se publican solicitudes.',
    importance: 'Sin gestores configurados, el sistema no puede asignar solicitudes para aprobación. Deben configurarse junto con las categorías antes de usar el módulo.',
    tips: [
      'Un aprobador solo autoriza las categorías marcadas: sin ninguna marcada no puede aprobar.',
      'Define un monto máximo general o por categoría; si una solicitud lo excede, el motor escala a su jefe con límite suficiente o a los owners.',
      'Los owners pueden aprobar sin estar registrados aquí.',
      'Los avisos de solicitudes por aprobar llegan a la campana del panel y a la agenda.',
      'Si alguien sale de vacaciones, registra un suplente en Configuración de aprobaciones.'
    ],
    fields: [
      { label: 'Socio', required: true, type: 'relation', description: 'Persona designada como gestor de aprobación.', tip: 'El socio debe ser miembro activo del equipo con acceso al sistema.' },
      { label: 'Categorías Asignadas', required: false, type: 'relation', description: 'Categorías en las que este socio actuará como aprobador designado.', tip: 'Asigna solo las categorías relevantes al rol y responsabilidades del gestor.' }
    ],
    relatedModules: [
      { label: 'Categorías de Aprobación', route: '/admin/approval-categories' },
      { label: 'Solicitudes de Aprobación', route: '/admin/approval-requests' }
    ],
    tags: ['gestor', 'aprobador', 'autorización', 'equipo', 'configuración']
  },

  // ─── CRM ──────────────────────────────────────────────────────────────────────
  {
    id: 'crm-kanban',
    routePatterns: ['/admin/crm/kanban'],
    module: 'crm',
    moduleLabel: 'CRM',
    moduleEmoji: '📊',
    title: 'Tablero Kanban de oportunidades',
    viewType: 'dashboard',
    isNew: true,
    level: 'basico',
    summary: 'Arrastra cada oportunidad entre etapas y detecta de un vistazo qué leads están estancados o sin seguimiento.',
    description: 'El tablero muestra tu pipeline como columnas, una por etapa. Cada tarjeta es un lead con su importe, probabilidad, responsable y próxima actividad. Arrastra una tarjeta para cambiarla de etapa o reordenarla dentro de la columna.',
    importance: 'Ver el pipeline completo en una sola pantalla ayuda a priorizar: el valor por columna, los leads estancados y los seguimientos vencidos te dicen dónde actuar hoy.',
    tips: [
      'Arrastra la tarjeta a otra columna para cambiar su etapa; también puedes usar el menú ⋯ de la tarjeta → «Mover a etapa…» (ideal en celular o con teclado).',
      'Al soltar un lead en una etapa de cierre perdido se pide el motivo; así podrás medir por qué se pierden las ventas.',
      'Cada movimiento muestra un aviso con «Deshacer» durante unos segundos.',
      'Las tarjetas con borde ámbar llevan más días sin avanzar que el límite configurado en la etapa.',
      'Usa el botón + de una columna para crear un lead rápido con solo su nombre; quedará asignado a ti.',
      'Pliega las columnas que no necesitas ver; el tablero recuerda tu preferencia en este navegador.',
      'Presiona / para buscar por nombre, contacto, número o etiqueta.'
    ],
    process: [
      { step: 1, title: 'Revisa los indicadores', description: 'Pipeline abierto, pronóstico ponderado, ganado, estancados y seguimientos vencidos se recalculan con los filtros activos.' },
      { step: 2, title: 'Filtra tu trabajo', description: 'Elige «Mis leads» o un responsable, y activa «Solo estancados» para ver lo urgente.' },
      { step: 3, title: 'Mueve las oportunidades', description: 'Arrastra cada tarjeta a la etapa que refleja su avance real; la probabilidad se ajusta según la etapa.' },
      { step: 4, title: 'Programa el siguiente paso', description: 'Si una tarjeta dice «Sin seguimiento programado», haz clic para registrar la próxima actividad.' },
      { step: 5, title: 'Cierra', description: 'Marca como ganado o perdido desde el menú de la tarjeta; el historial registra el cambio y la fecha de cierre.' }
    ],
    shortcuts: [
      { keys: '/', action: 'Enfocar la búsqueda' },
      { keys: 'Enter', action: 'Abrir la tarjeta enfocada' },
      { keys: 'Esc', action: 'Cancelar el arrastre o cerrar menús' }
    ],
    faqs: [
      { question: '¿Por qué un lead no aparece en el tablero?', answer: 'Revisa los filtros activos y la opción «Solo abiertos». Si el lead está en una etapa archivada, el tablero muestra un aviso para revisarlo desde la lista.' },
      { question: '¿Qué significa «estancado»?', answer: 'Que el lead lleva en su etapa más días que la «alerta de estancamiento» configurada en esa etapa. Se reinicia cada vez que cambia de etapa.' },
      { question: '¿Cambia la probabilidad al mover un lead?', answer: 'Sí, si la etapa destino tiene una probabilidad asignada. Si no, el lead conserva la suya.' }
    ],
    relatedModules: [
      { label: 'Lista de Leads', route: '/admin/crm/leads' },
      { label: 'Etapas del Pipeline', route: '/admin/crm/stages' },
      { label: 'Motivos de pérdida', route: '/admin/crm/lost-reasons' }
    ],
    relatedArticles: ['crm-leads-list', 'crm-stages-list', 'crm-lost-reasons'],
    tags: ['CRM', 'kanban', 'tablero', 'pipeline', 'arrastrar', 'etapas', 'oportunidades', 'estancado']
  },
  {
    id: 'crm-leads-list',
    routePatterns: ['/admin/crm/leads'],
    module: 'crm',
    moduleLabel: 'CRM',
    moduleEmoji: '📊',
    title: 'Oportunidades CRM (Leads)',
    viewType: 'list',
    description: 'Los leads son oportunidades de negocio que estás trabajando para convertir en clientes o ventas. El CRM permite dar seguimiento sistemático a cada oportunidad a través de un pipeline de ventas.',
    importance: 'El CRM es esencial para no perder oportunidades de venta. Un seguimiento sistemático y registro de todas las interacciones aumenta significativamente las tasas de conversión.',
    tips: [
      'Registra cada oportunidad de negocio como lead desde el primer contacto.',
      'Avanza el lead por las etapas del pipeline conforme progresa la negociación.',
      'Registra todas las actividades de contacto (llamadas, emails, reuniones) para mantener historial.',
      'Los leads "Ganados" pueden vincularse directamente a una orden de venta.',
      'Las actividades vencidas aparecen en tu panel de notificaciones para que no pierdas el seguimiento.'
    ],
    process: [
      { step: 1, title: 'Crear Lead', description: 'Registra la oportunidad con datos del prospecto, valor estimado y etapa inicial.' },
      { step: 2, title: 'Asignar Responsable', description: 'Designa al vendedor o ejecutivo que dará seguimiento a la oportunidad.' },
      { step: 3, title: 'Actividades de Seguimiento', description: 'Registra llamadas, emails y reuniones para avanzar la negociación.' },
      { step: 4, title: 'Avanzar en Pipeline', description: 'Mueve el lead a la siguiente etapa conforme el prospecto muestre interés.' },
      { step: 5, title: 'Ganar o Perder', description: 'Cierra el lead como Ganado (genera una orden) o Perdido (elige el motivo de pérdida).' }
    ],
    relatedModules: [
      { label: 'Tablero Kanban', route: '/admin/crm/kanban' },
      { label: 'Crear Lead', route: '/admin/crm/leads/create' },
      { label: 'Etapas del Pipeline', route: '/admin/crm/stages' },
      { label: 'Socios', route: '/admin/partners' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    tags: ['CRM', 'leads', 'oportunidades', 'ventas', 'seguimiento', 'pipeline', 'prospecto']
  },
  {
    id: 'crm-leads-create',
    routePatterns: ['/admin/crm/leads/create'],
    module: 'crm',
    moduleLabel: 'CRM',
    moduleEmoji: '📊',
    title: 'Crear Oportunidad / Lead',
    viewType: 'create',
    description: 'Registra una nueva oportunidad de negocio para dar seguimiento sistemático a la negociación.',
    importance: 'Registrar leads desde el primer contacto garantiza que ninguna oportunidad se pierda por falta de seguimiento. El valor estimado permite priorizar el pipeline.',
    tips: [
      'El título debe describir claramente la oportunidad: "Venta ERP a Empresa XYZ".',
      'El valor estimado ayuda a priorizar: trabaja primero las oportunidades de mayor impacto.',
      'Asigna la etapa inicial correctamente según el avance real de la negociación.',
      'Si el nombre, correo o teléfono coincide con un contacto que ya tienes, aparece «Ya existe un contacto parecido»: elige «Usar este» para no duplicarlo. Si es otra persona, continúa sin problema.',
      'Programa una primera actividad de seguimiento inmediatamente al crear el lead.'
    ],
    fields: [
      { label: 'Título / Oportunidad', required: true, type: 'text', description: 'Nombre descriptivo de la oportunidad de negocio.', tip: 'Incluye el cliente y el producto/servicio: "Digitalización Contabilidad - Empresa ABC".' },
      { label: 'Socio / Prospecto', required: false, type: 'relation', description: 'Empresa o persona con quien se trabaja la oportunidad.', tip: 'Si es nuevo, captura su nombre, correo y teléfono y elige «Crear nuevo contacto»: se da de alta con esos datos.' },
      { label: 'Etapa del Pipeline', required: true, type: 'select', description: 'Etapa actual de la negociación en el proceso de ventas.', tip: 'Sé honesto con la etapa real; no adelantes etapas por optimismo excesivo.' },
      { label: 'Responsable', required: false, type: 'relation', description: 'Miembro del equipo encargado de dar seguimiento al lead.', tip: 'El responsable recibirá alertas de actividades vencidas para no perder el seguimiento.' },
      { label: 'Valor Estimado', required: false, type: 'number', description: 'Valor monetario potencial de la oportunidad si se gana.', tip: 'Útil para priorizar y calcular el forecast de ventas; actualízalo si cambia la propuesta.' },
      { label: 'Probabilidad (%)', required: false, type: 'number', description: 'Probabilidad estimada de cierre exitoso (0-100%).', tip: 'Actualiza la probabilidad conforme avance la negociación; el pipeline ponderado la usa.' },
      { label: 'Fecha de Cierre Esperada', required: false, type: 'date', description: 'Fecha estimada en que se cerrará la negociación (ganado o perdido).', tip: 'Esta fecha es clave para el forecast de ventas por período.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Detalles de la oportunidad, necesidades del cliente y contexto de la negociación.', tip: 'Documenta lo que el cliente necesita y los puntos clave a trabajar en la propuesta.' }
    ],
    relatedModules: [
      { label: 'Lista de Leads', route: '/admin/crm/leads' },
      { label: 'Etapas del Pipeline', route: '/admin/crm/stages' }
    ],
    tags: ['CRM', 'lead', 'oportunidad', 'crear', 'ventas', 'prospecto']
  },
  {
    id: 'crm-leads-detail',
    routePatterns: ['/admin/crm/leads/:id'],
    module: 'crm',
    moduleLabel: 'CRM',
    moduleEmoji: '📊',
    title: 'Detalle de Lead / Oportunidad',
    viewType: 'detail',
    description: 'Vista completa de una oportunidad con su historial de actividades, etapa actual en el pipeline y órdenes vinculadas.',
    importance: 'Centraliza toda la información de la oportunidad: comunicaciones pasadas, propuestas, avance en el pipeline y órdenes generadas al ganarse.',
    tips: [
      '«Crear cotización» abre una orden en borrador para el contacto del lead (lo da de alta como cliente si hace falta). Al confirmarla, el lead pasa solo a «Ganado» y verás lo vendido y lo cobrado.',
      'Registra cada interacción con el prospecto como una actividad (llamada, email, reunión, demo).',
      'Avanza la etapa del pipeline cuando el prospecto muestre señales claras de avance.',
      'Al ganar el lead, vincúlalo a la orden generada para mantener trazabilidad completa.',
      'El historial de actividades es tu evidencia de seguimiento si alguien pregunta qué pasó.',
      'Las notas de cada actividad documentan acuerdos, compromisos y próximos pasos.'
    ],
    relatedModules: [
      { label: 'Lista de Leads', route: '/admin/crm/leads' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    tags: ['CRM', 'lead', 'detalle', 'historial', 'pipeline', 'actividades', 'seguimiento']
  },
  {
    id: 'crm-stages-list',
    routePatterns: ['/admin/crm/stages'],
    module: 'crm',
    moduleLabel: 'CRM',
    moduleEmoji: '📊',
    title: 'Etapas del Pipeline CRM',
    viewType: 'list',
    description: 'Las etapas definen el proceso de ventas de tu empresa: las fases por las que pasa una oportunidad desde el primer contacto hasta el cierre.',
    importance: 'Un pipeline bien definido estandariza el proceso de ventas, facilita el seguimiento y permite reporting confiable. Debe configurarse antes de usar el módulo de Leads.',
    tips: [
      'Define etapas que reflejen tu proceso real de ventas, no el proceso "ideal".',
      'Entre 4 y 7 etapas es suficiente; demasiadas etapas crean fricción y confusión.',
      'El orden de las etapas define la secuencia lógica del pipeline.',
      'Las etapas "Ganado" y "Perdido" son finales; no deberían tener etapas siguientes.',
      'Puedes sembrar etapas predeterminadas con el botón "Inicializar etapas" si aún no tienes ninguna.',
      'Arrastra las etapas en «Flujo del pipeline» para cambiar el orden de las columnas del tablero.',
      'Una etapa con leads activos no puede archivarse: muévelos primero a otra etapa.'
    ],
    fields: [
      { label: 'Nombre de la Etapa', required: true, type: 'text', description: 'Nombre de la fase del proceso de ventas.', tip: 'Ejemplos: "Primer Contacto", "Propuesta Enviada", "Negociación", "Cierre", "Ganado", "Perdido".' },
      { label: 'Orden', required: true, type: 'number', description: 'Posición de la etapa en el pipeline (menor número = antes en el proceso).', tip: 'Usa múltiplos de 10 (10, 20, 30) para poder insertar etapas intermedias después.' },
      { label: 'Color de la columna', required: false, type: 'select', description: 'Color con el que se identifica la etapa en el tablero Kanban.', tip: 'Usa tonos fríos para etapas tempranas y cálidos conforme se acerca el cierre.' },
      { label: 'Probabilidad al entrar (%)', required: false, type: 'number', description: 'Probabilidad que se asigna al lead cuando se mueve a esta etapa. Si se deja sin asignar, el lead conserva la suya.', tip: 'Alimenta el pronóstico ponderado del tablero; súbela conforme avanza el pipeline.' },
      { label: 'Alerta de estancamiento (días)', required: false, type: 'number', description: 'Días sin cambio de etapa tras los cuales el lead se resalta como estancado.', tip: 'Ajusta el valor al ciclo real de cada etapa: una propuesta suele tardar más que el primer contacto.' },
      { label: 'Descripción / Criterios', required: false, type: 'textarea', description: 'Criterios claros para que un lead esté en esta etapa.', tip: 'Define qué condiciones debe cumplir el lead para estar aquí; evita la ambigüedad.' }
    ],
    relatedModules: [
      { label: 'Leads CRM', route: '/admin/crm/leads' },
      { label: 'Tablero Kanban', route: '/admin/crm/kanban' },
      { label: 'Motivos de pérdida', route: '/admin/crm/lost-reasons' }
    ],
    tags: ['CRM', 'etapas', 'pipeline', 'ventas', 'proceso', 'configuración', 'color', 'probabilidad']
  },
  {
    id: 'crm-lost-reasons',
    routePatterns: ['/admin/crm/lost-reasons', '/admin/crm/lost-reasons/create', '/admin/crm/lost-reasons/:id'],
    module: 'crm',
    moduleLabel: 'CRM',
    moduleEmoji: '📊',
    title: 'Motivos de pérdida',
    viewType: 'config',
    isNew: true,
    level: 'intermedio',
    summary: 'Registra por qué se pierden las oportunidades para corregir precio, oferta o seguimiento con datos.',
    description: 'Catálogo de razones por las que una oportunidad se cierra como perdida. Al mover un lead a una etapa de cierre perdido, el equipo elige uno de estos motivos y puede agregar un comentario.',
    importance: 'Sin un motivo estructurado, las pérdidas quedan como anécdotas. Con él puedes ver qué porcentaje se pierde por precio, competencia o falta de respuesta y actuar en consecuencia.',
    tips: [
      'Usa entre 4 y 8 motivos cortos y excluyentes.',
      'El botón «Cargar motivos sugeridos» crea un catálogo inicial que puedes editar.',
      'La gráfica superior muestra los motivos más frecuentes entre los leads perdidos.',
      'Archivar un motivo no modifica los leads que ya lo usan; solo deja de ofrecerse.',
      'El motivo y el comentario quedan en el historial del lead.'
    ],
    fields: [
      { label: 'Motivo de pérdida', required: true, type: 'text', description: 'Nombre corto de la razón.', tip: 'Ejemplos: «Precio fuera de presupuesto», «Eligió a la competencia», «Sin respuesta».' },
      { label: 'Orden en la lista', required: false, type: 'number', description: 'Posición en la que aparece al elegir el motivo.', tip: 'Coloca primero los motivos más comunes.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Cuándo debe elegirse este motivo.', tip: 'Una definición clara evita que cada vendedor lo interprete distinto.' }
    ],
    relatedModules: [
      { label: 'Tablero Kanban', route: '/admin/crm/kanban' },
      { label: 'Etapas del Pipeline', route: '/admin/crm/stages' }
    ],
    relatedArticles: ['crm-kanban', 'crm-stages-list'],
    tags: ['CRM', 'motivos', 'pérdida', 'perdido', 'cancelado', 'análisis', 'ventas']
  },

  // ─── EMPLEADOS ───────────────────────────────────────────────────────────────
  {
    id: 'employees-list',
    routePatterns: ['/admin/employees'],
    module: 'employees',
    moduleLabel: 'Empleados',
    moduleEmoji: '🪪',
    title: 'Empleados',
    viewType: 'list',
    summary: 'Marca tus contactos como empleados y lleva su expediente laboral sin duplicar sus datos.',
    description: 'Un empleado es un contacto marcado como tal en tu empresa. Nombre, correo, teléfono, dirección y RFC siguen en Contactos; el expediente agrega lo laboral.',
    importance: 'Tener a las personas en un solo registro evita datos duplicados. Si cambia el teléfono de un empleado, se actualiza en un solo lugar.',
    tips: [
      'Puedes marcar a un contacto desde su ficha con «Marcar como empleado».',
      'Los miembros del equipo también pueden ser empleados, aunque no aparezcan en Contactos.',
      'Dar de baja cambia el estado laboral y conserva el expediente en la lista.',
      '«Quitar de empleados» saca a la persona de la lista, pero su contacto sigue activo. Si la vuelves a marcar, recuperas su expediente.'
    ],
    relatedModules: [
      { label: 'Nuevo empleado', route: '/admin/employees/create' },
      { label: 'Departamentos', route: '/admin/departments' },
      { label: 'Contactos', route: '/admin/partners' }
    ],
    relatedArticles: ['employees-create', 'employees-detail', 'departments-list'],
    tags: ['empleados', 'recursos humanos', 'rrhh', 'personal', 'expediente', 'colaboradores'],
    isNew: true
  },
  {
    id: 'employees-create',
    routePatterns: ['/admin/employees/create'],
    module: 'employees',
    moduleLabel: 'Empleados',
    moduleEmoji: '🪪',
    title: 'Registrar un empleado',
    viewType: 'create',
    description: 'Elige un contacto existente o crea uno nuevo y captura sus datos de trabajo. Solo propietarios y administradores pueden hacerlo.',
    importance: 'Partir de un contacto existente evita tener a la misma persona dos veces. Busca primero antes de crear un contacto nuevo.',
    tips: [
      'Si el contacto ya tiene un cargo, se usa como puesto cuando dejas ese campo vacío.',
      'Las empresas no pueden ser empleados: en la lista solo aparecen personas.',
      'Crea tus departamentos antes para poder asignarlos desde aquí.'
    ],
    fields: [
      { label: 'Contacto', required: true, type: 'relation', description: 'Persona que trabaja en la empresa. Puede ser existente o nueva.' },
      { label: 'Puesto', required: false, type: 'text', description: 'Cargo que ocupa en la empresa.' },
      { label: 'Número de empleado', required: false, type: 'text', description: 'Identificador interno, único por empresa.' },
      { label: 'Departamento', required: false, type: 'relation', description: 'Área a la que pertenece.' },
      { label: 'Jefe directo', required: false, type: 'relation', description: 'Otro empleado de la empresa.' },
      { label: 'Fecha de ingreso', required: false, type: 'date', description: 'Inicio de la relación laboral.' }
    ],
    relatedArticles: ['employees-list', 'employees-detail'],
    tags: ['empleados', 'alta', 'registrar', 'contratar']
  },
  {
    id: 'employees-detail',
    routePatterns: ['/admin/employees/:id'],
    module: 'employees',
    moduleLabel: 'Empleados',
    moduleEmoji: '🪪',
    title: 'Expediente del empleado',
    viewType: 'detail',
    description: 'El expediente se divide en información del trabajo, información privada, ajustes de RR. HH. y CFDI.',
    importance: 'La información del trabajo la ve todo el equipo. La privada, los ajustes de RR. HH. y el CFDI incluyen CURP, NSS, sueldo y cuenta bancaria, por lo que solo la ven propietarios y administradores.',
    tips: [
      'Para editar nombre, correo, dirección o RFC usa «Abrir contacto».',
      'Para dar de baja, cambia el estado a Baja e indica la fecha. El motivo se captura en Ajustes de RR. HH.',
      'Asigna el horario de trabajo en la información del trabajo y el crédito INFONAVIT en Ajustes de RR. HH.: los usan la asistencia y la nómina.',
      'Los datos de CFDI se guardan para el timbrado. Flowbit calcula la nómina, pero todavía no timbra comprobantes.',
      'Un miembro no ve sus propios datos sensibles; pídelos a un administrador.'
    ],
    faqs: [
      {
        question: '¿Por qué no veo las pestañas de información privada?',
        answer: 'Solo los propietarios y administradores de la empresa pueden ver esos datos.'
      },
      {
        question: '¿Qué pasa con el contacto si quito a alguien de empleados?',
        answer: 'Nada: el contacto sigue activo y sus órdenes, leads y proyectos no cambian.'
      }
    ],
    relatedArticles: ['employees-list', 'partners-detail', 'team-list'],
    tags: ['empleados', 'expediente', 'curp', 'nss', 'cfdi', 'nómina', 'sueldo', 'baja']
  },
  {
    id: 'departments-list',
    routePatterns: ['/admin/departments', '/admin/departments/create', '/admin/departments/:id'],
    module: 'employees',
    moduleLabel: 'Empleados',
    moduleEmoji: '🪪',
    title: 'Departamentos',
    viewType: 'list',
    description: 'Define las áreas de tu empresa, cómo se relacionan entre sí y quién es responsable de cada una.',
    importance: 'Un catálogo evita variantes del mismo nombre, como «Ventas» y «ventas», y mantiene ordenada la estructura de la empresa.',
    tips: [
      'Usa el departamento padre para representar subáreas.',
      'El responsable debe estar registrado antes como empleado.',
      'Archivar un departamento no modifica a los empleados que ya lo tienen asignado.'
    ],
    relatedModules: [{ label: 'Empleados', route: '/admin/employees' }],
    relatedArticles: ['employees-list'],
    tags: ['departamentos', 'áreas', 'organigrama', 'estructura']
  },

  // ─── ASISTENCIA Y AUSENCIAS ──────────────────────────────────────────────────
  {
    id: 'hr-work-schedules',
    routePatterns: ['/admin/work-schedules', '/admin/work-schedules/create', '/admin/work-schedules/:id'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Horarios de trabajo',
    viewType: 'list',
    summary: 'Define la jornada de cada día para calcular retardos, horas extra e inasistencias de forma automática.',
    description: 'Un horario indica qué días se trabaja, a qué hora se entra y se sale y cuánto dura la comida. Se asigna a cada empleado desde su expediente.',
    importance: 'Sin horario, Flowbit registra las marcas pero no puede saber si alguien llegó tarde, si trabajó de más o si faltó. Es la base del reporte de asistencias y de la nómina.',
    tips: [
      'Un día sin jornada es de descanso: si alguien trabaja ese día, la nómina lo paga doble además del sueldo.',
      'La comida no se cuenta como tiempo trabajado. Si la persona marca su salida a comer, no se descuenta dos veces.',
      'Cada horario puede tener su propia tolerancia de retardo; si la dejas vacía, se usa la de la empresa.',
      'Los turnos no cruzan la medianoche. Para turnos nocturnos, registra las marcas a mano por ahora.'
    ],
    fields: [
      { label: 'Nombre', required: true, type: 'text', description: 'Cómo identificas el horario. Ej: «Oficina 9 a 6».' },
      { label: 'Tolerancia de retardo', required: false, type: 'number', description: 'Minutos después de la entrada antes de contar retardo.' },
      { label: 'Jornada por día', required: true, type: 'text', description: 'Entrada, salida y minutos de comida de cada día laborable.' }
    ],
    relatedModules: [
      { label: 'Empleados', route: '/admin/employees' },
      { label: 'Asistencias', route: '/admin/attendances' }
    ],
    relatedArticles: ['hr-attendances', 'hr-absences', 'employees-detail'],
    tags: ['horario', 'jornada', 'turno', 'retardo', 'tolerancia', 'descanso', 'asistencia'],
    isNew: true
  },
  {
    id: 'hr-kiosks',
    routePatterns: ['/admin/kiosks'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Kiosco de asistencia',
    viewType: 'config',
    summary: 'Convierte una tableta en reloj checador: cada empleado marca entrada y salida con su NIP.',
    description: 'Un kiosco es una página pública que abres en una tableta o computadora de la entrada. Los empleados escriben su NIP y Flowbit registra la entrada o la salida, según corresponda.',
    importance: 'Elimina las listas en papel y los registros a mano. Las marcas alimentan el reporte de asistencias, las horas extra y la nómina.',
    tips: [
      'La dirección del kiosco solo se muestra al crearlo. Si la pierdes o se filtra, usa «Nueva dirección»: la anterior deja de funcionar.',
      'El NIP se guarda cifrado. Nadie puede consultarlo, ni siquiera un administrador: solo cambiarlo.',
      'Tras 5 NIP incorrectos en 5 minutos el kiosco se bloquea 5 minutos.',
      'Una segunda marca en menos de un minuto se ignora para evitar dobles toques.',
      'Si alguien olvida marcar su salida y vuelve más de 20 horas después, la entrada vieja queda «sin salida» para que la corrijas.',
      'Solo pueden marcar empleados activos con NIP asignado.'
    ],
    wizard: {
      id: 'wizard-kiosk-setup',
      title: 'Instala tu kiosco de asistencia',
      description: 'De cero a registrar la primera entrada.',
      estimatedMinutes: 10,
      steps: [
        {
          id: 'schedule',
          title: 'Crea un horario',
          description: 'Define la jornada y asígnala a tus empleados.',
          action: { label: 'Ir a Horarios', route: '/admin/work-schedules' },
          checklist: ['Horario creado', 'Horario asignado en el expediente de cada empleado']
        },
        {
          id: 'kiosk',
          title: 'Crea el kiosco',
          description: 'Ponle nombre y copia la dirección que aparece.',
          action: { label: 'Ir a Kioscos', route: '/admin/kiosks' },
          warning: 'La dirección solo se muestra una vez.'
        },
        {
          id: 'pins',
          title: 'Asigna los NIP',
          description: 'Dale a cada empleado un NIP único y compártelo en privado.',
          checklist: ['Todos los empleados activos tienen NIP']
        },
        {
          id: 'device',
          title: 'Abre el kiosco en el dispositivo',
          description: 'Pega la dirección en el navegador de la tableta y déjala en pantalla completa.',
          tip: 'Fija la página como acceso directo en la pantalla de inicio de la tableta.'
        }
      ]
    },
    faqs: [
      {
        question: '¿El kiosco necesita que alguien inicie sesión?',
        answer: 'No. La dirección secreta identifica al kiosco y cada persona se identifica con su NIP.'
      },
      {
        question: '¿Qué pasa si un empleado olvida su NIP?',
        answer: 'Un administrador le asigna uno nuevo desde esta pantalla. El anterior deja de funcionar.'
      }
    ],
    relatedModules: [
      { label: 'Asistencias', route: '/admin/attendances' },
      { label: 'Configuración de asistencia', route: '/admin/payroll/settings' }
    ],
    relatedArticles: ['hr-attendances', 'hr-work-schedules'],
    tags: ['kiosco', 'reloj checador', 'checar', 'nip', 'clave', 'entrada', 'salida', 'marcar', 'asistencia'],
    isNew: true
  },
  {
    id: 'hr-attendances',
    routePatterns: ['/admin/attendances', '/admin/attendances/create', '/admin/attendances/:id'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Asistencias',
    viewType: 'list',
    summary: 'Consulta entradas, salidas, retardos y horas extra por día, y aprueba las horas extra que se pagarán.',
    description: 'El resumen por día junta todas las marcas de una persona en una fecha y las compara con su horario. La pestaña Marcas muestra cada entrada y salida tal como se registró.',
    importance: 'Solo las horas extra aprobadas se pagan en la nómina. Revisar este resumen antes de calcular evita pagos de más o de menos.',
    tips: [
      'Las horas extra se cuentan al cerrar el día y solo a partir del mínimo configurado (30 minutos por defecto).',
      'Puedes aprobar menos horas de las registradas desde la aprobación de cada día.',
      'Usa «Registrar marca manual» cuando el kiosco no estuvo disponible. Queda marcado como manual.',
      'Corregir una marca recalcula el día; una aprobación previa se conserva si las horas extra no cambian.',
      'Cada empleado con usuario puede ver sus propias marcas; owner y admin ven a todo el equipo.'
    ],
    relatedModules: [
      { label: 'Reporte de asistencias', route: '/admin/attendances/report' },
      { label: 'Kioscos', route: '/admin/kiosks' }
    ],
    relatedArticles: ['hr-attendance-report', 'hr-kiosks', 'payroll-period-detail'],
    tags: ['asistencia', 'marcas', 'entrada', 'salida', 'retardo', 'horas extra', 'tiempo extra'],
    isNew: true
  },
  {
    id: 'hr-attendance-report',
    routePatterns: ['/admin/attendances/report'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Reporte de asistencias',
    viewType: 'analytics',
    summary: 'Días trabajados, puntualidad, horas extra, faltas y permisos de cada empleado en cualquier rango de fechas.',
    description: 'Resume por empleado la asistencia del rango elegido: horas trabajadas, retardos, horas extra aprobadas y pendientes, faltas, permisos y días de descanso o festivos laborados.',
    importance: 'Es la vista para revisar antes de calcular la nómina y para dar seguimiento a la puntualidad del equipo.',
    tips: [
      'Las faltas solo aparecen después de detectarlas en Inasistencias.',
      'Exporta el reporte a CSV para compartirlo o archivarlo.',
      'Haz clic en un empleado para ver su asistencia día por día.'
    ],
    relatedArticles: ['hr-attendances', 'hr-absences'],
    tags: ['reporte', 'asistencia', 'puntualidad', 'retardos', 'faltas', 'horas extra'],
    isNew: true
  },
  {
    id: 'hr-absences',
    routePatterns: ['/admin/absences'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Inasistencias',
    viewType: 'list',
    summary: 'Detecta las faltas automáticamente y decide cuáles se justifican y cuáles se descuentan.',
    description: '«Detectar faltas» revisa cada día laborable del rango y registra una falta injustificada cuando la persona no marcó, no era festivo y no tenía un permiso aprobado.',
    importance: 'Las faltas injustificadas que se descuentan reducen los días pagados y los días cotizados al IMSS en la nómina.',
    tips: [
      'Solo se revisan días ya cerrados (hasta ayer) y empleados con horario asignado.',
      'Detectar de nuevo no duplica faltas, y una falta descartada no vuelve a aparecer.',
      'Si la persona marca después, la falta de ese día se quita sola.',
      'Al aprobar un permiso, las faltas de esas fechas pasan a justificadas.',
      'Al justificar puedes decidir si el día se descuenta o no.'
    ],
    relatedModules: [{ label: 'Vacaciones y permisos', route: '/admin/leaves' }],
    relatedArticles: ['hr-leaves', 'hr-attendance-report', 'hr-holidays'],
    tags: ['faltas', 'inasistencias', 'ausentismo', 'justificar', 'descuento'],
    isNew: true
  },
  {
    id: 'hr-leaves',
    routePatterns: ['/admin/leaves', '/admin/leaves/create', '/admin/leaves/:id'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Vacaciones y permisos',
    viewType: 'list',
    summary: 'Solicita, aprueba y da seguimiento a vacaciones, permisos con y sin goce de sueldo e incapacidades.',
    description: 'Cada solicitud indica el tipo de ausencia y las fechas. Flowbit cuenta solo los días laborables del horario del empleado, sin fines de semana ni festivos.',
    importance: 'Una solicitud aprobada justifica las faltas de esas fechas y se refleja en la nómina: las vacaciones se pagan con prima vacacional, los permisos sin goce se descuentan.',
    tips: [
      'Cualquier empleado con usuario puede solicitar sus propias vacaciones; solo owner y admin aprueban.',
      'Al aprobar vacaciones se valida que haya saldo suficiente.',
      'Un empleado puede cancelar su solicitud mientras siga pendiente.',
      'No se pueden traslapar dos solicitudes pendientes o aprobadas de la misma persona.',
      'Para rechazar hay que escribir el motivo.'
    ],
    fields: [
      { label: 'Empleado', required: true, type: 'relation', description: 'Quién se ausenta.' },
      { label: 'Tipo de ausencia', required: true, type: 'relation', description: 'Vacaciones, permiso con o sin goce, incapacidad u otro que hayas creado.' },
      { label: 'Desde / Hasta', required: true, type: 'date', description: 'Fechas de la ausencia, ambas incluidas.' },
      { label: 'Medio día', required: false, type: 'boolean', description: 'Solo para solicitudes de un día.' }
    ],
    relatedModules: [
      { label: 'Saldos de vacaciones', route: '/admin/leave-allocations' },
      { label: 'Tipos de ausencia', route: '/admin/leave-types' }
    ],
    relatedArticles: ['hr-leave-allocations', 'hr-leave-types', 'hr-absences'],
    tags: ['vacaciones', 'permisos', 'incapacidad', 'ausencia', 'solicitud', 'aprobar', 'días libres'],
    isNew: true
  },
  {
    id: 'hr-leave-allocations',
    routePatterns: ['/admin/leave-allocations', '/admin/leave-allocations/create'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Saldos de vacaciones',
    viewType: 'list',
    summary: 'Asigna las vacaciones de ley por antigüedad con un clic y consulta cuántos días le quedan a cada persona.',
    description: 'El saldo es la suma de los días asignados menos los días aprobados. «Asignar vacaciones por antigüedad» da a cada empleado los días de su año de servicio según la LFT.',
    importance: 'Desde 2023 la Ley Federal del Trabajo otorga 12 días el primer año, dos más por año hasta 20 en el quinto y dos más cada cinco años después.',
    tips: [
      'Solo reciben asignación automática los empleados con fecha de ingreso y al menos un año cumplido.',
      'Puedes ejecutar la asignación cuantas veces quieras: no duplica años ya asignados.',
      'Si un empleado tiene «Días de vacaciones» en su expediente, se asignan esos días en lugar de los de ley.',
      'Usa una asignación manual para cargar saldos iniciales al migrar a Flowbit; un número negativo resta días.'
    ],
    relatedArticles: ['hr-leaves', 'employees-detail'],
    tags: ['saldo', 'vacaciones', 'antigüedad', 'LFT', 'días de vacaciones', 'vacaciones dignas'],
    isNew: true
  },
  {
    id: 'hr-leave-types',
    routePatterns: ['/admin/leave-types', '/admin/leave-types/create', '/admin/leave-types/:id'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Tipos de ausencia',
    viewType: 'config',
    description: 'Catálogo de ausencias. La clase de cada tipo define cómo se paga: vacaciones, permiso con goce, permiso sin goce o incapacidad IMSS.',
    importance: 'La clase es lo que usa la nómina para decidir si esos días se pagan, se descuentan o los cubre el IMSS.',
    tips: [
      'Al entrar por primera vez se crean cuatro tipos básicos.',
      'Puedes crear tipos propios, como «Permiso por matrimonio», con la clase que corresponda.',
      'Solo los tipos que descuentan saldo necesitan asignar días.'
    ],
    relatedArticles: ['hr-leaves', 'hr-leave-allocations'],
    tags: ['tipos de ausencia', 'permiso con goce', 'permiso sin goce', 'incapacidad'],
    isNew: true
  },
  {
    id: 'hr-holidays',
    routePatterns: ['/admin/holidays'],
    module: 'hr',
    moduleLabel: 'Asistencia y ausencias',
    moduleEmoji: '⏱️',
    title: 'Días festivos',
    viewType: 'config',
    description: 'Días no laborables de la empresa. «Cargar días de ley» agrega los días de descanso obligatorio del artículo 74 de la LFT, con los lunes recorridos.',
    importance: 'Los festivos no generan faltas ni cuentan como días de vacaciones. Si alguien trabaja uno, la nómina lo paga doble además del sueldo.',
    tips: [
      'Carga los días de ley al inicio de cada año.',
      'Agrega también los días que tu empresa da por su cuenta.',
      'El 1 de octubre solo es obligatorio cada seis años, con el cambio de Poder Ejecutivo Federal.'
    ],
    relatedArticles: ['hr-absences', 'hr-leaves'],
    tags: ['festivos', 'días feriados', 'descanso obligatorio', 'artículo 74'],
    isNew: true
  },

  // ─── NÓMINA ──────────────────────────────────────────────────────────────────
  {
    id: 'payroll-settings',
    routePatterns: ['/admin/payroll/settings'],
    module: 'payroll',
    moduleLabel: 'Nómina',
    moduleEmoji: '💵',
    title: 'Configuración fiscal de nómina',
    viewType: 'config',
    level: 'avanzado',
    summary: 'Configura por año la UMA, el salario mínimo, la tarifa de ISR, el subsidio, las cuotas IMSS, el INFONAVIT y el impuesto sobre nómina.',
    description: 'Cada ejercicio fiscal tiene sus propios parámetros. Al configurarlo, Flowbit carga valores de referencia que debes revisar y ajustar a tu empresa.',
    importance: 'Estos valores cambian cada año por publicación oficial. Si no los actualizas, los cálculos de ISR, IMSS e impuestos no serán correctos.',
    tips: [
      'Verifica la UMA (se publica en enero y rige desde febrero), el salario mínimo y la tarifa de ISR del año contra el DOF y el SAT.',
      'La prima de riesgo de trabajo es propia de tu empresa: usa la que te determinó el IMSS.',
      'El impuesto sobre nómina depende de tu estado. Captura la tasa vigente.',
      'La cuota patronal de cesantía y vejez sube cada año hasta 2030 según el salario en veces UMA.',
      'En la pestaña «Asistencia y kiosco» se configuran la zona horaria, la tolerancia de retardo, las horas extra y el NIP.'
    ],
    faqs: [
      {
        question: '¿Flowbit actualiza solo las tablas de ISR y la UMA?',
        answer: 'No. Los valores precargados son una referencia. La empresa es responsable de verificarlos cada año.'
      },
      {
        question: '¿Qué pasa con quien gana el salario mínimo?',
        answer: 'No se le retiene la cuota obrera del IMSS: la cubre el patrón, como indica el artículo 36 de la Ley del Seguro Social. Sus horas extra dobles quedan exentas de ISR.'
      }
    ],
    relatedArticles: ['payroll-periods', 'payroll-salaries'],
    tags: ['ISR', 'IMSS', 'UMA', 'salario mínimo', 'subsidio', 'cesantía', 'vejez', 'INFONAVIT', 'impuesto sobre nómina', 'ISN', 'prima de riesgo'],
    isNew: true
  },
  {
    id: 'payroll-salaries',
    routePatterns: ['/admin/salaries', '/admin/salaries/create', '/admin/salaries/:id'],
    module: 'payroll',
    moduleLabel: 'Nómina',
    moduleEmoji: '💵',
    title: 'Salarios',
    viewType: 'list',
    summary: 'Lleva el historial de sueldos de cada empleado con su SDI y SBC para el IMSS.',
    description: 'Cada registro tiene una fecha de vigencia. El salario vigente se copia al expediente del empleado y es el que usa la nómina.',
    importance: 'Un historial evita perder la referencia de aumentos y permite calcular cada periodo con el sueldo que correspondía.',
    tips: [
      'Puedes capturar un sueldo mensual o un salario diario; Flowbit calcula el otro con meses de 30 días.',
      '«Usar sugerido» calcula el SDI con las prestaciones de ley: 15 días de aguinaldo y 25% de prima vacacional.',
      'Si dejas vacío el SBC, la nómina usa el SDI sugerido.',
      'Un aviso indica si el salario queda por debajo del mínimo.',
      'Registra un aumento a futuro: se aplica solo cuando llega su fecha.'
    ],
    relatedArticles: ['payroll-periods', 'employees-detail'],
    tags: ['salario', 'sueldo', 'SDI', 'SBC', 'salario diario integrado', 'aumento'],
    isNew: true
  },
  {
    id: 'payroll-periods',
    routePatterns: ['/admin/payroll', '/admin/payroll/create'],
    module: 'payroll',
    moduleLabel: 'Nómina',
    moduleEmoji: '💵',
    title: 'Periodos de nómina',
    viewType: 'list',
    summary: 'Crea periodos semanales, quincenales o mensuales y sigue cada nómina de borrador a pagada.',
    description: 'Un periodo agrupa los recibos de un rango de fechas. Pasa por cuatro estados: borrador, calculada, aprobada y pagada.',
    importance: 'Separar el cálculo de la aprobación permite revisar antes de pagar. Una nómina aprobada o pagada ya no se modifica.',
    tips: [
      'Al crear un periodo, Flowbit propone las fechas siguientes al último de la misma periodicidad.',
      'Quincenal paga 15 días y mensual 30, aunque el mes tenga más o menos días.'
    ],
    relatedArticles: ['payroll-period-detail', 'payroll-settings'],
    tags: ['nómina', 'periodo', 'quincena', 'semana', 'pago'],
    isNew: true
  },
  {
    id: 'payroll-period-detail',
    routePatterns: ['/admin/payroll/:id'],
    module: 'payroll',
    moduleLabel: 'Nómina',
    moduleEmoji: '💵',
    title: 'Calcular y aprobar la nómina',
    viewType: 'detail',
    level: 'intermedio',
    summary: 'Calcula percepciones, ISR, IMSS e INFONAVIT de todo el equipo en un clic, revisa y aprueba.',
    description: 'El cálculo toma el salario vigente al final del periodo, las horas extra aprobadas, las vacaciones y permisos aprobados, las faltas que se descuentan y los ajustes del periodo.',
    importance: 'Reúne en un solo paso todo lo que antes se capturaba a mano. El costo total muestra cuánto paga realmente la empresa por cada persona.',
    tips: [
      'Horas extra: las primeras 9 por semana se pagan dobles y el resto triples; las dobles exentan 50% hasta 5 UMA por semana.',
      'Vacaciones: se paga el sueldo de esos días más la prima vacacional (25% mínimo), exenta hasta 15 UMA.',
      'Domingo laborado: prima dominical de 25%. Descanso o festivo laborado: doble además del sueldo.',
      'Agrega bonos, aguinaldo, comisiones o préstamos como ajustes y recalcula.',
      'Quien entra o sale a mitad del periodo cobra la parte proporcional.',
      'Al aprobar, cada empleado con usuario ve su recibo en «Mis recibos».'
    ],
    wizard: {
      id: 'wizard-first-payroll',
      title: 'Tu primera nómina',
      description: 'Lo necesario para calcular una nómina correcta.',
      estimatedMinutes: 25,
      steps: [
        {
          id: 'fiscal',
          title: 'Revisa la configuración fiscal',
          description: 'Configura el año y verifica UMA, salario mínimo, ISR, prima de riesgo e ISN.',
          action: { label: 'Configuración fiscal', route: '/admin/payroll/settings' }
        },
        {
          id: 'salaries',
          title: 'Registra los salarios',
          description: 'Cada empleado necesita un salario vigente con su SBC.',
          action: { label: 'Salarios', route: '/admin/salaries' },
          warning: 'Los empleados sin salario no se calculan.'
        },
        {
          id: 'attendance',
          title: 'Revisa la asistencia',
          description: 'Aprueba horas extra, detecta faltas y aprueba vacaciones pendientes del periodo.',
          action: { label: 'Reporte de asistencias', route: '/admin/attendances/report' }
        },
        {
          id: 'calculate',
          title: 'Calcula, revisa y aprueba',
          description: 'Crea el periodo, agrega ajustes, calcula y revisa los recibos antes de aprobar.',
          action: { label: 'Nueva nómina', route: '/admin/payroll/create' },
          checklist: ['Avisos atendidos', 'Recibos revisados', 'Nómina aprobada', 'Nómina marcada como pagada']
        }
      ]
    },
    faqs: [
      {
        question: '¿Flowbit timbra el CFDI de nómina?',
        answer: 'Todavía no. Los conceptos guardan su clave del SAT para preparar el timbrado, pero el recibo de Flowbit es informativo.'
      },
      {
        question: '¿Puedo corregir una nómina aprobada?',
        answer: 'Sí, mientras no esté pagada: usa «Reabrir para recalcular». Una nómina pagada ya no se modifica.'
      }
    ],
    relatedArticles: ['payroll-slip', 'hr-attendance-report', 'payroll-settings'],
    tags: ['calcular nómina', 'ISR', 'IMSS', 'INFONAVIT', 'horas extra', 'prima vacacional', 'aguinaldo', 'recibo', 'costo patronal'],
    isNew: true
  },
  {
    id: 'payroll-slip',
    routePatterns: ['/admin/payroll/slips/:id', '/admin/payroll/my-payslips'],
    module: 'payroll',
    moduleLabel: 'Nómina',
    moduleEmoji: '💵',
    title: 'Recibos de nómina',
    viewType: 'detail',
    description: 'El recibo detalla percepciones (gravadas y exentas), deducciones y el neto a pagar. Owner y admin ven además las cuotas patronales y el costo total.',
    importance: 'Cada empleado con usuario consulta sus recibos y su saldo de vacaciones en «Mis recibos», sin pedirlos a RR. HH.',
    tips: [
      'Los recibos aparecen para el empleado cuando la nómina se aprueba.',
      'Usa «Imprimir» para guardarlo en PDF desde el navegador.',
      'El recibo no sustituye al CFDI timbrado.'
    ],
    relatedArticles: ['payroll-period-detail', 'hr-leaves'],
    tags: ['recibo', 'mis recibos', 'neto', 'percepciones', 'deducciones'],
    isNew: true
  },

  // ─── EQUIPO ───────────────────────────────────────────────────────────────────
  {
    id: 'team-list',
    routePatterns: ['/admin/team'],
    module: 'team',
    moduleLabel: 'Equipo',
    moduleEmoji: '👨‍💼',
    title: 'Gestión de Equipo',
    viewType: 'team',
    description: 'El módulo de equipo permite gestionar los miembros que tienen acceso a tu empresa en Flowbit, sus roles y niveles de permiso.',
    importance: 'Una gestión correcta del equipo garantiza que cada persona tenga el acceso apropiado y que la información sensible esté protegida. Los roles determinan las capacidades de cada miembro.',
    tips: [
      'Al invitar, la persona recibe un correo con el enlace para aceptar. Si no le llega, usa «Reenviar» en «Invitaciones enviadas» y pídele que revise el spam.',
      'Invita al correo con el que la persona entra a Flowbit. Si aún no tiene cuenta, el enlace abre el registro y, al confirmar ese correo, llega directo a la invitación.',
      'Si el correo no sale, la invitación sigue pendiente: avísale a la persona que entre a Flowbit y abra «Invitaciones».',
      'Los roles determinan los permisos: Owner > Admin > Member > Viewer.',
      'El Owner tiene control total incluyendo facturación; limita el número de Owners.',
      'Los Viewer solo pueden consultar; no pueden crear ni modificar información.',
      'Puedes remover un miembro en cualquier momento sin perder su historial de trabajo.'
    ],
    process: [
      { step: 1, title: 'Invitar Colaborador', description: 'Ingresa el email del colaborador y selecciona el rol apropiado para sus funciones.' },
      { step: 2, title: 'Aceptar Invitación', description: 'El colaborador recibe un correo, entra con esa misma dirección y acepta la invitación.' },
      { step: 3, title: 'Acceso Activo', description: 'El miembro ya puede acceder a la empresa con el rol y permisos asignados.' },
      { step: 4, title: 'Gestión Continua', description: 'Ajusta roles o remueve miembros según cambios en el equipo o la organización.' }
    ],
    relatedModules: [
      { label: 'Socios', route: '/admin/partners' },
      { label: 'Invitaciones', route: '/admin/invitations' }
    ],
    tags: ['equipo', 'miembros', 'roles', 'permisos', 'acceso', 'invitaciones', 'colaboradores']
  },
  {
    id: 'invitations',
    routePatterns: ['/admin/invitations'],
    module: 'team',
    moduleLabel: 'Equipo',
    moduleEmoji: '👨‍💼',
    title: 'Mis Invitaciones',
    viewType: 'list',
    description: 'Lista de invitaciones que has recibido para unirte a empresas en Flowbit. Puedes aceptar o rechazar cada una.',
    importance: 'Gestionar tus invitaciones te permite colaborar en múltiples empresas con un solo usuario y login. Cada empresa es un entorno independiente con sus propios datos.',
    tips: [
      'Puedes pertenecer a múltiples empresas con un solo login de Flowbit.',
      'Acepta solo invitaciones de empresas que reconozcas y en las que debas colaborar.',
      'Las invitaciones llegan al correo con el que inicias sesión, no al que escribas en tu perfil. Si no ves una, pide que la envíen a ese correo.',
      'Al aceptar, la empresa aparece en tu selector de empresa del header (esquina superior).',
      'Rechazar una invitación no afecta tu cuenta ni tus otras empresas.'
    ],
    relatedModules: [
      { label: 'Equipo', route: '/admin/team' }
    ],
    tags: ['invitaciones', 'equipo', 'empresa', 'acceso', 'multi-empresa']
  },

  // ─── AGENDA ───────────────────────────────────────────────────────────────────
  {
    id: 'agenda',
    routePatterns: ['/admin/agenda'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Agenda y Calendario',
    viewType: 'dashboard',
    description: 'La agenda muestra en un calendario todas las tareas de proyectos y actividades CRM programadas, permitiendo una vista temporal del trabajo del equipo.',
    importance: 'Permite planificar el trabajo a futuro, detectar sobrecargas de trabajo y conflictos de agenda, y asegurarte de que ningún compromiso se olvide.',
    tips: [
      'La agenda combina tareas de proyectos y actividades CRM en un solo calendario.',
      'Filtra por responsable para ver solo tu agenda personal o la de un compañero.',
      'Los eventos en rojo indican tareas o actividades atrasadas que requieren atención inmediata.',
      'Haz clic en un evento para ver el detalle o acceder directamente al elemento relacionado.',
      'Usa la vista semanal para planificación detallada y la mensual para una visión general.'
    ],
    relatedModules: [
      { label: 'Tareas', route: '/admin/tasks' },
      { label: 'CRM Leads', route: '/admin/crm/leads' },
      { label: 'Proyectos', route: '/admin/projects' }
    ],
    tags: ['agenda', 'calendario', 'programación', 'tareas', 'actividades', 'planificación']
  },

  // ─── PERFIL & CONFIGURACIÓN ───────────────────────────────────────────────────
  {
    id: 'profile',
    routePatterns: ['/admin/profile'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Perfil de Usuario',
    viewType: 'config',
    description: 'Tu perfil contiene tu información personal, foto y preferencias dentro de la plataforma.',
    importance: 'Un perfil completo facilita la identificación en el equipo y mejora la experiencia de uso. Tu nombre de display aparece en tareas, aprobaciones y actividades CRM.',
    tips: [
      'Mantén tu email actualizado para recibir notificaciones correctamente.',
      'Tu foto de perfil aparece en el avatar del header y en asignaciones.',
      'El nombre de display es el que ven tus compañeros en tareas, aprobaciones y CRM.',
      'Cambia tu contraseña en la sección «Contraseña» de tu perfil. Usa una distinta a la de otros sitios: si se filtra en uno, no abre Flowbit.',
      'Activa la verificación en dos pasos: además de tu contraseña, Flowbit te pide un código de tu teléfono al iniciar sesión.',
      'Registra un segundo dispositivo como respaldo (otro teléfono o un gestor como 1Password). Si pierdes el único que tienes, no podrás entrar por tu cuenta.'
    ],
    process: [
      { step: 1, title: 'Abre la verificación en dos pasos', description: 'Está al final de tu perfil. Presiona «Activar» y ponle un nombre al dispositivo.' },
      { step: 2, title: 'Escanea el código QR', description: 'Usa una app de autenticación: Google Authenticator, Microsoft Authenticator, 1Password u otra. Si no puedes escanear, escribe la clave que aparece al lado.' },
      { step: 3, title: 'Confirma con el código', description: 'Escribe los 6 dígitos que muestra la app. Al confirmar se cierra tu sesión en los demás dispositivos.' },
      { step: 4, title: 'Agrega un respaldo', description: 'Presiona «Agregar otro dispositivo» y repite los pasos con un segundo teléfono o gestor de contraseñas.' }
    ],
    faqs: [
      { question: '¿Cómo cambio mi contraseña?', answer: 'En tu perfil, presiona «Cambiar contraseña», escribe la actual y dos veces la nueva (mínimo 8 caracteres). Se cierra tu sesión en los demás dispositivos; en algunos puede tardar hasta una hora. Si no recuerdas la actual, cierra sesión y usa «¿Olvidaste tu contraseña?».' },
      { question: '¿Es obligatoria la verificación en dos pasos?', answer: 'No. Cada persona decide si la activa. La recomendamos si eres owner o admin, porque tu cuenta ve nómina, cobranza y la exportación de datos.' },
      { question: '¿Qué hago si perdí mi teléfono?', answer: 'Al pedirte el código, elige otro de tus dispositivos registrados. Si no tienes otro, contacta a quien administra tu instalación de Flowbit: comprobará que eres tú y quitará el dispositivo perdido.' },
      { question: '¿Por qué no funciona mi código?', answer: 'Cambia cada 30 segundos: escribe el que ves en ese momento. Si sigue fallando, activa la fecha y hora automáticas de tu teléfono.' }
    ],
    relatedModules: [
      { label: 'Equipo', route: '/admin/team' }
    ],
    tags: ['perfil', 'usuario', 'configuración', 'contraseña', 'foto', 'personal', 'seguridad', 'verificación en dos pasos', '2fa', 'código']
  },
  {
    id: 'settings',
    routePatterns: ['/admin/settings'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Configuración de Empresa',
    viewType: 'config',
    description: 'La configuración permite personalizar los datos y preferencias de tu empresa en Flowbit: nombre, logo, zona horaria, moneda predeterminada y datos fiscales.',
    importance: 'Una configuración correcta garantiza que los documentos, reportes y comunicaciones reflejen correctamente la identidad de tu empresa. Los datos fiscales son críticos para la facturación.',
    tips: [
      'El nombre y logo de la empresa aparecen en documentos y en el selector de empresa del header.',
      'Si tienes varias empresas, aquí se edita la empresa en uso (la que muestra el selector del encabezado). Cambia de empresa para configurar otra.',
      'Configura la moneda predeterminada para que se use en nuevas órdenes y solicitudes.',
      'La zona horaria afecta las fechas y horarios en notificaciones y reportes.',
      'Los datos fiscales (RFC, dirección fiscal) son necesarios para emitir documentos oficiales.',
      'En «Órdenes: términos y condiciones predeterminados» (owner o admin) escribe un texto para ventas y otro para compras. Se precargan en cada orden nueva del panel y salen en la orden impresa y en la cotización en línea. No cambian las órdenes que ya existen.'
    ],
    relatedModules: [
      { label: 'Equipo', route: '/admin/team' },
      { label: 'Mis empresas', route: '/admin/companies' },
      { label: 'Exportar datos', route: '/admin/data-export' }
    ],
    tags: ['configuración', 'empresa', 'ajustes', 'preferencias', 'fiscal', 'RFC', 'términos y condiciones']
  },
  {
    id: 'data-export',
    routePatterns: ['/admin/data-export'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Exportar todos los datos de la empresa',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Con un clic descargas todos los datos de tu empresa en un ZIP de archivos CSV: tus datos son tuyos.',
    description: 'Genera un archivo ZIP con un CSV por cada tabla de tu empresa (contactos, productos, órdenes, pagos, gastos y presupuestos, inventario y conteos físicos, CRM, proyectos, punto de venta, aprobaciones, sitio web, Recursos Humanos y, si lo pides, nómina) y un LEEME.txt que explica cada archivo y cuántas filas trae. Está en Configuración → Exportar datos.',
    importance: 'Flowbit es software libre y no te encierra: puedes respaldar tu información, entregarla a tu contador o auditor, o llevarla a otra herramienta cuando quieras, sin pedir permiso ni pagar por ello.',
    tips: [
      'Solo el propietario o un administrador puede exportar todos los datos.',
      'Los datos privados de empleados (CURP, NSS, cuentas bancarias, salarios y recibos de nómina) solo se incluyen si marcas la casilla correspondiente. Guarda ese ZIP en un lugar seguro.',
      'Los archivos abren directo en Excel, Google Sheets o LibreOffice. Las columnas «id» y «…_id» relacionan un archivo con otro (por ejemplo, las líneas de orden con su orden).',
      'No hay límite de 1000 filas: cada tabla se lee completa por bloques.',
      'Si alguna tabla no se pudo leer, el ZIP se genera de todos modos y el LEEME.txt dice cuál faltó y por qué.',
      'Haz una exportación mensual como respaldo propio, además de los respaldos de la plataforma.'
    ],
    process: [
      { step: 1, title: 'Abre la exportación', description: 'Ve a Configuración y presiona «Exportar datos», o búscalo con Ctrl+K.' },
      { step: 2, title: 'Decide si incluyes datos privados', description: 'Marca la casilla solo si necesitas la información personal y de nómina de tus empleados.' },
      { step: 3, title: 'Descarga el ZIP', description: 'Presiona «Descargar ZIP» y espera a que termine la barra de progreso. El archivo se llama flowbit-tu-empresa-fecha.zip.' }
    ],
    faqs: [
      { question: '¿Puedo volver a importar estos archivos?', answer: 'Los nombres de columna son los mismos de la base de datos, así que sirven para migrar a otra herramienta o para reimportar contactos y productos con la importación CSV.' },
      { question: '¿Un miembro del equipo puede llevarse los datos?', answer: 'No. La página solo funciona para propietarios y administradores, y la base de datos aplica las mismas reglas de acceso que en el resto del panel.' },
      { question: '¿Hay algo que no venga en el ZIP?', answer: 'Solo lo que no conviene o no sirve llevarse: contraseñas y NIP (el NIP de cada empleado en el kiosco, el token del kiosco y la contraseña de tu correo SMTP), los resúmenes que Flowbit recalcula solos (como la existencia por almacén, que sale del kardex) y las visitas anónimas de la tienda y del blog. Los archivos subidos (imágenes, adjuntos) vienen como registros, sin el archivo.' }
    ],
    relatedModules: [
      { label: 'Exportar datos', route: '/admin/data-export' },
      { label: 'Configuración', route: '/admin/settings' }
    ],
    relatedArticles: ['settings'],
    tags: ['exportar', 'respaldo', 'backup', 'zip', 'csv', 'portabilidad', 'migrar', 'datos', 'descargar']
  },
  {
    id: 'audit-log',
    routePatterns: ['/admin/audit-log'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Bitácora de auditoría: quién cambió qué y cuándo',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Flowbit guarda quién creó, cambió o borró cada orden, pago, producto, gasto y nómina, con el valor de antes y el de después.',
    description: 'La bitácora registra sola cada alta, cambio y borrado en órdenes, pagos de órdenes, productos, gastos, salarios, periodos de nómina y datos privados de empleados. De cada cambio guarda quién lo hizo, cuándo y qué campos cambiaron (antes → después). La consultas completa en Sistema → Bitácora de auditoría, y la de un solo registro en la sección «Historial de cambios» al final de la orden, el producto o el gasto.',
    importance: 'Cuando un precio, un pago o un salario no cuadra, la pregunta siempre es «¿quién lo cambió?». Con la bitácora la respuesta está a dos clics, sin depender de la memoria del equipo. También es la evidencia que piden un contador o un auditor.',
    tips: [
      'Solo el propietario y los administradores ven la bitácora. Un miembro del equipo no la ve ni puede borrarla: nadie la edita desde el panel.',
      'La CURP, el NSS, la CLABE, la cuenta bancaria, la fecha de nacimiento y las notas de RR. HH. se registran como «cambió (dato protegido)», nunca con su valor.',
      'Un cambio marcado como «automático» lo hizo el sistema: un pago con tarjeta de la tienda en línea, una tarea programada o un recálculo de la base.',
      'Los cambios de existencias y de costo promedio no aparecen aquí: el libro de movimientos de inventario ya los registra con su origen.',
      'Archivar y restaurar se muestran con esas palabras. Así distingues un registro archivado de uno borrado.',
      'Filtra por tipo de registro y por fechas para encontrar rápido un cambio. La vista muestra los 200 más recientes del filtro.',
      'La bitácora empieza a contar desde que se activa: los cambios anteriores no aparecen.'
    ],
    process: [
      { step: 1, title: 'Abre la bitácora', description: 'Ve a Sistema → Bitácora de auditoría, o búscala con Ctrl+K.' },
      { step: 2, title: 'Filtra', description: 'Elige el tipo de registro (orden, producto, gasto…), la acción y el rango de fechas.' },
      { step: 3, title: 'Revisa el cambio', description: 'Cada renglón dice quién, qué hizo y cuándo, con los campos que cambiaron. Presiona el nombre del registro para abrirlo.' },
      { step: 4, title: 'Historial de un registro', description: 'Dentro de una orden, un producto o un gasto, abre «Historial de cambios» al final de la página para ver solo los suyos.' }
    ],
    faqs: [
      { question: '¿Puedo borrar o corregir un renglón de la bitácora?', answer: 'No. La bitácora no se edita desde el panel ni desde la API: así sirve como evidencia. Si un dato quedó mal, corrígelo en el registro y la bitácora guardará también esa corrección.' },
      { question: '¿Hace más lento guardar una orden?', answer: 'No de forma perceptible: cada cambio agrega un renglón pequeño, solo con los campos que cambiaron. Y si la bitácora fallara, la orden se guarda de todos modos.' },
      { question: '¿Se incluye en la exportación de datos?', answer: 'Sí, en Exportar datos, junto con los datos privados de nómina, porque puede contener salarios. Solo se descarga si marcas esa casilla.' }
    ],
    relatedModules: [
      { label: 'Bitácora de auditoría', route: '/admin/audit-log' },
      { label: 'Exportar datos', route: '/admin/data-export' },
      { label: 'Equipo', route: '/admin/team' }
    ],
    relatedArticles: ['data-export', 'settings'],
    tags: ['auditoría', 'bitácora', 'historial', 'cambios', 'quién cambió', 'seguridad', 'trazabilidad', 'log']
  },
  {
    id: 'email-notifications',
    routePatterns: ['/admin/notifications'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Notificaciones por correo',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Recibe un correo cada vez que entra un pedido de tu tienda en línea, se registra un cobro, un cliente responde una cotización, llega una solicitud de aprobación o se registra un gasto, con un botón que abre el registro en Flowbit.',
    description: 'Activa avisos por correo para tu empresa y elige qué eventos los generan: pedidos de la tienda en línea, cotizaciones aceptadas, rechazadas o por vencer, cobros de clientes, pagos a proveedores, solicitudes de aprobación enviadas o resueltas, gastos registrados y gastos pagados. Los correos llegan al correo de la empresa o a la lista de destinatarios que definas, y cada uno trae el botón «Ver en Flowbit» que abre la orden, la solicitud o el gasto. Está en Sistema → Notificaciones.',
    importance: 'No todos en la empresa entran al panel a diario. Con los avisos por correo el dueño se entera de cada cobro sin abrir Flowbit, un aprobador ve la solicitud en su bandeja aunque no revise la campana, y los gastos no pasan desapercibidos.',
    tips: [
      'Lo más fácil es dejar el «Servidor de Flowbit»: no hay que configurar nada y las respuestas a los avisos llegan al correo de tu empresa.',
      'El servidor de Flowbit tiene un tope diario de correos por empresa. Si tu empresa genera muchos avisos, usa tu propio servidor (SMTP) y no tendrás ese límite.',
      'Con Gmail necesitas una «contraseña de aplicación» (requiere verificación en dos pasos). Tu contraseña normal de Gmail no funciona.',
      'Deja vacía la lista de destinatarios para usar el correo de la empresa (Configuración de Empresa). Si escribes correos, solo llegan a esos.',
      'Usa «Enviar correo de prueba» después de configurar: si algo falla, el mensaje dice qué revisar (usuario, contraseña, puerto o cifrado).',
      'Los cobros del punto de venta no generan aviso (serían uno por ticket). Para la caja, revisa el corte de cada sesión.',
      'En «Ventas», «Cotización aceptada» te avisa que una venta quedó confirmada y toca surtir y cobrar. «Cotización por vencer» llega una sola vez, cuando a una cotización compartida sin respuesta le quedan 3 días o menos.',
      '¿Vendes en tu tienda en línea? «Pedido de la tienda en línea» te avisa en cuanto el cliente termina su compra, con lo que pidió, cómo paga y a dónde va. Con transferencia o pago contra entrega es la única forma de enterarte sin abrir «Por surtir».',
      'Las solicitudes de categorías confidenciales y los permisos de RR. HH. avisan sin título ni monto: el detalle solo se ve dentro de Flowbit.',
      'Al activar los avisos, tu equipo también puede mandar cotizaciones al cliente con el botón «Correo» de la orden. Cuentan para el tope diario del servidor de Flowbit y aparecen en el historial.',
      'Si un aviso falla, el historial muestra el motivo y el botón «Reintentar».',
      'Los avisos los firma Bit, el mismo asistente del manual: cada correo trae un saludo según lo que pasó, el resumen del registro y el botón para abrirlo.',
      '¿Alguien no recibió un aviso o lo borró? Abre la orden, la solicitud o el gasto y elige «Reenviar notificación» en el menú de opciones. Sale al momento a los destinatarios actuales.'
    ],
    process: [
      { step: 1, title: 'Abre Notificaciones', description: 'Ve a Sistema → Notificaciones, o búscalo con Ctrl+K. Solo el propietario o un administrador lo ven.' },
      { step: 2, title: 'Actívalas y elige eventos', description: 'Enciende «Avisos por correo» y marca los eventos que quieres recibir.' },
      { step: 3, title: 'Revisa destinatarios', description: 'Deja vacío para usar el correo de la empresa, o escribe hasta 10 correos separados por coma.' },
      { step: 4, title: 'Elige el servidor', description: 'Servidor de Flowbit (sin configurar nada) o tu propio SMTP: elige tu proveedor (Gmail, Outlook, Zoho, Brevo, Resend), escribe usuario, contraseña y remitente.' },
      { step: 5, title: 'Guarda y prueba', description: 'Presiona «Guardar» y luego «Enviar correo de prueba». Revisa tu bandeja de entrada y la de spam.' }
    ],
    faqs: [
      { question: '¿Cuánto tarda en llegar un aviso?', answer: 'Los avisos se envían en tandas cada pocos minutos. El correo de prueba sale al momento.' },
      { question: '¿Dónde queda mi contraseña SMTP?', answer: 'Se guarda cifrada en el servidor y nunca vuelve a mostrarse, ni a ti ni a tu equipo. Para cambiarla, escribe una nueva.' },
      { question: '¿Por qué el aviso dice «Omitido»?', answer: 'No había destinatarios (la empresa no tiene correo y la lista está vacía) o se alcanzó el tope diario del servidor de Flowbit. Corrige el motivo y presiona «Reintentar».' },
      { question: 'El enlace abre otra empresa', answer: 'El botón «Ver en Flowbit» cambia solo a la empresa correcta si tienes varias. Si no tienes acceso a esa empresa, verás tu empresa en uso.' },
      { question: 'Activé «Pedido de la tienda en línea» y también «Cobro recibido». ¿Me llegan dos correos por un pedido con tarjeta?', answer: 'Sí: uno cuando el cliente hace el pedido y otro cuando el cobro con tarjeta se confirma. Si solo quieres uno, deja activo el que te sirva.' },
      { question: '¿Cómo reenvío un aviso?', answer: 'En el detalle de la orden, la solicitud o el gasto, abre el menú de opciones y elige «Reenviar notificación». Solo lo ven el propietario y los administradores. Se reenvía el último aviso del registro, marcado como «Reenvío», hasta 3 veces por hora.' },
      { question: '¿Por qué no veo «Reenviar notificación»?', answer: 'Solo aparece para el propietario o un administrador, y cuando el registro ya pudo generar avisos: una orden confirmada o una solicitud ya enviada. Si el registro nunca tuvo aviso (por ejemplo, el evento estaba apagado), Flowbit te lo dirá al intentarlo.' }
    ],
    relatedModules: [
      { label: 'Notificaciones', route: '/admin/notifications' },
      { label: 'Configuración', route: '/admin/settings' }
    ],
    relatedArticles: ['settings'],
    tags: ['notificaciones', 'correo', 'email', 'avisos', 'smtp', 'gmail', 'outlook', 'pagos', 'aprobaciones', 'gastos', 'reenviar', 'bit', 'cotizaciones', 'ventas', 'tienda en línea', 'pedidos']
  },

  // ─── MULTIEMPRESA ─────────────────────────────────────────────────────────────
  {
    id: 'companies',
    routePatterns: ['/admin/companies', '/admin/companies/create'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Mis empresas: crear y administrar varias empresas',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Con una sola cuenta puedes llevar varias empresas, cada una con sus propios datos, y cambiar entre ellas desde el encabezado.',
    description: '«Mis empresas» reúne todas las empresas en las que trabajas: las que creaste y las que te invitaron. Desde ahí creas una empresa nueva, eliges en cuál trabajar, marcas la que se abre al iniciar sesión, entras a su configuración o a su equipo, sales de las que ya no usas y archivas las propias que no necesitas. Cada empresa es independiente: contactos, productos, órdenes, inventario, tienda, sitio web, empleados y nómina no se comparten entre empresas.',
    importance: 'Si tienes más de un negocio, o llevas la administración de varios clientes, no necesitas una cuenta por cada uno. Entras una vez y cambias de empresa en un clic, sin riesgo de mezclar información.',
    tips: [
      'El selector de empresa del encabezado también tiene los accesos «Mis empresas» y «Nueva empresa».',
      'La empresa «En uso» es en la que estás trabajando ahora. Todo lo que captures se guarda en ella.',
      'La «Predeterminada» es la que se abre al iniciar sesión en un dispositivo nuevo. En el mismo navegador, Flowbit recuerda la última que usaste.',
      'Una empresa nueva empieza vacía. Al entrar verás «Primeros pasos» en el dashboard para configurarla.',
      'Al crear una empresa quedas como propietario. Invita a tu equipo desde Equipo: cada empresa tiene sus propios miembros y roles.',
      'Puedes tener hasta 10 empresas propias. Las empresas a las que te invitan no cuentan para ese límite.',
      'Configuración siempre muestra la empresa en uso. Revisa el nombre en el encabezado antes de editar.',
      '¿Creaste una empresa de prueba? Archívala: desaparece del selector y libera un lugar de tu límite, sin borrar nada. La restauras desde la sección «Archivadas».',
      'Si te invitaron a una empresa y ya no colaboras con ella, pulsa «Salir». Para volver, alguien del equipo tiene que invitarte de nuevo.'
    ],
    fields: [
      { label: 'Nombre', required: true, type: 'text', description: 'Nombre con el que identificas la empresa (2 a 120 caracteres). Aparece en el selector del encabezado.' },
      { label: 'Moneda', required: false, type: 'select', description: 'Moneda predeterminada de las órdenes de esta empresa.', tip: 'Cada empresa puede usar una moneda distinta.' },
      { label: 'Datos fiscales y de contacto', required: false, type: 'text', description: 'Razón social, RFC, dirección, correo y teléfono. Puedes completarlos después en Configuración.' }
    ],
    process: [
      { step: 1, title: 'Crea', description: 'En Mis empresas pulsa «Nueva empresa» y escribe el nombre.' },
      { step: 2, title: 'Configura', description: 'Completa los datos fiscales y sigue «Primeros pasos».' },
      { step: 3, title: 'Invita', description: 'Agrega a tu equipo desde Equipo.' },
      { step: 4, title: 'Cambia', description: 'Usa el selector del encabezado para pasar de una empresa a otra.' }
    ],
    faqs: [
      {
        question: '¿Los datos de una empresa se ven en otra?',
        answer: 'No. Cada empresa tiene sus propios contactos, productos, órdenes, inventario, empleados y reportes. Al cambiar de empresa, el panel muestra solo lo de la empresa en uso.'
      },
      {
        question: '¿Mi equipo ve todas mis empresas?',
        answer: 'No. Cada persona solo ve las empresas a las que fue invitada. Si quieres que alguien trabaje en dos empresas, invítalo en cada una.'
      },
      {
        question: '¿Puedo copiar productos o contactos de una empresa a otra?',
        answer: 'No hay una copia directa. Exporta el listado a CSV en la empresa de origen e impórtalo en la de destino.'
      },
      {
        question: '¿Puedo eliminar una empresa?',
        answer: 'Puedes archivarla, si eres propietario. Una empresa archivada desaparece del selector para todo su equipo y deja de contar para tu límite de 10, pero sus datos se conservan: la restauras en un clic desde «Archivadas». No se borra definitivamente para que nadie pierda información por error.'
      },
      {
        question: '¿Cómo salgo de una empresa a la que me invitaron?',
        answer: 'En Mis empresas pulsa «Salir» en la tarjeta de esa empresa. Si eres el único propietario no podrás salir: primero da el rol de propietario a otra persona en Equipo, o archiva la empresa.'
      },
      {
        question: '¿Por qué no veo los botones «Salir» y «Archivar»?',
        answer: 'Aparecen cuando tienes más de una empresa activa. Flowbit no te deja sin ninguna empresa: crea o restaura otra antes.'
      },
      {
        question: '¿Qué diferencia hay entre «En uso» y «Predeterminada»?',
        answer: '«En uso» es la empresa en la que trabajas en este momento. «Predeterminada» es la que se abre cuando inicias sesión en un navegador donde no habías entrado antes.'
      }
    ],
    relatedModules: [
      { label: 'Mis empresas', route: '/admin/companies' },
      { label: 'Configuración', route: '/admin/settings' },
      { label: 'Equipo', route: '/admin/team' }
    ],
    relatedArticles: ['settings'],
    tags: ['multiempresa', 'empresas', 'nueva empresa', 'crear empresa', 'cambiar de empresa', 'sucursal', 'negocios', 'predeterminada', 'selector', 'archivar empresa', 'salir de empresa', 'restaurar']
  },

  // ─── MANUAL ───────────────────────────────────────────────────────────────────
  {
    id: 'manual',
    routePatterns: ['/manual'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Manual de Usuario',
    viewType: 'config',
    description: 'Centro de documentación y ayuda de Flowbit. Encuentra guías detalladas de todos los módulos, procesos y funcionalidades de la plataforma.',
    importance: 'El manual es tu referencia principal para aprender a usar Flowbit correctamente y sacar el máximo provecho de cada módulo.',
    tips: [
      'Usa el buscador para encontrar rápidamente información sobre un tema específico.',
      'Navega por módulo en el menú lateral para explorar la documentación de cada sección.',
      'El asistente flotante (ícono en la esquina inferior derecha) también muestra ayuda contextual.',
      'Los diagramas de proceso muestran el flujo completo de cada operación del sistema.'
    ],
    relatedModules: [],
    tags: ['manual', 'ayuda', 'documentación', 'guía', 'soporte', 'tutorial']
  },
  // ─── TIENDA EN LÍNEA ─────────────────────────────────────────────────────────
  {
    id: 'storefront-settings',
    routePatterns: ['/admin/storefront'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Ajustes de la tienda',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Cada empresa de Flowbit puede publicar su propia tienda en línea; las ventas entran como órdenes reales al panel.',
    description: 'Desde aquí activas y personalizas tu tienda pública: la dirección web (slug), el branding, los textos de la portada, los datos de contacto, las políticas y la pasarela de pago con tarjeta. La tienda queda disponible en /stores/tu-slug.',
    importance: 'Es el interruptor y el escaparate de tu canal de venta en línea. Mientras la tienda esté desactivada o le falte algún requisito (productos publicados, método de envío y método de pago), tus clientes verán «Tienda no disponible» o no podrán completar la compra.',
    tips: [
      'El slug es la dirección pública de tu tienda: usa solo minúsculas, números y guiones, y elige un nombre corto y memorable porque cambiarlo rompe los enlaces que ya compartiste.',
      'Copia el enlace público con el botón de la sección «Enlace público» y compártelo en tus redes: es la puerta de entrada a tu catálogo.',
      'El banner y el logo se cargan por URL. Súbelos a tu hosting o CDN y pega la dirección; usa imágenes horizontales para el banner (mínimo 1600 px de ancho).',
      'La barra de anuncio es ideal para promociones temporales («Envío gratis en compras mayores a $1,000»). Déjala vacía cuando no tengas nada que anunciar.',
      'Completa las políticas de envío, devoluciones, privacidad y términos: además de dar confianza, muchas pasarelas y redes las exigen para aceptar anuncios.',
      'Los productos solo aparecen en la tienda si tienen activadas las opciones «Publicado en tienda» y «Se puede vender»; los marcados como destacados encabezan la portada.'
    ],
    fields: [
      { label: 'Estado de la tienda', required: true, type: 'boolean', description: 'Activa o desactiva la tienda pública completa.', tip: 'Desactívala mientras preparas el catálogo: los visitantes verán «Tienda no disponible» en lugar de una tienda a medias.' },
      { label: 'URL de la tienda (slug)', required: true, type: 'text', description: 'Identificador único en la dirección pública /stores/{slug}.', tip: 'Solo minúsculas, números y guiones. Debe ser único entre todas las tiendas de Flowbit.' },
      { label: 'Mostrar productos agotados', required: false, type: 'boolean', description: 'Define si el catálogo lista productos sin existencias.', tip: 'Mostrarlos ayuda al SEO y a captar interés, pero genera frustración si nunca se reabastecen.' },
      { label: 'URL del logo', required: false, type: 'text', description: 'Imagen del encabezado de la tienda.', tip: 'Usa PNG con fondo transparente y altura mínima de 120 px.' },
      { label: 'URL del banner (hero)', required: false, type: 'text', description: 'Imagen grande de la portada.', tip: 'Formato horizontal y peso menor a 300 KB para que la portada cargue rápido.' },
      { label: 'Color principal', required: false, type: 'text', description: 'Color de acento de botones y detalles de la tienda.', tip: 'Elige el color de tu marca y verifica que el texto blanco se lea encima.' },
      { label: 'Barra de anuncio', required: false, type: 'text', description: 'Mensaje fijo en la parte superior de la tienda.', tip: 'Mantenlo en una sola línea; se corta en pantallas pequeñas.' },
      { label: 'Título y subtítulo del hero', required: false, type: 'text', description: 'Textos principales de la portada.', tip: 'El título dice qué vendes; el subtítulo, por qué comprarte a ti.' },
      { label: 'Quiénes somos', required: false, type: 'textarea', description: 'Texto que se muestra en la página «Acerca de» de la tienda.', tip: 'Dos o tres párrafos bastan: quién eres, qué ofreces y cómo contactarte.' },
      { label: 'Contacto público', required: false, type: 'text', description: 'Email, teléfono, WhatsApp y dirección visibles para los compradores.', tip: 'El número de WhatsApp debe ir con código de país y sin espacios para que el enlace directo funcione.' },
      { label: 'Políticas', required: false, type: 'textarea', description: 'Envíos, devoluciones, aviso de privacidad y términos y condiciones.', tip: 'Escríbelas en lenguaje simple: son las preguntas que más frenan una compra.' }
    ],
    process: [
      { step: 1, title: 'Configura', description: 'Slug, branding y textos.' },
      { step: 2, title: 'Publica', description: 'Marca productos como publicados.' },
      { step: 3, title: 'Habilita', description: 'Envíos y métodos de pago.' },
      { step: 4, title: 'Activa', description: 'Enciende el estado de la tienda.' },
      { step: 5, title: 'Comparte', description: 'Difunde el enlace público.' }
    ],
    wizard: {
      id: 'wz-storefront-launch',
      title: 'Abre tu tienda en línea',
      description: 'De una tienda apagada a tu primera venta en línea, sin pasos ocultos.',
      estimatedMinutes: 20,
      steps: [
        {
          id: 'slug',
          title: 'Elige la dirección de tu tienda',
          description: 'Define el slug con el que tus clientes te encontrarán. Quedará como /stores/tu-slug y es el enlace que compartirás en redes.',
          action: { label: 'Ir a Ajustes de tienda', route: '/admin/storefront' },
          warning: 'Cambiar el slug después rompe los enlaces ya publicados. Decídelo bien la primera vez.'
        },
        {
          id: 'branding',
          title: 'Viste tu tienda',
          description: 'Carga el logo, el banner, el color principal y escribe el título y subtítulo de la portada.',
          checklist: ['Logo', 'Banner del hero', 'Color principal', 'Título y subtítulo', 'Texto de «Quiénes somos»']
        },
        {
          id: 'products',
          title: 'Publica tus productos',
          description: 'En cada producto activa «Publicado en tienda» y «Se puede vender». Marca como destacados los que quieres en la portada.',
          action: { label: 'Ir a Productos', route: '/admin/products' },
          tip: 'Sube una imagen y escribe una descripción por producto: el catálogo con fotos convierte mucho más.'
        },
        {
          id: 'shipping',
          title: 'Define cómo entregas',
          description: 'Crea al menos un método de envío con su costo y tiempo estimado. Sin métodos de envío el checkout no se puede completar.',
          action: { label: 'Métodos de envío', route: '/admin/storefront/shipping-methods' },
          checklist: ['Un método con costo', 'Tiempo estimado de entrega']
        },
        {
          id: 'payment',
          title: 'Define cómo te pagan',
          description: 'Activa al menos un método de pago manual (transferencia, contra entrega) o habilita el cobro con tarjeta vía Stripe.',
          action: { label: 'Métodos de pago', route: '/admin/payment-methods' },
          tip: 'Puedes ofrecer ambos: los manuales se concilian desde el panel y la tarjeta se cobra y confirma sola.'
        },
        {
          id: 'activate',
          title: 'Enciende la tienda y pruébala',
          description: 'Activa el estado de la tienda, abre el enlace público y completa una compra de prueba de principio a fin.',
          action: { label: 'Ver mis órdenes', route: '/admin/orders' },
          tip: 'La orden de prueba aparecerá en Órdenes con el badge «Tienda en línea». Puedes cancelarla después.'
        },
        {
          id: 'share',
          title: 'Comparte tu tienda',
          description: 'Copia el enlace público desde los ajustes y publícalo en tus redes, tu firma de correo y tu perfil de WhatsApp Business.',
          tip: 'Comparte también enlaces directos a productos concretos: cada producto tiene su propia dirección.'
        }
      ]
    },
    faqs: [
      {
        question: '¿Puedo mostrar mi tienda dentro de otra página web con un iframe?',
        answer: 'No. Por seguridad, las páginas de Flowbit (panel, tienda y sitio web) no se pueden incrustar en un iframe de otro dominio: el navegador las bloquea para evitar que un tercero las suplante. Enlaza a la dirección de tu tienda con un botón o un enlace.'
      },
      {
        question: '¿Las ventas de la tienda descuentan inventario automáticamente?',
        answer: 'Se apartan en el momento de la compra y se descuentan al surtir. La orden llega confirmada con su entrega ya preparada: el stock queda reservado en el almacén de la tienda (nadie más puede venderlo) y se descuenta cuando el almacén confirma el picking de salida.'
      },
      {
        question: '¿Puedo tener la tienda visible pero sin vender?',
        answer: 'Sí. Deja la tienda activa sin métodos de envío o con los productos marcados como no vendibles: el catálogo se ve como escaparate pero no se puede completar el checkout.'
      },
      {
        question: '¿Los clientes necesitan crear una cuenta para comprar?',
        answer: 'No. El checkout funciona como invitado. Crear cuenta es opcional y solo sirve para consultar el historial de pedidos desde la propia tienda.'
      },
      {
        question: '¿La tienda se ve bien en celular?',
        answer: 'Sí, todas las vistas públicas son responsivas. Aun así, revisa tu banner y tu barra de anuncio en pantalla pequeña antes de difundir el enlace.'
      }
    ],
    relatedModules: [
      { label: 'Productos', route: '/admin/products' },
      { label: 'Métodos de envío', route: '/admin/storefront/shipping-methods' },
      { label: 'Cupones', route: '/admin/storefront/coupons' },
      { label: 'Analítica', route: '/admin/storefront/analytics' }
    ],
    relatedArticles: ['storefront-shipping-list', 'storefront-coupons-list', 'storefront-stripe', 'storefront-fulfillment', 'products-create'],
    tags: ['tienda', 'ecommerce', 'storefront', 'en línea', 'slug', 'branding', 'vender', 'catálogo']
  },
  {
    id: 'storefront-fulfillment',
    routePatterns: [],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Cómo atender un pedido de la tienda',
    viewType: 'detail',
    level: 'basico',
    isNew: true,
    summary: 'Un pedido en línea recorre el mismo flujo que cualquier venta: orden confirmada, entrega, picking y descuento de inventario.',
    description: 'Recorrido completo de un pedido desde que el cliente paga en la tienda hasta que sale de tu almacén. Explica dónde ver los pedidos, cómo identificar los que vienen del canal en línea y cuándo se afecta el inventario.',
    importance: 'La tienda no es un sistema aparte: sus pedidos son órdenes de venta reales. Entender el flujo evita el error más común, creer que el stock ya se descontó cuando en realidad se descuenta al confirmar el picking de salida.',
    tips: [
      'Los pedidos en línea llegan a Órdenes con el badge «Tienda en línea»; filtra por ese origen para atenderlos primero.',
      'Para enterarte de cada pedido sin estar en el panel, activa «Pedido de la tienda en línea» en Sistema → Notificaciones: llega un correo con lo que pidió el cliente y un botón que abre la orden.',
      'Un pedido nace confirmado y con su entrega preparada: el stock queda apartado en el almacén de la tienda y aparece en «Por surtir».',
      'Si el cliente pagó con tarjeta, el cobro se registra solo. Los pagos manuales (transferencia, contra entrega) se registran con «Registrar cobro» cuando confirmes que el dinero entró.',
      'El costo de envío se agrega como una línea más de la orden para que los totales e impuestos cuadren.',
      'Como el stock se aparta al comprar, la tienda ya no vende unidades comprometidas con otro canal.'
    ],
    process: [
      { step: 1, title: 'Pedido', description: 'El cliente compra en la tienda.' },
      { step: 2, title: 'Orden', description: 'Llega confirmada y con el stock apartado.' },
      { step: 3, title: 'Cobro', description: 'Automático con tarjeta o registrado a mano.' },
      { step: 4, title: 'Surtido', description: 'El almacén confirma el picking; baja el inventario.' },
      { step: 5, title: 'Entregada', description: 'La orden se marca sola como entregada.' }
    ],
    wizard: {
      id: 'wz-storefront-fulfillment',
      title: 'Atiende tu primer pedido en línea',
      description: 'Del aviso de compra al paquete entregado.',
      estimatedMinutes: 8,
      steps: [
        {
          id: 'find',
          title: 'Localiza el pedido',
          description: 'Abre «Por surtir»: ahí están las órdenes con entrega pendiente. Las de la tienda llevan el badge «Tienda en línea».',
          action: { label: 'Ir a Por surtir', route: '/admin/orders?delivery=pending' }
        },
        {
          id: 'payment',
          title: 'Verifica el pago',
          description: 'Si el cliente pagó con tarjeta, la orden ya aparece pagada. Si eligió un método manual, confirma que recibiste el dinero y usa «Registrar cobro» con la referencia de la transferencia.',
          tip: 'No prepares el envío de un pago por transferencia sin verificar el comprobante en tu banco.'
        },
        {
          id: 'prepare',
          title: 'Prepara la mercancía',
          description: 'Revisa existencias en el almacén de salida y arma el paquete con las cantidades de cada línea.',
          action: { label: 'Ver Productos', route: '/admin/products' }
        },
        {
          id: 'picking',
          title: 'Surte y confirma el picking',
          description: 'En la orden, el panel de entrega enlaza el picking ya preparado. Escanéalo o confírmalo: en ese momento baja el inventario y la orden queda «Entregada». Si faltó algo, se crea un backorder con lo pendiente.',
          action: { label: 'Ir a Movimientos', route: '/admin/pickings' },
          tip: 'Registra la guía o número de rastreo en las notas de la orden para poder responder al cliente después.'
        }
      ]
    },
    faqs: [
      {
        question: '¿Cómo cancelo un pedido en línea?',
        answer: 'Si no se ha cobrado ni surtido, cancélala desde su detalle y el stock apartado se libera. Si ya se cobró, registra una devolución: el reembolso con tarjeta se hace en tu panel de Stripe y en Flowbit queda el documento de devolución, que también aparece en la analítica.'
      },
      {
        question: '¿El cliente recibe algún aviso?',
        answer: 'Al comprar ve la página de confirmación con su número de pedido, que puede consultar después con su correo. Los avisos por correo dependen de la configuración de tu proveedor de email.'
      }
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Movimientos', route: '/admin/pickings' },
      { label: 'Ajustes de tienda', route: '/admin/storefront' }
    ],
    relatedArticles: ['orders-detail', 'pickings-detail', 'storefront-settings'],
    tags: ['pedido', 'tienda', 'cumplimiento', 'envío', 'entrega', 'inventario', 'fulfillment']
  },
  {
    id: 'storefront-design',
    routePatterns: [],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Diseño y plantillas de la tienda',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Elige una plantilla, una paleta y una tipografía; la vista previa te muestra el resultado antes de guardar.',
    description: 'Desde Ajustes de tienda puedes cambiar por completo el aspecto de tu tienda sin tocar código: seis plantillas, diez paletas de color, cinco tipografías y control de qué secciones aparecen en la portada.',
    importance: 'El diseño es lo primero que juzga quien llega a tu tienda. Una plantilla acorde a lo que vendes y colores consistentes con tu marca transmiten confianza antes de que el cliente lea una sola descripción de producto.',
    tips: [
      'Empieza por la plantilla: cada una está pensada para un tipo de negocio y ya trae paleta, tipografía y composición que combinan entre sí.',
      'Cambiar de plantilla reinicia tus personalizaciones de color y tipografía, así que elígela primero y afina después.',
      'La vista previa refleja lo que estás editando en tiempo real; revísala también en «Celular», que es por donde llegará la mayoría de tus visitas.',
      'Si eliges un color claro (amarillo, lima, cian), Flowbit ajusta automáticamente el tono de los botones para que el texto se lea, y te avisa cuando lo hace.',
      'Las tipografías distintas de «Sistema» se descargan al abrir la tienda: se ven mejor, pero cargan un poco más lento en conexiones malas.',
      'Los beneficios de la portada son editables: cámbialos por los tuyos reales (horario, garantía, cobertura de envío) en lugar de dejar los de ejemplo.',
      'La plantilla «Noir» usa fondo oscuro en toda la tienda; revisa que las fotos de tus productos se vean bien sobre negro antes de publicarla.'
    ],
    fields: [
      { label: 'Plantilla', required: true, type: 'select', description: 'Define hero, tarjetas, esquinas y tipografía base.', tip: 'Aurora para empezar, Boutique para moda, Impulso para ofertas, Mercado para alimentos, Noir para marcas premium, Esencial para catálogos grandes.' },
      { label: 'Paleta de colores', required: false, type: 'select', description: 'Conjunto de tres colores que combinan entre sí.', tip: 'Elige la paleta más cercana a tu marca y personaliza solo si hace falta.' },
      { label: 'Colores personalizados', required: false, type: 'text', description: 'Sobrescriben el color principal, secundario o de acento.', tip: 'Déjalos vacíos para usar los de la paleta; puedes personalizar solo uno.' },
      { label: 'Tipografía', required: false, type: 'select', description: 'Par de fuentes para títulos y texto.', tip: '«Sistema» es la más rápida; las demás dan más personalidad.' },
      { label: 'Composición del hero', required: false, type: 'select', description: 'Cómo se arma la parte superior de la portada.', tip: '«Banner a sangre» necesita que hayas cargado una imagen de banner.' },
      { label: 'Tarjeta de producto', required: false, type: 'select', description: 'Aspecto de cada producto en las rejillas.', tip: '«Minimalista» luce mejor con fotos de fondo blanco y uniforme.' },
      { label: 'Secciones de la portada', required: false, type: 'boolean', description: 'Qué bloques se muestran: categorías, destacados, historia y beneficios.', tip: 'Si tienes pocos productos, desactiva categorías y deja solo destacados.' },
      { label: 'Productos destacados', required: false, type: 'number', description: 'Cuántos productos aparecen en la portada (entre 4 y 12).', tip: '8 funciona bien en casi todas las pantallas.' }
    ],
    wizard: {
      id: 'wz-storefront-design',
      title: 'Dale identidad a tu tienda',
      description: 'De la plantilla por defecto a una tienda que parece tuya.',
      estimatedMinutes: 10,
      steps: [
        {
          id: 'template',
          title: 'Elige tu plantilla',
          description: 'Abre Ajustes de tienda y ve a «Diseño de la tienda». Elige la plantilla pensada para lo que vendes.',
          action: { label: 'Ir a Ajustes de tienda', route: '/admin/storefront' },
          warning: 'Cambiar de plantilla después reinicia los colores y la tipografía que hayas personalizado.'
        },
        {
          id: 'colors',
          title: 'Ajusta los colores',
          description: 'Elige la paleta más cercana a tu marca. Si tienes un color corporativo exacto, pégalo en «Colores personalizados».',
          tip: 'Si aparece el aviso de contraste, tu color se conserva: solo los botones usan un tono ajustado para que la etiqueta se lea.'
        },
        {
          id: 'typography',
          title: 'Define la tipografía',
          description: 'Prueba los cinco pares tipográficos en la vista previa y quédate con el que mejor exprese tu marca.'
        },
        {
          id: 'sections',
          title: 'Arma tu portada',
          description: 'Activa o desactiva categorías, destacados, tu historia y los beneficios. Decide cuántos productos destacados mostrar.',
          checklist: ['Secciones elegidas', 'Número de destacados', 'Texto del botón principal']
        },
        {
          id: 'benefits',
          title: 'Escribe tus beneficios reales',
          description: 'Sustituye los beneficios de ejemplo por los tuyos: cobertura de envío, garantía, horario de atención o formas de pago.',
          tip: 'Tres beneficios concretos convencen más que seis genéricos.'
        },
        {
          id: 'review',
          title: 'Revisa en celular y publica',
          description: 'Cambia la vista previa a «Celular», guarda y abre tu tienda real para confirmar que todo se ve como esperas.',
          action: { label: 'Ver mis órdenes', route: '/admin/orders' }
        }
      ]
    },
    faqs: [
      {
        question: '¿Puedo usar mi color de marca exacto?',
        answer: 'Sí. El color que capturas se conserva tal cual en fondos y detalles. Solo cuando un botón necesita texto encima y tu color no da contraste suficiente, se usa un tono ajustado de ese mismo color para que la etiqueta sea legible; el panel te avisa cuando ocurre.'
      },
      {
        question: '¿Cambiar de plantilla afecta mis productos o pedidos?',
        answer: 'No. El diseño solo cambia la presentación. Productos, precios, inventario, cupones y pedidos no se tocan.'
      },
      {
        question: '¿Cuándo se ven los cambios en mi tienda?',
        answer: 'En cuanto guardas. La vista previa del panel muestra el resultado antes de publicar.'
      },
      {
        question: '¿Puedo volver al diseño anterior?',
        answer: 'Sí, basta con volver a elegir la plantilla y los colores previos. No se borra nada al cambiar de diseño.'
      }
    ],
    relatedModules: [
      { label: 'Ajustes de tienda', route: '/admin/storefront' },
      { label: 'Productos', route: '/admin/products' }
    ],
    relatedArticles: ['storefront-settings', 'storefront-public', 'storefront-analytics'],
    tags: ['diseño', 'plantilla', 'tema', 'colores', 'paleta', 'tipografía', 'personalizar', 'branding', 'portada']
  },
  {
    id: 'storefront-coupons-list',
    routePatterns: ['/admin/storefront/coupons'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Cupones de descuento',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Los cupones aplican descuentos por porcentaje o monto fijo en el carrito de tu tienda, con vigencia y límite de usos.',
    description: 'Listado de los cupones de tu tienda en línea. Cada cupón tiene un código que el cliente escribe en el carrito y reglas que definen cuándo es válido: fechas, compra mínima y número máximo de usos.',
    importance: 'Los cupones son tu herramienta de promoción medible: puedes lanzar campañas por temporada, recuperar carritos abandonados o premiar a tu comunidad, sabiendo exactamente cuántas veces se usó cada código.',
    tips: [
      'Usa códigos cortos, en mayúsculas y fáciles de dictar por teléfono o de escribir en un celular: BIENVENIDO10 funciona mejor que dscto-nvo-2026.',
      'Un código por campaña. Si lanzas el mismo descuento en Instagram y en tu newsletter, crea dos códigos distintos para saber qué canal vendió más.',
      'El límite de usos protege tu margen si el código se filtra a un sitio de descuentos.',
      'La compra mínima se compara contra el subtotal sin impuestos, no contra el total final.',
      'Archiva los cupones vencidos en lugar de borrarlos: así conservas el historial de las órdenes que los usaron.'
    ],
    relatedModules: [
      { label: 'Ajustes de tienda', route: '/admin/storefront' },
      { label: 'Analítica', route: '/admin/storefront/analytics' }
    ],
    relatedArticles: ['storefront-coupons-create', 'storefront-settings'],
    tags: ['cupón', 'descuento', 'promoción', 'código', 'tienda', 'campaña']
  },
  {
    id: 'storefront-coupons-create',
    routePatterns: ['/admin/storefront/coupons/create'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Crear un cupón',
    viewType: 'create',
    level: 'intermedio',
    isNew: true,
    summary: 'Define código, tipo de descuento, vigencia y límite de usos para lanzar una promoción en tu tienda.',
    description: 'Formulario de alta de un cupón de descuento. Define el código que escribirá el cliente, si el descuento es porcentual o de monto fijo, y las condiciones bajo las que se acepta.',
    importance: 'Un cupón mal configurado se convierte en pérdida directa: sin compra mínima ni límite de usos, un descuento generoso puede aplicarse miles de veces en pedidos pequeños.',
    tips: [
      'Antes de publicar el código, pruébalo tú mismo en el carrito de tu tienda con un pedido real de prueba.',
      'Para descuentos de porcentaje, el ahorro se reparte proporcionalmente en cada línea del pedido; para monto fijo se agrega una línea negativa al total.',
      'Deja «Vigente hasta» siempre lleno en campañas de temporada: es la forma más segura de que la promoción termine sola.',
      'La descripción interna no la ve el cliente: úsala para anotar en qué campaña o red social se publicó el código.'
    ],
    fields: [
      { label: 'Código', required: true, type: 'text', description: 'Texto que el cliente escribe en el carrito para obtener el descuento.', tip: 'Se compara sin distinguir mayúsculas. Evita caracteres confusos como la O y el cero.' },
      { label: 'Tipo de descuento', required: true, type: 'select', description: 'Porcentaje sobre el subtotal o monto fijo en dinero.', tip: 'El porcentaje escala con el tamaño del pedido; el monto fijo es más agresivo en pedidos chicos.' },
      { label: 'Porcentaje / Monto de descuento', required: true, type: 'number', description: 'Valor del descuento según el tipo elegido.', tip: 'En porcentaje captura solo el número (10 significa 10 %).' },
      { label: 'Compra mínima', required: false, type: 'number', description: 'Subtotal sin impuestos que debe alcanzar el carrito para aceptar el cupón.', tip: 'Ponla por encima de tu ticket promedio para que la promoción aumente el valor del pedido.' },
      { label: 'Límite de usos', required: false, type: 'number', description: 'Número máximo de veces que el cupón puede canjearse en total.', tip: 'Déjalo vacío solo en códigos privados; en campañas públicas siempre pon un tope.' },
      { label: 'Vigente desde', required: false, type: 'date', description: 'Fecha en que el cupón empieza a aceptarse.', tip: 'Úsalo para dejar preparada una promoción que arranca a medianoche.' },
      { label: 'Vigente hasta', required: false, type: 'date', description: 'Fecha en que el cupón deja de aceptarse.', tip: 'Una fecha de fin visible en tu publicación genera urgencia y mejora la conversión.' },
      { label: 'Descripción interna', required: false, type: 'textarea', description: 'Nota para tu equipo sobre el objetivo de la campaña.', tip: 'Anota el canal y la fecha de publicación para poder medir resultados después.' }
    ],
    process: [
      { step: 1, title: 'Código', description: 'Define el texto del cupón.' },
      { step: 2, title: 'Descuento', description: 'Porcentaje o monto fijo.' },
      { step: 3, title: 'Reglas', description: 'Mínimo, usos y vigencia.' },
      { step: 4, title: 'Prueba', description: 'Cánjealo en tu tienda.' },
      { step: 5, title: 'Publica', description: 'Compártelo en tus canales.' }
    ],
    relatedModules: [
      { label: 'Cupones', route: '/admin/storefront/coupons' },
      { label: 'Ajustes de tienda', route: '/admin/storefront' }
    ],
    relatedArticles: ['storefront-coupons-list', 'storefront-analytics'],
    tags: ['cupón', 'crear', 'descuento', 'porcentaje', 'vigencia', 'promoción']
  },
  {
    id: 'storefront-coupons-detail',
    routePatterns: ['/admin/storefront/coupons/:id'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Detalle del cupón',
    viewType: 'detail',
    level: 'intermedio',
    isNew: true,
    summary: 'Consulta cuántas veces se canjeó un cupón, ajusta sus reglas o archívalo cuando termine la campaña.',
    description: 'Vista de consulta y edición de un cupón existente. Muestra su configuración y el contador de usos acumulados, y permite modificar las reglas o archivarlo.',
    importance: 'El contador de usos es la medida directa del éxito de una campaña. Revisarlo te dice qué códigos vale la pena repetir y cuáles nunca se usaron.',
    tips: [
      'Si un cupón ya se está usando, evita cambiar el porcentaje: los clientes que lo vieron publicado esperan el descuento anunciado.',
      'Para cortar una promoción de inmediato, archiva el cupón; deja de aceptarse en el carrito al instante.',
      'Subir el límite de usos de un cupón exitoso es más seguro que crear un código nuevo: conservas la métrica en un solo lugar.'
    ],
    relatedModules: [
      { label: 'Cupones', route: '/admin/storefront/coupons' }
    ],
    relatedArticles: ['storefront-coupons-create'],
    tags: ['cupón', 'editar', 'usos', 'archivar', 'campaña']
  },
  {
    id: 'storefront-shipping-list',
    routePatterns: ['/admin/storefront/shipping-methods'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Métodos de envío',
    viewType: 'list',
    level: 'basico',
    isNew: true,
    summary: 'Sin al menos un método de envío activo, tus clientes no pueden completar el checkout de la tienda.',
    description: 'Listado de las opciones de entrega que verá el cliente en el paso de envío del checkout: nombre, costo, tiempo estimado y orden de aparición.',
    importance: 'Es un requisito para vender en línea. Además, el costo y el tiempo de entrega son dos de los factores que más pesan en la decisión de compra: opciones claras reducen el abandono del carrito.',
    tips: [
      'Ofrece al menos dos opciones: una económica y una rápida. Dar a elegir aumenta la conversión.',
      'El costo del envío se agrega como una línea más de la orden, por lo que se refleja correctamente en los totales y reportes.',
      'Un método con costo cero se muestra como «Envío gratis» y es un gancho comercial potente combinado con una compra mínima por cupón.',
      'El orden de aparición decide cuál ve primero el cliente: pon arriba el que más te conviene operar.',
      'Si ofreces recolección en tienda, créala como método de envío con costo cero y explica la dirección en la descripción.'
    ],
    relatedModules: [
      { label: 'Ajustes de tienda', route: '/admin/storefront' },
      { label: 'Almacenes', route: '/admin/warehouses' }
    ],
    relatedArticles: ['storefront-shipping-create', 'storefront-settings'],
    tags: ['envío', 'entrega', 'shipping', 'costo', 'tienda', 'checkout']
  },
  {
    id: 'storefront-shipping-create',
    routePatterns: ['/admin/storefront/shipping-methods/create'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Crear método de envío',
    viewType: 'create',
    level: 'basico',
    isNew: true,
    summary: 'Define nombre, costo y tiempo estimado de cada opción de entrega de tu tienda en línea.',
    description: 'Formulario de alta de una opción de entrega. Lo que captures aquí es exactamente lo que el cliente lee al elegir cómo recibir su pedido.',
    importance: 'La claridad de este formulario evita disputas posteriores: un tiempo estimado realista y un costo correcto son la base de una experiencia de compra sin reclamos.',
    tips: [
      'Escribe el nombre desde la perspectiva del cliente: «Entrega a domicilio (24-48 h)» comunica más que «Estándar».',
      'Sé conservador con el tiempo estimado: prometer tres días y entregar en dos genera mejores reseñas que lo contrario.',
      'Usa la descripción para las condiciones: zonas de cobertura, horarios o restricciones de tamaño.',
      'Si tus costos varían por zona, crea un método por zona en lugar de promediar: el promedio te hace perder dinero en las entregas lejanas.'
    ],
    fields: [
      { label: 'Nombre', required: true, type: 'text', description: 'Etiqueta que ve el cliente en el checkout.', tip: 'Incluye el tiempo de entrega en el nombre para que se lea de un vistazo.' },
      { label: 'Costo', required: true, type: 'number', description: 'Importe que se cobra por este envío.', tip: 'Captura 0 para envío gratuito; se mostrará como tal en la tienda.' },
      { label: 'Tiempo estimado', required: false, type: 'text', description: 'Texto libre con la promesa de entrega.', tip: 'Usa rangos («3 a 5 días hábiles») en lugar de fechas exactas.' },
      { label: 'Orden de aparición', required: false, type: 'number', description: 'Posición en la lista del checkout, de menor a mayor.', tip: 'Numera de 10 en 10 para poder insertar métodos nuevos sin renumerar todo.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Detalles y condiciones del método.', tip: 'Aclara aquí las zonas donde no aplica para evitar pedidos que no puedes cumplir.' }
    ],
    relatedModules: [
      { label: 'Métodos de envío', route: '/admin/storefront/shipping-methods' }
    ],
    relatedArticles: ['storefront-shipping-list'],
    tags: ['envío', 'crear', 'costo', 'tiempo', 'entrega']
  },
  {
    id: 'storefront-shipping-detail',
    routePatterns: ['/admin/storefront/shipping-methods/:id'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Detalle del método de envío',
    viewType: 'detail',
    level: 'basico',
    isNew: true,
    summary: 'Ajusta el costo o el tiempo de entrega de una opción de envío, o archívala cuando dejes de ofrecerla.',
    description: 'Vista de consulta y edición de un método de envío existente, con la opción de archivarlo para que deje de aparecer en el checkout.',
    importance: 'Los costos de paquetería cambian. Mantener esta información al día evita que cada venta en línea te cueste más de lo que cobras por el envío.',
    tips: [
      'Al subir el costo, avisa en la barra de anuncio de tu tienda: los clientes recurrentes notan el cambio.',
      'Archivar un método no afecta las órdenes anteriores; conservan el nombre y el costo con el que se vendieron.'
    ],
    relatedModules: [
      { label: 'Métodos de envío', route: '/admin/storefront/shipping-methods' }
    ],
    relatedArticles: ['storefront-shipping-create'],
    tags: ['envío', 'editar', 'archivar', 'costo']
  },
  {
    id: 'storefront-stripe',
    routePatterns: [],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Cobrar con tarjeta (Stripe)',
    viewType: 'config',
    level: 'avanzado',
    isNew: true,
    summary: 'Conecta tu cuenta de Stripe y cobra con tarjeta en tu tienda: Flowbit nunca almacena datos de tarjeta.',
    description: 'Cada empresa puede conectar su propia cuenta de Stripe para aceptar pagos con tarjeta en el checkout. El cobro ocurre en la página segura de Stripe y la orden se marca como pagada automáticamente al confirmarse.',
    importance: 'El pago con tarjeta es lo que convierte tu catálogo en una tienda que cobra sola, sin conciliar transferencias a mano. Además, como el cobro ocurre en la página de Stripe, tu negocio no maneja ni almacena datos de tarjeta.',
    tips: [
      'Empieza siempre con las claves de prueba (pk_test y sk_test) y la tarjeta 4242 4242 4242 4242 antes de pasar a producción.',
      'La secret key es una credencial sensible: no la compartas por chat ni la publiques en capturas de pantalla.',
      'Configura el webhook: sin él el cobro también funciona, pero solo se confirma cuando el cliente vuelve a la página de confirmación.',
      'El monto siempre se toma de la orden guardada en la base de datos, nunca de lo que envíe el navegador: el cliente no puede alterar el precio.',
      'Si el cliente cancela el pago, la orden queda pendiente y en la confirmación aparece el botón «Pagar ahora con tarjeta» para reintentar.',
      'Los reembolsos se hacen desde tu panel de Stripe; en Flowbit cancela la orden para que el inventario y los reportes queden consistentes.'
    ],
    fields: [
      { label: 'Habilitado', required: true, type: 'boolean', description: 'Muestra u oculta la opción de tarjeta en el checkout.', tip: 'Desactívalo si necesitas suspender los cobros: los métodos manuales siguen funcionando.' },
      { label: 'Publishable key', required: true, type: 'text', description: 'Clave pública de Stripe (pk_...).', tip: 'Es pública por diseño; se usa para iniciar la sesión de pago.' },
      { label: 'Secret key', required: true, type: 'text', description: 'Clave secreta de Stripe (sk_... o rk_... restringida).', tip: 'Prefiere una clave restringida con permisos solo sobre Checkout Sessions.' },
      { label: 'Webhook signing secret', required: false, type: 'text', description: 'Secreto de firma (whsec_...) con el que se verifica cada aviso de Stripe.', tip: 'Recomendado: garantiza que la orden se marque como pagada aunque el cliente cierre la pestaña.' }
    ],
    process: [
      { step: 1, title: 'Claves', description: 'Copia las claves desde Stripe.' },
      { step: 2, title: 'Webhook', description: 'Registra la URL y pega el secreto.' },
      { step: 3, title: 'Habilita', description: 'Activa el pago con tarjeta.' },
      { step: 4, title: 'Prueba', description: 'Compra con la tarjeta de prueba.' },
      { step: 5, title: 'Producción', description: 'Cambia a las claves reales.' }
    ],
    wizard: {
      id: 'wz-stripe',
      title: 'Conecta Stripe y cobra con tarjeta',
      description: 'De cuenta de Stripe a primer cobro confirmado.',
      estimatedMinutes: 15,
      steps: [
        {
          id: 'account',
          title: 'Ten lista tu cuenta de Stripe',
          description: 'Crea o abre tu cuenta en Stripe y ve a Developers → API keys. Verás la publishable key y la secret key.',
          tip: 'Activa primero el modo de prueba (Test mode) con el interruptor del panel de Stripe.'
        },
        {
          id: 'keys',
          title: 'Pega las claves en Flowbit',
          description: 'En Ajustes de tienda, sección «Pasarela de pago — Stripe», pega ambas claves y guarda.',
          action: { label: 'Ir a Ajustes de tienda', route: '/admin/storefront' },
          warning: 'Verifica que estés pegando el par completo de claves del mismo modo (ambas de prueba o ambas de producción).'
        },
        {
          id: 'webhook',
          title: 'Registra el webhook',
          description: 'En Stripe → Developers → Webhooks crea un endpoint con la URL que muestra el panel, suscrito a los eventos de sesión de checkout completada, y pega aquí el signing secret.',
          checklist: ['Endpoint creado en Stripe', 'Eventos de checkout suscritos', 'Signing secret pegado en Flowbit']
        },
        {
          id: 'enable',
          title: 'Habilita el pago con tarjeta',
          description: 'Activa el interruptor «Habilitado» y guarda. La opción de tarjeta aparecerá en el paso de pago de tu checkout.'
        },
        {
          id: 'test',
          title: 'Haz una compra de prueba',
          description: 'Compra en tu propia tienda usando la tarjeta 4242 4242 4242 4242, cualquier fecha futura y cualquier CVC. Comprueba que la orden llegue marcada como pagada.',
          action: { label: 'Ver Órdenes', route: '/admin/orders' }
        },
        {
          id: 'live',
          title: 'Pasa a producción',
          description: 'Cuando la prueba funcione, cambia en Stripe a modo real, copia el nuevo par de claves y el nuevo signing secret, y actualízalos en Flowbit.',
          warning: 'Las claves de prueba y las reales no son intercambiables: si mezclas modos, los cobros fallan silenciosamente.'
        }
      ]
    },
    faqs: [
      {
        question: '¿Flowbit guarda los datos de la tarjeta de mis clientes?',
        answer: 'No. El cobro ocurre en la página hospedada de Stripe; Flowbit solo recibe la confirmación de que el pago se realizó y el identificador de la transacción.'
      },
      {
        question: '¿Qué pasa si el cliente cierra la pestaña justo al pagar?',
        answer: 'Si tienes el webhook configurado, Stripe avisa igualmente y la orden se marca como pagada. Sin webhook, la confirmación ocurre cuando el cliente regresa a la página de confirmación.'
      },
      {
        question: '¿Puedo ofrecer tarjeta y transferencia al mismo tiempo?',
        answer: 'Sí. La opción de tarjeta convive con todos los métodos de pago manuales de tu catálogo; el cliente elige en el checkout.'
      },
      {
        question: '¿Por qué la opción de tarjeta no aparece en mi tienda?',
        answer: 'Revisa tres cosas: que el interruptor esté habilitado, que ambas claves estén guardadas y que el despliegue tenga configurada la clave de servicio de Supabase. Sin ella los cobros con tarjeta responden con error y la tienda opera solo con métodos manuales.'
      }
    ],
    relatedModules: [
      { label: 'Ajustes de tienda', route: '/admin/storefront' },
      { label: 'Métodos de pago', route: '/admin/payment-methods' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    relatedArticles: ['storefront-settings', 'storefront-fulfillment', 'payment-methods-list', 'storefront-payment-events'],
    tags: ['stripe', 'tarjeta', 'pago', 'pasarela', 'cobro', 'checkout', 'webhook', 'seguridad']
  },
  {
    id: 'storefront-payment-events',
    routePatterns: [],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Pagos en línea: ¿funciona mi webhook de Stripe?',
    viewType: 'config',
    level: 'intermedio',
    isNew: true,
    summary: 'Revisa en Ajustes de tienda cada evento de Stripe que recibió tu tienda y descubre en segundos si el webhook está fallando.',
    description: 'La sección «Pagos en línea» de Ajustes de tienda muestra los últimos eventos de Stripe que procesó tu tienda: el aviso del webhook y la verificación que se hace cuando el cliente regresa del pago. Cada renglón dice qué orden tocó, por cuánto y con qué resultado.',
    importance: 'Un webhook mal configurado no avisa: los pagos se siguen confirmando cuando el cliente regresa a la tienda, pero el que cierra la pestaña deja la orden sin pagar y te enteras días después. Con la bitácora lo detectas el mismo día y sabes exactamente qué corregir.',
    tips: [
      'Después de configurar el webhook, haz una compra de prueba: debe aparecer un renglón «Webhook de Stripe» con resultado «Pago registrado» o «Ya estaba pagada».',
      'Si solo ves renglones «Regreso del cliente» y nunca del webhook, Stripe no está llegando a Flowbit: revisa la URL del endpoint en Stripe → Developers → Webhooks.',
      '«La firma no coincide» casi siempre es un signing secret de otro modo (prueba vs. producción) o de otro endpoint: copia de nuevo el whsec_ del endpoint correcto.',
      '«Ya estaba pagada» es normal: el webhook y el regreso del cliente llegan casi juntos y el pago se registra una sola vez.',
      'Usa el filtro «Error» una vez por semana: si aparece algo, Stripe reintentará los eventos que fallaron, pero conviene saber por qué.',
      'El aviso «Webhook sin eventos en 7 días» es normal si no vendiste con tarjeta esa semana; si sí vendiste, es señal de que el webhook dejó de llegar.'
    ],
    fields: [
      { label: 'Fecha', required: false, type: 'date', description: 'Cuándo procesó Flowbit el evento.' },
      { label: 'Evento', required: false, type: 'text', description: 'Tipo de evento de Stripe (pago completado, pago diferido acreditado) o «Verificación al regresar», y quién lo registró: el webhook o el regreso del cliente.' },
      { label: 'Orden', required: false, type: 'relation', description: 'La orden de tu tienda a la que corresponde el pago, con enlace a su detalle.' },
      { label: 'Monto', required: false, type: 'number', description: 'El monto que reportó Stripe para la sesión de pago.' },
      { label: 'Resultado', required: false, type: 'select', description: 'Pago registrado, Ya estaba pagada, Ignorado o Error, con el motivo cuando aplica.', tip: 'Filtra por resultado con los botones sobre la tabla.' }
    ],
    process: [
      { step: 1, title: 'Abre', description: 'Ajustes de tienda → Pagos en línea.' },
      { step: 2, title: 'Revisa el aviso', description: 'Funcionando, sin eventos o con error.' },
      { step: 3, title: 'Filtra', description: 'Busca los eventos con «Error».' },
      { step: 4, title: 'Corrige', description: 'Ajusta URL o signing secret en Stripe.' },
      { step: 5, title: 'Comprueba', description: 'Compra de prueba y «Actualizar».' }
    ],
    faqs: [
      {
        question: '¿Se guardan los datos de la tarjeta o el mensaje completo de Stripe?',
        answer: 'No. Solo se guarda el tipo de evento, el identificador de la sesión de pago, la orden, el monto, el resultado y el motivo. Nada de tarjeta ni del contenido completo del aviso.'
      },
      {
        question: '¿Por cuánto tiempo se conservan los eventos?',
        answer: '90 días. Los más antiguos se borran solos cuando llega un evento nuevo de tu tienda.'
      },
      {
        question: '¿Quién puede ver esta sección?',
        answer: 'Solo el owner y los admin de la empresa. Los miembros no la ven.'
      },
      {
        question: 'Veo «Evento sin verificar» con error. ¿Me están atacando?',
        answer: 'Casi siempre es un signing secret equivocado o faltante: Stripe sí llega, pero Flowbit no puede comprobar la firma y no aplica nada. Si el secreto es correcto, es un aviso que no vino de tu cuenta de Stripe y se descartó sin tocar ninguna orden.'
      }
    ],
    relatedModules: [
      { label: 'Ajustes de tienda', route: '/admin/storefront' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    relatedArticles: ['storefront-stripe', 'storefront-settings', 'storefront-fulfillment'],
    tags: ['stripe', 'webhook', 'pagos', 'bitácora', 'eventos', 'diagnóstico', 'tarjeta']
  },
  {
    id: 'storefront-analytics',
    routePatterns: ['/admin/storefront/analytics'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'Analítica de la tienda',
    viewType: 'analytics',
    level: 'intermedio',
    isNew: true,
    summary: 'Analítica propia de tu tienda: visitas, embudo de checkout, productos más vistos y de dónde llegan tus clientes.',
    description: 'Panel de métricas del canal en línea. Mide visitas, sesiones, visitantes nuevos, embudo de compra, abandono de carrito, productos más vistos y comprados, fuentes de tráfico, búsquedas, dispositivos y países. Los datos son de la propia plataforma, sin servicios de terceros.',
    importance: 'Sin medición, mejorar la tienda es adivinar. El embudo te dice exactamente en qué paso pierdes clientes, y los tops te dicen qué productos y qué canales merecen tu inversión.',
    tips: [
      'Empieza por el embudo: si muchos ven producto pero pocos agregan al carrito, el problema es el precio o la ficha; si agregan pero no compran, el problema es el envío o el pago.',
      'Compara siempre contra el periodo anterior. Un número suelto no dice nada; una tendencia sí.',
      'Los productos más vistos que no aparecen entre los más comprados son tu mejor oportunidad: hay interés, falta cerrar la venta.',
      'Las búsquedas sin resultados te dicen qué te están pidiendo tus clientes y no tienes en catálogo.',
      'Las fuentes de tráfico se detectan por el enlace de origen. Si compartes en redes, agrega parámetros de campaña a la URL para distinguir cada publicación.',
      'Los datos se procesan por lotes cada pocos minutos: si acabas de recibir una visita, dale un momento antes de esperarla en el reporte.'
    ],
    process: [
      { step: 1, title: 'Visita', description: 'El cliente entra a la tienda.' },
      { step: 2, title: 'Producto', description: 'Ve fichas y agrega al carrito.' },
      { step: 3, title: 'Checkout', description: 'Avanza envío y pago.' },
      { step: 4, title: 'Compra', description: 'La orden confirma la conversión.' },
      { step: 5, title: 'Reporte', description: 'Todo se resume en el panel.' }
    ],
    wizard: {
      id: 'wz-analytics-read',
      title: 'Lee tu analítica en 5 minutos',
      description: 'Una rutina semanal para saber qué mejorar en tu tienda.',
      estimatedMinutes: 5,
      steps: [
        {
          id: 'range',
          title: 'Elige el rango y compara',
          description: 'Selecciona los últimos 7 o 30 días. Fíjate en la variación contra el periodo anterior, no en el número absoluto.',
          action: { label: 'Abrir Analítica', route: '/admin/storefront/analytics' }
        },
        {
          id: 'funnel',
          title: 'Revisa el embudo',
          description: 'Localiza el paso con la mayor caída porcentual. Ese es tu cuello de botella de esta semana.',
          tip: 'Una caída fuerte al pasar a envío casi siempre significa que el costo de envío sorprende al cliente.'
        },
        {
          id: 'products',
          title: 'Cruza vistos contra comprados',
          description: 'Compara la lista de productos más vistos con la de más comprados. Las diferencias marcan qué fichas mejorar.',
          action: { label: 'Ir a Productos', route: '/admin/products' }
        },
        {
          id: 'sources',
          title: 'Identifica tu mejor canal',
          description: 'Mira de dónde llegan tus visitas y qué búsquedas hacen dentro de la tienda. Invierte donde ya funciona.'
        },
        {
          id: 'act',
          title: 'Toma una sola acción',
          description: 'Elige una mejora concreta para la semana: bajar el costo de envío, mejorar una ficha, lanzar un cupón o publicar en el canal que más convierte.',
          action: { label: 'Crear un cupón', route: '/admin/storefront/coupons/create' }
        }
      ]
    },
    faqs: [
      {
        question: '¿Se rastrea a los visitantes sin su permiso?',
        answer: 'No. La tienda muestra un aviso de cookies y no captura absolutamente nada hasta que el visitante acepta. Si rechaza, se borra su identificador local.'
      },
      {
        question: '¿Se guardan datos personales de los visitantes?',
        answer: 'No. No se almacenan nombres, correos ni direcciones IP: solo un identificador anónimo por navegador y el país derivado de la conexión.'
      },
      {
        question: '¿Por qué las compras aparecen aunque el cliente use bloqueador de anuncios?',
        answer: 'Porque las compras y devoluciones se registran del lado del servidor a partir de la orden, no desde el navegador. Son la métrica más confiable del panel.'
      },
      {
        question: '¿Cada cuánto se actualizan los datos?',
        answer: 'El procesamiento corre periódicamente y también al abrir el panel, con un intervalo mínimo entre ejecuciones para no saturar la base de datos.'
      }
    ],
    relatedModules: [
      { label: 'Ajustes de tienda', route: '/admin/storefront' },
      { label: 'Cupones', route: '/admin/storefront/coupons' },
      { label: 'Productos', route: '/admin/products' }
    ],
    relatedArticles: ['storefront-settings', 'storefront-coupons-create', 'storefront-fulfillment'],
    tags: ['analítica', 'métricas', 'embudo', 'conversión', 'visitas', 'reportes', 'tráfico', 'privacidad']
  },
  {
    id: 'storefront-public',
    routePatterns: ['/stores/:slug'],
    module: 'storefront',
    moduleLabel: 'Tienda en línea',
    moduleEmoji: '🛍️',
    title: 'La tienda vista por tu cliente',
    viewType: 'public',
    level: 'basico',
    isNew: true,
    summary: 'Portada, catálogo, ficha de producto, carrito y checkout en cuatro pasos: así compra tu cliente en Flowbit.',
    description: 'Recorrido por las páginas públicas de tu tienda para que sepas qué ve exactamente quien te compra: portada con destacados, catálogo con filtros, ficha de producto, carrito con cupones y un checkout de cuatro pasos.',
    importance: 'Conocer la experiencia del comprador te permite explicarla por teléfono, detectar qué falta configurar y escribir mejores publicaciones al promocionar productos concretos.',
    tips: [
      'Cada producto tiene su propia dirección web: compártela directo en redes en lugar de enviar siempre a la portada.',
      'El carrito se guarda en el navegador del cliente: si cierra la pestaña y vuelve, su compra sigue ahí.',
      'La página de confirmación pide el correo de la compra para mostrar el pedido: es una protección para que nadie más consulte pedidos ajenos.',
      'Los clientes pueden crear una cuenta opcional en la tienda para ver su historial de pedidos.',
      'Revisa tu propia tienda en un celular al menos una vez al mes: la mayoría de tus visitas llegarán desde ahí.'
    ],
    process: [
      { step: 1, title: 'Portada', description: 'Hero, categorías y destacados.' },
      { step: 2, title: 'Catálogo', description: 'Búsqueda, filtros y orden.' },
      { step: 3, title: 'Producto', description: 'Ficha, atributos y cantidad.' },
      { step: 4, title: 'Carrito', description: 'Resumen y cupón.' },
      { step: 5, title: 'Checkout', description: 'Contacto, envío, pago y revisión.' }
    ],
    faqs: [
      {
        question: '¿Qué ve el cliente si desactivo la tienda?',
        answer: 'Un mensaje de «Tienda no disponible» en todas las rutas de tu tienda, sin exponer ningún dato de tu empresa.'
      },
      {
        question: '¿Se muestran mis costos o márgenes?',
        answer: 'Nunca. Las páginas públicas solo exponen los productos publicados con su precio de venta; los costos y datos internos jamás salen del panel.'
      }
    ],
    relatedModules: [
      { label: 'Ajustes de tienda', route: '/admin/storefront' },
      { label: 'Productos', route: '/admin/products' }
    ],
    relatedArticles: ['storefront-settings', 'storefront-fulfillment', 'storefront-analytics'],
    tags: ['tienda pública', 'catálogo', 'carrito', 'checkout', 'cliente', 'comprar']
  },
  // ─── SITIO WEB ───────────────────────────────────────────────────────────────
  {
    id: 'website-settings',
    routePatterns: ['/admin/website'],
    module: 'website',
    moduleLabel: 'Sitio web',
    moduleEmoji: '🌐',
    title: 'Ajustes del sitio web',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Crea el sitio web de tu empresa en un clic, ajusta identidad, diseño, blog y SEO, y publícalo en /sites/tu-slug.',
    description: 'Centro de control del sitio web público. Desde aquí se crea el sitio (con páginas de ejemplo, menús y tu perfil de autor), se define la URL, la identidad, el contacto, el tema visual, las opciones del blog, la comunidad (aplausos y comentarios) y el SEO global. El sitio permanece inactivo hasta que lo publicas; mientras tanto puedes revisarlo con «Vista previa».',
    importance: 'El sitio web es la cara pública de la empresa y comparte el slug con la tienda en línea. Un sitio bien configurado (identidad, contacto, SEO) mejora la confianza de tus clientes y su posicionamiento en buscadores.',
    tips: [
      'Activa «Convertir cada mensaje en un lead» para que los formularios lleguen directo al CRM con la campaña (utm) de la página desde la que escribieron.',
      'Pulsa «Crear mi sitio web» la primera vez: se generan Inicio, Nosotros y Contacto con secciones de ejemplo, los menús y tu autor.',
      'El slug de la URL es el mismo de la tienda en línea: cambiarlo mueve ambas direcciones.',
      'Usa «Vista previa» mientras el sitio está inactivo: solo los miembros de la empresa ven esa versión.',
      'Si ya tienes tienda, «Copiar el diseño de mi tienda» iguala plantilla, paleta y tipografía.',
      'Los colores que no alcanzan contraste AA se ajustan automáticamente en botones; el panel te avisa cuál se usará.',
      'Con «Los miembros del equipo pueden publicar» apagado, los miembros guardan borradores y un administrador publica.',
      'La barra de anuncio es ideal para promociones o avisos temporales; déjala vacía para ocultarla.'
    ],
    fields: [
      { label: 'Estado del sitio', required: true, type: 'boolean', description: 'Publicado o inactivo. Inactivo = solo vista previa para miembros.' },
      { label: 'URL del sitio (slug)', required: true, type: 'text', description: 'Identificador de la empresa en /sites/{slug}. Solo minúsculas, números y guiones.', tip: 'Compartido con la tienda en línea.' },
      { label: 'Nombre y eslogan', required: false, type: 'text', description: 'Identidad del sitio; vacío = nombre de la empresa.' },
      { label: 'Logo, favicon e imagen para redes', required: false, type: 'text', description: 'Se eligen de la biblioteca de medios o por URL.', tip: 'Imagen para redes de 1200×630 px.' },
      { label: 'Contacto público', required: false, type: 'text', description: 'Correo, teléfono, WhatsApp (botón flotante), dirección, horario y mapa.' },
      { label: 'Plantilla, paleta y tipografía', required: false, type: 'select', description: 'Tema visual compartido con la tienda. Vista previa en vivo.' },
      { label: 'Cabecera y pie de página', required: false, type: 'select', description: 'Distribución de la navegación y del pie.' },
      { label: 'Blog', required: false, type: 'boolean', description: 'Habilitar el blog, título, descripción y posts por página.' },
      { label: 'Comentarios y aplausos', required: false, type: 'boolean', description: 'Comunidad de lectores; los comentarios se moderan antes de publicarse.' },
      { label: 'SEO global y página 404', required: false, type: 'textarea', description: 'Título y descripción por defecto, opción de no indexar y textos del error 404.' }
    ],
    process: [
      { step: 1, title: 'Crea', description: 'Genera el sitio con páginas de ejemplo.' },
      { step: 2, title: 'Personaliza', description: 'Identidad, contacto y diseño.' },
      { step: 3, title: 'Construye', description: 'Páginas, menús y blog.' },
      { step: 4, title: 'Publica', description: 'Activa el sitio y comparte el enlace.' }
    ],
    wizard: {
      id: 'wz-website',
      title: 'Publica tu sitio web',
      description: 'De cero a un sitio publicado con páginas, menú y una primera publicación.',
      estimatedMinutes: 40,
      steps: [
        { id: 'create', title: 'Crea el sitio y define la URL', description: 'Pulsa «Crear mi sitio web» y confirma el slug de la empresa.', action: { label: 'Ir a Ajustes del sitio', route: '/admin/website' }, checklist: ['Sitio creado', 'Slug definido'] },
        { id: 'identity', title: 'Completa identidad, contacto y diseño', description: 'Logo, eslogan, contacto, redes y tema visual con vista previa.', action: { label: 'Ajustes del sitio', route: '/admin/website' }, checklist: ['Logo y eslogan', 'Contacto y WhatsApp', 'Plantilla y paleta'] },
        { id: 'pages', title: 'Edita las páginas de ejemplo', description: 'Ajusta Inicio, Nosotros y Contacto con el constructor de secciones.', action: { label: 'Ir a Páginas', route: '/admin/website/pages' }, checklist: ['Inicio publicada', 'Nosotros revisada', 'Contacto con formulario'], tip: 'Cada sección tiene fondo, espaciado y alineación propios.' },
        { id: 'menu', title: 'Organiza el menú', description: 'Ordena los enlaces de la cabecera y del pie; agrega la tienda si está activa.', action: { label: 'Ir a Menús', route: '/admin/website/menus' } },
        { id: 'blog', title: 'Escribe tu primera publicación', description: 'Crea un post, agrega portada, categoría y etiquetas, y publícalo.', action: { label: 'Ir al Blog', route: '/admin/website/blog/posts' }, checklist: ['Post publicado', 'Categoría creada'] },
        { id: 'publish', title: 'Activa el sitio', description: 'Revisa con «Vista previa», enciende el estado y comparte el enlace.', action: { label: 'Ajustes del sitio', route: '/admin/website' }, warning: 'Al activar, buscadores y visitantes pueden ver el contenido publicado.' }
      ]
    },
    faqs: [
      { question: '¿Necesito tener tienda en línea para usar el sitio web?', answer: 'No. Son módulos independientes que comparten el slug y el motor de temas. Si la tienda está activa, el sitio puede enlazarla y mostrar productos destacados.' },
      { question: '¿Quién puede ver el sitio mientras está inactivo?', answer: 'Solo los miembros de la empresa con sesión iniciada, usando el enlace «Vista previa» (añade ?preview=1 a la URL).' },
      { question: '¿Puedo incrustar mi sitio en otra página con un iframe?', answer: 'No. Por seguridad, las páginas de Flowbit no se muestran dentro de un iframe de otro dominio. Si rediriges tu propio dominio hacia el sitio, usa una redirección normal (301 o 302): el «reenvío con enmascaramiento» que ofrecen algunos proveedores usa un iframe y mostrará la página en blanco.' },
      { question: '¿Puedo usar mi propio dominio?', answer: 'Todavía no desde el panel. Por ahora el sitio vive en /sites/tu-slug y puedes redirigir tu dominio a esa dirección desde tu proveedor de DNS.' }
    ],
    relatedModules: [
      { label: 'Páginas', route: '/admin/website/pages' },
      { label: 'Blog', route: '/admin/website/blog/posts' },
      { label: 'Tienda en línea', route: '/admin/storefront' }
    ],
    relatedArticles: ['website-pages', 'website-blog-posts', 'storefront-design'],
    tags: ['sitio web', 'website', 'cms', 'publicar', 'diseño', 'seo', 'slug', 'vista previa']
  },
  {
    id: 'website-pages',
    routePatterns: ['/admin/website/pages', '/admin/website/pages/create', '/admin/website/pages/:id'],
    module: 'website',
    moduleLabel: 'Sitio web',
    moduleEmoji: '🌐',
    title: 'Páginas y constructor de secciones',
    viewType: 'detail',
    level: 'intermedio',
    isNew: true,
    summary: 'Construye páginas con secciones prediseñadas (portada, texto, características, testimonios, precios, galería, formulario…) y velas en vivo antes de publicar.',
    description: 'Cada página se compone de secciones tipadas: eliges una del catálogo, editas sus campos en el formulario y ves el resultado al instante en la vista previa (escritorio o celular). Puedes reordenar, duplicar, ocultar y eliminar secciones; cada una tiene fondo, espaciado y alineación propios. La página tiene además metadatos SEO, distribución (estándar o landing) y un historial de las últimas 20 versiones.',
    importance: 'Las secciones garantizan páginas coherentes con el tema del sitio sin escribir código: lo que ves en el editor es exactamente lo que se publica.',
    tips: [
      'Empieza desde una plantilla («Página informativa» o «Landing») y ajusta; es más rápido que partir en blanco.',
      'Las secciones «Últimas publicaciones» y «Productos de la tienda» se llenan solas con datos reales.',
      'El formulario de contacto guarda los mensajes en Sitio web → Mensajes y permite crear un lead del CRM.',
      'Haz clic en una sección de la vista previa para seleccionarla y editarla.',
      'Fondo «Color de marca» u «Oscuro» invierte el texto automáticamente para mantener el contraste.',
      'Si cambias el slug de una página publicada, se crea una redirección 301 automática desde la ruta anterior.',
      'Solo puede haber una página de inicio; marcar otra desmarca la anterior.'
    ],
    fields: [
      { label: 'Título', required: true, type: 'text', description: 'Nombre de la página; genera el slug si no escribes uno.' },
      { label: 'Estado', required: true, type: 'select', description: 'Borrador, publicada o archivada.', tip: 'Publicar requiere ser admin salvo que el sitio permita publicar a miembros.' },
      { label: 'Distribución', required: false, type: 'select', description: 'Estándar (con título) o landing (secciones a todo lo ancho).' },
      { label: 'Secciones', required: false, type: 'textarea', description: 'Catálogo: portada, texto, imagen y texto, características, cifras, galería, testimonios, precios, FAQ, equipo, CTA, logos, video, mapa, formulario, últimas publicaciones, productos, HTML, separador.' },
      { label: 'SEO', required: false, type: 'textarea', description: 'Título, descripción, imagen para redes, canónica y no indexar.' }
    ],
    faqs: [
      { question: '¿Puedo escribir HTML propio?', answer: 'Sí, con la sección «HTML personalizado». Se limpia en servidor: no se permiten scripts ni enlaces javascript:, solo texto, listas, imágenes, tablas e iframes de YouTube, Vimeo y Google Maps.' },
      { question: '¿Cómo recupero una versión anterior?', answer: 'En el menú de la página abre «Historial», elige la versión y pulsa «Cargar»; luego guarda para aplicarla.' }
    ],
    relatedModules: [
      { label: 'Menús', route: '/admin/website/menus' },
      { label: 'Medios', route: '/admin/website/media' }
    ],
    relatedArticles: ['website-settings', 'website-menus', 'website-media'],
    tags: ['páginas', 'secciones', 'constructor', 'landing', 'bloques', 'vista previa', 'seo']
  },
  {
    id: 'website-menus',
    routePatterns: ['/admin/website/menus'],
    module: 'website',
    moduleLabel: 'Sitio web',
    moduleEmoji: '🌐',
    title: 'Menús de navegación',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Define los enlaces de la cabecera y del pie de página: páginas, blog, categorías, galerías, tienda o URL externa, con submenús.',
    description: 'El sitio tiene dos menús: principal (cabecera) y pie de página. Cada elemento apunta a una página, al blog, a una categoría, a una publicación, a las galerías, a la tienda en línea o a una URL externa; puede anidarse un nivel, ocultarse o abrirse en nueva pestaña. Los enlaces a contenido no publicado se ocultan solos en el sitio.',
    importance: 'Una navegación clara es lo que permite a los visitantes encontrar tu contenido; los menús se generan de forma dinámica y no requieren tocar las páginas.',
    tips: [
      'El elemento «Tienda en línea» solo se muestra cuando la tienda está activa.',
      'Usa el botón «+» de un elemento para crear un submenú desplegable.',
      'Ordena con las flechas; el orden se guarda al instante.'
    ],
    relatedModules: [{ label: 'Páginas', route: '/admin/website/pages' }],
    relatedArticles: ['website-pages', 'website-settings'],
    tags: ['menú', 'navegación', 'cabecera', 'pie de página', 'enlaces']
  },
  {
    id: 'website-blog-posts',
    routePatterns: ['/admin/website/blog/posts', '/admin/website/blog/posts/create', '/admin/website/blog/posts/:id', '/admin/website/blog/categories', '/admin/website/blog/categories/:id', '/admin/website/blog/tags', '/admin/website/blog/authors', '/admin/website/blog/authors/:id', '/admin/website/blog/comments'],
    module: 'website',
    moduleLabel: 'Sitio web',
    moduleEmoji: '🌐',
    title: 'Blog: publicaciones, categorías, etiquetas y autores',
    viewType: 'detail',
    level: 'intermedio',
    isNew: true,
    summary: 'Escribe con un editor enriquecido, organiza por categorías y etiquetas, programa la publicación y mide lecturas, aplausos y comentarios.',
    description: 'El blog funciona como una plataforma de publicación completa: editor de texto enriquecido con imágenes, videos y enlaces; portada, extracto y tiempo de lectura automático; categorías jerárquicas y etiquetas; autores con perfil público; posts destacados o fijados; programación por fecha; relacionados automáticos o manuales; SEO por publicación; feed RSS; aplausos estilo Medium y comentarios con moderación.',
    importance: 'El contenido es el motor del posicionamiento y de la relación con tus clientes. Un blog bien organizado (categorías, etiquetas, autores) hace que cada publicación se descubra y se comparta mejor.',
    tips: [
      'Crea el post con solo el título: entras directo al editor y todo lo demás se completa después.',
      'El extracto y el tiempo de lectura se calculan automáticamente si los dejas vacíos.',
      'Una fecha de publicación futura programa el post: aparece solo cuando llega la hora, sin tareas programadas.',
      'Las etiquetas se crean al vuelo escribiendo y pulsando Enter; comparten nombre entre publicaciones.',
      'Los relacionados se sugieren por etiquetas y categoría; puedes fijarlos a mano en el panel lateral.',
      'Los comentarios llegan como pendientes a Blog → Comentarios; solo los aprobados se muestran.',
      'Cambiar el slug de un post publicado crea una redirección automática desde la URL anterior.'
    ],
    fields: [
      { label: 'Título y subtítulo', required: true, type: 'text', description: 'Encabezado de la publicación.' },
      { label: 'Cuerpo', required: true, type: 'textarea', description: 'Editor enriquecido: títulos, listas, citas, código, imágenes, videos de YouTube, enlaces y separadores.' },
      { label: 'Estado y fecha', required: true, type: 'date', description: 'Borrador, programado, publicado o archivado; fecha futura = programado.' },
      { label: 'Autor y categoría', required: false, type: 'relation', description: 'Perfil que firma y tema principal.' },
      { label: 'Etiquetas', required: false, type: 'text', description: 'Palabras clave transversales.' },
      { label: 'Portada y extracto', required: false, type: 'text', description: 'Imagen de cabecera y resumen para tarjetas y buscadores.' },
      { label: 'Destacado / fijado / comentarios', required: false, type: 'boolean', description: 'Resalta en la portada, fija al inicio, permite comentar.' },
      { label: 'SEO', required: false, type: 'textarea', description: 'Título, descripción, imagen para redes, canónica y no indexar.' }
    ],
    faqs: [
      { question: '¿Dónde está el RSS?', answer: 'En /sites/tu-slug/blog/rss.xml. Se enlaza automáticamente en la portada del blog.' },
      { question: '¿Por qué no puedo publicar?', answer: 'Si el sitio no permite publicar a miembros, solo owner y admin pueden pasar un post a publicado. Guarda como borrador y pide a un administrador que lo publique, o activa la opción en Ajustes del sitio.' },
      { question: '¿Se puede incrustar HTML libre en un post?', answer: 'No. El cuerpo se genera desde el editor y se limpia en servidor. Para HTML avanzado usa la sección «HTML personalizado» de una página.' }
    ],
    relatedModules: [
      { label: 'Categorías', route: '/admin/website/blog/categories' },
      { label: 'Etiquetas', route: '/admin/website/blog/tags' },
      { label: 'Autores', route: '/admin/website/blog/authors' },
      { label: 'Comentarios', route: '/admin/website/blog/comments' }
    ],
    relatedArticles: ['website-settings', 'website-media'],
    tags: ['blog', 'publicaciones', 'posts', 'categorías', 'etiquetas', 'autores', 'comentarios', 'aplausos', 'rss', 'programar']
  },
  {
    id: 'website-media',
    routePatterns: ['/admin/website/media'],
    module: 'website',
    moduleLabel: 'Sitio web',
    moduleEmoji: '🌐',
    title: 'Biblioteca de medios',
    viewType: 'list',
    level: 'basico',
    isNew: true,
    summary: 'Sube imágenes, videos y PDF una vez y reutilízalos en páginas, posts, galerías y ajustes del sitio.',
    description: 'Almacenamiento de archivos del sitio (bucket website-media). Cada archivo tiene título, texto alternativo y carpeta; se elige desde cualquier campo de imagen del módulo con «Elegir de la biblioteca». Límite de 10 MB por archivo; formatos JPG, PNG, WebP, GIF, SVG, AVIF, MP4 y PDF.',
    importance: 'Centralizar los medios evita enlaces rotos y URLs externas; el texto alternativo mejora accesibilidad y SEO de las imágenes.',
    tips: [
      'Arrastra varios archivos a la vez sobre la biblioteca para subirlos en lote.',
      'Completa el texto alternativo: lo usan lectores de pantalla y los buscadores de imágenes.',
      'Eliminar un archivo lo borra del almacenamiento: las páginas que lo usen mostrarán una imagen rota.',
      'Las carpetas son etiquetas libres (general, blog, galerias…) para organizar.'
    ],
    relatedModules: [{ label: 'Galerías', route: '/admin/website/galleries' }],
    relatedArticles: ['website-galleries', 'website-pages'],
    tags: ['medios', 'imágenes', 'archivos', 'subir', 'storage', 'biblioteca']
  },
  {
    id: 'website-galleries',
    routePatterns: ['/admin/website/galleries', '/admin/website/galleries/create', '/admin/website/galleries/:id'],
    module: 'website',
    moduleLabel: 'Sitio web',
    moduleEmoji: '🌐',
    title: 'Galerías de fotos',
    viewType: 'detail',
    level: 'basico',
    isNew: true,
    summary: 'Agrupa fotos en galerías con cuadrícula, mosaico o carrusel, visibles en /galeria y con visor a pantalla completa.',
    description: 'Cada galería tiene nombre, descripción, portada, presentación (cuadrícula, mosaico o carrusel) y estado. Las fotos se suben directamente o se eligen de la biblioteca, se ordenan con flechas y admiten pie de foto. Se publican en /sites/tu-slug/galeria y pueden enlazarse desde la sección «Galería» de una página.',
    importance: 'Las galerías muestran instalaciones, productos, eventos o trabajos realizados con una experiencia visual cuidada y sin depender de servicios externos.',
    tips: [
      'Una galería en borrador no aparece en el sitio; publícala cuando tenga fotos.',
      'El mosaico respeta la proporción original de cada foto; la cuadrícula las recorta a 4:3.',
      'Enlaza una galería desde el menú o desde la sección «Galería» de cualquier página.'
    ],
    relatedModules: [{ label: 'Medios', route: '/admin/website/media' }],
    relatedArticles: ['website-media', 'website-pages'],
    tags: ['galería', 'fotos', 'imágenes', 'carrusel', 'mosaico']
  },
  // ─── PUNTO DE VENTA ──────────────────────────────────────────────────────────
  {
    id: 'pos-terminal',
    routePatterns: ['/pos', '/pos/terminal'],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Terminal de venta',
    viewType: 'terminal',
    level: 'basico',
    isNew: true,
    summary: 'Cobra en mostrador con teclado: cada ticket es una orden real, pagada, entregada y descontada del inventario.',
    description: 'Pantalla de venta del punto de venta. Está diseñada para operarse con teclado y lector de código de barras: buscas el producto, ajustas cantidades, aplicas descuentos y cobras. Cada ticket cobrado genera una orden de venta confirmada con su salida de inventario.',
    importance: 'Es donde ocurre el dinero del mostrador. Operarla con atajos en vez del ratón reduce el tiempo por cliente de minutos a segundos, y como cada venta descuenta inventario en tiempo real, tu stock refleja la realidad sin capturas adicionales.',
    tips: [
      'El cursor siempre vuelve a la búsqueda: escanea o teclea nombre o código y presiona Enter para agregar.',
      'Para vender varias unidades del mismo artículo, teclea el multiplicador antes de escanear: 3* y luego el código agrega tres piezas de golpe.',
      'Aprende primero cuatro teclas: F2 buscar, F4 descuento, F9 cobrar y F12 cerrar caja. Con eso operas un turno completo.',
      'F6 pone el ticket en espera para atender a otro cliente sin perder lo capturado; recupéralo desde el indicador ámbar.',
      'La venta en curso se guarda en el equipo: si la pantalla se recarga o se va la luz un momento, el ticket sigue ahí.',
      'No se puede vender sin una sesión de caja abierta, y cada caja admite una sola sesión abierta a la vez.',
      'Si un descuento supera tu límite como cajero, el sistema pedirá autorización de un supervisor.'
    ],
    shortcuts: [
      { keys: 'F1 / ?', action: 'Ver el mapa completo de atajos' },
      { keys: 'F2', action: 'Volver el foco a la búsqueda de productos' },
      { keys: 'F3', action: 'Buscar o dar de alta un cliente' },
      { keys: 'F4', action: 'Aplicar descuento a la línea o al ticket' },
      { keys: 'F6', action: 'Poner el ticket en espera / recuperarlo' },
      { keys: 'F7', action: 'Registrar entrada o salida de efectivo' },
      { keys: 'F9', action: 'Ir al cobro' },
      { keys: 'F10', action: 'Corte X (informativo, sin cerrar caja)' },
      { keys: 'F12', action: 'Corte Z (cierra la sesión de caja)' },
      { keys: 'Enter', action: 'Agregar el producto buscado / confirmar el pago' },
      { keys: 'Esc', action: 'Cancelar la acción o cerrar el modal' },
      { keys: '↑ ↓', action: 'Navegar entre las líneas del ticket' },
      { keys: '+ / −', action: 'Subir o bajar la cantidad de la línea seleccionada' },
      { keys: 'Supr', action: 'Eliminar la línea seleccionada' },
      { keys: 'Ctrl + Supr', action: 'Descartar el ticket completo' },
      { keys: '1 – 9', action: 'Elegir método de pago dentro del cobro' },
      { keys: 'Ctrl + P', action: 'Reimprimir el último ticket' },
      { keys: 'N*', action: 'Multiplicador antes de escanear (ejemplo: 3*)' }
    ],
    wizard: {
      id: 'wz-pos-shift',
      title: 'Tu primer turno de caja',
      description: 'Abrir, vender, cobrar y cerrar sin perderte.',
      estimatedMinutes: 10,
      steps: [
        {
          id: 'open',
          title: 'Abre tu caja',
          description: 'Entra al terminal, selecciona tu caja y pulsa «Abrir caja». Captura el fondo inicial en efectivo con el que arrancas el turno.',
          action: { label: 'Abrir el terminal', route: '/pos' },
          warning: 'Cuenta el fondo físicamente antes de capturarlo: ese número es la base de tu corte al final del turno.'
        },
        {
          id: 'sell',
          title: 'Arma el ticket',
          description: 'Escanea o busca los productos y ajusta cantidades con + y −. Con F3 asocias al cliente si lo necesitas.',
          checklist: ['Productos agregados', 'Cantidades correctas', 'Cliente asociado si aplica'],
          tip: 'Por defecto la venta se registra a «Público general»; solo asocia cliente cuando pidan comprobante o quieras historial.'
        },
        {
          id: 'discount',
          title: 'Aplica descuentos si corresponde',
          description: 'Con F4 aplicas descuento a la línea seleccionada o al ticket completo, en porcentaje o en monto.',
          tip: 'Si el sistema pide autorización, es porque el descuento excede el límite configurado para tu caja.'
        },
        {
          id: 'charge',
          title: 'Cobra con F9',
          description: 'Elige el método con las teclas 1 a 9, captura lo recibido y confirma. Puedes combinar métodos en un mismo ticket (efectivo más tarjeta).',
          tip: 'En efectivo tienes botones de denominaciones y «Exacto»; el cambio se muestra en grande hasta que inicies la siguiente venta.'
        },
        {
          id: 'cash',
          title: 'Registra movimientos de efectivo',
          description: 'Durante el turno, usa F7 para registrar entradas (cambio adicional) y salidas (retiros). El motivo es obligatorio.',
          warning: 'Todo movimiento afecta el efectivo esperado en tu corte. Registrarlos al momento evita diferencias al cerrar.'
        },
        {
          id: 'close',
          title: 'Cierra con el corte Z',
          description: 'Con F12 declaras lo contado por método de pago, justificas diferencias si las hay y cierras la sesión, que queda inmutable.',
          action: { label: 'Ir al corte', route: '/pos/close' }
        }
      ]
    },
    faqs: [
      {
        question: '¿Puedo vender si no abrí caja?',
        answer: 'No. La venta requiere una sesión de caja abierta; es lo que permite cuadrar el efectivo al final del turno.'
      },
      {
        question: '¿Qué pasa si me equivoco después de cobrar?',
        answer: 'Se registra como devolución: busca la venta por su folio, indica las cantidades a devolver y el método de reembolso. La devolución reintegra inventario y se descuenta del corte de la sesión actual.'
      },
      {
        question: '¿Las ventas del mostrador afectan el mismo inventario que la tienda en línea?',
        answer: 'Sí, es el mismo inventario. La diferencia es el momento: en el punto de venta el stock se descuenta al cobrar; en la tienda en línea, al confirmar el picking de salida.'
      },
      {
        question: '¿Puedo atender a dos clientes a la vez?',
        answer: 'Sí. Pon el primer ticket en espera con F6, atiende al segundo y recupera el ticket pendiente cuando el primero regrese.'
      }
    ],
    relatedModules: [
      { label: 'Cajas', route: '/admin/pos/registers' },
      { label: 'Sesiones de caja', route: '/admin/pos/sessions' },
      { label: 'Métodos de Pago', route: '/admin/payment-methods' }
    ],
    relatedArticles: ['pos-close', 'pos-returns', 'pos-registers-create', 'pos-sessions-list'],
    tags: ['pos', 'punto de venta', 'caja', 'cobrar', 'ticket', 'mostrador', 'atajos', 'escáner', 'vender']
  },
  {
    id: 'pos-close',
    routePatterns: ['/pos/close'],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Corte de caja',
    viewType: 'terminal',
    level: 'intermedio',
    isNew: true,
    summary: 'El corte X informa sin cerrar; el corte Z cuadra el efectivo, cierra la sesión y la vuelve inmutable.',
    description: 'Pantalla de arqueo y cierre de la sesión de caja. Compara lo que declaras haber contado contra lo que el sistema calculó por cada método de pago y exige justificar las diferencias que superen la tolerancia configurada.',
    importance: 'El corte es el control de dinero del turno. Hacerlo bien detecta faltantes el mismo día, protege al cajero de acusaciones injustas y deja un registro cerrado e inalterable de cada turno.',
    tips: [
      'El corte X (F10) es informativo y puedes hacerlo las veces que quieras: úsalo a media jornada para retirar excedente de efectivo con tranquilidad.',
      'El corte Z (F12) cierra la sesión de forma definitiva: no se puede reabrir ni editar después.',
      'El esperado en efectivo se calcula como fondo de apertura más ventas en efectivo más entradas menos salidas menos devoluciones.',
      'Si tu caja está configurada con corte ciego, no verás el monto esperado hasta declarar lo contado: es una medida de control, no un error.',
      'Cuenta el efectivo dos veces antes de declarar: corregir una declaración después del cierre no es posible.',
      'Las diferencias dentro de la tolerancia se aceptan sin comentario; las que la exceden exigen una justificación escrita.'
    ],
    process: [
      { step: 1, title: 'Cuenta', description: 'Arquea el efectivo físico.' },
      { step: 2, title: 'Declara', description: 'Captura lo contado por método.' },
      { step: 3, title: 'Compara', description: 'El sistema calcula el esperado.' },
      { step: 4, title: 'Justifica', description: 'Explica diferencias fuera de tolerancia.' },
      { step: 5, title: 'Cierra', description: 'La sesión queda inmutable con su reporte.' }
    ],
    faqs: [
      {
        question: '¿Puedo reabrir una sesión cerrada por error?',
        answer: 'No. El cierre es definitivo por diseño, para que el historial de cortes sea confiable. Si necesitas seguir vendiendo, abre una sesión nueva.'
      },
      {
        question: '¿Dónde consulto los cortes anteriores?',
        answer: 'En el panel, dentro de Punto de Venta → Sesiones de caja, con el detalle de cada sesión y su reporte imprimible.'
      },
      {
        question: '¿Qué hago si hay un faltante grande?',
        answer: 'Justifícalo con lo que sepas al momento del cierre y avisa a un administrador. El registro queda con el monto, la explicación y quién cerró la caja.'
      }
    ],
    relatedModules: [
      { label: 'Sesiones de caja', route: '/admin/pos/sessions' },
      { label: 'Cajas', route: '/admin/pos/registers' }
    ],
    relatedArticles: ['pos-terminal', 'pos-sessions-detail'],
    tags: ['corte', 'arqueo', 'cierre', 'caja', 'efectivo', 'corte z', 'corte x', 'diferencia']
  },
  {
    id: 'pos-returns',
    routePatterns: [],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Devoluciones en el mostrador',
    viewType: 'terminal',
    level: 'intermedio',
    isNew: true,
    summary: 'Una devolución en el punto de venta reintegra el inventario y descuenta del corte de la sesión actual.',
    description: 'Proceso para devolver total o parcialmente una venta ya cobrada: se busca por folio, se indican las cantidades por línea, el método de reembolso y el motivo.',
    importance: 'Una devolución mal registrada descuadra dos cosas a la vez: el inventario y el corte de caja. Hacerla desde el terminal mantiene ambos consistentes de forma automática.',
    tips: [
      'Necesitas el folio de la venta original (formato SO-XXXXXX); pídelo en el ticket impreso del cliente.',
      'Puedes devolver solo algunas líneas o algunas piezas de una línea: no es necesario anular la venta completa.',
      'El motivo es obligatorio y queda registrado: úsalo para detectar patrones de producto defectuoso.',
      'Anular una venta después de cobrada equivale a una devolución total.',
      'La mercancía devuelta regresa al inventario con una entrada confirmada, así que revisa su estado físico antes de aceptarla.'
    ],
    process: [
      { step: 1, title: 'Folio', description: 'Busca la venta original.' },
      { step: 2, title: 'Líneas', description: 'Indica qué y cuánto se devuelve.' },
      { step: 3, title: 'Reembolso', description: 'Elige el método de devolución.' },
      { step: 4, title: 'Motivo', description: 'Registra la razón.' },
      { step: 5, title: 'Confirma', description: 'Entra el inventario y ajusta el corte.' }
    ],
    faqs: [
      {
        question: '¿Puedo devolver una venta de un turno anterior?',
        answer: 'Sí. La búsqueda es por folio sin importar la sesión, pero el reembolso afecta el corte de la sesión abierta en ese momento.'
      },
      {
        question: '¿Y si el cliente pagó con tarjeta?',
        answer: 'Registra la devolución con el método de reembolso correspondiente en Flowbit y procesa la devolución del cargo en tu terminal bancaria o pasarela.'
      }
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Movimientos', route: '/admin/pickings' }
    ],
    relatedArticles: ['pos-terminal', 'pos-close'],
    tags: ['devolución', 'reembolso', 'anular', 'pos', 'caja', 'inventario']
  },
  {
    id: 'pos-registers-list',
    routePatterns: ['/admin/pos/registers'],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Cajas registradoras',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Cada caja define su almacén de salida, su cliente por defecto, el límite de descuento y la tolerancia del corte.',
    description: 'Listado de las cajas configuradas en tu empresa. Una caja representa un punto de cobro físico y guarda las reglas con las que operarán los cajeros que abran turno en ella.',
    importance: 'La configuración de la caja determina de qué almacén sale la mercancía vendida y cuánta libertad tiene el cajero. Es el punto donde se equilibran la agilidad del mostrador y el control del negocio.',
    tips: [
      'Crea una caja por punto de cobro físico, no por cajero: los turnos identifican a la persona.',
      'Si tienes varias sucursales, asigna a cada caja el almacén de su sucursal para que el inventario se descuente del lugar correcto.',
      'El límite de descuento evita regalos involuntarios; los administradores pueden autorizar por encima de él.',
      'Archiva las cajas que dejes de usar en lugar de borrarlas: conservan el historial de sus sesiones.'
    ],
    relatedModules: [
      { label: 'Terminal POS', route: '/pos' },
      { label: 'Sesiones de caja', route: '/admin/pos/sessions' },
      { label: 'Almacenes', route: '/admin/warehouses' }
    ],
    relatedArticles: ['pos-registers-create', 'pos-terminal'],
    tags: ['caja', 'registradora', 'pos', 'configuración', 'sucursal']
  },
  {
    id: 'pos-registers-create',
    routePatterns: ['/admin/pos/registers/create'],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Configurar una caja',
    viewType: 'create',
    level: 'intermedio',
    isNew: true,
    summary: 'Almacén de salida, cliente por defecto, límite de descuento, corte ciego y tolerancia: las cinco decisiones de una caja.',
    description: 'Formulario de alta de una caja registradora. Define de dónde sale el inventario, a qué cliente se registran las ventas de mostrador y qué margen de maniobra tiene el cajero.',
    importance: 'Configurar mal el almacén de salida descuadra el inventario de toda una sucursal. Es el campo más crítico del formulario y conviene verificarlo antes de abrir el primer turno.',
    tips: [
      'El almacén de salida debe ser el que físicamente surte a ese mostrador.',
      'El cliente por defecto suele ser un contacto genérico tipo «Público general»; créalo antes en Contactos si aún no existe.',
      'Un límite de descuento entre 5 % y 10 % funciona bien para la mayoría de los mostradores.',
      'El corte ciego oculta al cajero el monto esperado hasta que declara lo contado: úsalo cuando quieras un control más estricto.',
      'La tolerancia debe cubrir el redondeo normal de tu operación, no los faltantes: montos pequeños evitan justificaciones innecesarias.'
    ],
    fields: [
      { label: 'Nombre', required: true, type: 'text', description: 'Identificación de la caja para cajeros y reportes.', tip: 'Incluye la sucursal si tienes varias: «Caja 1 — Centro».' },
      { label: 'Código', required: false, type: 'text', description: 'Clave corta de la caja.', tip: 'Útil para identificarla en tickets y reportes impresos.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Notas internas sobre la caja.', tip: 'Anota aquí el equipo o la impresora asignada.' },
      { label: 'Almacén de salida', required: true, type: 'relation', description: 'Almacén del que se descuenta el inventario vendido en esta caja.', tip: 'Verifícalo dos veces: es el campo que más descuadres provoca si se elige mal.' },
      { label: 'Cliente por defecto', required: false, type: 'relation', description: 'Contacto al que se asignan las ventas sin cliente identificado.', tip: 'Usa un contacto genérico de mostrador para no ensuciar tu base de clientes reales.' },
      { label: 'Descuento máximo para cajeros (%)', required: false, type: 'number', description: 'Tope de descuento que un cajero puede aplicar sin autorización.', tip: 'Por encima de este porcentaje el sistema pedirá a un supervisor.' },
      { label: 'Tolerancia de diferencia en corte', required: false, type: 'number', description: 'Diferencia máxima aceptada en el arqueo sin exigir justificación.', tip: 'Un monto pequeño basta: la tolerancia cubre redondeos, no faltantes.' }
    ],
    relatedModules: [
      { label: 'Cajas', route: '/admin/pos/registers' },
      { label: 'Almacenes', route: '/admin/warehouses' },
      { label: 'Contactos', route: '/admin/partners' }
    ],
    relatedArticles: ['pos-registers-list', 'pos-terminal'],
    tags: ['caja', 'crear', 'configurar', 'almacén', 'descuento', 'tolerancia', 'corte ciego']
  },
  {
    id: 'pos-registers-detail',
    routePatterns: ['/admin/pos/registers/:id'],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Detalle de la caja',
    viewType: 'detail',
    level: 'intermedio',
    isNew: true,
    summary: 'Consulta y ajusta la configuración de una caja; los cambios aplican a partir del siguiente turno.',
    description: 'Vista de consulta y edición de una caja registradora, con la opción de archivarla cuando deje de operar.',
    importance: 'Ajustar límites de descuento o tolerancias es parte del control operativo cotidiano; hacerlo aquí evita tener que crear cajas nuevas y perder el historial.',
    tips: [
      'Evita cambiar el almacén de salida con una sesión abierta: espera al cierre del turno para que el inventario quede consistente.',
      'Archivar una caja no borra sus sesiones ni sus ventas: solo deja de ofrecerse al abrir turno.'
    ],
    relatedModules: [
      { label: 'Cajas', route: '/admin/pos/registers' }
    ],
    relatedArticles: ['pos-registers-create'],
    tags: ['caja', 'editar', 'archivar', 'configuración']
  },
  {
    id: 'pos-sessions-list',
    routePatterns: ['/admin/pos/sessions'],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Sesiones de caja',
    viewType: 'list',
    level: 'intermedio',
    isNew: true,
    summary: 'Historial de turnos: quién abrió, con cuánto, cuánto vendió y qué diferencia tuvo al cerrar.',
    description: 'Listado de todos los turnos de caja de tu empresa, abiertos y cerrados, con su fondo inicial, ventas, movimientos de efectivo y el resultado del arqueo.',
    importance: 'Es el libro de control del efectivo del negocio. Revisarlo con regularidad detecta patrones: cajas que siempre cierran con faltante, turnos con demasiadas devoluciones o retiros no justificados.',
    tips: [
      'Revisa las sesiones al menos una vez por semana; las diferencias repetidas casi siempre indican un problema de proceso, no de honestidad.',
      'Una sesión abierta desde hace días suele ser un turno que nadie cerró: pide el corte cuanto antes.',
      'Compara ventas por sesión para identificar tus horas y días fuertes.'
    ],
    relatedModules: [
      { label: 'Cajas', route: '/admin/pos/registers' },
      { label: 'Terminal POS', route: '/pos' }
    ],
    relatedArticles: ['pos-sessions-detail', 'pos-close'],
    tags: ['sesión', 'turno', 'caja', 'historial', 'cortes', 'efectivo']
  },
  {
    id: 'pos-sessions-detail',
    routePatterns: ['/admin/pos/sessions/:id'],
    module: 'pos',
    moduleLabel: 'Punto de Venta',
    moduleEmoji: '🧾',
    title: 'Detalle de la sesión',
    viewType: 'detail',
    level: 'intermedio',
    isNew: true,
    summary: 'El expediente completo de un turno: apertura, ventas, movimientos, devoluciones y arqueo final por método de pago.',
    description: 'Vista con todo lo ocurrido en un turno de caja: quién y cuándo la abrió, el fondo inicial, las ventas realizadas, las entradas y salidas de efectivo, las devoluciones y el resultado del corte por cada método de pago.',
    importance: 'Cuando aparece una diferencia, esta vista es donde se investiga. Reconstruye el turno completo y permite ubicar el movimiento exacto que descuadra.',
    tips: [
      'Empieza por el arqueo por método: una diferencia solo en efectivo apunta a cambio mal dado o retiros sin registrar.',
      'Revisa las devoluciones del turno: son el origen más frecuente de diferencias inesperadas.',
      'El reporte del corte es imprimible: úsalo como respaldo físico al entregar el efectivo.'
    ],
    relatedModules: [
      { label: 'Sesiones de caja', route: '/admin/pos/sessions' },
      { label: 'Órdenes', route: '/admin/orders' }
    ],
    relatedArticles: ['pos-sessions-list', 'pos-close', 'pos-returns'],
    tags: ['sesión', 'detalle', 'arqueo', 'diferencia', 'auditoría', 'turno']
  },
  // ─── COMPLEMENTOS DE VENTAS E INVENTARIO ────────────────────────────────────
  {
    id: 'order-lines-list',
    routePatterns: ['/admin/order-lines'],
    module: 'orders',
    moduleLabel: 'Órdenes',
    moduleEmoji: '📋',
    title: 'Líneas de orden',
    viewType: 'list',
    level: 'intermedio',
    summary: 'Vista transversal de todos los productos vendidos y comprados, sin importar a qué orden pertenecen.',
    description: 'Listado plano de todas las líneas de todas las órdenes de la empresa. Permite analizar el movimiento por producto en lugar de por documento.',
    importance: 'Responde preguntas que la lista de órdenes no puede: cuánto se vendió de un producto en el periodo, a qué precios se ha vendido y qué artículos no se mueven.',
    tips: [
      'Busca por producto para ver todo su historial comercial de un vistazo.',
      'Compara los precios de venta de un mismo producto en distintas órdenes para detectar descuentos excesivos.',
      'Esta vista es de consulta: las líneas se editan desde la orden a la que pertenecen.'
    ],
    relatedModules: [
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Productos', route: '/admin/products' }
    ],
    relatedArticles: ['orders-list', 'products-list'],
    tags: ['líneas', 'orden', 'productos', 'análisis', 'ventas', 'consulta']
  },
  {
    id: 'inventory-report',
    routePatterns: ['/admin/inventory'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '🚚',
    title: 'Inventario: existencias y valoración',
    viewType: 'analytics',
    level: 'basico',
    isNew: true,
    summary: 'Cuántas unidades tienes de cada producto, cuánto valen y qué necesitas surtir, en una sola pantalla.',
    description: 'Tablero de inventario: el valor total de tus existencias al costo promedio, el desglose por categoría y almacén, el semáforo de cada producto y las acciones para ajustar o pedir reabastecimiento.',
    importance: 'Es la respuesta a las dos preguntas que todo negocio necesita contestar sin dudar: cuánto producto tengo y cuánto dinero representa. Al calcularse desde el libro de movimientos, el número no depende de que alguien lo haya actualizado a mano.',
    tips: [
      'El «Valor del inventario» usa el costo promedio ponderado, no el precio de venta: es lo que te costó la mercancía que tienes guardada.',
      'Si aparece el aviso de productos sin costo registrado, tu valoración está por debajo de la real: esas unidades cuentan como cero.',
      'Los filtros de estado (negativos, agotados, bajo mínimo) son tu lista de trabajo: empieza siempre por los negativos, que casi siempre indican un error de captura.',
      'El botón «Sincronizar agenda» crea las tareas de reabastecimiento que falten y cierra las de los productos que ya se surtieron.',
      'Exporta a CSV con los filtros aplicados: lo que ves en pantalla es lo que se descarga.',
      'Las existencias por almacén salen del libro de movimientos, así que solo aparecen los almacenes que han tenido movimiento.',
      'En «Ajustes» defines quién recibe las tareas de reabastecimiento y con cuántos días de plazo; sin responsable configurado se asignan al propietario del equipo.',
      'Cada almacén valora sus unidades al costo de sus propias entradas, así que el mismo producto puede valer distinto en dos sucursales.'
    ],
    process: [
      { step: 1, title: 'Revisa', description: 'Valor total y alertas.' },
      { step: 2, title: 'Filtra', description: 'Negativos y agotados primero.' },
      { step: 3, title: 'Corrige', description: 'Ajusta lo que no cuadre.' },
      { step: 4, title: 'Surte', description: 'Sincroniza la agenda.' },
      { step: 5, title: 'Verifica', description: 'Consulta el historial del producto.' }
    ],
    wizard: {
      id: 'wz-inventory-trust',
      title: 'Ten certeza de tu inventario',
      description: 'De un número dudoso a existencias y valoración en las que puedes confiar.',
      estimatedMinutes: 15,
      steps: [
        {
          id: 'costs',
          title: 'Captura los costos que falten',
          description: 'Revisa el aviso de productos sin costo. Sin costo, esas unidades valen cero y la valoración total queda corta.',
          action: { label: 'Ir a Productos', route: '/admin/products' },
          tip: 'El costo es lo que te cuesta reponer el producto, no lo que lo vendes.'
        },
        {
          id: 'negatives',
          title: 'Resuelve los negativos',
          description: 'Filtra por «Negativos». Un stock negativo casi siempre significa una salida registrada que nunca entró: cuenta el físico y ajusta.',
          action: { label: 'Abrir Inventario', route: '/admin/inventory' },
          warning: 'Antes de ajustar, revisa el historial del producto: si el error viene de un movimiento mal capturado, conviene entenderlo primero.'
        },
        {
          id: 'count',
          title: 'Haz un conteo físico',
          description: 'Producto por producto, compara lo que dice el sistema con lo que hay en el almacén y registra el ajuste con su motivo.',
          checklist: ['Conteo hecho', 'Ajustes registrados con motivo', 'Diferencias explicadas'],
          tip: 'Empieza por los productos de mayor valor: son los que más mueven la aguja.'
        },
        {
          id: 'minimums',
          title: 'Define los mínimos',
          description: 'Captura el stock mínimo de cada producto que no quieras que se agote. Sin mínimo, el sistema no puede avisarte a tiempo.',
          action: { label: 'Ir a Productos', route: '/admin/products' },
          tip: 'Un buen mínimo cubre lo que vendes mientras llega el reabastecimiento.'
        },
        {
          id: 'responsible',
          title: 'Asigna quién surte',
          description: 'Las tareas de reabastecimiento aparecen en la agenda de la persona responsable. Sin responsable, nadie las ve.',
          action: { label: 'Ver la agenda', route: '/admin/agenda' }
        },
        {
          id: 'routine',
          title: 'Conviértelo en rutina',
          description: 'Revisa el tablero cada semana: alertas primero, valor después. El libro hace el resto solo.',
          action: { label: 'Abrir Inventario', route: '/admin/inventory' }
        }
      ]
    },
    faqs: [
      {
        question: '¿Por qué ya no puedo editar el stock desde el producto?',
        answer: 'Porque un stock que se puede reescribir a mano no da certeza de nada. Ahora cada cambio deja un movimiento con su motivo, su fecha y su autor. Para corregir existencias usa «Ajustar» desde el inventario.'
      },
      {
        question: '¿Qué es el costo promedio ponderado?',
        answer: 'El costo real de lo que tienes guardado. Si compraste 100 piezas a $10 y luego 50 a $16, tus 150 piezas valen $12 cada una en promedio. Se recalcula solo en cada entrada.'
      },
      {
        question: '¿Cómo sé de dónde salió una unidad?',
        answer: 'En «Historial» de cada producto: cada movimiento muestra su origen (venta, punto de venta, tienda en línea, compra, ajuste), el documento que lo generó y el saldo que quedó.'
      },
      {
        question: '¿Las tareas de reabastecimiento se duplican?',
        answer: 'No. Cada producto tiene como máximo una tarea abierta: si vuelve a caer, se actualiza la existente. Cuando lo surtes, la tarea se cierra sola.'
      },
      {
        question: '¿Puedo elegir quién recibe las tareas de reabastecimiento?',
        answer: 'Sí, en el botón «Ajustes» del inventario. Ahí eliges al responsable, los días de plazo de la tarea y si la automatización está encendida. Si no defines responsable, las tareas van al propietario del equipo.'
      },
      {
        question: '¿Por qué el mismo producto vale distinto en dos almacenes?',
        answer: 'Porque cada almacén valora sus unidades al costo con el que entraron ahí. Si Central recibió a $20 y la sucursal a $25, cada uno refleja lo que realmente costó su mercancía.'
      },
      {
        question: '¿El valor del inventario incluye impuestos?',
        answer: 'No. Es el costo de la mercancía. El «valor a precio de venta» que aparece al lado es lo que obtendrías si vendieras todo, y la diferencia es tu margen potencial.'
      }
    ],
    relatedModules: [
      { label: 'Movimientos', route: '/admin/pickings' },
      { label: 'Productos', route: '/admin/products' },
      { label: 'Agenda', route: '/admin/agenda' }
    ],
    relatedArticles: ['inventory-traceability', 'pickings-list', 'products-detail'],
    tags: ['inventario', 'stock', 'existencias', 'valoración', 'costo', 'reporte', 'alertas', 'reabastecimiento']
  },
  {
    id: 'inventory-restock',
    routePatterns: ['/admin/inventory/restock'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '🚚',
    title: 'Por reabastecer: órdenes de compra sugeridas',
    viewType: 'list',
    level: 'basico',
    isNew: true,
    summary: 'Qué productos pedir, cuánto y a qué proveedor, con las órdenes de compra listas en borrador en un clic.',
    description: 'Lista los productos cuyo disponible (existencia menos lo reservado para entregas) está por debajo del mínimo, calcula cuánto pedir para volver al máximo y agrupa todo por el proveedor elegido en cada producto (el preferido o el más barato) para crear las órdenes de compra.',
    importance: 'Saber que algo se está agotando no basta: hay que decidir cuánto pedir y a quién. Esta vista hace esa cuenta por ti y te deja las órdenes de compra en borrador, así reabasteces en minutos y no al día siguiente de quedarte sin producto.',
    tips: [
      'Solo aparecen productos con stock mínimo capturado. Si falta alguno, define su mínimo en la ficha del producto.',
      'El disponible descuenta lo reservado: una entrega preparada que aún no sale ya cuenta como vendida.',
      'La cantidad sugerida repone hasta el stock máximo. Sin máximo, repone hasta el doble del mínimo.',
      'Registra los proveedores en la sección «Proveedores» de cada producto: los productos sin proveedor se muestran aparte y no entran en ninguna orden.',
      'Si un producto tiene varios proveedores, se sugiere el preferido o, si no hay, el de menor costo. Cámbialo en el selector de la línea y el producto pasa a la orden de ese proveedor.',
      'El costo y la cantidad mínima de compra salen del proveedor elegido; si no capturaste su costo, se usa el del producto.',
      'Las órdenes se crean en borrador. Revisa precios y cantidades antes de confirmarlas.',
      'Usa «Marcar todos» o «Quitar todos» por proveedor para decidir qué pedir hoy y qué dejar para después.'
    ],
    process: [
      { step: 1, title: 'Revisa', description: 'Productos bajo mínimo por proveedor.' },
      { step: 2, title: 'Marca', description: 'Lo que vas a pedir hoy.' },
      { step: 3, title: 'Crea', description: 'Órdenes de compra en borrador.' },
      { step: 4, title: 'Confirma', description: 'Ajusta precios y confirma cada orden.' },
      { step: 5, title: 'Recibe', description: 'La entrada al almacén repone la existencia.' }
    ],
    faqs: [
      {
        question: '¿Cómo se calcula la cantidad sugerida?',
        answer: 'Es el stock máximo menos lo disponible. Si el producto no tiene máximo, se usa el doble del mínimo. Por ejemplo, con mínimo 10, máximo 30 y 4 disponibles, se sugieren 26.'
      },
      {
        question: '¿Se confirma la compra automáticamente?',
        answer: 'No. Las órdenes se crean en borrador para que revises cantidades y precios. Nada se compra hasta que confirmas la orden.'
      },
      {
        question: '¿Qué pasa con las tareas de reabastecimiento de la agenda?',
        answer: 'Siguen funcionando igual. Cuando recibes la mercancía y el producto vuelve a su nivel, la tarea se cierra sola.'
      },
      {
        question: '¿Por qué un producto no aparece en ninguna orden?',
        answer: 'Porque no tiene proveedor. Ábrelo con el enlace «Asignar», agrega su proveedor en la sección «Proveedores» y vuelve a esta vista.'
      },
      {
        question: '¿Cómo comparo proveedores de un mismo producto?',
        answer: 'En la ficha del producto, sección «Proveedores», captura el costo, los días de entrega, la cantidad mínima y el SKU de cada uno. Aquí verás el selector con costo y entrega de cada proveedor para decidir a quién comprar.'
      }
    ],
    relatedModules: [
      { label: 'Inventario', route: '/admin/inventory' },
      { label: 'Órdenes', route: '/admin/orders' },
      { label: 'Productos', route: '/admin/products' }
    ],
    relatedArticles: ['inventory-report', 'orders-detail', 'products-detail'],
    tags: ['reabastecimiento', 'compras', 'orden de compra', 'proveedor', 'varios proveedores', 'costo de proveedor', 'stock mínimo', 'inventario', 'surtir']
  },
  {
    id: 'inventory-count',
    routePatterns: ['/admin/inventory/counts', '/admin/inventory/counts/:id'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '🚚',
    title: 'Conteo físico de inventario',
    viewType: 'scan',
    level: 'basico',
    isNew: true,
    summary: 'Cuenta tu almacén desde el celular, ve las diferencias en unidades y en dinero, y ajusta todo en un solo paso.',
    description: 'Un conteo toma una foto de la existencia de cada producto del almacén al iniciar. Tú capturas lo que cuentas, buscando por nombre o escaneando el código, y el sistema compara contra esa foto. Al aplicar, cada diferencia se registra como ajuste en el libro de inventario.',
    importance: 'Tarde o temprano el sistema y el estante dejan de coincidir: mermas, errores de captura o robos. Contar en papel y luego ajustar producto por producto es lento y propenso a errores. El conteo guiado lo hace en un flujo y deja rastro de cada diferencia, con su costo.',
    tips: [
      'La existencia esperada se congela al iniciar. Puedes seguir vendiendo mientras cuentas: esas ventas no se pierden al aplicar.',
      'Con un lector de códigos de barras, escanea en el buscador: la línea del producto se selecciona sola y solo escribes la cantidad.',
      'Usa «✓ Igual» cuando lo contado coincide con lo esperado: ahorra teclear en los productos que cuadran.',
      'Haz conteos cíclicos por categoría: una categoría por semana es más fácil que cerrar la tienda un día para contar todo.',
      'Varias personas pueden capturar en el mismo conteo desde su celular. Solo un owner o admin lo aplica.',
      'Marca «Tratar los productos sin contar como 0» solo si recorriste todo el almacén. Si no, los productos sin capturar quedan igual.',
      'Revisa el filtro «Con diferencia» antes de aplicar: una diferencia grande suele ser un error de conteo, no de inventario.',
      '¿Cuentas en papel? Imprime la «Hoja de conteo»: sale sin la existencia esperada para que nadie cuente «hacia el número». Anota y captura después.',
      'Al terminar, imprime el «Reporte de diferencias» y fírmalo con quien autorizó: queda como respaldo de mermas para tu contador o auditoría.'
    ],
    process: [
      { step: 1, title: 'Inicia', description: 'Elige almacén y, si quieres, una categoría.' },
      { step: 2, title: 'Cuenta', description: 'Busca o escanea y captura cantidades.' },
      { step: 3, title: 'Revisa', description: 'Filtra las diferencias y recuenta las dudosas.' },
      { step: 4, title: 'Aplica', description: 'Un owner o admin registra los ajustes.' }
    ],
    wizard: {
      id: 'wz-inventory-count',
      title: 'Haz tu primer conteo físico',
      description: 'De la foto del sistema al inventario cuadrado en cuatro pasos.',
      estimatedMinutes: 20,
      steps: [
        {
          id: 'start',
          title: 'Inicia el conteo',
          description: 'En Conteo físico pulsa «Nuevo conteo», elige el almacén y, si solo vas a contar una parte, la categoría.',
          action: { label: 'Abrir conteo físico', route: '/admin/inventory/counts' },
          checklist: ['Almacén elegido', 'Categoría (opcional) para un conteo parcial'],
          tip: 'Cada almacén admite un conteo en curso a la vez, para no ajustar dos veces lo mismo.'
        },
        {
          id: 'count',
          title: 'Cuenta y captura',
          description: 'Recorre el almacén. Para cada producto, búscalo o escanea su código y escribe la cantidad que encontraste. Enter guarda.',
          checklist: ['Productos que cuadran marcados con «✓ Igual»', 'Cantidades capturadas en los demás'],
          tip: 'Abre el mismo conteo en el celular de cada persona para contar en paralelo.'
        },
        {
          id: 'review',
          title: 'Revisa las diferencias',
          description: 'Usa el filtro «Con diferencia». Recuenta los productos con diferencias grandes o de mucho valor antes de aplicar.',
          checklist: ['Diferencias grandes recontadas', 'Productos «Sin contar» revisados'],
          warning: 'Si marcas «Tratar los productos sin contar como 0», todo lo que no capturaste se da de baja.'
        },
        {
          id: 'apply',
          title: 'Aplica los ajustes',
          description: 'Un owner o admin pulsa «Aplicar ajustes». Cada diferencia queda en el libro de inventario con el folio del conteo y su costo.',
          action: { label: 'Ver el inventario', route: '/admin/inventory' },
          tip: 'Abre la trazabilidad de un producto para ver el ajuste con la referencia CNT-…'
        }
      ]
    },
    faqs: [
      {
        question: '¿Qué pasa si vendo mientras cuento?',
        answer: 'Nada se pierde. La diferencia se calcula contra la existencia del inicio del conteo y se suma a la existencia de hoy. Si había 100, contaste 97 y vendiste 5 mientras contabas, el almacén queda en 92.'
      },
      {
        question: '¿Con qué costo se valoran las diferencias?',
        answer: 'Con el costo promedio de cada producto al iniciar el conteo. Los sobrantes entran al inventario con ese costo y los faltantes salen al promedio vigente, igual que cualquier ajuste.'
      },
      {
        question: '¿Por qué un faltante dice «Se ajustará hasta 0»?',
        answer: 'Porque salió mercancía durante el conteo y hoy hay menos de lo que faltaría descontar. El sistema nunca deja un almacén en negativo: ajusta solo hasta cero.'
      },
      {
        question: '¿Por qué la hoja de conteo no muestra cuánto debería haber?',
        answer: 'Para no influir en quien cuenta: si ve el número esperado, tiende a confirmarlo sin contar bien. Si de verdad lo necesitas, marca «Incluir existencia esperada» antes de imprimir.'
      },
      {
        question: '¿Puedo deshacer un conteo aplicado?',
        answer: 'No. El libro de inventario es inmutable. Si algo quedó mal, haz otro conteo de esos productos o un ajuste manual con su motivo.'
      },
      {
        question: '¿Quién puede capturar y quién puede aplicar?',
        answer: 'Cualquier persona del equipo puede capturar cantidades. Aplicar o cancelar un conteo lo hace un owner o admin.'
      }
    ],
    relatedModules: [
      { label: 'Inventario', route: '/admin/inventory' },
      { label: 'Almacenes', route: '/admin/warehouses' },
      { label: 'Productos', route: '/admin/products' }
    ],
    relatedArticles: ['inventory-report', 'inventory-traceability', 'pickings-scan'],
    tags: ['conteo', 'conteo físico', 'inventario físico', 'toma de inventario', 'auditoría', 'ajuste', 'merma', 'diferencias', 'escáner', 'código de barras']
  },
  {
    id: 'inventory-traceability',
    routePatterns: ['/admin/inventory/:id'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '🚚',
    title: 'Trazabilidad de un producto',
    viewType: 'detail',
    level: 'intermedio',
    isNew: true,
    summary: 'El historial completo de un producto: cada entrada y salida con su origen, su documento y el saldo que dejó.',
    description: 'Historial de movimientos de un producto. Cada línea muestra cuándo ocurrió, qué lo originó, con qué documento, en qué almacén, a qué costo y con cuántas unidades quedó el saldo.',
    importance: 'Cuando el inventario no cuadra, esta pantalla responde exactamente dónde se rompió. Reconstruye la historia del producto movimiento por movimiento, sin depender de la memoria de nadie.',
    tips: [
      'El saldo de cada línea es el que quedó después de ese movimiento: si vas de abajo hacia arriba, deberías llegar al stock actual.',
      'Filtra por origen para aislar un canal: por ejemplo, todo lo que salió por el punto de venta.',
      'Los movimientos con lote o número de serie muestran el identificador exacto de la pieza.',
      'El historial no se puede editar ni borrar. Una corrección siempre es un movimiento nuevo, y eso es lo que lo hace confiable.',
      'Los ajustes muestran el motivo que se escribió al registrarlos: úsalo para entender diferencias viejas.',
      '«Existencias por almacén» separa lo que hay, lo apartado para entregas preparadas y lo disponible. Una venta nunca puede dejar un almacén en negativo.',
      'Usa «Traspasar» para mover mercancía entre almacenes: queda como una salida y una entrada al mismo costo.'
    ],
    faqs: [
      {
        question: '¿Por qué el POS dice que no hay stock si el producto tiene existencias?',
        answer: 'Porque cada caja vende del almacén que tiene asignado, y solo cuenta lo disponible ahí (existencia menos lo apartado). Traspasa mercancía a ese almacén o cambia el almacén de la caja.'
      },
      {
        question: '¿Puedo borrar un movimiento equivocado?',
        answer: 'No. El libro es inmutable a propósito. Si un movimiento fue incorrecto, registra un ajuste que lo compense y explica el motivo; ambos quedan en el historial.'
      },
      {
        question: '¿Qué significa «Saldo inicial»?',
        answer: 'Es el asiento de apertura: las existencias que el producto tenía cuando se implantó el libro, o las que capturaste al darlo de alta.'
      }
    ],
    relatedModules: [
      { label: 'Inventario', route: '/admin/inventory' },
      { label: 'Movimientos', route: '/admin/pickings' }
    ],
    relatedArticles: ['inventory-report', 'picking-lines-list', 'pickings-detail'],
    tags: ['trazabilidad', 'historial', 'kardex', 'movimientos', 'auditoría', 'lote', 'serie']
  },
  {
    id: 'picking-lines-list',
    routePatterns: ['/admin/picking-lines'],
    module: 'pickings',
    moduleLabel: 'Pickings / Movimientos',
    moduleEmoji: '🚚',
    title: 'Líneas de picking',
    viewType: 'list',
    level: 'intermedio',
    summary: 'Trazabilidad por producto: qué se movió, cuándo, desde qué almacén y con qué movimiento.',
    description: 'Listado plano de todas las líneas de movimiento de inventario. Es la vista de trazabilidad: cada entrada y salida de cada producto en un solo lugar.',
    importance: 'Cuando el stock de un producto no cuadra, aquí se reconstruye su historia movimiento por movimiento hasta encontrar la diferencia.',
    tips: [
      'Filtra por producto para auditar su historial completo de entradas y salidas.',
      'Las líneas de movimientos aún no confirmados no han afectado el inventario todavía.',
      'Si el stock no cuadra, compara esta vista con el conteo físico antes de hacer un ajuste.'
    ],
    relatedModules: [
      { label: 'Movimientos', route: '/admin/pickings' },
      { label: 'Productos', route: '/admin/products' },
      { label: 'Almacenes', route: '/admin/warehouses' }
    ],
    relatedArticles: ['pickings-list', 'products-detail'],
    tags: ['líneas', 'picking', 'trazabilidad', 'inventario', 'auditoría', 'stock']
  },
  {
    id: 'public-project',
    routePatterns: ['/public/projects/:id'],
    module: 'projects',
    moduleLabel: 'Proyectos',
    moduleEmoji: '📁',
    title: 'Vista pública de proyecto',
    viewType: 'public',
    level: 'intermedio',
    summary: 'Comparte el avance de un proyecto con tu cliente mediante un enlace, sin darle acceso al panel.',
    description: 'Página pública de seguimiento de un proyecto. Muestra el avance y las tareas al cliente mediante un enlace directo, sin exponer costos ni el resto de la información de tu empresa.',
    importance: 'Sustituye los reportes de avance por correo: el cliente consulta el estado cuando quiere y tú dejas de dedicar tiempo a informar lo mismo varias veces.',
    tips: [
      'Cualquiera con el enlace puede verlo: compártelo solo con las personas del proyecto.',
      'La vista se actualiza sola conforme tu equipo avanza las tareas; no hay que publicar nada.',
      'Redacta los títulos de las tareas pensando en que el cliente los va a leer.',
      'No es el lugar para notas internas ni información de costos.'
    ],
    relatedModules: [
      { label: 'Proyectos', route: '/admin/projects' },
      { label: 'Tareas', route: '/admin/tasks' }
    ],
    relatedArticles: ['projects-detail', 'tasks-list'],
    tags: ['público', 'proyecto', 'compartir', 'cliente', 'seguimiento', 'enlace']
  },
  {
    id: 'approval-categories-form',
    routePatterns: ['/admin/approval-categories/create', '/admin/approval-categories/:id'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Crear o editar una categoría',
    viewType: 'create',
    level: 'intermedio',
    summary: 'Las categorías clasifican las solicitudes y determinan quién debe autorizarlas.',
    description: 'Formulario de alta y edición de una categoría de aprobación. La categoría es lo que agrupa las solicitudes por tipo (gastos, vacaciones, compras) y define a qué aprobadores se enruta cada una.',
    importance: 'Sin categorías bien definidas, las solicitudes llegan a la persona equivocada o se quedan sin dueño. Es la pieza que convierte las aprobaciones en un proceso y no en una bandeja de correos.',
    tips: [
      'Crea una categoría por tipo de decisión real, no por departamento: quien autoriza un gasto no siempre es quien autoriza vacaciones.',
      'El código interno sirve para identificarla en reportes: mantenlo corto y estable.',
      'Explica en la descripción qué solicitudes van aquí y cuáles no; es lo que evita categorías duplicadas.',
      'Archiva las categorías que dejes de usar: las solicitudes históricas conservan su clasificación.'
    ],
    fields: [
      { label: 'Nombre de la categoría', required: true, type: 'text', description: 'Etiqueta que verá quien crea una solicitud.', tip: 'Usa el lenguaje de tu equipo: «Gastos de viaje» comunica más que «Categoría 3».' },
      { label: 'Código interno', required: false, type: 'text', description: 'Clave corta para reportes e integraciones.', tip: 'Mayúsculas y sin espacios, por ejemplo GASTOS-VIAJE.' },
      { label: 'Descripción', required: false, type: 'textarea', description: 'Qué solicitudes pertenecen a esta categoría.', tip: 'Incluye ejemplos concretos para que nadie dude al elegirla.' }
    ],
    relatedModules: [
      { label: 'Categorías', route: '/admin/approval-categories' },
      { label: 'Aprobadores', route: '/admin/approval-managers' }
    ],
    relatedArticles: ['approval-categories-list', 'approval-managers-list', 'approval-requests-create'],
    tags: ['aprobación', 'categoría', 'crear', 'clasificar', 'flujo']
  },
  {
    id: 'approval-managers-form',
    routePatterns: ['/admin/approval-managers/create', '/admin/approval-managers/:id'],
    module: 'approvals',
    moduleLabel: 'Aprobaciones',
    moduleEmoji: '✍️',
    title: 'Asignar un aprobador',
    viewType: 'create',
    level: 'intermedio',
    summary: 'El aprobador es quien puede autorizar o rechazar las solicitudes que le llegan.',
    description: 'Formulario para designar a un miembro del equipo como aprobador. Define quién recibe las solicitudes pendientes y puede resolverlas.',
    importance: 'Una cadena de aprobación sin responsables designados deja las solicitudes congeladas. Asignar aprobadores es lo que hace que el flujo avance.',
    tips: [
      'Designa siempre al menos dos aprobadores por área: uno solo se convierte en cuello de botella cuando sale de vacaciones.',
      'La persona debe ser primero miembro del equipo; invítala desde Equipo si aún no aparece en la lista.',
      'Usa las notas del rol para dejar claro su alcance: qué monto o qué tipo de solicitudes le corresponden.',
      'Revisa la lista de aprobadores cuando alguien cambie de puesto o deje la empresa.'
    ],
    fields: [
      { label: 'Miembro del equipo', required: true, type: 'relation', description: 'Persona que tendrá la facultad de aprobar.', tip: 'Si no aparece, primero invítala desde el módulo Equipo.' },
      { label: 'Notas del rol', required: false, type: 'textarea', description: 'Alcance y límites de esta persona como aprobador.', tip: 'Los montos máximos se capturan en sus campos propios; aquí anota excepciones o acuerdos.' }
    ],
    relatedModules: [
      { label: 'Aprobadores', route: '/admin/approval-managers' },
      { label: 'Equipo', route: '/admin/team' }
    ],
    relatedArticles: ['approval-managers-list', 'approval-categories-form', 'team-list'],
    tags: ['aprobador', 'autorizar', 'rol', 'permiso', 'equipo']
  },
  {
    id: 'crm-stages-form',
    routePatterns: ['/admin/crm/stages/create', '/admin/crm/stages/:id'],
    module: 'crm',
    moduleLabel: 'CRM',
    moduleEmoji: '📊',
    title: 'Crear o editar una etapa',
    viewType: 'create',
    level: 'intermedio',
    summary: 'Las etapas son las fases por las que pasa una oportunidad hasta cerrarse.',
    description: 'Formulario de alta y edición de una etapa del pipeline. Cada etapa representa una fase real de tu proceso comercial y su orden define el avance del embudo.',
    importance: 'El pipeline solo sirve como termómetro del negocio si las etapas reflejan tu proceso real. Etapas mal definidas hacen que todas las oportunidades se acumulen en una sola columna.',
    tips: [
      'Entre cinco y siete etapas es lo ideal: menos no distingue nada y más vuelve el tablero inmanejable.',
      'Nombra las etapas por el hecho verificable que las cierra («Cotización enviada»), no por un sentimiento («Interesado»).',
      'El orden define la posición en el tablero: numera de 10 en 10 para poder insertar etapas nuevas después.',
      'No borres etapas con oportunidades activas: muévelas primero para no perder el historial.'
    ],
    fields: [
      { label: 'Nombre de la etapa', required: true, type: 'text', description: 'Fase del proceso comercial que representa.', tip: 'Descríbela con un hecho concreto y verificable.' },
      { label: 'Orden / posición', required: true, type: 'number', description: 'Lugar de la etapa dentro del embudo, de menor a mayor.', tip: 'Numera de 10 en 10 para insertar etapas intermedias sin renumerar todo.' }
    ],
    relatedModules: [
      { label: 'Pipeline', route: '/admin/crm/stages' },
      { label: 'Leads', route: '/admin/crm/leads' }
    ],
    relatedArticles: ['crm-stages-list', 'crm-leads-create'],
    tags: ['etapa', 'pipeline', 'embudo', 'crm', 'proceso', 'venta']
  },
  // ─── VALLE BIT ───────────────────────────────────────────────────────────────
  {
    id: 'valle-bit',
    routePatterns: ['/valle-bit'],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Valle Bit: tu empresa como un mundo de juego',
    viewType: 'dashboard',
    level: 'basico',
    isNew: true,
    summary: 'Valle Bit convierte tu empresa en un pueblo que recorres con tu avatar: cada edificio es un módulo de Flowbit y los marcadores muestran tus cifras reales del mes.',
    description: 'Valle Bit es otra forma de ver el mismo ERP. Es un mapa en 2D que recorres con un avatar: el Mercado son tus ventas, el Banco tus finanzas, el Almacén tu inventario, el Ayuntamiento tus aprobaciones y así con cada módulo. Arriba siempre ves los marcadores del mes (cobrado, gastos, utilidad, ingresos previstos, por cobrar, stock bajo y pendientes). Todo lo que muestra son los datos reales de la empresa seleccionada.',
    importance: 'Da una vista general de la empresa que se entiende de un vistazo y hace más ameno revisar pendientes. No reemplaza al panel: desde cada lugar puedes abrir su módulo para trabajar como siempre.',
    tips: [
      'Entra desde el botón «Entrar a Valle Bit» del dashboard o desde el menú lateral. Para regresar, usa «Volver al panel».',
      'Camina con las flechas o WASD, o toca el punto del mapa al que quieras ir. En el celular tienes además un joystick.',
      'Acércate a la puerta de un lugar y pulsa «Entrar» o la tecla E para ver su resumen. También puedes tocar el edificio y tu avatar camina hasta él.',
      'Toca un marcador y tu avatar va al lugar donde se explica esa cifra.',
      'Bit te acompaña: al llegar a un lugar te dice qué es y qué pasa hoy ahí. Tócalo o pulsa B para ver consejos, preguntas frecuentes y la guía del módulo.',
      'En «Tu casa» personalizas tu avatar: tono de piel, peinado, color de cabello, ropa y accesorio. Es el mismo en todas tus empresas.',
      'Si prefieres no usar el mapa, el botón «Lista» muestra los mismos lugares como tarjetas.',
      'En el Tablón de misiones están tus pendientes: misiones, tareas, aprobaciones y seguimientos. Puedes cumplirlos, completarlos o decidirlos ahí mismo.',
      'Owner y admin crean misiones con «Nueva misión» y las asignan a una persona del equipo, o las dejan abiertas para que cualquiera las cumpla.',
      'Las misiones que te asignan aparecen también en tu Agenda y en la campana del panel.',
      'Desde el Taller puedes crear una tarea de proyecto con «Nueva tarea» y asignarle responsable.',
      'Ganas experiencia al completar tareas, cumplir misiones, decidir aprobaciones y cerrar seguimientos, aunque lo hagas desde el panel. En «Tu casa» ves tu nivel, tus logros y cómo se gana.',
      'En la Plaza está el ranking del equipo por semana, mes e histórico.',
      'Los globos rojos sobre un lugar indican cuántos pendientes hay ahí. El Almacén, el Banco y el Mercado cambian de aspecto según cómo va la empresa, y el valle se nubla si el mes va en pérdida.',
      'Cada lugar tiene lecciones: son las guías de este manual. Léelas ahí mismo, responde el reto de Bit y gana 10 XP por cada una.',
      'Con las lecciones ganas las insignias de bronce, plata y oro de cada lugar. La medalla aparece en su letrero del mapa y en tu vitrina de «Tu casa».',
      'En la Plaza está el ranking de aprendizaje del equipo, por lecciones e insignias.',
      'En el mapa viven siete personajes. Acércate y pulsa «Hablar» (o E), o tócalos: el Hada madrina te dice lo urgente de hoy, el Mago sugiere mejoras a tus procesos, Sir Foco da consejos de productividad, Don Trueque te cuenta cómo van tus leads y Sofía la Sabia te recomienda qué aprender.',
      'El Capitán Pausa te guía en una rutina de activación física de 5 minutos junto a tu escritorio. Puedes pausarla o saltar pasos.',
      'Un lugar con candado es uno cuyos datos tu rol no puede ver. Aun así puedes entrar: te explica el motivo y conserva sus accesos.',
      'El sonido viene apagado. El botón de la bocina, arriba a la derecha, activa los efectos y, con otro toque, la música.',
      'Ves y puedes hacer exactamente lo mismo que tu rol te permite en el panel: Valle Bit no da permisos adicionales.'
    ],
    process: [
      { step: 1, title: 'Entra al valle', description: 'En el dashboard, pulsa «Entrar a Valle Bit».' },
      { step: 2, title: 'Revisa los marcadores', description: 'Arriba están las cifras del mes en curso, con una flecha que las compara contra el mismo tramo del mes anterior.' },
      { step: 3, title: 'Visita un lugar', description: 'Camina hasta un edificio y entra para ver su resumen y sus registros recientes.' },
      { step: 4, title: 'Trabaja en el panel', description: 'Usa «Abrir en el panel» para ir al módulo y hacer cambios.' }
    ],
    faqs: [
      { question: '¿Las cifras de Valle Bit son reales?', answer: 'Sí. Son las mismas que ves en el dashboard, el estado de resultados y los reportes, para la empresa que tienes seleccionada y el mes en curso.' },
      { question: '¿Cómo se calculan «Gastos» y «Utilidad»?', answer: 'Gastos suma las compras pagadas y los gastos de operación pagados en el mes. Utilidad es lo cobrado menos esos gastos, igual que en el estado de resultados (base de caja).' },
      { question: '¿Qué son los «Ingresos previstos»?', answer: 'Lo que falta por cobrar de tus ventas confirmadas más el embudo de CRM ponderado por la probabilidad de cada etapa.' },
      { question: '¿Qué puedo hacer sin salir del valle?', answer: 'Cumplir misiones, completar tus tareas de proyecto, aprobar o rechazar las solicitudes que te tocan, marcar como hechos tus seguimientos de CRM y crear tareas y misiones. Para todo lo demás, cada lugar te lleva a su módulo del panel.' },
      { question: '¿Qué diferencia hay entre una misión y una tarea?', answer: 'Una tarea pertenece a un proyecto y se administra en Proyectos. Una misión es un encargo suelto, sin proyecto, que se crea y se cumple en el Tablón del valle.' },
      { question: '¿Quién puede crear y cumplir misiones?', answer: 'Las crean, editan y cancelan los owner y admin. La cumple su responsable; si no tiene responsable, cualquiera del equipo.' },
      { question: '¿Aprobar desde el valle vale igual que en el panel?', answer: 'Sí. Usa el mismo motor de aprobaciones: queda en la bitácora de la solicitud y aplica las mismas reglas. Al rechazar se pide el motivo.' },
      { question: '¿Los personajes usan inteligencia artificial?', answer: 'No. Lo que dicen sale de los datos de tu empresa y de consejos escritos de antemano. No se envía tu información a ningún servicio externo y ninguna cifra es inventada: si un personaje no pudo leer un dato, te lo dice.' },
      { question: '¿Qué considera «urgente» el Hada madrina?', answer: 'Las aprobaciones que te toca decidir, cualquier pendiente atrasado y las tareas de prioridad alta o urgente. El número sobre su cabeza es cuántas tienes.' },
      { question: '¿La rutina del Capitán Pausa da experiencia?', answer: 'No. Es para tu bienestar: el sistema no puede saber si la hiciste, así que no cuenta para niveles ni rankings.' },
      { question: '¿Cómo gano las insignias de un lugar?', answer: 'Aprendiendo sus lecciones. Entra al lugar, abre una lección en «Aprende en este lugar», lee la guía y responde la pregunta de Bit. Con la cuarta parte de las lecciones ganas bronce, con el 60 % plata y con todas, oro.' },
      { question: '¿Qué pasa si fallo el reto de Bit?', answer: 'Nada. Bit te muestra la respuesta y te hace otra pregunta distinta; puedes volver a leer la guía e intentarlo las veces que quieras.' },
      { question: '¿Cuántas lecciones puedo aprender al día?', answer: 'Las que quieras: todas cuentan para tus insignias. La experiencia por lecciones tiene un tope de 100 XP al día, es decir, diez lecciones.' },
      { question: '¿Las guías que ya leí en el manual cuentan como lecciones?', answer: 'No. Una lección se completa dentro de Valle Bit, respondiendo el reto. En cambio, lo que aprendes en el valle sí queda marcado como leído en el manual.' },
      { question: '¿Cómo se gana experiencia?', answer: 'Una tarea de proyecto completada da de 20 a 50 XP según su prioridad, y 50 % más si la terminas en su fecha límite o antes. Una misión da 20, 40 u 80 según su dificultad. Decidir una aprobación da 15 y cerrar un seguimiento de CRM da 10. Cada elemento cuenta una sola vez y hay un tope de 400 XP al día.' },
      { question: '¿Puedo editar mi experiencia o la de alguien más?', answer: 'No. La registra el sistema cuando ocurre la acción y nadie puede modificarla, ni siquiera el owner.' },
      { question: '¿Se puede ocultar el ranking?', answer: 'Sí. El owner lo oculta o lo muestra en Configuración, en la tarjeta «Valle Bit: ranking del equipo». Oculto, cada persona ve solo su propia experiencia.' },
      { question: '¿Por qué perdí un logro?', answer: 'Los logros personales no se pierden. Los de empresa (mes en positivo, almacén en orden, cartera sana, todo al día) reflejan la situación de hoy y se apagan si cambia.' },
      { question: '¿Mis compañeros ven mi avatar?', answer: 'Sí, quienes comparten equipo contigo en alguna empresa lo ven en el ranking y en el Gremio.' }
    ],
    shortcuts: [
      { keys: 'Flechas / WASD', action: 'Caminar' },
      { keys: 'E', action: 'Entrar al lugar cercano' },
      { keys: 'B', action: 'Abrir la ayuda de Bit' },
      { keys: 'Esc', action: 'Salir de un lugar' }
    ],
    relatedModules: [
      { label: 'Valle Bit', route: '/valle-bit' },
      { label: 'Dashboard', route: '/admin' },
      { label: 'Agenda', route: '/admin/agenda' }
    ],
    relatedArticles: ['dashboard', 'bit-assistant'],
    tags: ['valle bit', 'juego', 'mapa', 'avatar', 'gamificación', 'marcadores', 'bit']
  },

  // ─── AYUDA Y ASISTENTE ───────────────────────────────────────────────────────
  {
    id: 'bit-assistant',
    routePatterns: [],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Bit, tu asistente',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Bit es el asistente de Flowbit: sabe en qué vista estás y te explica qué hacer sin salir de tu trabajo.',
    description: 'Bit vive en el botón flotante de la esquina inferior derecha del panel. Reconoce la vista en la que estás y responde con la explicación, los campos, los consejos o la guía paso a paso que corresponden a ese momento.',
    importance: 'Buscar ayuda normalmente implica abandonar lo que estabas haciendo. Bit invierte eso: la documentación llega a la pantalla donde tienes la duda, en el momento exacto en que la tienes.',
    tips: [
      'Abre Bit con el botón flotante o pulsando la tecla ? cuando no estés escribiendo en un campo.',
      'Pregúntale «¿qué hago aquí?» y responderá con la explicación de la vista actual.',
      'Pide «guíame» y abrirá la guía paso a paso de esa vista, si existe, con su progreso guardado.',
      'Escribe cualquier término (cupón, corte, picking, Stripe) y Bit buscará en toda la documentación.',
      'Desde Bit puedes compartir la guía de la vista actual o abrirla completa en el manual.',
      'Cierra Bit con Escape; recuerda dónde te quedaste en cada guía aunque cambies de pantalla.'
    ],
    process: [
      { step: 1, title: 'Detecta', description: 'Bit reconoce tu vista actual.' },
      { step: 2, title: 'Explica', description: 'Responde qué es y para qué sirve.' },
      { step: 3, title: 'Guía', description: 'Abre el paso a paso interactivo.' },
      { step: 4, title: 'Amplía', description: 'Te lleva al manual completo.' },
      { step: 5, title: 'Comparte', description: 'Envías la solución a quien la necesita.' }
    ],
    faqs: [
      {
        question: '¿Bit envía mis datos a algún servicio externo?',
        answer: 'No. Bit responde con la documentación incluida en la propia plataforma; no consulta servicios externos ni comparte información de tu empresa.'
      },
      {
        question: '¿Por qué Bit dice que no hay documentación de esta vista?',
        answer: 'Porque esa pantalla todavía no tiene artículo asociado. Usa el buscador de Bit o abre el manual completo mientras se agrega.'
      },
      {
        question: '¿Puedo ocultar a Bit?',
        answer: 'Puedes cerrarlo en cualquier momento con Escape o con la X. El botón flotante permanece disponible para cuando lo necesites.'
      }
    ],
    relatedModules: [
      { label: 'Manual', route: '/manual' }
    ],
    relatedArticles: ['manual', 'manual-sharing', 'getting-started'],
    tags: ['bit', 'asistente', 'ayuda', 'soporte', 'chat', 'guía', 'contextual']
  },
  {
    id: 'manual-sharing',
    routePatterns: [],
    module: 'core',
    moduleLabel: 'General',
    moduleEmoji: '🏠',
    title: 'Compartir la documentación',
    viewType: 'config',
    level: 'basico',
    isNew: true,
    summary: 'Cualquier guía, consejo o paso del manual se copia o se comparte como enlace público listo para redes sociales.',
    description: 'Cada artículo del manual, y cada sección dentro de él, tiene botones para copiar el contenido o compartirlo. Los enlaces apuntan a la documentación pública, así que quien los recibe puede leerlos sin tener cuenta en Flowbit.',
    importance: 'Convierte tu manual interno en material de soporte y de difusión: resolver la duda de un compañero, capacitar a alguien nuevo o publicar un tip útil pasa a ser cuestión de dos clics.',
    tips: [
      'Usa «Copiar» para pegar la guía en un chat interno; conserva el formato de lista para que se lea bien.',
      'Usa «Compartir» para generar el enlace público del artículo, que se abre sin iniciar sesión.',
      'Cada sección (consejos, campos, preguntas frecuentes, cada paso de una guía) puede compartirse por separado: ideal para responder una duda concreta.',
      'La tarjeta descargable convierte una guía en una imagen lista para publicar en redes sociales.',
      'Los enlaces compartidos incluyen título y descripción, así que se ven bien al pegarlos en WhatsApp, X o LinkedIn.',
      'La documentación pública no expone ningún dato de tu empresa: explica cómo funciona la plataforma, no lo que hay dentro de tu cuenta.'
    ],
    process: [
      { step: 1, title: 'Elige', description: 'Artículo o sección concreta.' },
      { step: 2, title: 'Copia', description: 'Texto listo para pegar.' },
      { step: 3, title: 'Comparte', description: 'Enlace público o red social.' },
      { step: 4, title: 'Publica', description: 'Tarjeta de imagen para redes.' }
    ],
    faqs: [
      {
        question: '¿Quién puede ver un enlace que comparto?',
        answer: 'Cualquier persona con el enlace. La documentación pública es contenido genérico del producto y no incluye información de tu empresa ni de tus clientes.'
      },
      {
        question: '¿Puedo compartir solo un consejo y no el artículo completo?',
        answer: 'Sí. Pasa el cursor sobre cualquier sección y usa su botón de copiar o compartir: el enlace abrirá el artículo directamente en esa sección.'
      }
    ],
    relatedModules: [
      { label: 'Manual', route: '/manual' }
    ],
    relatedArticles: ['manual', 'bit-assistant'],
    tags: ['compartir', 'copiar', 'enlace', 'redes sociales', 'publicar', 'soporte', 'difusión']
  }
]
