# Valle Bit (`/valle-bit`)

Vista de juego del ERP: un pueblo pixel art en 2D que se recorre con un avatar.
Cada lugar del mapa es un módulo de Flowbit y los marcadores muestran las cifras
reales del mes de la empresa en uso. Para el uso desde la aplicación, ver el
artículo «Valle Bit» del manual (`/manual/valle-bit`).

Se entrega en tres fases. Este documento describe la **Fase 1 (TRY-77)** y la
**Fase 2 (TRY-81)**, y deja anotado lo acordado para la tercera.

## Principios

- **Es otra vista, no otro módulo.** Lee y actúa con los mismos composables y
  RPC que el panel, así que aplican el mismo RLS y los mismos permisos. Nadie ve
  ni hace en el valle algo que no pueda en `/admin`. Lo único propio son el
  avatar y las misiones.
- **No calcula cifras por su cuenta.** Los marcadores salen de `get_sales_kpis`,
  `get_dashboard_snapshot`, los gastos pagados y el stock bajo.
- **Sin dependencias ni assets.** Motor propio sobre Canvas 2D; todo el arte se
  dibuja con rectángulos en `app/utils/valle/render.ts`.
- **Empresa en uso.** Opera sobre `selectedCompanyId`; al cambiar de empresa se recarga.

## Mapa

Cuadrícula de 44 × 34 tiles de 16 px. Doce lugares en 4 columnas × 3 filas,
unidos por calles. El catálogo es `app/utils/valle/locations.ts`: fuente única
del mapa, del modo lista, de los paneles y de lo que dice Bit.

| Lugar | Módulo | Ruta del panel |
|---|---|---|
| Banco | Finanzas y gastos | `/admin/reports/profit-loss` |
| Ayuntamiento | Aprobaciones | `/admin/approval-requests` |
| Tesorería | Nómina | `/admin/payroll` |
| Gremio | Recursos Humanos (departamentos y su gente) | `/admin/employees` |
| Mercado | Ventas | `/admin/orders` |
| Plaza | Dashboard («Requiere atención») | `/admin` |
| Tablón de misiones | Agenda | `/admin/agenda` |
| Tienda | Tienda en línea y POS | `/admin/storefront` |
| Almacén | Inventario y compras | `/admin/inventory` |
| Taller | Proyectos | `/admin/projects` |
| Oficina comercial | CRM | `/admin/crm/kanban` |
| Tu casa | Perfil y editor de avatar | `/admin/profile` |

Para agregar un lugar: una entrada en `SEEDS` con su hueco (`col`, `row`). Las
pruebas verifican que no se encime con otro y que su entrada sea alcanzable.

## Marcadores

Mes en curso contra el mismo tramo del mes anterior (`presetRange('this_month')`
y `previousRange`, los mismos del dashboard). Armado puro en `buildScoreboard`
(`app/utils/valle/summary.ts`).

| Marcador | Cálculo |
|---|---|
| Cobrado | `totals.net_collected` |
| Gastos | `totals.purchases_paid` + gastos de operación en estado `paid` |
| Utilidad | Cobrado − Gastos (base de caja, igual que el estado de resultados) |
| Previsto | `receivables.total` + embudo de CRM ponderado en la moneda de la empresa |
| Por cobrar | `receivables.total` |
| Stock bajo | Sugerencias de `useRestock` |
| Pendientes | Tareas vencidas + aprobaciones en revisión + seguimientos de CRM vencidos |

«Gastos» no coincide con la tarjeta «Egresos» del dashboard: esa solo cuenta
compras pagadas. Aquí se suman los gastos de operación para que Utilidad
coincida con `/admin/reports/profit-loss`.

Un marcador sin dato (consulta fallida o sin acceso) muestra «—».

## Lugares

Cada lugar abre un panel (`Valle/LocationPanel.vue`) con cifras, registros
recientes, pendientes propios y accesos al panel. Su contenido lo arma
`buildLocationSummary`. Gremio y Tesorería piden sus datos al acercarse
(`useValleWorld().loadLocation`); los pendientes propios se piden al entrar al
valle; el resto usa lo que ya cargaron los marcadores.

## Misiones (Fase 2)

Una misión es un encargo sin proyecto: título, descripción, responsable, fecha
límite y dificultad. Vive en `valle_mission` (migración
`20261129120000_valle_missions.sql`).

| Quién | Puede |
|---|---|
| Equipo de la empresa | Ver todas las misiones de la empresa |
| Owner y admin | Crear, editar, asignar, cancelar y reabrir |
| Responsable | Cumplir la suya |
| Cualquiera del equipo | Cumplir una misión sin responsable («abierta al equipo») |

- **La tabla solo se lee.** No hay políticas de escritura ni permisos de
  `INSERT`/`UPDATE`/`DELETE`. Todo cambio pasa por `valle_create_mission`,
  `valle_update_mission` o `valle_set_mission_status`, que validan rol,
  responsable (debe ser del equipo activo de la empresa) y transición.
- **Transiciones:** `open → done`, `open → cancelled` y reabrir
  (`done | cancelled → open`). Solo se edita una misión abierta.
- **Espejo en el cliente:** `app/utils/valle/missions.ts` decide qué botones se
  muestran (`missionActions`). La regla real es la de la base.
- **Sin migración aplicada** el Tablón sigue funcionando con tareas,
  aprobaciones y seguimientos, y avisa que las misiones no están disponibles.

### Dónde aparecen

- **Tablón:** «Tus misiones» (lo asignado a ti, junto con tus tareas,
  aprobaciones y seguimientos) y «Misiones del equipo» (las de otras personas y
  las abiertas a todos).
- **`/admin/agenda`:** las asignadas a ti, como tipo «Misión».
- **Campana del panel:** sección «Misiones de Valle Bit», sumada al contador.

En ambos casos el enlace lleva a `/valle-bit?lugar=tablon`. El parámetro
`lugar` abre directamente cualquier ubicación del catálogo.

## Acciones rápidas (Fase 2)

Sobre los pendientes **propios**, en el Tablón y en el lugar de su módulo:

| Pendiente | Lugar | Acción | Llama a |
|---|---|---|---|
| Tarea de proyecto donde soy responsable | Tablón, Taller | Completar | `set_project_task_status` |
| Aprobación por decidir | Tablón, Ayuntamiento | Aprobar, Rechazar | `approval_decide` |
| Seguimiento de CRM a mi cargo | Tablón, Oficina comercial | Hecho | `useCrmActivity().markAsDone` |
| Misión | Tablón | Cumplir, Editar, Cancelar | `valle_set_mission_status`, `valle_update_mission` |

- Aprobar, rechazar y cancelar una misión piden confirmación. Rechazar exige
  motivo; los avisos informativos de aprobaciones no ofrecen botones.
- Desde el Taller, «Nueva tarea» crea una tarea de proyecto normal
  (`useProjectTask().createTask`); requiere un proyecto activo.
- Tras cada acción se vuelven a leer los pendientes y la foto del tablero, de
  donde salen los contadores.
- La lógica está en `app/composables/useValleActions.ts`; no tiene reglas
  propias.

Los seguimientos de CRM del valle son solo los de la persona, igual que en la
campana del panel.

## Avatar

Editor por capas en «Tu casa»: tono de piel, peinado, color de cabello, ropa y
accesorio. El sprite de 16 × 16 se genera con `avatarPixels` (4 direcciones × 3
cuadros).

- Tabla `valle_avatar` (migración `20261128120000_valle_avatar.sql`): una fila
  por usuario, **sin `company_id`**, porque el avatar es el mismo en todas sus
  empresas. RLS: cada quien lee y escribe solo el suyo.
- `normalizeAvatar` acepta únicamente valores del catálogo: lo guardado llega
  al canvas como color.
- Se guarda también en `localStorage` (`flowbit:valle-avatar`). Si la migración
  no está aplicada, el avatar vive solo en ese navegador y el editor lo avisa.

## Bit

`Valle/BitCompanion.vue`. Sigue al avatar por el mapa.

- **Al llegar a un lugar** muestra un globo con qué es (`welcome` del catálogo)
  y qué pasa hoy ahí (`liveLine` del resumen). Una vez por lugar y por visita.
- **Su panel** (botón o tecla `B`) abre la ayuda del módulo: resumen, consejos y
  preguntas frecuentes del artículo del manual que corresponde a la ruta del
  lugar (`useManual().getContextForRoute`). No se duplica contenido.
- **En el camino** dice lo más urgente del día y ofrece llevarte a cualquier lugar.
- **Recorrido inicial** de cinco pasos en la primera visita; se puede repetir.
- **Modo discreto** apaga los globos. Preferencias en `localStorage`
  (`flowbit:valle-bit`).

No es IA generativa: todo sale del manual y de los datos del ERP.

## Controles y accesibilidad

| Entrada | Acción |
|---|---|
| Flechas / WASD | Caminar |
| Clic o toque en el mapa | Caminar hasta ese punto; sobre un edificio, ir y entrar |
| Joystick (pantallas táctiles) | Caminar |
| `E`, Enter o «Entrar a…» | Entrar al lugar cercano |
| `B` | Ayuda de Bit |
| `Esc` | Cerrar panel |

El **modo lista** muestra los mismos lugares como tarjetas, sin canvas. Es el
predeterminado con `prefers-reduced-motion` y la elección se recuerda
(`flowbit:valle-view`).

El bucle del juego se detiene con la pestaña oculta. El mapa se dibuja una vez
en un canvas fuera de pantalla y cada cuadro copia la parte visible, con escala
entera para que el pixel art se vea nítido.

## Archivos

| Archivo | Rol |
|---|---|
| `app/utils/valle/locations.ts` | Catálogo de lugares y cuadrícula |
| `app/utils/valle/map.ts` | Mapa, colisiones, rutas (BFS), cámara y escala |
| `app/utils/valle/avatar.ts` | Opciones del avatar y sprites |
| `app/utils/valle/summary.ts` | Marcadores, resumen por lugar y acciones por tipo de pendiente |
| `app/utils/valle/missions.ts` | Reglas de presentación y validación de misiones y de la tarea rápida |
| `app/utils/valle/render.ts` | Dibujo en canvas (solo navegador) |
| `app/composables/useValleWorld.ts` | Carga de datos con los composables del panel |
| `app/composables/useValleAvatar.ts` | Lectura y guardado del avatar |
| `app/composables/useValleMission.ts` | Lectura de misiones y llamadas a sus RPC |
| `app/composables/useValleActions.ts` | Acciones rápidas, diálogos y avisos |
| `app/components/Valle/` | Canvas, marcadores, panel, editor, Bit, joystick, modo lista, formularios de misión y tarea, y diálogo |
| `app/layouts/valle.vue`, `app/pages/valle-bit/index.vue` | Layout a pantalla completa y página |
| `tests/utils/valle.test.ts`, `tests/utils/valleMissions.test.ts` | Pruebas del motor, el avatar, los marcadores y las misiones |

## Fase siguiente (acordada, sin implementar)

**Fase 3 — Progresión y mundo vivo.** XP otorgado solo por triggers de la base
(`valle_mission.completed_by` y `completed_at` ya registran quién cumplió y cuándo),
niveles, logros y ranking por empresa (ocultable por el owner). Alertas sobre
los edificios, aspecto del edificio según sus datos, día y noche, clima según la
utilidad, y avatares del equipo en el Gremio (requiere una política de lectura
adicional en `valle_avatar`).

Pendiente también: página de marketing en `app/utils/features.ts`.
