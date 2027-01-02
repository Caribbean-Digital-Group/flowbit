# Notificaciones por correo (TRY-35)

Cada empresa puede recibir un correo cuando ocurre un evento del ERP, con un botón
«Ver en Flowbit» que abre el registro. Se configura en **Sistema → Notificaciones**
(`/admin/notifications`), solo owner/admin. Guía de usuario: artículo
`email-notifications` del manual.

## Eventos

| Clave | Cuándo | Origen |
|---|---|---|
| `payment_received` | Cobro o abono en una orden de **venta** (panel o Stripe) | trigger en `order_payment` |
| `payment_sent` | Pago en una orden de **compra** | trigger en `order_payment` |
| `approval_submitted` | Solicitud pasa a `published` | trigger en `approval_request` |
| `approval_decided` | Solicitud pasa a `approved` o `rejected` | trigger en `approval_request` |
| `expense_created` | Alta de un gasto (no cancelado) | trigger en `expense` |
| `expense_paid` | Un gasto existente cambia a `paid` | trigger en `expense` |
| `quote_accepted` | El cliente acepta una cotización en `/q/[token]` (la orden queda confirmada) | trigger en `order_quote_event` (TRY-124) |
| `quote_rejected` | El cliente rechaza una cotización, con su motivo | trigger en `order_quote_event` (TRY-124) |
| `quote_expiring` | A una cotización compartida, en borrador y sin respuesta le quedan 3 días o menos | `enqueue_expiring_quote_notifications`, desde el despacho programado (TRY-124) |
| `storefront_order_created` | Un cliente hace un pedido en la tienda en línea (la orden `origin = 'storefront'` pasa a `posted`) | trigger en `order` (TRY-167) |
| `service_charge_generated` | Un servicio genera la orden (en borrador) de un periodo | trigger en `service_contract_event` (TRY-172) |
| `service_contract_expiring` | A un servicio activo o pausado le quedan sus días de aviso (`expiry_notice_days`, 30 por defecto) | `enqueue_expiring_service_contract_notifications`, cada hora con `pg_cron` (TRY-172) |
| `purchase_order_sent_to_supplier` | Alguien del equipo envía una orden de compra **al proveedor**. No es un aviso que se active: ver «Orden de compra al proveedor» | RPC `purchase_order_send_email` (TRY-145) |
| `quote_sent_to_customer` | Alguien del equipo envía una cotización **al cliente** desde la orden. No es un aviso que se active: ver «Cotización por correo al cliente» | RPC `order_quote_send_email` (TRY-127) |
| `team_invitation` | Un owner o admin invita a alguien al equipo o reenvía la invitación. No es un aviso que se active: ver «Invitación al equipo» | RPC `queue_team_invitation_email` (TRY-141) |
| `test` | Botón «Enviar correo de prueba» | RPC `queue_notification_test` |

Cualquier aviso de una orden, solicitud o gasto puede **reenviarse** a mano (ver «Reenviar una notificación»).

### Cotizaciones (grupo «Ventas», TRY-124)

- **Aceptada / rechazada:** el trigger `notify_order_quote_event_email` lee la bitácora de
  solo inserción `order_quote_event`. Toma el `company_id` de la orden, no del evento.
  `dedupe_key = order_quote_event:<id>`.
- **Por vencer:** no hay un evento en la base que lo dispare, así que el lote del cron
  (`/api/notifications/dispatch` sin `id`) llama primero al RPC de servicio
  `enqueue_expiring_quote_notifications(p_days)` con `QUOTE_EXPIRY_NOTICE_DAYS` (3, en
  `app/utils/quote.ts`). Solo revisa empresas con el evento activo, hasta 200 cotizaciones
  por corrida. `dedupe_key = quote_expiring:<orden>:<vigencia>`: se avisa **una vez** por
  cotización y vigencia; si el equipo la vuelve a compartir con otra fecha, se avisa de nuevo.
  Si el RPC falla, el despacho sigue enviando lo demás.
- **Campana:** «Cotizaciones respondidas» ya existía (TRY-29). «Cotizaciones por vencer» se
  calcula al vuelo (`useOrderQuote().getExpiringQuotes`) con la misma ventana; desaparece
  al responder, revocar, confirmar o extender la vigencia.
- **Por defecto:** `quote_accepted` entra en los eventos de las empresas que configuren sus
  avisos desde ahora. Las que ya tenían configuración los activan en `/admin/notifications`.
- **Destinatarios:** los mismos de la empresa, como el resto de eventos. Estos avisos nunca van al cliente.
- «Por vencer» usa `CURRENT_DATE` de la base (UTC), igual que el estado «vencida» de
  `_quote_effective_status`. La zona horaria por empresa queda en TRY-69.

### Pedido de la tienda en línea (grupo «Ventas», TRY-167)

- **Cuándo:** el trigger `notify_storefront_order_email` se dispara cuando una orden de la tienda pasa a `posted`.
  `place_storefront_order` la inserta en borrador, agrega las líneas y la confirma al final, así que el total ya está calculado.
- **Qué trae:** folio, cliente y su contacto, número de artículos (solo líneas con producto), forma de pago, envío con ciudad,
  cupón y la nota del cliente.
- **Con tarjeta** avisa igual, antes de que Stripe confirme: el correo dice que el cobro está en espera y `payment_received`
  avisa después. Quien active los dos recibe dos correos por pedido con tarjeta.
- `dedupe_key = storefront_order:<orden>`: una vez por orden, aunque se reabra y se confirme de nuevo.
- **Por defecto:** entra en los eventos de las empresas que configuren sus avisos desde ahora. Las que ya tenían
  configuración lo activan en `/admin/notifications`.
- La orden admite «Reenviar notificación» con este aviso (`entity_type = 'order'`).
- No avisa por ventas del panel ni del POS. Prueba: `scripts/ci/check-storefront-order-notification.sql` (en `npm run db:check`).

### Servicios (grupo «Servicios», TRY-172)

- **Cargo por revisar:** el trigger `notify_service_charge_generated_email` lee el historial de solo inserción
  `service_contract_event` (`event_type = 'charge_generated'`). El correo abre la **orden** en borrador, con su total con
  impuestos, el periodo y el vencimiento del pago. `dedupe_key = service_charge:<evento>`: una vez por cargo; regenerar
  un cargo cancelado es otro evento y avisa de nuevo. Un servicio con periodos atrasados envía un correo por periodo.
  La orden admite «Reenviar notificación» (`entity_type = 'order'`).
- **Servicio por vencer:** no hay un evento en la base que lo dispare. `pg_cron` llama cada hora a
  `enqueue_expiring_service_contract_notifications()` (trabajo `service-expiry-notices`), que usa los días de aviso de
  cada servicio y el día de la empresa (`service_contract_today`), no UTC. Solo revisa empresas con el evento activo,
  hasta 200 servicios por corrida. `dedupe_key = service_expiring:<servicio>:<fecha de fin>`: se avisa **una vez**; si el
  servicio se renueva y vuelve a acercarse a su fin, avisa otra vez. El correo abre la ficha del servicio y el importe
  es el del periodo, sin impuestos.
- **Campana:** «Cargos de servicios por revisar» y «Servicios por vencer» se calculan al vuelo con el RPC
  `service_contract_summary`, no con la cola: desaparecen al confirmar o cancelar la orden, y al renovar, cancelar o
  terminar el servicio. Owner/admin ven los de la empresa; un miembro, los de los servicios que vende.
- **Por defecto:** los dos entran en los eventos de las empresas que configuren sus avisos desde ahora. Las que ya tenían
  configuración los activan en `/admin/notifications`.
- Un fallo al encolar nunca rompe la generación del cargo. Prueba: `scripts/ci/check-service-notifications.sql`.

Fuera, a propósito:

- **Tickets del POS** (`source = 'pos'`): uno por venta inundaría el buzón.
- **Reembolsos** (monto negativo) y el **backfill** del libro de pagos.
- Un gasto creado ya como pagado genera solo `expense_created` (su estado dice «Pagado»).

Privacidad: las solicitudes de **categorías confidenciales** y los permisos de RR. HH.
(`source_type = 'hr_leave'`) avisan sin asunto, monto ni nota. Nunca se envían datos de
`employee_private` ni de nómina.

## Arquitectura

```
order_payment / approval_request / expense / order_quote_event / order (tienda) / service_contract_event
        │ trigger AFTER (traga sus errores: nunca rompe la operación)
        ▼
_enqueue_notification ──► notification_outbox (pending)
                                   │
   netlify/functions/notifications-dispatch.mts (cada 5 min, Bearer token)
   o el botón «Enviar prueba» (sesión + id)
                                   ▼
             POST /api/notifications/dispatch (Nitro)
   claim_notification_batch (service_role) → nodemailer → complete_notification
```

- **Por qué en la base:** los pagos los escriben varios RPC (panel, Stripe, cotización
  aceptada). El trigger es el único punto que ve todos los canales.
- **Por qué en el servidor:** SMTP no se puede usar desde el navegador y las credenciales
  no deben salir del servidor.
- El `payload` se arma en el trigger (foto del momento): `{headline, amount, currency,
  details[], path}`. La plantilla HTML/texto está en `app/utils/notifications.ts`
  (`buildNotificationEmail`), compartida con el panel y probada en Vitest.
- El enlace lleva `?company=<id>`; `admin-guard.global.ts` cambia a esa empresa si la
  persona pertenece a ella.

### Tablas

| Tabla | Acceso |
|---|---|
| `notification_settings` | Una fila por empresa. SELECT/INSERT/UPDATE solo owner/admin. Sin fila = avisos apagados. |
| `notification_smtp_secret` | Contraseña SMTP cifrada. **Sin privilegios para `authenticated`**: la escribe `save_notification_smtp_password` y la lee `claim_notification_batch`. |
| `notification_outbox` | Cola e historial. SELECT solo owner/admin; la escriben triggers y RPC. Se purga lo enviado/omitido con más de 90 días. |

### Estados del aviso

`pending` → `sending` → `sent` | `failed` | `skipped`.

- `skipped`: sin destinatarios, sin servidor de Flowbit en la instalación o tope diario alcanzado.
- `failed`: error de envío. Si es temporal (conexión, 4xx) vuelve a `pending` con espera
  exponencial (1, 2, 4… min, tope 1 h) hasta 5 intentos. Credenciales malas no se reintentan.
- Un aviso que se queda en `sending` más de 10 minutos se vuelve a tomar.
- El panel puede reintentar `failed`/`skipped` con `retry_notification`. Los avisos internos toman los destinatarios actuales de la empresa; la cotización, la orden de compra y la invitación conservan a su destinatario y solo se reintentan si siguen vigentes.

## Plantilla: Bit firma los avisos (TRY-106)

Los correos los «envía» Bit, el asistente del manual y de Valle Bit (`buildNotificationEmail`, `app/utils/notifications.ts`):

- **Encabezado** con el degradado de la marca, el avatar de Bit y un saludo propio de cada evento (`BIT_EMAIL_INTROS`). Son frases fijas, sin IA generativa.
- **Tarjeta del aviso:** etiqueta del evento con el color de la empresa, título, monto destacado, tabla de detalles y botón «Ver en Flowbit».
- **Firma** de Bit y pie con el enlace a Notificaciones.
- **Avatar:** `public/email/bit.png` (192 px, se muestra a 56 px), servido desde `NUXT_PUBLIC_SITE_URL`. Va en PNG porque Gmail y Outlook no muestran SVG. La fuente editable es `public/email/bit.svg`; si la cambias, vuelve a exportar el PNG. Sin URL pública se muestra la inicial «B». Si el cliente bloquea imágenes, el correo sigue legible (texto alternativo «Bit»).
- Tablas y estilos en línea, `color-scheme: light` y texto de vista previa oculto, para que se vea igual en Gmail, Outlook y Apple Mail.

## Reenviar una notificación (TRY-106)

Las órdenes, solicitudes de aprobación y gastos tienen la opción «Reenviar notificación» en su menú de opciones. Solo la ven owner/admin, y solo cuando el registro ya pudo generar avisos: orden confirmada o solicitud enviada.

- **RPC** `resend_record_notification(p_entity_type, p_entity_id)`:
  - Copia el **último aviso original** del registro (`dedupe_key` no nulo) con los destinatarios actuales. Le pone `payload.resent = true`, que muestra «Reenvío» en el asunto y en el cuerpo, y deja `dedupe_key` en NULL.
  - Errores claros cuando el registro no tiene avisos, los avisos están desactivados o no hay destinatarios.
  - Tope de **3 reenvíos por registro por hora**.
  - El `company_id` sale del aviso, no del cliente.
- El panel lo despacha al momento con `/api/notifications/dispatch` (`{ id }`), igual que el correo de prueba. Si el servidor no responde, sale en la siguiente tanda.
- **Código:**
  - `useNotificationResend` arma la opción del menú y el resultado.
  - `NotificationResendNotice` muestra el resultado en la página.
  - `useNotificationSettings().resendForRecord` llama al RPC y despacha el aviso.

## Cotización por correo al cliente (TRY-127)

Botón «Correo» del panel «Cotización en línea» de una orden (`Quote/EmailForm.vue`). Como la orden de compra y la invitación al equipo, sale hacia un tercero. Los tres usan la plantilla `buildCompanyEmail` (`app/utils/companyEmail.ts`).

- **Flujo:** `order_quote_email_defaults` sugiere el correo (`order.customer_email` o el del contacto) e indica si la empresa puede enviar. `order_quote_send_email` valida y encola, y el panel lo despacha al momento con `/api/notifications/dispatch` (`{ id }`).
- **Quién:** cualquier miembro del equipo, igual que compartir el enlace. La empresa debe tener encendidos los «Avisos por correo», así que un owner o admin decide si salen correos a su nombre.
- **Reglas, en la base:** cotización compartida, vigente y sin archivar; un solo destinatario válido; mensaje de hasta 1000 caracteres y sin enlaces; tope de **3 por hora por cotización** y **30 por hora por empresa**. Con el servidor de Flowbit cuenta además para el tope diario.
- **Por qué el asunto es fijo y el mensaje no admite enlaces:** el servidor de Flowbit lo comparten todas las empresas. Un correo libre hacia cualquier dirección serviría para enviar spam y dañaría la reputación del remitente de todas.
- **Plantilla:** `buildQuoteCustomerEmail` (`app/utils/quoteEmail.ts`), con el nombre, el logo y el color de la empresa. No la firma Bit ni enlaza al panel. Lleva folio, total y vigencia; nunca costos ni márgenes. Las respuestas llegan a la empresa (`Reply-To`).
- **Historial:** el trigger `log_quote_email_sent` escribe el evento `emailed` en `order_quote_event` cuando el servidor de correo acepta el envío, con el destinatario en `note`. Un envío fallido no aparece como enviado; el motivo queda en `/admin/notifications`.
- `entity_type = 'order_quote'`, no `'order'`: así «Reenviar notificación» de la orden no toma este correo.
- Pruebas: `scripts/ci/check-quote-email.sql` (en `npm run db:check`) y `tests/utils/quoteEmail.test.ts`.

## Orden de compra al proveedor (TRY-145)

Panel «Envío al proveedor» en una orden de compra confirmada (`Order/SupplierEmailPanel.vue`, `usePurchaseOrderEmail`).

- **Flujo:** `purchase_order_email_defaults` sugiere el correo del contacto e indica si la empresa puede enviar.
  `purchase_order_send_email` valida y encola, y el panel lo despacha al momento.
- **Contenido:** la orden completa, sin enlace público. Las líneas y los importes los toma la base, con el código del
  proveedor (`product_supplier.supplier_sku`) o, si falta, el SKU propio. Las **notas internas nunca se envían**.
- **Quién y cuándo:** cualquier miembro del equipo, con los «Avisos por correo» encendidos. Solo órdenes confirmadas, sin
  archivar y de 1 a 200 líneas.
- **Límites:** los de la cotización: un destinatario, mensaje de hasta 1000 caracteres sin enlaces, **3 por hora por
  orden** y **30 por hora por empresa**. En descripciones, condiciones de pago y términos, un enlace se cambia por
  «[enlace omitido]».
- **Registro:** el trigger `log_purchase_order_email_sent` escribe `order_supplier_email` cuando el servidor de correo
  acepta el envío. Es una tabla propia porque la cola se limpia a los 90 días. Nadie la escribe desde el cliente.
- `entity_type = 'order_supplier'`: «Reenviar notificación» de la orden no toma este correo.
- Plantilla en `app/utils/purchaseOrderEmail.ts`. Pruebas: `scripts/ci/check-purchase-order-email.sql`,
  `tests/utils/purchaseOrderEmail.test.ts` y `e2e/purchase-order-email.spec.ts`.

## Invitación al equipo (TRY-141)

Al invitar desde **Equipo**, la persona recibe un correo con la empresa, quién invita y el rol. «Reenviar», en
«Invitaciones enviadas», lo manda otra vez.

- **Flujo:** `invite_partner_by_email` crea la invitación, `queue_team_invitation_email` encola el correo y el panel lo
  despacha al momento. Son pasos separados: si el correo falla, la invitación queda y el panel explica cómo avisar.
- **Quién:** solo owner/admin de la empresa. **No depende de los «Avisos por correo»**: esos son automáticos y este lo pide
  una persona. Una empresa nueva invita antes de configurarlos. Sí usa el servidor elegido ahí (Flowbit o SMTP propio).
- **Destinatario, en la base:** el correo verificado de la cuenta o, si no hay cuenta, el de la ficha invitada. El navegador no lo elige.
- **El enlace no da acceso** ni identifica la invitación. Con cuenta abre `/admin/invitations`; sin cuenta, el registro con ese
  destino. La invitación solo la ve quien confirma ese correo (`docs/security-definer.md`).
- **Topes:** 3 por hora por invitación, 20 por hora por empresa, 40 por día por persona que invita y 5 por día por destinatario
  entre todas las empresas. El texto es fijo. Así el servidor compartido no sirve para enviar spam.
- Quien se registra desde el enlace llega a su invitación al confirmar el correo, aunque lo abra en otro dispositivo
  (`docs/signup-redirect.md`).
- Pruebas: `scripts/ci/check-team-invitation-email.sql` (en `npm run db:check`), `tests/utils/teamInvitationEmail.test.ts`
  y `e2e/team-invitation.spec.ts`.

## Servidor de correo

Dos modos por empresa (`delivery_mode`):

### `platform` — servidor de Flowbit (por defecto)

Un SMTP de la plataforma configurado por variables de entorno. El remitente es
`"<Empresa> vía Flowbit" <NOTIFICATIONS_FROM_EMAIL>` y `Reply-To` es el correo de la
empresa, así que las respuestas le llegan a ella. Tope de
`NOTIFICATIONS_PLATFORM_DAILY_LIMIT` correos por empresa en 24 h (50 por defecto), porque
la cuota gratuita del proveedor se comparte entre todas las empresas.

Si las variables no están, el modo no aparece disponible y los avisos de empresas en ese
modo quedan `skipped` con el motivo.

### `smtp` — SMTP propio de la empresa

Servidor, puerto, cifrado (`ssl`/`starttls`/`none`), usuario, contraseña, remitente.
El panel ofrece valores para Gmail, Microsoft 365, Zoho, Brevo y Resend.

- La contraseña viaja a `POST /api/notifications/smtp-password`, que la cifra con
  AES-256-GCM (`server/utils/secretBox.ts`, llave `NOTIFICATIONS_ENCRYPTION_KEY`) y la guarda
  con el RPC usando el JWT de la persona (la base valida que sea owner/admin). Nunca vuelve
  al navegador.
- **Anti-SSRF:** solo puertos de correo (`25, 465, 587, 2465, 2525, 2587`), y se rechazan
  hosts `localhost`/`.internal`/IP privadas, también después de resolver DNS.

## Proveedor recomendado para el servidor de Flowbit

Investigado en diciembre de 2026 (verifica los límites vigentes en el sitio del proveedor):

| Opción | Gratis | Comentario |
|---|---|---|
| **Brevo** | **300 correos/día**, sin tarjeta, SMTP relay incluido | **Recomendado.** El mayor plan gratuito permanente. Agrega su marca a los correos del plan gratis. |
| Resend | 3,000/mes, 100/día | Buena API y SMTP; menos volumen diario. |
| Mailgun | 100/día (algunas fuentes dicen que solo los primeros meses) | Revisar condiciones actuales. |
| SendGrid | Solo prueba de 60 días | Ya no tiene plan gratis permanente. |
| Amazon SES | Sin capa gratuita para cuentas nuevas desde julio de 2026 | Barato, pero no gratis. |
| Netlify | No envía correo | Su «Email Integration» solo conecta Mailgun/Postmark/SendGrid y desde sept. 2026 no se puede agregar en equipos nuevos. |
| Supabase | No sirve para esto | Su SMTP personalizado es solo para correos de Auth (registro, contraseña). |

Con 300/día y el tope de 50 por empresa, el plan gratuito de Brevo cubre a unas 6 empresas
activas al día en el peor caso. Cuando no alcance, sube el plan de Brevo (desde ~9 USD/mes
sin tope diario) o baja `NOTIFICATIONS_PLATFORM_DAILY_LIMIT`. Las empresas con mucho
volumen deben usar su propio SMTP.

### Configurar Brevo

1. Crea la cuenta en brevo.com (plan Free).
2. **Senders, Domains & Dedicated IPs → Domains:** agrega tu dominio y publica los
   registros DKIM, DMARC y el código de verificación que indica Brevo. Sin dominio
   verificado los correos caen en spam o se rechazan.
3. **Senders:** crea el remitente (p. ej. `avisos@tudominio.com`).
4. **SMTP & API → SMTP:** copia el servidor (`smtp-relay.brevo.com`, puerto 587), el
   login y genera una clave SMTP.
5. Pon las variables en Netlify (ver abajo) y vuelve a desplegar.

## Variables de entorno

| Variable | Requerida | Uso |
|---|---|---|
| `SUPABASE_SECRET_KEY` | Sí (ya existía) | Los RPC de despacho son solo `service_role`. |
| `NOTIFICATIONS_DISPATCH_TOKEN` | Sí | Protege `/api/notifications/dispatch`; la función programada lo envía. Genera con `openssl rand -hex 32`. |
| `NOTIFICATIONS_ENCRYPTION_KEY` | Para SMTP propio | Cifra las contraseñas SMTP. Si cambia, cada empresa debe volver a escribir la suya. |
| `NOTIFICATIONS_SMTP_HOST` / `_PORT` / `_SECURITY` / `_USER` / `_PASSWORD` | Para el servidor de Flowbit | SMTP de la plataforma. |
| `NOTIFICATIONS_FROM_EMAIL` / `_FROM_NAME` | Para el servidor de Flowbit | Remitente verificado en el proveedor. |
| `NOTIFICATIONS_PLATFORM_DAILY_LIMIT` | No (50) | Tope por empresa en 24 h. |

Se leen en tiempo de ejecución (`process.env`), con `runtimeConfig.notifications` como
respaldo: rotar una clave no requiere reconstruir.

## Agregar un evento

1. Migración nueva: amplía los CHECK `notification_settings_events_chk` y
   `notification_outbox_event_chk`, y crea el trigger que llame a `_enqueue_notification`
   con un `dedupe_key` único por elemento y transición. El trigger debe tragar sus errores.
2. Agrégalo a `NOTIFICATION_EVENTS` en `app/utils/notifications.ts` (y al test que
   compara el catálogo con el CHECK).
3. Agrega el saludo de Bit en `BIT_EMAIL_INTROS`. Si el registro debe admitir reenvío, amplía `NotificationEntityType` y la lista de `resend_record_notification`.
4. Documéntalo en esta tabla y en el artículo `email-notifications` del manual.
