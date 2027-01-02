# Flowbit — CLAUDE.md

Flowbit es un SaaS multi-tenant de gestión empresarial (ERP ligero) de código abierto.
Desarrollado por **Caribbean Digital Group**.

---

## Stack tecnológico

| Capa | Tecnología | Versión |
|---|---|---|
| Framework | Nuxt 4 (`compatibilityVersion: 4`) | ^4.3.0 |
| UI | Vue 3.5+, Composition API | ^3.5.27 |
| Lenguaje | TypeScript estricto | — |
| Estilos | Tailwind CSS v4 (plugin Vite, sin `@apply`) | ^4.1.18 |
| Base de datos | Supabase Cloud — PostgreSQL + Auth + RLS | ^2.91.1 |
| Estado global | Pinia | ^3.0.4 |
| Router | Vue Router | ^4.6.4 |
| QR codes | qrcode | ^1.5.4 |
| Tipos DB | `types/database.types.ts` — generados, nunca editar manualmente | — |

> **Supabase corre en la nube** (`--linked`). No existe instancia local activa. Todos los comandos `db:*` apuntan al proyecto vinculado en Supabase Cloud.

---

## Estructura de directorios

```
flowbit/
├── app/
│   ├── app.vue                        # Root component
│   ├── error.vue                      # Error boundary global
│   ├── assets/css/main.css            # Tailwind entry point
│   ├── components/
│   │   ├── Manual/                    # ArticleView, Wizard, Nav, ShareMenu, CopyButton,
│   │   │                              # GuestCta, FloatingAssistant (Bit)
│   │   ├── Form/                      # Input.vue, Select.vue, TextArea.vue, Login.vue
│   │   ├── {Module}/Form.vue          # Formulario de cada módulo
│   │   ├── Chart/MonthlyBars.vue      # Gráfico de barras mensual
│   │   ├── Landing/Assistant.vue      # Asistente de la landing pública
│   │   ├── Manual/FloatingAssistant.vue # Asistente flotante en el panel
│   │   ├── Team/InviteModal.vue       # Modal de invitación de equipo
│   │   ├── Datatable.vue              # Tabla reutilizable para listados
│   │   ├── CardSheet.vue              # Shell de detalle/edición
│   │   ├── BtnApp.vue                 # Botón principal
│   │   ├── BtnDelete.vue              # Botón destructivo
│   │   ├── BadgeApp.vue               # Badge de estado
│   │   ├── Avatar.vue                 # Avatar con dropdown (perfil/logout)
│   │   └── StatGrid.vue               # Grilla de estadísticas
│   ├── composables/                   # use{Entity}.ts — acceso a Supabase
│   ├── layouts/
│   │   ├── admin.vue                  # Layout del panel (sidebar + header + notificaciones)
│   │   ├── manual.vue                 # Layout del manual público (se adapta a invitado / con sesión)
│   │   ├── marketing.vue              # Landing y /funcionalidades (header + footer con enlaces a módulos)
│   │   ├── default.vue
│   │   └── public.vue
│   ├── middleware/                    # admin-guard.global.ts: exige sesión en /admin y /valle-bit (conserva ?redirect=)
│   ├── pages/
│   │   ├── sites/[company_slug]/      # Sitio web público por empresa (CMS + blog)
│   │   ├── index.vue                  # Landing / login
│   │   ├── reset-password.vue
│   │   ├── manual/                    # Manual público: index.vue + [id].vue
│   │   ├── public/projects/[id].vue   # Vista pública de proyecto compartido
│   │   └── admin/                     # Panel administrativo
│   ├── plugins/                       # Plugins de Nuxt (a implementar)
│   ├── stores/auth.ts                 # Pinia store — sesión, partner, company
│   └── utils/                         # Funciones utilitarias puras
├── supabase/
│   ├── config.toml
│   └── migrations/                    # SQL cronológico — nunca editar el pasado
├── types/
│   └── database.types.ts              # Auto-generado por Supabase CLI (`npm run db:types`)
├── nuxt.config.ts
├── package.json
└── tsconfig.json
```

---

## Módulos activos

### General

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Dashboard (con «Primeros pasos» para empresas nuevas, `app/utils/onboarding.ts`; foto agregada en un RPC, `docs/dashboard.md`) | `/admin` | `useDashboard`, `useSalesReport`, `useOnboarding` |
| Agenda | `/admin/agenda` | — |
| Valle Bit (vista de juego: mapa recorrible, marcadores, avatar, Bit, misiones, acciones rápidas, experiencia, logros y ranking) | `/valle-bit` (`?lugar=tablon` abre un lugar) | `useValleWorld`, `useValleAvatar`, `useValleMission`, `useValleActions`, `useValleProgress`, `useValleLearning`, `useValleSound` |
| Contactos (Partners; importación CSV con aviso de repetidos, solo owner/admin) | `/admin/partners` | `usePartner` |
| Perfil (con cambio de contraseña y verificación en dos pasos, `docs/security-mfa.md`) | `/admin/profile` | `useMfa`, `useSupabaseAuth` |
| Configuración | `/admin/settings` | — |
| Invitaciones | `/admin/invitations` | `useMembership` |
| Contactos duplicados (detectar y fusionar; solo owner/admin) | `/admin/partners/duplicates` + «Fusionar en otro contacto» en la ficha | `usePartnerMerge` |

> Valle Bit es otra vista del mismo ERP, no un módulo con datos propios: reutiliza los composables del panel
> (mismo RLS) y no calcula cifras por su cuenta. Motor propio en Canvas 2D y pixel art por código en
> `app/utils/valle/` (puro, probado en `tests/utils/valle.test.ts`); el catálogo de lugares es
> `app/utils/valle/locations.ts`. `valle_avatar` va por usuario, sin `company_id`. Las misiones (`valle_mission`)
> solo se leen: alta, edición y estado van por los RPC `valle_*_mission`; aparecen también en la agenda y la campana.
> Las acciones rápidas llaman a los RPC del panel, sin reglas propias. La experiencia la otorgan triggers en
> `project_task`, `crm_activity`, `approval_request_approver` y `valle_mission` (`valle_xp_event`, una vez por
> elemento, tope diario); nunca se escribe desde el cliente y un fallo ahí no debe romper la operación del ERP.
> Niveles y logros se derivan, no se guardan. El owner oculta el ranking en `/admin/settings`. Las guías del manual son las
> lecciones del valle: `app/utils/valle/learning.ts` las asigna a un lugar por su módulo (al crear un módulo en el
> manual, agrega su lugar en `MODULE_LOCATIONS`) y de ahí salen insignias por lugar y el ranking de aprendizaje. Los personajes del mapa
> (`app/utils/valle/npcs.ts`) hablan con reglas sobre esos mismos datos y listas curadas, sin IA generativa. El sonido es
> opcional, apagado por defecto y generado por código (`useValleSound`, sin archivos de audio). Usa los tipos
> generados sin casts; `types/valle.types.ts` solo estrecha dificultad y estado de misión. Reglas y decisiones: `docs/valle-bit.md`.

> Fusión de contactos: el RPC `merge_partner` pasa todo lo de la empresa a un contacto y retira el otro, sin borrar (`partner_merge` guarda la ficha original).
> Detección pura en `app/utils/partnerDuplicates.ts`; la misma avisa al crear, importar por CSV, en el alta rápida del POS y en los leads (`PartnerDuplicateNotice`), sin bloquear. Al crear una tabla con llave foránea hacia `partner`, clasifícala en
> `scripts/ci/check-partner-merge.sql` (`moved` o `kept`); si no, la CI falla. Ver `docs/partner-merge.md`.

### CRM

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Tablero Kanban | `/admin/crm/kanban` | `useCrmLead`, `useCrmStage`, `useCrmLostReason` |
| Leads | `/admin/crm/leads` | `useCrmLead`, `useCrmActivity` |
| Pipeline (Stages) | `/admin/crm/stages` | `useCrmStage` |
| Motivos de pérdida | `/admin/crm/lost-reasons` | `useCrmLostReason` |

> Documentación del módulo (modelo, triggers, tablero Kanban): `docs/crm.md`.

### Ventas / Compras

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Órdenes | `/admin/orders` (`?delivery=pending` = por surtir) | `useOrder`, `useOrderLine`, `useOrderPayment`, `useOrderRefund` |
| Órdenes archivadas (ocultas de listados y reportes, se restauran) | `/admin/orders/archived` | `useOrder` |
| Líneas de orden | `/admin/order-lines` | `useOrderLine` |
| Métodos de pago | `/admin/payment-methods` | `usePaymentMethod` |
| Listas de precios por cliente y por volumen (escalones, vigencia, lista predeterminada; se aplican en órdenes de venta) | `/admin/pricelists` + tarjeta en `/admin/partners/[id]` | `usePricelist` |
| Servicios (contratos con cobro recurrente: tarifa base, cargos por periodo como órdenes de venta, renovación; alta desde un lead ganado; resumen en dashboard y campana) | `/admin/services`, `/admin/service-types` + tarjetas en contacto, lead y orden | `useServiceContract`, `useServiceType`, `useServiceRateOptions` |
| Reporte de ventas | `/admin/reports/sales` | `useSalesReport` |
| Metas de venta mensuales (empresa y por vendedor, con avance en el dashboard; solo owner/admin edita) | `/admin/sales-targets` | `useSalesTarget` |
| Cotizaciones en línea (enlace público, envío por correo al cliente, aceptar/rechazar) | `/q/[token]` (público) + panel en `/admin/orders/[id]` | `useOrderQuote` |
| Gastos | `/admin/expenses` | `useExpense`, `useExpenseLookups` |
| Categorías de gasto | `/admin/expense-categories` | `useExpenseCategory` |
| Presupuestos de gasto (categoría × mes, avance y aviso al 80 %/100 % en la campana) | `/admin/expense-budgets` | `useExpenseBudget` |
| Estado de resultados | `/admin/reports/profit-loss` | `useSalesReport`, `useExpense`, `useExpenseCategory` |
| Flujo de efectivo proyectado (cobros y pagos esperados por semana, saldo estimado; solo owner/admin, sin tablas propias) | `/admin/reports/cash-flow` | `useCashFlow` |
| Cuentas por cobrar / por pagar (antigüedad, estado de cuenta, badge «Vencido» en contacto, listado de contactos, POS y venta; aviso de límite de crédito y bloqueo opcional por empresa al confirmar, en `/admin/settings`) | `/admin/reports/receivables` (`?kind=purchase` = proveedores), `/admin/reports/receivables/[partnerId]` | `useReceivables`, `useSalesSettings` |

> Flujo comercial (entrega derivada de pickings, libro de pagos `order_payment`,
> devoluciones, reservas por almacén, ingreso en base de caja): `docs/sales-flow-analysis.md`.
> Entrega y pago de una orden **no se escriben a mano**: los deriva la base de datos.
> Usa los tipos generados sin casts; `types/sales.types.ts` solo estrecha canal, estados y el JSON de los RPC
> (las vistas se normalizan con los `to…View` de `app/utils/salesRows.ts`).
>
> Servicios: cada cargo es una orden de venta en borrador que genera la base (`generate_service_charges`, `pg_cron` cada hora, idempotente por `service_contract_charge`); nunca se crean desde el cliente.
> `service_contract.status` y `next_charge_date` solo cambian por RPC (owner/admin: activar, cambiar tarifa, pausar, reanudar, renovar, cancelar); un miembro crea y edita sus borradores.
> La tarifa es un producto con `is_rate` y su precio se copia al contrato. Periodos puros en `app/utils/serviceContract.ts`, con espejo en SQL; resumen único en el RPC `service_contract_summary`.
> Usa los tipos generados; `types/service.types.ts` solo estrecha estado y periodicidad (`docs/services.md`).
>
> Listas de precios: `product_pricelist` + `product_pricelist_item` (escalones) y `partner_pricelist` (lista del contacto por empresa); escritura solo owner/admin.
> Resolución pura en `app/utils/pricelist.ts`: lista del cliente → predeterminada → precio del producto. POS y tienda aún no la aplican (`docs/pricelists.md`).
>
> Cotizaciones compartibles: token + estado `quote_*` solo por RPC, bitácora `order_quote_event`; aceptar confirma la orden (`docs/sales-flow-analysis.md` §9).
> El correo al cliente se encola con `order_quote_send_email` y usa `app/utils/quoteEmail.ts`; el historial lo registra solo cuando sale (`docs/notifications.md`).
>
> Metas de venta: vendido = cobrado neto con IVA (`v_revenue_ledger`), atribuido al vendedor de la orden (`salesperson_partner_id`: al crear, quien la crea; solo owner/admin lo reasignan, lo valida un trigger); la tienda en línea solo suma a la empresa.
> `sales_target.partner_id` nulo = meta de la empresa. Avance y ritmo puros en `app/utils/salesTargets.ts` (`docs/sales-targets.md`).
>
> Límite de crédito: con `sales_settings.block_over_credit_limit` (apagado por defecto, solo owner/admin) `post_order` rechaza ventas que exceden `partner.credit_limit`;
> owner/admin autorizan con `p_override_credit_limit`. No aplica a compras, POS, tienda ni cotización aceptada (`docs/sales-flow-analysis.md` §13).
>
> Archivar órdenes: `order.active` solo cambia por los RPC `archive_order` / `unarchive_order` (owner/admin, solo órdenes cerradas).
> Una archivada es de solo lectura y la excluyen `v_revenue_ledger`, KPIs, tablero y cartera; los listados filtran `active` (`docs/sales-flow-analysis.md` §12).
>
> Gastos de operación y estado de resultados (base de caja: cobrado − compras pagadas − gastos
> en estado `paid`, por mes; armado puro en `buildProfitLoss` de `app/utils/expenses.ts`):
> `docs/expenses.md`. Tipos: alias sobre los generados en `types/expense.types.ts` (`status` se valida con `toExpenseRow`).

### Tienda en línea (Storefront)

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Ajustes de tienda | `/admin/storefront` | `useStorefrontSettings`, `useCompany` |
| Cupones | `/admin/storefront/coupons` | `useStorefrontCoupon` |
| Métodos de envío | `/admin/storefront/shipping-methods` | `useStorefrontShippingMethod` |
| Analítica | `/admin/storefront/analytics` | `useStorefrontAnalyticsReport` |
| Tienda pública | `/stores/[company_slug]/**` | `useStorefront` (RPCs anon) + store Pinia `storefront` |

> Documentación completa del módulo en `docs/storefront.md`.
> Analítica first-party (tracker propio + ingesta `/api/storefront/analytics` + rollups): `docs/storefront-analytics.md`.
> Pagos con tarjeta por empresa (Stripe Checkout hosted + webhook + endpoints `/api/storefront/stripe/*`): `docs/storefront-stripe.md`.
> Bitácora «Pagos en línea» (`storefront_payment_event`, solo owner/admin, 90 días): la escriben `webhook` y `status` con el RPC de servicio
> `record_storefront_payment_event` vía `logStorefrontPaymentEvent`, que nunca rompe el cobro; sin payload ni datos de tarjeta (`docs/storefront-stripe.md`).
> Los eventos del storefront se emiten únicamente vía la fachada `useStorefrontTracker`.

### Punto de Venta (POS)

| Módulo | Ruta | Composable(s) |
|---|---|---|
| Terminal POS (apertura, venta, cobro, devoluciones, corte) | `/pos`, `/pos/terminal`, `/pos/close` | `usePosSession`, `usePosSale` |
| Cajas | `/admin/pos/registers` | `usePosRegister` |
| Sesiones de caja (cortes y arqueos) | `/admin/pos/sessions` | `usePosSession` |

> Cada ticket es una orden de venta (`SO-…`) confirmada, entregada y pagada, creada por el RPC
> `register_pos_sale`: el POS reutiliza órdenes, pickings y el libro de pagos, no duplica lógica.
> Una caja admite una sola sesión abierta. Guía de uso para cajeros: `docs/pos.md`.

### Sitio web (CMS + blog)

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Ajustes del sitio | `/admin/website` | `useWebsiteSettings`, `useCompany` |
| Páginas (constructor de secciones) | `/admin/website/pages` | `useWebsitePage`, `useWebsiteContent` |
| Menús | `/admin/website/menus` | `useWebsiteMenu` |
| Blog: posts, categorías, etiquetas, autores, comentarios | `/admin/website/blog/**` | `useWebsitePost`, `useWebsiteCategory`, `useWebsiteTag`, `useWebsiteAuthor`, `useWebsiteComment` |
| Medios y galerías | `/admin/website/media`, `/admin/website/galleries` | `useWebsiteMedia`, `useWebsiteGallery` |
| Mensajes y redirecciones | `/admin/website/submissions`, `/admin/website/redirects` | `useWebsiteSubmission`, `useWebsiteRedirect` |
| Sitio público | `/sites/[company_slug]/**` | `useWebsite` (RPCs anon) + store Pinia `website` + `useWebsiteTheme`/`useWebsiteNav` |

> Documentación completa en `docs/website.md`. El catálogo de secciones vive en
> `app/utils/website/sections.ts`; el HTML de posts y secciones se sanea siempre en
> servidor (`/api/website/render`). Primer módulo que usa Supabase Storage (bucket `website-media`).
> Usa los tipos generados sin casts; `types/website.types.ts` solo estrecha estados, layouts y `social_links`
> (las filas se normalizan con los `to…Row` de `app/utils/websiteRows.ts`).

### Inventario

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Tablero de inventario | `/admin/inventory` | `useInventory` |
| Por reabastecer (OC sugeridas) | `/admin/inventory/restock` | `useRestock` |
| Conteo físico (sesiones de conteo y ajuste en un paso) | `/admin/inventory/counts`, `/admin/inventory/counts/[id]` | `useStockCount` |
| Productos (con varios proveedores por producto: costo, SKU, entrega, mínimo y preferido; etiquetas imprimibles: código de barras EAN-13 / Code 128, nombre y precio) | `/admin/products` | `useProduct`, `useProductSupplier` |
| Almacenes | `/admin/warehouses` | `useWarehouse` |
| Movimientos (Pickings; una entrada confirmada imprime las etiquetas de lo recibido) | `/admin/pickings` | `usePicking`, `usePickingLine` |
| Líneas de picking | `/admin/picking-lines` | `usePickingLine` |

> Conteo físico: la existencia esperada se congela al iniciar y el ajuste es `contado − esperado` sobre la existencia de hoy
> (RPC `start_stock_count` / `set_stock_count_line` / `apply_stock_count`; cálculo puro en `app/utils/stockCount.ts`).
> Usa los tipos generados; `types/stockCount.types.ts` solo estrecha el estado (las filas se normalizan con `toStockCountRow`, `app/utils/stockCountRows.ts`). Documentación en `docs/inventory.md` («Conteo físico»).

### Proyectos

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Proyectos (`create?from=<id>` = partir de otro proyecto: copia tareas y recorre fechas, cálculo puro en `app/utils/projectTemplate.ts`) | `/admin/projects` | `useProject`, `useProjectTask`, `useProjectType` |
| Tareas | `/admin/tasks` | `useProjectTask` |
| Registro de horas («Mis horas»: semana lun–dom por persona; sección «Horas registradas» en la tarea) | `/admin/timesheets` | `useProjectTimesheet` |

> Registro de horas (`project_timesheet`): `company_id` y `project_id` los toma un trigger de la tarea; cada quien ve y edita lo suyo, owner/admin todo; sin DELETE (se archiva).
> Con registros, `project_task.actual_hours` es su suma y no se escribe a mano; sin registros conserva el valor capturado.
> Cálculo puro en `app/utils/timesheet.ts`. Documentación en `docs/timesheets.md`.

### Aprobaciones

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Solicitudes (bandejas, detalle, evidencia imprimible) | `/admin/approval-requests` | `useApprovalRequest`, `useApprovalPeople` |
| Tablero | `/admin/approval-dashboard` | `useApprovalSettings` |
| Flujos multinivel y simulador | `/admin/approval-flows` | `useApprovalFlow` |
| Categorías (formulario dinámico, reglas) | `/admin/approval-categories` | `useApprovalCategory` |
| Aprobadores (límites de monto) | `/admin/approval-managers` | `useApprovalManager` |
| Configuración, delegaciones y plazos | `/admin/approval-settings` | `useApprovalSettings` |

> Motor en Postgres: el estado de una solicitud solo cambia por RPC (`approval_submit_request`, `approval_decide`…).
> El flujo se copia en la solicitud al enviarla. Una categoría sin flujo usa el modo simple (el solicitante elige al aprobador).
> Aprueban los aprobadores registrados y los owners; si un nivel no resuelve a nadie, pasa a los owners.
> Los avisos son `approval_activity` (campana y agenda); además, la empresa puede activar avisos por correo (`docs/notifications.md`). Bitácora inmutable con hash encadenado.
> Los permisos de RR. HH. se aprueban con el motor (categoría `source_kind = 'hr_leave'`).
> Usa los tipos generados sin casts; `types/approval.types.ts` solo estrecha estados y JSON (las filas se normalizan con `app/utils/approvalRows.ts`). Documentación en `docs/approvals.md`.

### Recursos Humanos

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Empleados | `/admin/employees` | `useEmployee` |
| Departamentos | `/admin/departments` | `useEmployeeDepartment` |
| Horarios de trabajo | `/admin/work-schedules` | `useWorkSchedule` |
| Asistencias y reporte | `/admin/attendances`, `/admin/attendances/report` | `useAttendance` |
| Inasistencias | `/admin/absences` | `useAbsence` |
| Vacaciones y permisos | `/admin/leaves`, `/admin/leave-allocations`, `/admin/leave-types` | `useLeave` |
| Días festivos | `/admin/holidays` | `useHrSettings` |
| Kioscos y NIP | `/admin/kiosks` | `useKiosk` |
| Kiosco público (sin sesión) | `/kiosk/[token]` | `useKioskPublic` (RPCs anon) |

> Un empleado es un `partner` marcado por empresa: los datos del contacto no se duplican.
> `employee` lo lee todo el equipo; `employee_private` (privados, RR. HH. y CFDI) solo owner/admin.
> Asistencia, faltas y solicitudes: owner/admin y la propia persona (`hr_is_own_employee`).
> Retardos, horas extra y días de vacaciones los calcula la base a partir del horario: no se escriben a mano.
> Documentación en `docs/employees.md` y `docs/hr.md`.

### Nómina

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Periodos, cálculo y aprobación | `/admin/payroll`, `/admin/payroll/[id]` | `usePayroll` |
| Recibos y «Mis recibos» | `/admin/payroll/slips/[id]`, `/admin/payroll/my-payslips` | `usePayroll` |
| Salarios (SDI / SBC) | `/admin/salaries` | `useSalary` |
| Configuración fiscal (ISR, IMSS, INFONAVIT, ISN) y de asistencia | `/admin/payroll/settings` | `usePayroll`, `useHrSettings` |

> El motor de cálculo es puro y probado (`app/utils/payroll.ts`, `tests/utils/payroll.test.ts`).
> Los parámetros fiscales son por empresa y año (`payroll_fiscal_config`) y deben verificarse contra el DOF/SAT.
> Una nómina aprobada o pagada es inmutable; estado y totales solo cambian por RPC. No hay timbrado CFDI.
> Documentación en `docs/payroll.md`.

### Sistema

| Módulo | Ruta admin | Composable(s) |
|---|---|---|
| Equipo | `/admin/team` | `useMembership` |
| Mis empresas (multiempresa: crear, cambiar, predeterminada, salir, archivar y restaurar) | `/admin/companies`, `/admin/companies/create` | `useCompany` |
| Proyecto público | `/public/projects/[id]` | `usePublicProject` |
| Salud de la plataforma | `/health` (público), `/api/health/keepalive` | — (rutas Nitro) |
| Exportar datos de la empresa (ZIP de CSV, solo owner/admin) | `/admin/data-export` | `useCompanyDataExport` |
| Bitácora de auditoría (quién cambió qué y cuándo, solo owner/admin; «Historial de cambios» en orden, producto y gasto) | `/admin/audit-log` | `useAuditLog` |
| Notificaciones por correo (pedidos de la tienda, cotizaciones, pagos, aprobaciones, gastos, servicios; servidor de Flowbit o SMTP propio, solo owner/admin) | `/admin/notifications` | `useNotificationSettings` |
| Encabezados de seguridad HTTP | todas las rutas (`routeRules['/**']` en `nuxt.config.ts`) | — |

> Notificaciones por correo: triggers en `order_payment`, `approval_request`, `expense`, `order_quote_event`, `order` (pedido de la tienda en línea) y `service_contract_event` (cargo de un servicio) encolan en `notification_outbox`
> (nunca rompen la operación); las cotizaciones por vencer las encola el despacho programado (`enqueue_expiring_quote_notifications`); los servicios por vencer, `pg_cron` (`enqueue_expiring_service_contract_notifications`); `/api/notifications/dispatch` envía con nodemailer, lo llama la función programada
> `netlify/functions/notifications-dispatch.mts`. La contraseña SMTP se cifra en el servidor (`notification_smtp_secret`,
> sin acceso para `authenticated`). Plantilla y catálogo de eventos en `app/utils/notifications.ts`; usa los tipos generados
> (`Tables<'notification_settings'>`, `Tables<'notification_outbox'>`). Proveedor recomendado y variables: `docs/notifications.md`.
> Los correos hacia otra persona (cotización al cliente e invitación al equipo, `queue_team_invitation_email`) usan `app/utils/companyEmail.ts`, con destinatario y topes validados en la base.
> Bit firma los correos internos (avatar `public/email/bit.png`, saludo por evento en `BIT_EMAIL_INTROS`). Órdenes, solicitudes y gastos
> tienen «Reenviar notificación» en su menú (owner/admin, RPC `resend_record_notification`, `useNotificationResend`).
>
> Bitácora de auditoría: el trigger genérico `audit_row_change()` escribe `audit_log` (solo campos cambiados; columnas
> protegidas sin valor; nunca rompe la operación). Nadie la escribe desde el cliente. Al auditar una tabla nueva, agrega su
> trigger y su entrada en `AUDITED_TABLES` (`app/utils/auditLog.ts`). Ver `docs/audit-log.md`.
>
> Exportación completa: catálogo de tablas en `DATA_EXPORT_ENTITIES` (`app/utils/dataExport.ts`), ZIP sin dependencias
> en `app/utils/zip.ts`. Al crear un módulo con tablas propias, agrégalas al catálogo o a `DATA_EXPORT_EXCLUDED` con su motivo; una prueba recorre las migraciones y falla si alguna queda sin clasificar. Ver `docs/data-export.md`.
>
> `/health` reporta el estado de la plataforma (200 ok / 503 base caída) y
> `/api/health/keepalive` escribe un latido que evita que Supabase Cloud pause
> el proyecto por inactividad. Lo disparan la función programada de Netlify
> (`netlify/functions/keepalive.mts`) y, como respaldo,
> `.github/workflows/keepalive.yml`. Documentado en `docs/health.md`.
>
> Encabezados de seguridad (nosniff, anti-clickjacking, Permissions-Policy, HSTS) en una sola
> fuente: `securityHeaders` de `nuxt.config.ts`. No los dupliques en `netlify.toml`. Ver `docs/security-headers.md`.

### Funcionalidades y SEO (sección pública)

| Módulo | Ruta | Acceso | Fuente |
|---|---|---|---|
| Hub de funcionalidades | `/funcionalidades` | Público | `app/utils/features.ts` |
| Página por módulo | `/funcionalidades/[slug]` | Público | `app/utils/features.ts` |

> Páginas comerciales que compiten en buscadores (layout `marketing`, compartido con la landing).
> `app/utils/features.ts` es la fuente única del hub, las páginas, la grilla de la landing, el footer y el sitemap:
> al lanzar un módulo nuevo, agrega su entrada ahí. Solo se afirma lo que existe en el producto.
> JSON-LD con los helpers de `app/utils/seo.ts`. Los CTA de registro enlazan a `/?registro=1`.
> Plan de SEO y acciones fuera del código: `docs/seo.md`.

### Ayuda (sección pública)

| Módulo | Ruta | Acceso | Composable(s) |
|---|---|---|---|
| Índice del manual | `/manual` | Público | `useManual`, `useManualProgress`, `useManualShare` |
| Guía individual | `/manual/[id]` | Público | `useManual`, `useManualProgress`, `useManualShare` |
| Asistente Bit | flotante en los layouts `admin` y `manual` | Público | `useManual` |

> El manual **no vive bajo `/admin`**: es una sección pública que se lee sin sesión.
> `/admin/manual` y `/help/**` redirigen (301) a `/manual`; no agregues enlaces a esas rutas.
> Con sesión iniciada se habilitan los accesos «Abrir en el panel» y las acciones de
> los wizards; sin sesión se ofrece crear cuenta. Nunca se bloquea la lectura.
>
> Sistema Manual → Documentación → Bit → Compartir documentado en `docs/manual-bit.md`.
> El contenido vive en `app/utils/manual/` y es la fuente única de las cuatro superficies:
> al documentar un módulo nuevo, agrega su artículo ahí y no toques las vistas.
> Cada artículo es además una lección de Valle Bit con su reto: procura que tenga consejos concretos y propios del módulo.

---

## Patrón de rutas por módulo

Todo módulo con CRUD completo sigue este patrón:

```
pages/admin/{module}/
├── index.vue         # Listado (Datatable)
├── create.vue        # Creación (CardSheet + Form)
└── [id]/
    ├── index.vue     # Detalle / edición (CardSheet + Form)
    └── scan.vue      # Vista especial (ej: QR scan en Pickings)
```

---

## Convenciones de código

### Idioma

| Contexto | Idioma |
|---|---|
| Código fuente (variables, funciones, tipos, archivos) | Inglés |
| UI/UX (labels, placeholders, mensajes, tooltips) | Español |
| Locale para fechas y moneda | `es-MX` |
| Documentación y comentarios de contexto | Español |
| Commits y nombres de branch | Inglés |

### TypeScript

- Siempre estricto; nunca usar `any`
- Usar tipos generados de `~/types/database.types` — `Tables<'entity'>`, `TablesInsert<'entity'>`, `TablesUpdate<'entity'>`
- Filas leídas de `order` o `approval_request`: `TableRow<'tabla'>` de `~/types/rows.types`, no `Tables<'tabla'>`. Sus tipos generados incluyen un campo calculado (una función que recibe la fila) que `select('*')` no devuelve
- Props siempre con `interface Props` + `withDefaults(defineProps<Props>(), {...})`
- Emits siempre tipados: `defineEmits<{ 'event-name': [payload: Type] }>()`
- `const` sobre `let`, nunca `var`
- Sin `console.log` en código productivo; solo `console.error` en manejo de errores
- Nombres exportados únicos en `app/utils`, `app/composables` y `app/stores` (tipos incluidos): Nuxt los importa solos y, si se repiten, usa uno y descarta el otro. Lo prueba `tests/utils/autoImports.test.ts`
- Fechas de calendario («hoy», fecha de una orden o de un cobro): `localDateKey()` de `app/utils/dates.ts`. Nunca `new Date().toISOString().slice(0, 10)`: da la fecha UTC y en México cambia a las 18:00
- Mostrar una columna `DATE` (`order_date`, `due_date`, `start_date`…): `formatCalendarDate()` o `parseCalendarDate()` de `app/utils/dates.ts`. Nunca `new Date('2026-12-16')`: se lee como medianoche UTC y en México se muestra el día anterior

### Componentes Vue

- Siempre `<script setup lang="ts">` — nunca Options API
- Orden del bloque en un componente:
  1. `<script lang="ts">` — interfaces exportables (si aplica)
  2. `<script setup lang="ts">` — imports, `definePageMeta`, props, emits, estado, composables, métodos, watchers
  3. `<template>`
  4. `<style scoped>` — solo cuando Tailwind no es suficiente
- Todas las páginas del panel deben declarar: `definePageMeta({ layout: 'admin' })`

### Formularios de módulo (`{Module}/Form.vue`)

- Exportar `{Module}FormData` en bloque `<script lang="ts">` separado
- Exportar `createEmpty{Module}Form()` como factory de inicialización
- Usar `defineModel<FormData>()` para v-model bidireccional
- Prop `readonly: boolean` para alternar vista / edición

---

## Componentes base de UI

### Listados → `Datatable`

```vue
<Datatable
  title="Título"
  description="Descripción"
  :data="items"
  :columns="columns"
  :selectable="true"
  :creatable="true"
  create-label="Nuevo Item"
  @create="handleCreate"
>
  <template #actions="{ row }">...</template>
  <template #bulkActions="{ selected }">...</template>
</Datatable>
```

### Detalle / Edición → `CardSheet`

```vue
<CardSheet
  :title="item.name"
  :subtitle="item.email"
  :is-editing="isEditing"
  :is-loading="isLoading"
  :menu-options="menuOptions"
  @back="handleBack"
  @edit="handleEdit"
  @save="handleSave"
  @cancel="handleCancel"
>
  <ModuleForm v-model="formData" :readonly="!isEditing" />
</CardSheet>
```

### Componentes de formulario base

| Componente | Uso |
|---|---|
| `FormInput` | Campos de texto, número, fecha |
| `FormSelect` | Listas desplegables |
| `FormTextArea` | Áreas de texto multilinea |

### Otros componentes disponibles

| Componente | Variantes / Descripción |
|---|---|
| `BtnApp` | `primary`, `secondary`, `ghost`, `danger` |
| `BadgeApp` | `primary`, `success`, `warning`, `danger` |
| `BtnDelete` | Acciones destructivas con confirmación |
| `Avatar` | Avatar con dropdown de perfil y logout |
| `StatGrid` | Grilla de tarjetas de estadísticas |
| `Chart/MonthlyBars` | Gráfico de barras por mes |
| `Picking/QrCode` | Generación de código QR para pickings |
| `Project/Gantt` | Vista Gantt de tareas de proyecto |
| `Partner/MetricsPanel` | Panel de métricas de un contacto |
| `Team/InviteModal` | Modal para invitar miembros al equipo |
| `Manual/FloatingAssistant` | Asistente flotante en el panel admin |

- SVG inline para iconos (sin librería de iconos externa)

### Paleta de diseño

| Elemento | Clase |
|---|---|
| Gradiente principal | `from-indigo-500 via-violet-600 to-fuchsia-600` |
| Cards | `rounded-2xl shadow-lg shadow-slate-200/50` |
| Botones | `rounded-xl` |
| Texto principal | `text-slate-800` |
| Texto secundario | `text-slate-500` |

---

## Composables — patrón estándar

Archivo: `app/composables/use{Entity}.ts`

```ts
import type { Tables, TablesInsert, TablesUpdate } from '~/types/database.types'

export const useEntity = () => {
  const supabase = useSupabase()

  const getAll = async (): Promise<Tables<'entity'>[]> => {
    const { data, error } = await supabase.from('entity').select('*').order('name')
    if (error) { console.error('Error fetching entities:', error); return [] }
    return data ?? []
  }

  const getById = async (id: string): Promise<Tables<'entity'> | null> => {
    const { data, error } = await supabase.from('entity').select('*').eq('id', id).single()
    if (error) { console.error('Error fetching entity:', error); return null }
    return data
  }

  const create = async (entity: TablesInsert<'entity'>): Promise<Tables<'entity'> | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('entity')
      .insert({ ...entity, created_by: user?.id, updated_by: user?.id })
      .select().single()
    if (error) { console.error('Error creating entity:', error); return null }
    return data
  }

  const update = async (id: string, updates: TablesUpdate<'entity'>): Promise<Tables<'entity'> | null> => {
    const user = await useSupabaseUser()
    const { data, error } = await supabase
      .from('entity')
      .update({ ...updates, updated_by: user?.id })
      .eq('id', id)
      .select().single()
    if (error) { console.error('Error updating entity:', error); return null }
    return data
  }

  const archive = async (id: string): Promise<boolean> => {
    const { error } = await supabase.from('entity').update({ active: false }).eq('id', id)
    if (error) { console.error('Error archiving entity:', error); return false }
    return true
  }

  return { getAll, getById, create, update, archive }
}
```

### Reglas clave

- Obtener cliente via `useSupabase()` (singleton en `app/composables/useSupabase.ts`)
- Obtener usuario via `useSupabaseUser()` para auditoría (`created_by`, `updated_by`)
- Manejar errores con `console.error` y retornar `null` / `[]` — no lanzar excepciones
- Soft-delete: `.update({ active: false })` — nunca `.delete()`
- Filtrar siempre por `company_id` (multi-tenant)
- Para búsqueda de texto usar `.ilike('field', '%term%')` o full-text search con config `spanish`
- Listados completos (todas las filas de una empresa): envolver la consulta en `fetchAllRows` (`app/utils/pagination.ts`). Supabase corta cada respuesta en 1000 filas sin avisar; el helper lee por bloques con `.range()`. Construir la consulta dentro del callback y terminar el `.order()` en una columna única (`id`)
- Filtros `.in('id', ids)` con listas que pueden crecer (contactos, productos…): usar `fetchByIdChunks` (`app/utils/pagination.ts`), que pide por lotes de 150 IDs. Un `.in()` con cientos de UUID excede el largo de URL de PostgREST y la consulta falla

### Helpers de autenticación (`useSupabase.ts`)

El composable `useSupabase.ts` también exporta:

```ts
useSupabaseUser()      // Retorna el usuario autenticado actual
useSupabaseSession()   // Retorna la sesión actual
useSupabaseAuth()      // Retorna { signIn, signUp, signInOrSignUp, signInOrCreate, signOut, requestPasswordReset, updatePassword, changePassword }
```

---

## Base de datos — Supabase Cloud

> **Importante:** Supabase corre en la nube. No hay instancia local activa. Usar `db:push` para aplicar migraciones y `db:types` para regenerar los tipos (el script ya apunta al proyecto).

### Crear una migración

```bash
npm run db:migration:new nombre_descriptivo
```

Formato del nombre: `snake_case` describiendo el cambio (ej: `create_invoice_table`, `add_tax_field_to_product`).

### Estructura estándar de tabla

```sql
CREATE TABLE IF NOT EXISTS public.entity (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

  -- campos de negocio aquí

  active     BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id)
);

ALTER TABLE public.entity ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_entity_updated_at
  BEFORE UPDATE ON public.entity
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX idx_entity_company ON public.entity(company_id);
CREATE INDEX idx_entity_active  ON public.entity(active);
```

### Reglas obligatorias

- `company_id` — FK a `company` en toda tabla de negocio (multi-tenant)
- RLS habilitado en **todas** las tablas. Para filtrar filas: `USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())))`, o `my_admin_company_ids()` si es solo owner/admin; no `user_belongs_to_company(company_id)`, que se ejecuta por fila. En `WITH CHECK` sí va el helper. Lo revisa `scripts/ci/check-rls-per-row.sh`; las que faltan por convertir están en `rls-per-row-pending.txt`. Ver `docs/security-definer.md`
- Campos de auditoría: `created_at`, `updated_at`, `created_by`, `updated_by`
- Soft delete: `active BOOLEAN DEFAULT true`
- PKs: UUID con `gen_random_uuid()`
- Trigger `update_updated_at_column()` siempre presente
- Full-text search con config `spanish`
- Nunca editar migraciones pasadas — siempre crear una nueva

### Funciones SECURITY DEFINER

Una función `SECURITY DEFINER` se ejecuta con los permisos de su dueño y se salta el RLS. Por eso cada una sigue este patrón:

```sql
CREATE OR REPLACE FUNCTION public.do_something(p_company_id UUID, ...)
RETURNS ... LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.user_belongs_to_company(p_company_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  -- Toma el company_id de la fila, no del parámetro, cuando recibas un id de otra tabla
  ...
END;
$$;

REVOKE ALL ON FUNCTION public.do_something(UUID, ...) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.do_something(UUID, ...) TO authenticated;
```

- Desde TRY-65, las funciones nuevas nacen sin `EXECUTE` para `PUBLIC` ni `anon`. El `REVOKE` se escribe igual, para que quede explícito.
- Una RPC pública (por token, slug o `is_public`) lleva `GRANT EXECUTE ... TO anon` y una línea en `scripts/ci/anon-functions-allowlist.txt`. Si no, la CI falla (`scripts/ci/check-anon-functions.sh`).
- Las funciones internas, que solo llaman otras funciones, no se conceden a `authenticated`.
- `scripts/ci/check-definer-guards.sh` falla si una función no fija su `search_path` o si `authenticated` la ejecuta y no llama a un helper de pertenencia. Si no lo necesita, va con su motivo en `scripts/ci/definer-guards-allowlist.txt`.
- Pertenecer a una empresa es tener una relación `relationship_type = 'team'` en `rel_partner_company`; `'partner'` es un contacto (cliente o proveedor) sin acceso, aunque tenga cuenta. Usa los helpers (`user_belongs_to_company`, `is_company_admin`…) y no consultes la tabla directamente para dar permisos. Lo prueba `scripts/ci/check-tenant-isolation.sql` en `npm run db:check`.
- La identidad de una persona es su correo verificado (`auth.users.email` con `email_confirmed_at`), nunca `partner.email`, que es editable. El contacto y la empresa personal nacen al confirmar el correo (`handle_new_user`).
- Detalles y lista de funciones públicas: `docs/security-definer.md`.

### Después de migrar

```bash
npm run db:push    # Aplicar migraciones en Supabase Cloud
npm run db:types   # Regenerar types/database.types.ts (usa la Management API)
```

En producción este paso es automático: al llegar migraciones a `main`, `.github/workflows/db-migrations.yml`
ejecuta `db push` y sube los tipos regenerados a `develop`. Los PR hacia `main` muestran un `--dry-run`.

Antes de eso, el job `migrations` de `ci.yml` aplica toda la cadena en un PostgreSQL 16 limpio en cada PR
(`npm run db:check` en local, con `DATABASE_URL` de una base vacía). También rechaza los PR que editan
migraciones pasadas o agregan una con timestamp anterior a la última de la base. Stubs de Supabase en
`scripts/ci/supabase-stubs.sql`; detalles en `CONTRIBUTING.md`.

---

## Autenticación y multi-tenancy

- Auth gestionado por Supabase Auth (email + password)
- `useAuthStore` (Pinia) mantiene: `user`, `session`, `partner`, `companies[]`, `selectedCompanyId`, `pendingInvitationCount`
- `partner` — registro de persona vinculado al `user.id` de Supabase
- `selectedCompanyId` persiste en `localStorage` con la clave `flowbit:selected-company-id`
- Empresas accesibles obtenidas via RPC `get_partner_companies`
- Empresas adicionales: se crean solo con el RPC `create_company` (deja a quien la crea como owner; límite `max_owned_companies()`, espejo en `app/utils/company.ts`). No hay INSERT directo en `company`. La predeterminada se cambia con `set_default_company`. Salir: `leave_company` (no aplica a la última owner ni a la única empresa activa). Archivar/restaurar: `archive_company` / `restore_company`, solo owners; `company.status = 'inactive'`, nada se borra, la empresa sale de `get_partner_companies` y no cuenta para el límite. `company.status` solo cambia por esos RPC
- Las pantallas operan sobre `selectedCompanyId` (empresa en uso), nunca sobre la predeterminada
- Todos los datos de negocio están scoped por `company_id`
- Membresías de equipo: tabla `partner_company_relationship` (roles: `owner`, `admin`, `member`)
- Invitaciones: flujo asincrónico via `useMembership`; el correo sale aparte (`sendInvitationEmail`) y nunca impide invitar

- Registro: el correo de confirmación vuelve a `/confirm?redirect=`, que abre el destino saneado con `sanitizeRedirect`. Ver `docs/signup-redirect.md`
- Verificación en dos pasos (TOTP), opcional por persona: la exige la base en los helpers de pertenencia (sin código, una sesión de quien la activó no pertenece a nada). `authStore.mfaPending` indica que falta el código y `FormMfaChallenge` lo pide; toda pantalla nueva de inicio de sesión debe contemplarlo. Ver `docs/security-mfa.md`

### Computed del auth store

| Propiedad | Descripción |
|---|---|
| `isAuthenticated` | `true` si hay sesión activa (y ya pasó el código, si la persona activó la verificación en dos pasos) |
| `selectedCompany` | Objeto de la empresa actualmente seleccionada |
| `partnerDisplayName` | Nombre para mostrar del partner |
| `partnerEmail` | Email del partner |

---

## Layout del panel admin (`app/layouts/admin.vue`)

El layout incluye:

- **Sidebar colapsable** — 20 rem expandido / 5 rem colapsado en desktop, full-width en mobile
- **Grupos de navegación colapsables** organizados por dominio:
  1. General (Dashboard, Agenda, Valle Bit, Contactos)
  2. CRM (Tablero, Leads, Pipeline, Motivos de pérdida)
  3. Ventas/Compras (Órdenes, Por surtir, Órdenes archivadas, Gastos, Reporte de ventas, Estado de resultados, Flujo de efectivo, Servicios, Tipos de servicio, Metas de venta, Cuentas por cobrar, Líneas de orden, Listas de precios, Métodos de pago, Presupuestos de gasto, Categorías de gasto)
  4. Inventario (Inventario, Por reabastecer, Conteo físico, Productos, Almacenes, Movimientos, Líneas de picking)
  5. Proyectos (Proyectos, Tareas, Mis horas)
  6. Aprobaciones (Solicitudes, Tablero, Flujos, Categorías, Aprobadores, Configuración)
  7. Sitio web (Ajustes, Páginas, Menús, Blog, Categorías, Etiquetas, Autores, Comentarios, Medios, Galerías, Mensajes, Redirecciones)
  8. Recursos Humanos (Empleados, Departamentos, Asistencias, Reporte de asistencias, Inasistencias, Vacaciones y permisos, Saldos de vacaciones, Tipos de ausencia, Horarios, Días festivos, Kioscos)
  9. Nómina (Periodos de nómina, Salarios, Mis recibos, Configuración fiscal)
  10. Sistema (Equipo, Mis empresas, Manual, Configuración, Notificaciones, Exportar datos, Bitácora de auditoría)
  - Además, entre Ventas/Compras e Inventario: **Tienda en línea** (Ajustes de tienda, Cupones, Métodos de envío, Analítica) y **Punto de Venta** (Terminal POS, Cajas, Sesiones de caja)
- **Header sticky** con:
  - Botón hamburguesa (mobile)
  - Búsqueda global / paleta de comandos (`Ctrl+K` / `⌘K`, `components/CommandPalette.vue`): lee los mismos `menuGroups` del sidebar, así que un módulo nuevo aparece en ambos sin trabajo extra
  - Acceso al Manual de usuario
  - Notificaciones (Tareas + avisos de Aprobaciones + CRM) con badge y dropdown
  - Invitaciones recibidas con badge y dropdown
  - Selector de empresa multi-empresa (con accesos a «Mis empresas» y «Nueva empresa»)
  - Avatar dropdown (perfil, logout)
- Badges numéricas con límite "99+"
- Transiciones y animaciones suaves

---

## Scripts de desarrollo

```bash
# Aplicación
npm run dev                    # Servidor de desarrollo (http://localhost:3000)
npm run build                  # Build de producción
npm run preview                # Preview del build
npm run typecheck              # Validación de tipos (vue-tsc); también corre en la CI
npm run test:e2e               # Pruebas E2E de humo con Playwright sobre el build (requiere `npm run build`)

# Base de datos (Supabase Cloud — --linked)
npm run db:status              # Estado de la conexión
npm run db:migration:new       # Nueva migración
npm run db:migration:up        # Aplicar migraciones localmente (si aplica)
npm run db:migration:list      # Listar migraciones
npm run db:push                # Push de migraciones a Supabase Cloud
npm run db:pull                # Pull de schema desde Supabase Cloud
npm run db:diff                # Ver diferencias de schema
npm run db:check               # Aplicar toda la cadena de migraciones en un PostgreSQL vacío (DATABASE_URL)
npm run db:types               # Regenerar types/database.types.ts
```

Variables de entorno requeridas (`.env.local`):

```
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=      # service_role — solo servidor; requerida para pagos Stripe del storefront y para el latido anti-suspensión
NUXT_PUBLIC_SITE_URL=
HEALTH_PING_TOKEN=        # opcional — protege /api/health/keepalive (ver docs/health.md)
NUXT_PUBLIC_GOOGLE_SITE_VERIFICATION=  # opcional — verificación de Search Console (se lee al compilar, ver docs/seo.md)
NUXT_PUBLIC_BING_SITE_VERIFICATION=    # opcional — verificación de Bing Webmaster Tools
NOTIFICATIONS_DISPATCH_TOKEN=          # avisos por correo: protege /api/notifications/dispatch
NOTIFICATIONS_ENCRYPTION_KEY=          # avisos por correo: cifra contraseñas SMTP de las empresas
NOTIFICATIONS_SMTP_HOST= ...           # opcional — servidor de correo de Flowbit (ver docs/notifications.md y .env.example)
```

---

## Checklist para nuevo módulo

1. Crear migración SQL: `npm run db:migration:new create_{module}_table`
2. Definir la tabla con la estructura estándar (ver sección de BD)
3. Aplicar: `npm run db:push && npm run db:types`
4. Crear composable: `app/composables/use{Module}.ts`
5. Crear formulario: `app/components/{Module}/Form.vue` (exportar `{Module}FormData` y `createEmpty{Module}Form()`)
6. Crear páginas:
   - `app/pages/admin/{module}/index.vue` (listado con `Datatable`)
   - `app/pages/admin/{module}/create.vue` (creación con `CardSheet`)
   - `app/pages/admin/{module}/[id]/index.vue` (detalle/edición con `CardSheet`)
7. Agregar entrada en el sidebar de `app/layouts/admin.vue` en el grupo correspondiente
8. Agregar sus tablas a `DATA_EXPORT_ENTITIES` (`app/utils/dataExport.ts`) para que entren en la exportación completa, o a `DATA_EXPORT_EXCLUDED` con su motivo (la prueba `dataExportCoverage` falla si una tabla queda sin clasificar)

---

## Convenciones de commits y branches

### Commits — Conventional Commits (inglés)

```
feat(crm): add lead activity timeline
fix(orders): correct total calculation on discount
refactor(composables): extract pagination logic
docs(readme): update installation instructions
style(datatable): adjust mobile responsive layout
chore(deps): update supabase-js to v2.92
perf(pickings): optimize scan query with index
test(partners): add unit tests for usePartner
```

Tipos: `feat`, `fix`, `refactor`, `docs`, `style`, `chore`, `test`, `perf`

### Branches

| Branch | Uso |
|---|---|
| `main` | Producción estable |
| `develop` | Integración de features |
| `feat/{nombre}` | Nuevas funcionalidades |
| `fix/{nombre}` | Correcciones de bugs |
| `refactor/{nombre}` | Refactorizaciones |

---

## Trazabilidad en Linear

Toda implementación pedida directamente a Claude Code queda registrada en Linear igual que las de la rutina programada: tarea, comentario con el motivo, rama y PR que concuerdan. Workspace: https://linear.app/tryflowbit, equipo `TRY`, proyecto `P-TRY-1`.

- **Aplica** cuando se agrega o modifica funcionalidad: features, correcciones, refactors y migraciones. Hazlo **antes** de escribir código.
- **No aplica** a preguntas, análisis, cambios solo de documentación o de configuración de herramientas, ni cuando el usuario pida no registrar el cambio.
- **Protocolo completo:** `.claude/commands/linear-track.md` (también disponible como `/linear-track`).
- **Respaldo:** el hook `Stop` de `.claude/settings.json` avisa si quedan cambios de código en una rama sin `try-N`.
- **`develop` y `main` no se modifican nunca:** solo el dueño lo hace. Todo el trabajo va en ramas `{tipo}/try-{N}-{slug}` con PR hacia `develop`.

Sin acceso a Linear (contribuidores externos), implementa normalmente y avísalo en el mensaje final.

---

## Archivos sensibles — NO commitear

- `.env`, `.env.local`, `.env.production`
- `supabase/.env`
- Cualquier archivo con claves API o secretos
