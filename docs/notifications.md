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
| `test` | Botón «Enviar correo de prueba» | RPC `queue_notification_test` |

Fuera, a propósito:

- **Tickets del POS** (`source = 'pos'`): uno por venta inundaría el buzón.
- **Reembolsos** (monto negativo) y el **backfill** del libro de pagos.
- Un gasto creado ya como pagado genera solo `expense_created` (su estado dice «Pagado»).

Privacidad: las solicitudes de **categorías confidenciales** y los permisos de RR. HH.
(`source_type = 'hr_leave'`) avisan sin asunto, monto ni nota. Nunca se envían datos de
`employee_private` ni de nómina.

## Arquitectura

```
order_payment / approval_request / expense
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
- El panel puede reintentar `failed`/`skipped` con `retry_notification`.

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
3. Documéntalo en esta tabla y en el artículo `email-notifications` del manual.
