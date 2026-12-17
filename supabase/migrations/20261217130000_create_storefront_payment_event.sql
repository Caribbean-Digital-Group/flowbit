-- ════════════════════════════════════════════════════════════════════════════
-- Bitácora de pagos en línea del storefront (TRY-72)
-- ════════════════════════════════════════════════════════════════════════════
-- Hasta ahora el comercio no tenía forma de saber si su webhook de Stripe
-- funcionaba. Esta migración agrega una bitácora por tienda:
--
--   1. storefront_payment_event — un renglón por evento que procesa el servidor
--      (`/api/storefront/stripe/webhook` y `/api/storefront/stripe/status`):
--      tipo de evento, sesión de Checkout, orden, monto, resultado
--      (`applied`, `already_paid`, `ignored`, `error`) y motivo.
--      NO guarda el payload de Stripe ni datos de tarjeta.
--      La leen solo owner/admin; nadie la escribe desde el navegador.
--   2. record_storefront_payment_event — único camino de escritura, solo para
--      service_role (servidor de Nuxt). Limpia los eventos de más de 90 días de
--      la misma empresa en cada alta (retención sin tareas programadas) y frena
--      el ruido de eventos no verificados (firma inválida o webhook sin
--      secreto): como mucho uno por minuto y motivo.
--
-- Escribir en la bitácora nunca debe romper el cobro: el servidor traga los
-- errores de este RPC (console.error) y sigue.
--
-- Documentación: docs/storefront-stripe.md («Bitácora de pagos en línea»).

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Tabla
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.storefront_payment_event (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    -- Quién lo registró: el webhook de Stripe o la verificación al regresar del pago.
    source      TEXT NOT NULL,
    -- Tipo de evento de Stripe (checkout.session.completed…) o `status_check`.
    event_type  TEXT NOT NULL,
    -- Id del evento de Stripe (evt_…), solo en eventos del webhook con firma válida.
    stripe_event_id TEXT,
    -- Checkout Session (cs_…).
    session_id  TEXT,
    order_id    UUID REFERENCES public."order"(id) ON DELETE SET NULL,
    -- Referencia de la orden (SO-…), copiada de la orden de esta empresa.
    order_ref   TEXT,
    amount      DECIMAL(15, 2),
    currency    TEXT,
    result      TEXT NOT NULL,
    reason      TEXT,

    active      BOOLEAN DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    created_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL,

    CONSTRAINT storefront_payment_event_source_chk CHECK (source IN ('webhook', 'status')),
    CONSTRAINT storefront_payment_event_result_chk CHECK (result IN ('applied', 'already_paid', 'ignored', 'error')),
    CONSTRAINT storefront_payment_event_event_type_len CHECK (char_length(event_type) <= 100),
    CONSTRAINT storefront_payment_event_reason_len CHECK (reason IS NULL OR char_length(reason) <= 300)
);

COMMENT ON TABLE public.storefront_payment_event IS
    'Bitácora de pagos en línea (Stripe) por tienda (TRY-72). La escribe el servidor con service_role; la leen owner/admin. Sin payload ni datos de tarjeta; se conserva 90 días.';
COMMENT ON COLUMN public.storefront_payment_event.result IS
    'applied = pago registrado; already_paid = la orden ya estaba pagada; ignored = evento que no aplica; error = no se pudo procesar.';

ALTER TABLE public.storefront_payment_event ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_storefront_payment_event_updated_at ON public.storefront_payment_event;
CREATE TRIGGER update_storefront_payment_event_updated_at
    BEFORE UPDATE ON public.storefront_payment_event
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_storefront_payment_event_company
    ON public.storefront_payment_event(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_storefront_payment_event_active
    ON public.storefront_payment_event(active);
CREATE INDEX IF NOT EXISTS idx_storefront_payment_event_order
    ON public.storefront_payment_event(order_id)
    WHERE order_id IS NOT NULL;

-- Solo lectura para owner/admin: la bitácora es de diagnóstico de la tienda.
DROP POLICY IF EXISTS storefront_payment_event_admin_select ON public.storefront_payment_event;
CREATE POLICY storefront_payment_event_admin_select ON public.storefront_payment_event
    FOR SELECT TO authenticated
    USING (public.is_company_admin(company_id));

-- Sin INSERT/UPDATE/DELETE para authenticated: solo escribe record_storefront_payment_event.
REVOKE ALL ON public.storefront_payment_event FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.storefront_payment_event TO authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 2. record_storefront_payment_event (service_role)
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_storefront_payment_event(
    p_company_id UUID,
    p_source TEXT,
    p_event_type TEXT,
    p_result TEXT,
    p_reason TEXT DEFAULT NULL,
    p_stripe_event_id TEXT DEFAULT NULL,
    p_session_id TEXT DEFAULT NULL,
    p_order_id UUID DEFAULT NULL,
    p_amount DECIMAL DEFAULT NULL,
    p_currency TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_source     TEXT := lower(btrim(COALESCE(p_source, '')));
    v_result     TEXT := lower(btrim(COALESCE(p_result, '')));
    v_event_type TEXT := left(NULLIF(btrim(COALESCE(p_event_type, '')), ''), 100);
    v_reason     TEXT := left(NULLIF(btrim(COALESCE(p_reason, '')), ''), 300);
    v_session    TEXT := left(NULLIF(btrim(COALESCE(p_session_id, '')), ''), 255);
    v_event_id   TEXT := left(NULLIF(btrim(COALESCE(p_stripe_event_id, '')), ''), 255);
    v_currency   TEXT := upper(left(NULLIF(btrim(COALESCE(p_currency, '')), ''), 10));
    v_order_id   UUID;
    v_order_ref  TEXT;
    v_id         UUID;
BEGIN
    IF p_company_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.company WHERE id = p_company_id) THEN
        RETURN jsonb_build_object('status', 'not_found');
    END IF;
    IF v_source NOT IN ('webhook', 'status')
       OR v_result NOT IN ('applied', 'already_paid', 'ignored', 'error')
       OR v_event_type IS NULL THEN
        RETURN jsonb_build_object('status', 'invalid');
    END IF;

    -- Multi-tenant: solo se enlaza la orden si es de esta empresa.
    IF p_order_id IS NOT NULL THEN
        SELECT o.id, o.name INTO v_order_id, v_order_ref
        FROM public."order" o
        WHERE o.id = p_order_id AND o.company_id = p_company_id;
    END IF;

    -- Retención: 90 días, limpiada de forma oportunista en cada alta de la empresa.
    DELETE FROM public.storefront_payment_event
    WHERE company_id = p_company_id
      AND created_at < now() - interval '90 days';

    -- Eventos sin sesión ni orden (firma inválida, webhook sin secreto) no están
    -- verificados: cualquiera puede provocarlos. Uno por minuto y motivo basta.
    IF v_session IS NULL AND p_order_id IS NULL AND EXISTS (
        SELECT 1 FROM public.storefront_payment_event e
        WHERE e.company_id = p_company_id
          AND e.source = v_source
          AND e.result = v_result
          AND e.reason IS NOT DISTINCT FROM v_reason
          AND e.created_at > now() - interval '1 minute'
    ) THEN
        RETURN jsonb_build_object('status', 'throttled');
    END IF;

    INSERT INTO public.storefront_payment_event (
        company_id, source, event_type, stripe_event_id, session_id,
        order_id, order_ref, amount, currency, result, reason
    ) VALUES (
        p_company_id, v_source, v_event_type, v_event_id, v_session,
        v_order_id, v_order_ref,
        CASE WHEN p_amount IS NULL THEN NULL ELSE ROUND(p_amount, 2) END,
        v_currency, v_result, v_reason
    )
    RETURNING id INTO v_id;

    RETURN jsonb_build_object('status', 'ok', 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.record_storefront_payment_event(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, DECIMAL, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_storefront_payment_event(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, DECIMAL, TEXT)
    TO service_role;

COMMENT ON FUNCTION public.record_storefront_payment_event(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, DECIMAL, TEXT) IS
    'Registra un evento de pago en línea de la tienda y purga los de más de 90 días (service_role únicamente, TRY-72).';
