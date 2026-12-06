# Valle Bit (`/valle-bit`)

Vista de juego del ERP: un pueblo pixel art en 2D que se recorre con un avatar.
Cada lugar del mapa es un módulo de Flowbit y los marcadores muestran las cifras
reales del mes de la empresa en uso. Para el uso desde la aplicación, ver el
artículo «Valle Bit» del manual (`/manual/valle-bit`).

Se entregó en tres fases: mundo recorrible (**TRY-77**), misiones y acciones
rápidas (**TRY-81**) y progresión con mundo vivo (**TRY-82**).

## Principios

- **Es otra vista, no otro módulo.** Lee y actúa con los mismos composables y
  RPC que el panel, así que aplican el mismo RLS y los mismos permisos. Nadie ve
  ni hace en el valle algo que no pueda en `/admin`. Lo único propio son el
  avatar, las misiones y la experiencia.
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

## Experiencia y niveles (Fase 3)

La experiencia (XP) la otorga **la base**, nunca el navegador. Triggers sobre las
tablas del ERP insertan en `valle_xp_event` (migración
`20261130120000_valle_progression.sql`):

| Evento | Tabla y condición | XP | Para quién |
|---|---|---|---|
| Tarea completada | `project_task.status → completed` | 20 baja, 30 media, 40 alta, 50 urgente; +50 % si fue en su fecha límite o antes | Responsable; si no tiene, quien la completó |
| Misión cumplida | `valle_mission.status → done` | 20 sencilla, 40 normal, 80 difícil | Quien la cumplió |
| Aprobación decidida | `approval_request_approver.status: pending → approved / rejected` | 15 | Quien decidió |
| Seguimiento cerrado | `crm_activity.status → done` | 10 | Responsable; si no tiene, quien lo cerró |

Reglas:

- **Una sola vez por elemento:** `UNIQUE (source_kind, source_id)`. Reabrir y
  volver a completar no suma.
- **Tope diario:** `valle_daily_xp_cap()` = 400 XP por persona y empresa. El
  último evento del día puede otorgarse parcial.
- **Solo el equipo:** un contacto externo no gana XP.
- **Nunca rompe el ERP:** `valle_award_xp` y cada trigger atrapan cualquier
  error y lo dejan como `WARNING`. La tarea, la aprobación o el seguimiento se
  guardan igual.
- **Sin escritura desde el cliente:** la tabla no tiene políticas ni permisos de
  escritura y `valle_award_xp` no es ejecutable por `authenticated`.
- **Lectura:** cada quien lee solo sus propios eventos. El XP de los demás solo
  sale agregado por `valle_get_ranking`.
- **Sin retroactivo:** cuenta desde que se aplica la migración.
- El XP es **por empresa**.

El nivel no se guarda: `levelFor(xp)` (`app/utils/valle/progress.ts`). Para llegar
al nivel *n* se necesitan `50 · (n − 1) · n` XP acumulados: 100, 300, 600, 1000…

`XP_RULES` en `progress.ts` es el texto que ve el usuario; si cambian los montos
en la migración, hay que cambiarlo ahí también.

### Logros

No hay tabla de desbloqueos. `evaluateAchievements` los deriva de:

- **Personales (15):** los conteos que devuelve `valle_get_progress` (tareas,
  tareas a tiempo, aprobaciones, seguimientos, misiones, misiones difíciles,
  días con actividad) y el nivel. No se pueden falsear: salen de la bitácora.
- **De empresa (4):** el estado de hoy según los datos que ya carga el valle
  (utilidad del mes positiva, nada bajo mínimo, sin cartera vencida, sin
  pendientes atrasados). Pueden apagarse si la situación cambia.

Bit felicita al subir de nivel o al ganar un logro personal. Lo ya visto se
recuerda por empresa en `localStorage` (`flowbit:valle-seen:{companyId}`); en la
primera visita no felicita.

### Ranking

`valle_get_ranking(p_company_id, p_since)` devuelve el XP por persona desde una
fecha (semana desde el lunes, mes desde el día 1, o histórico) y su XP total,
para mostrar el nivel. Se ve en la **Plaza**, con los avatares.

- **El owner puede ocultarlo** en `/admin/settings` (tarjeta «Valle Bit: ranking
  del equipo», `Valle/RankingSetting.vue`). El ajuste vive en `valle_settings` y
  solo se escribe con `valle_set_ranking_enabled`, que exige ser owner.
- **Oculto**, el RPC devuelve únicamente la fila de quien llama. Como la tabla de
  eventos solo deja leer lo propio, no hay forma de reconstruirlo desde el cliente.

## Mundo vivo (Fase 3)

Todo se deriva de los datos ya cargados, con funciones puras en `progress.ts`, y
se dibuja en cada cuadro (`Valle/GameCanvas.vue`, `render.ts`).

| Elemento | Regla |
|---|---|
| Globos de pendientes | `buildLocationAlerts`: Almacén = stock bajo; Ayuntamiento = aprobaciones en revisión; Taller = tareas vencidas; Oficina = seguimientos vencidos; Mercado = órdenes por surtir; Tablón = pendientes propios; Banco = «!» si hay cartera vencida. También en el modo lista y en el panel de Bit («Dónde te necesitan hoy») |
| Almacén | Cajas apiladas sin productos bajo mínimo, pocas con 1 a 5, tarimas vacías con más |
| Banco | Ventanas doradas y moneda con utilidad positiva; ventanas apagadas con pérdida |
| Mercado | Dos toldos y un puesto si lo cobrado sube contra el mes anterior; un toldo si es igual; una ventana cerrada si baja |
| Día y noche | `dayPhase` con la hora local: amanecer 5–7, día 7–18, atardecer 18–20, noche 20–5 (con ventanas encendidas) |
| Clima | `weatherFor`: nublado, con sombras de nubes, cuando la utilidad del mes es negativa |

## Avatar

Editor por capas en «Tu casa»: tono de piel, peinado, color de cabello, ropa y
accesorio. El sprite de 16 × 16 se genera con `avatarPixels` (4 direcciones × 3
cuadros).

- Tabla `valle_avatar` (migración `20261128120000_valle_avatar.sql`): una fila
  por usuario, **sin `company_id`**, porque el avatar es el mismo en todas sus
  empresas. RLS: cada quien escribe solo el suyo.
- Desde la Fase 3 lo leen también los compañeros de equipo de alguna empresa en
  común (`valle_shares_team_with`). Se muestran en el ranking y en el Gremio.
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
| Clic o toque en el mapa | Caminar hasta ese punto; sobre un edificio, ir y entrar; sobre un personaje, ir y hablarle |
| Joystick (pantallas táctiles) | Caminar |
| `E`, Enter o el botón inferior | Hablar con el personaje cercano o entrar al lugar cercano |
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
| `app/utils/valle/progress.ts` | Niveles, logros, ranking, globos, aspecto de edificios, hora del día, clima y candados |
| `app/utils/valle/sound.ts` | Efectos y música como datos |
| `app/utils/valle/learning.ts` | Lecciones por lugar, insignias, reto de Bit y ranking de aprendizaje |
| `app/utils/valle/npcs.ts`, `npcSprites.ts` | Personajes del mapa: catálogo, lo que dicen y su pixel art |
| `app/utils/valle/render.ts` | Dibujo en canvas (solo navegador) |
| `types/valle.types.ts` | Alias sobre los tipos generados: solo estrecha dificultad y estado de misión |
| `app/composables/useValleWorld.ts` | Carga de datos con los composables del panel |
| `app/composables/useValleAvatar.ts` | Lectura y guardado del avatar |
| `app/composables/useValleMission.ts` | Lectura de misiones y llamadas a sus RPC |
| `app/composables/useValleActions.ts` | Acciones rápidas, diálogos y avisos |
| `app/composables/useValleProgress.ts` | Progreso propio, ranking, ajuste del ranking y avatares del equipo |
| `app/composables/useValleSound.ts` | Reproducción con Web Audio y control de modo |
| `app/composables/useValleLearning.ts` | Lecciones completadas, registro y ranking de aprendizaje |
| `app/components/Valle/` | Canvas, marcadores, panel, editor, Bit, joystick, modo lista, formularios de misión y tarea, diálogo, tarjeta de progreso, ranking, equipo y ajuste del ranking |
| `app/layouts/valle.vue`, `app/pages/valle-bit/index.vue` | Layout a pantalla completa y página |
| `tests/utils/valle.test.ts`, `valleMissions.test.ts`, `valleProgress.test.ts`, `valleSound.test.ts`, `valleLearning.test.ts`, `valleNpcs.test.ts` | Pruebas del motor, el avatar, los marcadores, las misiones y la progresión |

### Tipos

Los composables usan el cliente tipado de `useSupabase()` sin casts: tablas y RPC `valle_*` salen de
`types/database.types.ts`. Si una migración cambia un RPC o una columna, corre `npm run db:types` y
TypeScript marca lo que hay que ajustar.

- `valle_mission.difficulty` y `status` son `text` con CHECK en la base. Cada fila (de la tabla o de un RPC)
  pasa por `toValleMission()` (`app/utils/valle/missions.ts`), que estrecha los valores y usa el default de la
  columna ante uno desconocido.
- Las respuestas `jsonb` se normalizan con funciones puras y probadas, nunca con `as`:
  `normalizeProgress()` para `valle_get_progress` y `normalizeGuideCompletion()` para `valle_complete_guide`.
- Los argumentos opcionales de un RPC se omiten (`undefined`) en lugar de mandar `null`: su DEFAULT en la base
  es NULL, así que el resultado es el mismo.

## Aprendizaje: lecciones e insignias por lugar (TRY-84)

Las guías del manual son las «lecciones» del valle. No se escribe contenido
aparte: todo se deriva de `app/utils/manual/articles.ts`, así que **una guía
nueva aparece sola como lección**.

### Qué guía va en qué lugar

`locationForArticle` (`app/utils/valle/learning.ts`) asigna cada guía por su
módulo, con excepciones por id:

| Lugar | Guías |
|---|---|
| Plaza | Módulo `core` (primeros pasos, dashboard, búsqueda, manual, Bit, Valle Bit) |
| Mercado | `orders` (órdenes y cotizaciones) y `partners` |
| Banco | Por id: métodos de pago, reporte de ventas, gastos, estado de resultados y cuentas por cobrar |
| Almacén | `products`, `warehouses`, `pickings` |
| Oficina comercial | `crm` |
| Taller | `projects`, `tasks` |
| Ayuntamiento | `approvals` |
| Gremio | `employees`, `hr`, `team` |
| Tesorería | `payroll` |
| Tienda | `storefront`, `pos`, `website` |
| Tablón | Por id: `agenda` |
| Tu casa | Por id: `profile`, `settings`, `companies` |

Un módulo sin lugar asignado cae en la Plaza. Al crear un módulo nuevo en el
manual, agrega su lugar en `MODULE_LOCATIONS`.

### Completar una lección

1. Se abre desde «Aprende en este lugar» en el panel del lugar, o desde la
   invitación de Bit al llegar.
2. Se lee la guía dentro del valle (`Valle/LessonDialog.vue`).
3. **Reto de Bit:** una pregunta de tres opciones generada con `buildChallenge`.
   La correcta es un consejo o una respuesta de preguntas frecuentes de la propia
   guía; las otras dos salen de guías de **otros lugares**. Es determinista por
   guía e intento, y cada reintento cambia la pregunta. Fallar no penaliza.
4. Al acertar se llama a `valle_complete_guide` y la guía queda también como
   leída en `/manual` (`useManualProgress`).

### Insignias

Por lugar, según la proporción de lecciones aprendidas (`badgeThresholds`):

| Insignia | Se gana con |
|---|---|
| 🥉 Visitante | La cuarta parte de las lecciones del lugar (mínimo 1) |
| 🥈 Conocedor | El 60 % |
| 🥇 Maestro | Todas |

Con pocas lecciones los niveles pueden coincidir. **🦉 Sabio del valle** se gana
con oro en todos los lugares. Hay además tres logros de estudio (1, 10 y 40
lecciones) junto a los demás logros.

Las insignias no se guardan: se calculan con las lecciones completadas y el
catálogo actual. Si se agregan guías a un lugar, su insignia de oro vuelve a
quedar pendiente hasta aprenderlas.

La medalla ganada aparece en el letrero del lugar en el mapa, en el modo lista y
en la vitrina de «Tu casa».

### Recompensas y base de datos

Migración `20261201120000_valle_learning.sql`:

- `valle_guide_completion`: una fila por persona, empresa y guía. Solo lectura
  (cada quien ve lo suyo); se escribe con `valle_complete_guide`, que es idempotente.
- Cada lección da **10 XP** (`valle_learning_xp_per_guide`), con un tope propio
  de **100 XP al día** (`valle_learning_daily_cap`), además del tope general. Con
  el tope alcanzado la lección cuenta igual para la insignia, sin XP.
- `valle_xp_event` admite el tipo `guide`; `valle_get_progress` suma `guides`.

**Límite conocido:** el catálogo vive en el código, así que la base no puede
comprobar que el id exista ni que el reto se respondió bien. Por eso el XP por
lección es bajo y tiene tope propio, el id se acota por formato, hay un máximo de
lecciones por persona, y el ranking cuenta solo guías que existen en el manual.

### Ranking de aprendizaje

`valle_get_learning_ranking` devuelve las lecciones de cada persona; el cliente
calcula sus insignias (`buildLearningRanking`). Se ordena por lecciones y
desempata por insignias de oro. Está en la Plaza, debajo del ranking de
experiencia, y respeta el mismo ajuste del owner: oculto, cada quien ve solo lo suyo.

## Personajes del mapa (TRY-85)

Siete habitantes con los que el avatar puede hablar. Catálogo y textos en
`app/utils/valle/npcs.ts`; sprites en `app/utils/valle/npcSprites.ts`.

| Personaje | Qué hace | De dónde saca lo que dice |
|---|---|---|
| 🧚 Hada madrina | Recuerda lo urgente de hoy | Pendientes propios (`data.agenda`) filtrados con `isUrgent`, más avisos de la empresa |
| 🧙 Mago Merlón | Sugiere cómo optimizar procesos | `processSuggestions`: reglas sobre stock bajo, cartera vencida, aprobaciones, leads estancados, borradores, por surtir, movimientos abiertos, gastos y utilidad |
| 🛡️ Sir Foco | Consejos de productividad | Empieza por el pendiente más atrasado y rota una lista curada |
| 🦸 Capitán Pausa | Rutina de activación física de 5 minutos | `ACTIVATION_ROUTINES`: tres rutinas de cinco pasos de un minuto; cambia cada día |
| 🧑‍💼 Don Trueque | Tips de ventas y estado de los leads | Embudo de `get_dashboard_snapshot` más una lista curada |
| 🦉 Sofía la Sabia | Recomienda qué aprender | El lugar donde falta menos para la siguiente insignia (TRY-84) |
| 👻 Espíritu del valle | Charla al azar | Lista de frases; no se repite hasta agotarlas |

Reglas:

- **Sin IA generativa.** Son reglas y listas curadas: nada se envía a terceros y
  ninguna cifra es inventada. Si un dato no se pudo leer, el personaje lo dice.
- **Urgente** (`isUrgent`): aprobación por decidir, cualquier pendiente atrasado
  o tarea de prioridad alta o urgente. El Hada lleva ese número sobre la cabeza.
- **«Otra» respuesta** avanza un turno y recorre la lista sin repetir hasta dar
  la vuelta.
- **El Héroe no da experiencia:** la base no puede saber si la rutina se hizo. La
  rutina (`Valle/ActivationRoutine.vue`) se puede pausar, saltar y repetir, y
  lleva la cuenta por reloj para no atrasarse si la pestaña se duerme.

En el mapa:

- Cada personaje **ocupa su casilla** (tile `npc`, no caminable). Van sobre
  pasto, junto a una calle y a tres casillas o más de cualquier entrada; las
  pruebas verifican que no tapen calles ni edificios, que se pueda llegar a todos
  y que junto a un personaje nunca haya duda entre «Hablar» y «Entrar».
- Se les habla al acercarse (botón o tecla `E`) o tocándolos: el avatar camina
  hasta la casilla libre más cercana (`approachTile`).
- En el modo lista aparecen como tarjetas bajo «Habitantes del valle».

Para agregar un personaje: su entrada en `VALLE_NPCS`, su función en
`buildNpcTalk` y su sprite en `npcSprites.ts`.

## Lugares con candado (TRY-83)

`buildLocationLocks` (`progress.ts`) marca un lugar cuando la persona no puede
leer sus datos. No hace consultas: se deduce de lo que el valle ya intentó leer.

| Lugar | Se marca cuando |
|---|---|
| Tesorería | La persona no es owner ni admin (los periodos de nómina solo los ven ellos) |
| Banco, Mercado, Tienda | Falló `get_sales_kpis` |
| Oficina comercial, Taller, Ayuntamiento | Falló `get_dashboard_snapshot` |
| Almacén | Falló `get_dashboard_snapshot` y tampoco se pudo leer el stock bajo |

Mientras dura la primera carga no se marca nada por lectura fallida: un dato
vacío todavía no significa «sin acceso».

Un lugar con candado **sigue abriéndose**: su panel explica el motivo y conserva
sus accesos (por ejemplo, «Mis recibos»). En el mapa lleva un candado sobre la
puerta y en su letrero, sin globo de pendientes ni aspecto por datos; en el modo
lista, la etiqueta «Sin acceso».

## Sonido (TRY-83)

Apagado por defecto. El botón de la barra superior recorre tres modos: apagado,
solo efectos, y efectos con música. La elección se guarda en `localStorage`
(`flowbit:valle-sound`).

- **Sin archivos de audio.** `app/utils/valle/sound.ts` describe efectos y música
  como notas; `useValleSound` los toca con osciladores de Web Audio.
- **Efectos:** al entrar a un lugar, al completar una acción (o al fallar) y al
  subir de nivel o ganar un logro. Cada aviso (`ValleToast`) puede elegir su
  sonido o ir en silencio.
- **Música:** una melodía original en bucle de 32 pasos, a volumen bajo.
- **Gesto del usuario:** el contexto de audio se crea con el clic del botón. Si
  la elección guardada es con sonido, se retoma con el primer clic o tecla.
- Se silencia al ocultar la pestaña y se libera al salir del valle.

## Demo en la landing (TRY-86)

La landing (`app/pages/index.vue`) tiene la sección `#valle-bit` con una demo
interactiva: `app/components/Landing/ValleDemo.vue`. Usa el mapa, los sprites y
las rutas reales de `app/utils/valle/`, con un avatar que camina.

- **Componente aparte del juego, a propósito.** `Valle/GameCanvas.vue` escucha el
  teclado de toda la ventana y bloquea el gesto táctil; en una página pública eso
  rompería el scroll. La demo solo toma las flechas y WASD con el foco en el mapa
  y deja pasar el desplazamiento vertical (`touch-action: pan-y`).
- **Datos de ejemplo.** No hay sesión ni consultas: los marcadores y globos son
  ilustrativos y llevan la etiqueta «Datos de ejemplo».
- **Recorrido automático** al cargar; se detiene con el primer clic, tecla o botón.
- La animación corre solo con la demo en pantalla y la pestaña visible. Con
  `prefers-reduced-motion` no arranca sola: se mueve cuando el visitante lo pide.
- Carga solo en cliente (`<ClientOnly>`): el resto de la landing se sigue
  renderizando en servidor con su SEO.
- Todo lo que hace el mapa se puede hacer con los botones de abajo.

Si cambian el mapa, los lugares o los personajes, la demo cambia sola.

## Página de funcionalidad (TRY-83)

Entrada `valle-bit` en `app/utils/features.ts`: genera `/funcionalidades/valle-bit`
y aparece en el hub, la landing, el footer y el sitemap.
