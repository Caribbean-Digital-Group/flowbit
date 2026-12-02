-- ════════════════════════════════════════════════════════════════════════════
-- Cobranza fase 3: bloqueo opcional por límite de crédito (TRY-45)
-- ════════════════════════════════════════════════════════════════════════════
-- TRY-44 solo avisaba cuando una venta excedía el límite de crédito del
-- cliente. Ahora cada empresa puede activar, si quiere, un bloqueo real:
--
--   1. sales_settings — ajustes de ventas por empresa (una fila por empresa).
--      block_over_credit_limit: false por defecto. La leen todos los miembros;
--      solo owner/admin la crean o cambian (RLS con is_company_admin).
--   2. _enforce_order_credit_limit(order, override) — interna. Con el ajuste
--      activo y un cliente con credit_limit > 0, suma su saldo abierto (misma
--      definición que get_aging_report / get_partner_statement) más lo que esta
--      orden deja por cobrar; si supera el límite, lanza una excepción en
--      español con HINT = 'credit_limit_exceeded'.
--   3. post_order(order, override DEFAULT false) — confirma como antes y llama
--      al chequeo solo para ventas. El override solo lo puede usar owner/admin:
--      un miembro que lo envía recibe el mismo bloqueo.
--
-- Fuera del bloqueo, a propósito:
--   · Compras: no generan cuentas por cobrar.
--   · POS (register_pos_sale): el ticket nace pagado y no usa post_order.
--   · Tienda en línea y cotización aceptada por el cliente (respond_public_quote):
--     son decisiones del cliente en páginas públicas; no se le muestra
--     información de crédito. La cotización la compartió antes el vendedor.
--
-- Con el ajuste apagado (o sin fila), post_order se comporta igual que antes.

-- ────────────────────────────────────────────────────────────────────────────
-- 1. sales_settings
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.sales_settings (
    id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id               UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    block_over_credit_limit  BOOLEAN NOT NULL DEFAULT false,

    active                   BOOLEAN DEFAULT true,
    created_at               TIMESTAMPTZ DEFAULT now(),
    updated_at               TIMESTAMPTZ DEFAULT now(),
    created_by               UUID REFERENCES auth.users(id),
    updated_by               UUID REFERENCES auth.users(id),

    CONSTRAINT sales_settings_company_key UNIQUE (company_id)
);

COMMENT ON TABLE public.sales_settings IS
    'Ajustes de ventas por empresa (TRY-45). Una fila por empresa; sin fila = valores por defecto.';
COMMENT ON COLUMN public.sales_settings.block_over_credit_limit IS
    'Si es true, post_order rechaza ventas que dejan al cliente por encima de partner.credit_limit (owner/admin pueden autorizarlas).';

ALTER TABLE public.sales_settings ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_sales_settings_updated_at ON public.sales_settings;
CREATE TRIGGER update_sales_settings_updated_at
    BEFORE UPDATE ON public.sales_settings
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_sales_settings_company ON public.sales_settings(company_id);
CREATE INDEX IF NOT EXISTS idx_sales_settings_active  ON public.sales_settings(active);

DROP POLICY IF EXISTS sales_settings_select_team ON public.sales_settings;
CREATE POLICY sales_settings_select_team ON public.sales_settings
    FOR SELECT TO authenticated
    USING (public.user_belongs_to_company(company_id));

DROP POLICY IF EXISTS sales_settings_admin_insert ON public.sales_settings;
CREATE POLICY sales_settings_admin_insert ON public.sales_settings
    FOR INSERT TO authenticated
    WITH CHECK (public.is_company_admin(company_id));

DROP POLICY IF EXISTS sales_settings_admin_update ON public.sales_settings;
CREATE POLICY sales_settings_admin_update ON public.sales_settings
    FOR UPDATE TO authenticated
    USING (public.is_company_admin(company_id))
    WITH CHECK (public.is_company_admin(company_id));

-- Sin DELETE: para volver al comportamiento por defecto se apaga el ajuste.
REVOKE ALL ON public.sales_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.sales_settings TO authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 2. Chequeo de límite de crédito (interno)
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._enforce_order_credit_limit(
    p_order_id UUID,
    p_override BOOLEAN DEFAULT false
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order    public."order"%ROWTYPE;
    v_block    BOOLEAN;
    v_limit    NUMERIC;
    v_currency TEXT;
    v_rate     NUMERIC;
    v_open     NUMERIC;
    v_this     NUMERIC;
    v_excess   NUMERIC;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id;
    IF v_order.id IS NULL OR v_order.order_type <> 'sale' OR v_order.partner_id IS NULL THEN
        RETURN;
    END IF;

    SELECT s.block_over_credit_limit INTO v_block
    FROM public.sales_settings s
    WHERE s.company_id = v_order.company_id
      AND s.active IS NOT FALSE;
    IF NOT COALESCE(v_block, false) THEN
        RETURN;
    END IF;

    -- Bloquea la fila del cliente: dos confirmaciones simultáneas del mismo
    -- cliente se evalúan una tras otra y no rebasan el límite entre ambas.
    SELECT COALESCE(p.credit_limit, 0) INTO v_limit
    FROM public.partner p
    WHERE p.id = v_order.partner_id
    FOR UPDATE;
    IF COALESCE(v_limit, 0) <= 0 THEN
        RETURN;
    END IF;

    SELECT COALESCE(c.currency, 'MXN') INTO v_currency
    FROM public.company c WHERE c.id = v_order.company_id;

    -- Saldo abierto: mismas reglas que get_aging_report (moneda de la empresa).
    SELECT COALESCE(SUM(ROUND((o.amount_total - o.amount_refunded - o.amount_paid)
               * CASE WHEN o.currency IS DISTINCT FROM v_currency
                      THEN COALESCE(NULLIF(o.exchange_rate, 0), 1) ELSE 1 END, 2)), 0)
    INTO v_open
    FROM public."order" o
    WHERE o.company_id = v_order.company_id
      AND o.partner_id = v_order.partner_id
      AND o.id <> v_order.id
      AND o.active
      AND o.order_type = 'sale'
      AND o.order_state = 'posted'
      AND COALESCE(o.payment_status, 'unpaid') NOT IN ('paid', 'condoned')
      AND o.amount_total - o.amount_refunded - o.amount_paid > 0.005;

    -- Lo que esta orden deja por cobrar (un anticipo ya registrado lo reduce).
    v_rate := CASE WHEN v_order.currency IS DISTINCT FROM v_currency
                   THEN COALESCE(NULLIF(v_order.exchange_rate, 0), 1) ELSE 1 END;
    v_this := ROUND(GREATEST(
                  COALESCE(v_order.amount_total, 0)
                  - COALESCE(v_order.amount_refunded, 0)
                  - COALESCE(v_order.amount_paid, 0), 0) * v_rate, 2);

    v_excess := ROUND(v_open + v_this - v_limit, 2);
    IF v_excess <= 0.005 THEN
        RETURN;
    END IF;

    IF COALESCE(p_override, false) AND public.is_company_admin(v_order.company_id) THEN
        RETURN;
    END IF;

    IF COALESCE(p_override, false) THEN
        RAISE EXCEPTION 'Solo el owner o un admin pueden confirmar una venta que excede el límite de crédito del cliente.'
            USING HINT = 'credit_limit_exceeded';
    END IF;

    RAISE EXCEPTION 'El cliente excede su límite de crédito (límite %, saldo abierto %, esta orden %, excedente %).',
        to_char(v_limit,  'FM999,999,999,990.00') || ' ' || v_currency,
        to_char(v_open,   'FM999,999,999,990.00') || ' ' || v_currency,
        to_char(v_this,   'FM999,999,999,990.00') || ' ' || v_currency,
        to_char(v_excess, 'FM999,999,999,990.00') || ' ' || v_currency
        USING HINT = 'credit_limit_exceeded';
END;
$$;

REVOKE ALL ON FUNCTION public._enforce_order_credit_limit(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public._enforce_order_credit_limit(UUID, BOOLEAN) IS
    'Interna (TRY-45): con sales_settings.block_over_credit_limit, rechaza una venta que deja al cliente sobre su límite de crédito. Owner/admin pueden autorizarla con p_override.';


-- ────────────────────────────────────────────────────────────────────────────
-- 3. post_order con override opcional
-- ────────────────────────────────────────────────────────────────────────────
-- Cambia la firma (nuevo parámetro con DEFAULT): se elimina la anterior para
-- que PostgREST no vea dos sobrecargas ambiguas. La llamada con solo
-- p_order_id sigue funcionando igual. Cuerpo copiado de
-- 20261103130000_sales_fulfillment_and_payments.sql.
DROP FUNCTION IF EXISTS public.post_order(UUID);

CREATE OR REPLACE FUNCTION public.post_order(
    p_order_id              UUID,
    p_override_credit_limit BOOLEAN DEFAULT false
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id FOR UPDATE;

    IF v_order.id IS NULL OR NOT public.user_belongs_to_company(v_order.company_id) THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF v_order.order_state <> 'draft' THEN
        RAISE EXCEPTION 'Only draft orders can be posted';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.order_line WHERE order_id = p_order_id) THEN
        RAISE EXCEPTION 'Cannot post an order without lines';
    END IF;

    -- Bloqueo opcional por límite de crédito (solo ventas; TRY-45).
    IF v_order.order_type = 'sale' THEN
        PERFORM public._enforce_order_credit_limit(p_order_id, p_override_credit_limit);
    END IF;

    UPDATE public."order"
    SET order_state = 'posted',
        confirmation_date = COALESCE(confirmation_date, now()),
        updated_by = auth.uid()
    WHERE id = p_order_id;

    PERFORM public.recompute_order_delivery(p_order_id);

    -- Las compras quedan listas para recibir; las ventas se preparan a mano
    -- («Preparar entrega»), que es cuando se reserva el stock.
    IF v_order.order_type = 'purchase' THEN
        PERFORM public._prepare_order_delivery(p_order_id);
    END IF;

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.post_order(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_order(UUID, BOOLEAN) TO authenticated;

COMMENT ON FUNCTION public.post_order(UUID, BOOLEAN) IS
    'Confirma una orden en borrador. Con el bloqueo de crédito activo (sales_settings), una venta sobre el límite falla salvo override de owner/admin.';
