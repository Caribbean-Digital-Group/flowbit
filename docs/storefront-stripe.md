# Storefront — Pagos con tarjeta vía Stripe

Cada empresa puede conectar su propia cuenta de Stripe para cobrar con tarjeta
en el checkout de su tienda (`/stores/[company_slug]/checkout`). La integración
usa **Stripe Checkout (hosted)**: el cliente es redirigido a una página de pago
de Stripe, por lo que Flowbit **nunca captura ni almacena datos de tarjeta**
(cumplimiento PCI delegado a Stripe).

---

## Configuración (vendedor)

En **Tienda en línea → Ajustes** (`/admin/storefront`), sección
**Pasarela de pago — Stripe**:

1. Pegar la **publishable key** (`pk_...`) y la **secret key** (`sk_...` o
   `rk_...` restringida) de Stripe → Developers → API keys.
2. Activar el switch **Habilitado**.
3. **Recomendado:** crear un webhook en Stripe → Developers → Webhooks con la
   URL que muestra el panel (`{SITE_URL}/api/storefront/stripe/webhook`),
   suscrito a `checkout.session.completed` y
   `checkout.session.async_payment_succeeded`, y pegar el **signing secret**
   (`whsec_...`). Sin webhook la integración también funciona: el pago se
   verifica contra la API de Stripe cuando el cliente regresa a la página de
   confirmación.

## Requisito de despliegue

El backend necesita la clave `service_role` de Supabase para leer las
credenciales de Stripe (los RPCs de servicio solo son ejecutables por
`service_role`):

```
SUPABASE_SECRET_KEY=   # service_role key — SOLO en el servidor, nunca en el cliente
```

Sin esta variable, los endpoints `/api/storefront/stripe/*` responden `503` y
la tienda sigue operando con los métodos de pago manuales.

## Flujo de pago

1. El cliente elige **«Tarjeta de crédito o débito»** en el paso de pago del
   checkout (la opción solo aparece si la tienda habilitó Stripe; conviven con
   los métodos manuales del catálogo `payment_method`).
2. `place_storefront_order(..., p_payment_provider => 'stripe')` crea la orden
   `posted` / `unpaid` con `payment_provider='stripe'` y `payment_method_id`
   NULL (no aplica el catálogo manual).
3. El cliente llama `POST /api/storefront/stripe/session` con
   `{ slug, order_ref, email }`. El servidor:
   - Lee la orden y la secret key vía RPC `get_storefront_stripe_order`
     (service_role); el **monto sale siempre de la orden en BD**, nunca del
     cliente. El email debe coincidir con el de la compra (anti-enumeración).
   - Reutiliza la Checkout Session previa si sigue `open` (evita sesiones
     huérfanas en reintentos) y crea una nueva si no existe. Las URLs de
     retorno (`success_url`/`cancel_url`) se construyen con el dominio de la
     petición (headers de proxy incluidos), no con `NUXT_PUBLIC_SITE_URL`;
     si la sesión abierta apunta a otro dominio (ej. creada en localhost
     contra la misma BD), se expira y se genera una nueva.
   - Guarda `order.stripe_session_id` (`record_storefront_stripe_session`) y
     devuelve la URL de pago; el navegador redirige a Stripe.
4. Confirmación del cobro (dos caminos, ambos idempotentes):
   - **Webhook** `POST /api/storefront/stripe/webhook`: multi-tenant — el slug
     viaja en la metadata del evento y solo se usa para elegir con qué
     `stripe_webhook_secret` verificar la firma; un payload forjado con el
     slug de otra empresa no pasa la verificación. Si
     `payment_status='paid'`, llama `mark_storefront_order_paid` con el
     `company_id` de esa tienda: si la orden (`flowbit_order_id`) es de otra
     empresa, el RPC responde `not_found`, el evento se ignora (200) y no se
     registra ningún pago.
   - **Retorno del cliente**: la página de confirmación
     (`?stripe=success&session_id=...`) llama
     `POST /api/storefront/stripe/status`, que consulta la sesión
     directamente en la API de Stripe con la secret key y marca la orden si
     ya fue cobrada. El cliente no puede forzar el estado.
5. `mark_storefront_order_paid(p_company_id, p_order_id, …)` solo acepta
   órdenes del storefront de esa empresa (TRY-71), valida moneda y monto (tolerancia de $0.50 por
   redondeo a unidades mínimas), marca `paid` (o `partial` si el monto no
   alcanza), y registra `paid_at`, `stripe_session_id` y
   `stripe_payment_intent_id`. Es idempotente ante reintentos del webhook.
6. Si el cliente cancela (`?stripe=cancelled`) o falla la creación de la
   sesión, la orden queda `unpaid` y la confirmación muestra el botón
   **«Pagar ahora con tarjeta»** para reintentar.

## Seguridad

- La **secret key** y el **webhook secret** viven en `storefront_settings` y
  solo se leen mediante RPCs `SECURITY DEFINER` con `GRANT ... TO service_role`
  y `REVOKE ... FROM PUBLIC, anon, authenticated` explícito. Los RPCs públicos
  (`get_storefront_checkout_info`) exponen únicamente `enabled` y la
  publishable key (pública por diseño).
- Los endpoints `session`/`status` aplican rate-limit por IP (mismo limiter de
  analítica) y validan shape de slug/ref/email.
- Precios, montos y estado de pago se resuelven siempre en servidor.
- **La firma del webhook no prueba que la orden sea de la tienda.** Cualquier
  empresa controla su propio webhook secret y podría firmar un evento con el
  id de una orden ajena (el `order_id` se le devuelve a quien compra). Por eso
  la regla vive en la base (TRY-71): `mark_storefront_order_paid` y
  `record_storefront_stripe_session` reciben `p_company_id` y filtran
  `o.company_id = p_company_id`. El webhook pasa el `company_id` de la tienda
  cuyo secret validó la firma; `session` y `status` pasan el de la orden que
  devuelve `get_storefront_stripe_order(slug, ref, email)`, que ya filtra por
  empresa. Las firmas anteriores, sin empresa, se eliminaron. La respuesta del
  RPC se traduce a la respuesta del webhook con `classifyMarkPaidResult`
  (`server/utils/storefrontStripe.ts`, probado en
  `tests/server/storefrontStripe.test.ts`).

## Bitácora de pagos en línea (TRY-72)

Para que el comercio sepa si su webhook funciona, `/admin/storefront` tiene la
sección **«Pagos en línea»** (solo owner/admin) con los últimos 50 eventos de
Stripe de la tienda, un filtro por resultado y un indicador de salud del
webhook.

### Qué se registra

Tabla `storefront_payment_event` (estructura estándar, `company_id`, RLS):

| Columna | Contenido |
|---|---|
| `source` | `webhook` (endpoint de Stripe) o `status` (verificación al regresar del pago) |
| `event_type` | Tipo de evento de Stripe (`checkout.session.completed`…), `status_check` o `unverified` (firma no verificada) |
| `stripe_event_id`, `session_id` | `evt_…` y `cs_…` |
| `order_id`, `order_ref` | Orden de **esa** empresa (el RPC no enlaza órdenes ajenas) |
| `amount`, `currency` | Monto que reportó Stripe |
| `result` | `applied`, `already_paid`, `ignored` o `error` |
| `reason` | Motivo corto y estable (`invalid_signature`, `webhook_secret_missing`, `unhandled_event_type`, `not_paid`, `missing_order`, `order_not_in_store`, `rpc_unavailable`, `stripe_api_error` o el `code` del RPC, como `currency_mismatch`) |

**No** se guarda el payload de Stripe ni ningún dato de tarjeta.

Cuándo se escribe:

- **Webhook:** cada evento de una tienda conocida. Con firma inválida o sin
  signing secret se registra solo el motivo (`event_type = 'unverified'`),
  sin leer nada del payload. Eventos de otros tipos quedan como `ignored`.
  Tras `mark_storefront_order_paid`, el resultado sale de
  `paymentEventFromMarkPaid` (`app/utils/storefrontPaymentEvents.ts`).
- **`status`:** cuando la sesión ya está cobrada y se intenta aplicar el pago,
  o cuando no se pudo consultar Stripe. Las consultas de una sesión aún sin
  pagar no se registran (serían ruido de la página de confirmación).

### Escritura y seguridad

- Único camino de escritura: RPC `record_storefront_payment_event`
  (`SECURITY DEFINER`, `EXECUTE` solo para `service_role`). `authenticated`
  solo tiene `SELECT`, con la política `is_company_admin(company_id)`.
- El servidor lo llama con `logStorefrontPaymentEvent`
  (`server/utils/storefrontStripe.ts`, timeout de 3 s), que **nunca lanza**:
  un fallo de la bitácora solo deja un `console.error` y no cambia la
  respuesta a Stripe ni al cliente.
- Eventos no verificados (sin sesión ni orden) se limitan a uno por minuto,
  motivo y origen, para que un tercero no pueda inundar la bitácora de una
  tienda enviando firmas falsas.

### Retención: 90 días

El mismo RPC borra los eventos de más de 90 días **de esa empresa** en cada
alta (índice `company_id, created_at`). Se eligió así por ser lo más simple y
robusto: no depende de la función programada ni de `pg_cron`, y una tienda
sin eventos nuevos no acumula filas nuevas. Una empresa que deja de recibir
eventos conserva sus últimos registros hasta el siguiente evento.

### Indicador del panel

`webhookHealth` (`app/utils/storefrontPaymentEvents.ts`, probado en
`tests/utils/storefrontPaymentEvents.test.ts`) usa lo **guardado** en
`storefront_settings`, no el borrador del formulario:

| Estado | Cuándo | Aviso |
|---|---|---|
| `off` | Stripe apagado o sin secret key | ninguno |
| `not_configured` | Stripe activo sin signing secret | «Webhook sin configurar» |
| `stale` | Stripe activo y ningún evento del webhook en 7 días | «Webhook sin eventos en 7 días» |
| `failing` | El último evento del webhook terminó en `error` | «El último evento del webhook falló» |
| `ok` | Evento reciente sin error | «Webhook funcionando» |

La tabla entra en la exportación completa (`DATA_EXPORT_ENTITIES`,
`web/tienda_pagos_en_linea.csv`). Guía para el comercio en el manual:
artículo `storefront-payment-events`.

## Archivos

| Capa | Archivos |
|---|---|
| Migración | `supabase/migrations/20260717120000_add_stripe_to_storefront.sql`, `supabase/migrations/20261217130000_create_storefront_payment_event.sql` (bitácora) |
| Endpoints | `server/api/storefront/stripe/{session,status,webhook}.post.ts` |
| Utils server | `server/utils/storefrontStripe.ts` |
| Bitácora (pura) | `app/utils/storefrontPaymentEvents.ts` |
| Bitácora (panel) | `app/components/Storefront/PaymentEvents.vue`, `app/composables/useStorefrontPaymentEvent.ts` |
| Checkout | `app/pages/stores/[company_slug]/checkout/index.vue` |
| Confirmación | `app/pages/stores/[company_slug]/checkout/confirmation/[order_ref].vue` |
| Admin | `app/pages/admin/storefront/index.vue` (secciones Stripe y «Pagos en línea») |
| SDK | `stripe` (npm, solo servidor) |

## Pruebas

Con las claves `pk_test_...`/`sk_test_...` de Stripe, la tarjeta de prueba
`4242 4242 4242 4242` (cualquier fecha futura y CVC) completa el flujo. Para
probar el webhook en local: `stripe listen --forward-to
localhost:3000/api/storefront/stripe/webhook` y usar el `whsec_...` que
imprime el CLI.
