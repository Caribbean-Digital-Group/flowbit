-- ════════════════════════════════════════════════════════════════════════════
-- Enviar la orden de compra por correo al proveedor (TRY-145)
-- ════════════════════════════════════════════════════════════════════════════
-- Mismo camino que la cotización al cliente (TRY-127): un RPC valida y encola, y
-- el despacho de avisos envía con el servidor de la empresa.
--
--   1. Evento de la cola `purchase_order_sent_to_supplier`. No está en el catálogo
--      de avisos que se encienden: lo dispara una persona.
--   2. order_supplier_email: a quién se envió cada orden y cuándo. La cola se
--      limpia a los 90 días, por eso no sirve como historial.
--   3. purchase_order_email_defaults(): correo sugerido y si el envío está activo.
--   4. purchase_order_send_email(): valida y encola. Las líneas y los importes los
--      toma la base, nunca el navegador.
--   5. Trigger en la cola: registra el envío solo cuando el correo sale.
--   6. retry_notification(): conserva al proveedor como destinatario.
--
-- entity_type = 'order_supplier' (no 'order') para que «Reenviar notificación» de
-- la orden (TRY-106) no tome este correo.
-- Documentación: docs/notifications.md («Orden de compra al proveedor»).

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Evento
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.notification_outbox
    DROP CONSTRAINT IF EXISTS notification_outbox_event_chk;
ALTER TABLE public.notification_outbox
    ADD CONSTRAINT notification_outbox_event_chk CHECK (event_type IN (
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring',
        'storefront_order_created',
        'service_charge_generated', 'service_contract_expiring',
        'quote_sent_to_customer', 'purchase_order_sent_to_supplier', 'team_invitation', 'test'
    ));

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Registro de envíos (solo lectura para el cliente)
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.order_supplier_email (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    order_id    UUID NOT NULL REFERENCES public."order"(id) ON DELETE CASCADE,
    recipient   TEXT NOT NULL,
    actor_name  TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.order_supplier_email IS
    'Envíos de una orden de compra al proveedor que sí salieron. Lo escribe un trigger de la cola; nadie desde el cliente (TRY-145).';

CREATE INDEX IF NOT EXISTS idx_order_supplier_email_order   ON public.order_supplier_email (order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_supplier_email_company ON public.order_supplier_email (company_id);

ALTER TABLE public.order_supplier_email ENABLE ROW LEVEL SECURITY;

CREATE POLICY order_supplier_email_select ON public.order_supplier_email
    FOR SELECT TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
-- Solo lectura: sin políticas ni permisos de escritura.
REVOKE ALL ON public.order_supplier_email FROM anon, authenticated;
GRANT SELECT ON public.order_supplier_email TO authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Datos del formulario
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.purchase_order_email_defaults(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order public."order"%ROWTYPE;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id;
    IF v_order.id IS NULL OR NOT public.user_belongs_to_company(v_order.company_id) THEN
        RAISE EXCEPTION 'Orden no encontrada' USING ERRCODE = '42501';
    END IF;

    RETURN jsonb_build_object(
        'enabled', EXISTS (
            SELECT 1 FROM public.notification_settings s
            WHERE s.company_id = v_order.company_id AND s.active IS NOT FALSE AND s.enabled
        ),
        'recipient', (SELECT NULLIF(btrim(p.email), '') FROM public.partner p WHERE p.id = v_order.partner_id)
    );
END;
$$;

COMMENT ON FUNCTION public.purchase_order_email_defaults(UUID) IS
    'Correo sugerido del proveedor y si la empresa tiene activo el envío por correo (TRY-145).';

REVOKE ALL ON FUNCTION public.purchase_order_email_defaults(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_order_email_defaults(UUID) TO authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Encolar el correo
-- ────────────────────────────────────────────────────────────────────────────
-- Quita enlaces de los textos libres de la orden: el servidor de Flowbit lo
-- comparten todas las empresas y no debe servir para mandar enlaces a terceros.
CREATE OR REPLACE FUNCTION public._email_strip_links(p_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT NULLIF(btrim(regexp_replace(COALESCE(p_text, ''), '(https?://|www\.)[^[:space:]]*', '[enlace omitido]', 'gi')), '');
$$;

REVOKE ALL ON FUNCTION public._email_strip_links(TEXT) FROM PUBLIC, anon, authenticated;

/**
 * Encola el correo de una orden de compra confirmada. Lo puede usar cualquier
 * miembro del equipo, igual que la cotización. Devuelve el id del aviso.
 *
 * Topes: 3 por hora por orden y 30 por hora por empresa. El asunto es fijo y el
 * mensaje no admite enlaces. Las notas internas de la orden nunca se envían.
 */
CREATE OR REPLACE FUNCTION public.purchase_order_send_email(
    p_order_id  UUID,
    p_recipient TEXT,
    p_message   TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order     public."order"%ROWTYPE;
    v_recipient TEXT := lower(btrim(COALESCE(p_recipient, '')));
    v_message   TEXT := NULLIF(btrim(COALESCE(p_message, '')), '');
    v_name      TEXT;
    v_count     INTEGER;
    v_lines     JSONB;
    v_id        UUID;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id FOR UPDATE;

    IF v_order.id IS NULL OR NOT public.user_belongs_to_company(v_order.company_id) THEN
        RAISE EXCEPTION 'Orden no encontrada' USING ERRCODE = '42501';
    END IF;
    IF v_order.order_type <> 'purchase' OR v_order.order_state <> 'posted' OR NOT COALESCE(v_order.active, true) THEN
        RAISE EXCEPTION 'Solo se envían órdenes de compra confirmadas y sin archivar.'
            USING ERRCODE = '22023', HINT = 'order_not_sendable';
    END IF;

    IF length(v_recipient) > 254
       OR v_recipient !~ '^[^[:space:]@<>(),;:"\[\]]+@[^[:space:]@<>(),;:"\[\]]+\.[^[:space:]@<>(),;:"\[\]]{2,}$' THEN
        RAISE EXCEPTION 'Escribe un correo válido para el proveedor.'
            USING ERRCODE = '22023', HINT = 'invalid_recipient';
    END IF;
    IF length(v_message) > 1000 THEN
        RAISE EXCEPTION 'El mensaje admite hasta 1000 caracteres.'
            USING ERRCODE = '22023', HINT = 'message_too_long';
    END IF;
    IF v_message ~* '(https?://|www\.)' THEN
        RAISE EXCEPTION 'El mensaje no puede llevar enlaces.'
            USING ERRCODE = '22023', HINT = 'message_has_links';
    END IF;

    SELECT count(*) INTO v_count FROM public.order_line l WHERE l.order_id = v_order.id;
    IF v_count = 0 OR v_count > 200 THEN
        RAISE EXCEPTION 'Por correo se envían órdenes de 1 a 200 líneas. Esta tiene %.', v_count
            USING ERRCODE = '22023', HINT = 'invalid_line_count';
    END IF;

    -- Un owner o admin decide si salen correos a nombre de la empresa.
    IF NOT EXISTS (
        SELECT 1 FROM public.notification_settings s
        WHERE s.company_id = v_order.company_id AND s.active IS NOT FALSE AND s.enabled
    ) THEN
        RAISE EXCEPTION 'El envío por correo está desactivado. Un owner o admin lo activa en Sistema → Notificaciones.'
            USING ERRCODE = '22023', HINT = 'notifications_disabled';
    END IF;

    IF (SELECT count(*) FROM public.notification_outbox o
        WHERE o.entity_type = 'order_supplier' AND o.entity_id = v_order.id
          AND o.created_at > now() - interval '1 hour') >= 3 THEN
        RAISE EXCEPTION 'Ya enviaste esta orden varias veces en la última hora. Espera un poco e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'order_email_rate_limited';
    END IF;
    IF (SELECT count(*) FROM public.notification_outbox o
        WHERE o.company_id = v_order.company_id AND o.event_type = 'purchase_order_sent_to_supplier'
          AND o.created_at > now() - interval '1 hour') >= 30 THEN
        RAISE EXCEPTION 'Tu empresa envió muchas órdenes de compra en la última hora. Espera un poco e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'company_email_rate_limited';
    END IF;

    SELECT jsonb_agg(jsonb_build_object(
        -- El código del proveedor; si no se capturó, el de la empresa.
        'sku', COALESCE(s.supplier_sku, NULLIF(btrim(p.sku), '')),
        'description', left(public._email_strip_links(l.description), 300),
        'quantity', l.quantity,
        'uom', u.code,
        'unit_price', l.unit_price,
        'discount_percent', COALESCE(l.discount_percent, 0),
        'subtotal', COALESCE(l.subtotal, 0)
    ) ORDER BY l.sequence, l.created_at, l.id)
    INTO v_lines
    FROM public.order_line l
    LEFT JOIN public.product p ON p.id = l.product_id
    LEFT JOIN public.product_uom u ON u.id = l.uom_id
    LEFT JOIN LATERAL (
        SELECT NULLIF(btrim(ps.supplier_sku), '') AS supplier_sku
        FROM public.product_supplier ps
        WHERE ps.company_id = v_order.company_id AND ps.product_id = l.product_id
          AND ps.partner_id = v_order.partner_id AND ps.active IS NOT FALSE
        LIMIT 1
    ) s ON true
    WHERE l.order_id = v_order.id;

    v_name := COALESCE(NULLIF(btrim(v_order.name), ''), 'Orden de compra');

    INSERT INTO public.notification_outbox (
        company_id, event_type, entity_type, entity_id, payload, recipients,
        status, created_by, updated_by
    ) VALUES (
        v_order.company_id, 'purchase_order_sent_to_supplier', 'order_supplier', v_order.id,
        jsonb_build_object(
            -- Para el historial de /admin/notifications.
            'headline', 'Orden de compra ' || v_name || ' enviada al proveedor',
            'path', '/admin/orders/' || v_order.id,
            'amount', COALESCE(v_order.amount_total, 0),
            'currency', COALESCE(NULLIF(btrim(v_order.currency), ''), public._notification_company_currency(v_order.company_id)),
            'purchase', jsonb_build_object(
                'name', v_name,
                'supplier', public._notification_order_customer(v_order),
                'order_date', v_order.order_date,
                'delivery_date', v_order.delivery_date,
                'payment_term', left(public._email_strip_links(v_order.payment_term), 100),
                'terms', left(public._email_strip_links(v_order.terms), 4000),
                'tax_included', COALESCE(v_order.tax_included, false),
                'amount_untaxed', COALESCE(v_order.amount_untaxed, 0),
                'amount_tax', COALESCE(v_order.amount_tax, 0),
                'message', v_message,
                'lines', v_lines
            ),
            'actor_name', public._quote_actor_name()
        ),
        ARRAY[v_recipient], 'pending', auth.uid(), auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.purchase_order_send_email(UUID, TEXT, TEXT) IS
    'Encola el correo de una orden de compra confirmada para su proveedor (equipo, máx. 3 por hora por orden). TRY-145.';

REVOKE ALL ON FUNCTION public.purchase_order_send_email(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_order_send_email(UUID, TEXT, TEXT) TO authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Registrar el envío cuando el correo sale
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.log_purchase_order_email_sent()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.order_supplier_email (company_id, order_id, recipient, actor_name, created_by)
    SELECT o.company_id, o.id, array_to_string(NEW.recipients, ', '),
           NULLIF(NEW.payload ->> 'actor_name', ''), NEW.created_by
    FROM public."order" o
    WHERE o.id = NEW.entity_id AND o.company_id = NEW.company_id;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    -- El correo ya salió: un fallo aquí no debe devolverlo a la cola.
    RAISE WARNING 'log_purchase_order_email_sent: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.log_purchase_order_email_sent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS log_purchase_order_email_sent ON public.notification_outbox;
CREATE TRIGGER log_purchase_order_email_sent
    AFTER UPDATE OF status ON public.notification_outbox
    FOR EACH ROW
    WHEN (NEW.event_type = 'purchase_order_sent_to_supplier' AND NEW.status = 'sent' AND OLD.status IS DISTINCT FROM 'sent')
    EXECUTE FUNCTION public.log_purchase_order_email_sent();

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Reintentar sin cambiar al proveedor
-- ────────────────────────────────────────────────────────────────────────────
-- Igual que en 20261229120000 más la rama de `purchase_order_sent_to_supplier`.
CREATE OR REPLACE FUNCTION public.retry_notification(p_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row        public.notification_outbox%ROWTYPE;
    v_recipients TEXT[];
BEGIN
    SELECT * INTO v_row FROM public.notification_outbox o WHERE o.id = p_id;

    IF v_row.id IS NULL OR NOT public.is_company_admin(v_row.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_row.status NOT IN ('failed', 'skipped') THEN
        RETURN false;
    END IF;

    IF v_row.event_type = 'quote_sent_to_customer' THEN
        -- El enlace guardado debe seguir abriendo una cotización que se pueda responder.
        IF NOT EXISTS (
            SELECT 1 FROM public."order" o
            WHERE o.id = v_row.entity_id
              AND o.quote_token = v_row.payload #>> '{quote,token}'
              AND public._quote_effective_status(o.quote_status, o.order_state, o.quote_valid_until) = 'shared'
        ) THEN
            RAISE EXCEPTION 'La cotización ya no está vigente. Envíala de nuevo desde la orden.'
                USING ERRCODE = '22023', HINT = 'quote_not_active';
        END IF;
        v_recipients := v_row.recipients;
    ELSIF v_row.event_type = 'team_invitation' THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.rel_partner_company r
            WHERE r.id = v_row.entity_id AND r.company_id = v_row.company_id
              AND r.relationship_type = 'team' AND r.invitation_status = 'pending' AND r.is_active
        ) THEN
            RAISE EXCEPTION 'Esta invitación ya no está pendiente.'
                USING ERRCODE = '22023', HINT = 'invitation_not_pending';
        END IF;
        v_recipients := v_row.recipients;
    ELSIF v_row.event_type = 'purchase_order_sent_to_supplier' THEN
        IF NOT EXISTS (
            SELECT 1 FROM public."order" o
            WHERE o.id = v_row.entity_id AND o.company_id = v_row.company_id
              AND o.order_type = 'purchase' AND o.order_state = 'posted' AND COALESCE(o.active, true)
        ) THEN
            RAISE EXCEPTION 'La orden de compra ya no está confirmada, o se archivó.'
                USING ERRCODE = '22023', HINT = 'order_not_sendable';
        END IF;
        v_recipients := v_row.recipients;
    ELSE
        v_recipients := public._notification_recipients(v_row.company_id);
    END IF;

    UPDATE public.notification_outbox
    SET status = CASE WHEN cardinality(v_recipients) = 0 THEN 'skipped' ELSE 'pending' END,
        recipients = v_recipients,
        attempts = 0,
        last_error = CASE WHEN cardinality(v_recipients) = 0
                          THEN 'Sin destinatarios: agrega un correo a la empresa o a la lista de destinatarios.' END,
        next_attempt_at = now(),
        locked_at = NULL,
        updated_by = auth.uid()
    WHERE id = p_id;
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_notification(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retry_notification(UUID) TO authenticated;
