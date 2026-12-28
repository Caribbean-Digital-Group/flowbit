-- ════════════════════════════════════════════════════════════════════════════
-- Enviar la cotización por correo al cliente (TRY-127)
-- ════════════════════════════════════════════════════════════════════════════
-- El enlace de la cotización (TRY-29) se copiaba o se mandaba por WhatsApp.
-- Ahora también sale por correo, con el servidor que la empresa ya configuró
-- para sus avisos (TRY-35).
--
--   1. Evento de la cola `quote_sent_to_customer`. No está en el catálogo de
--      avisos que se encienden (notification_settings): lo dispara una persona.
--   2. order_quote_email_defaults(): correo sugerido y si el envío está activo.
--   3. order_quote_send_email(): valida y encola. Destinatario, vigencia,
--      mensaje y límites se revisan aquí, no en el navegador.
--   4. Trigger en la cola: cuando el correo sale, queda «Enviada por correo» en
--      la bitácora de la cotización. Un envío fallido no se registra como enviado.
--   5. retry_notification(): conserva el destinatario de estos correos. Antes
--      ponía siempre los destinatarios internos de la empresa.
--
-- entity_type = 'order_quote' (no 'order') para que «Reenviar notificación» de
-- la orden (TRY-106) no tome este correo ni lo cuente en su límite.
--
-- No hay tablas ni columnas nuevas; hay dos RPC nuevos.
-- Documentación: docs/notifications.md y docs/sales-flow-analysis.md §9.

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Eventos
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.notification_outbox
    DROP CONSTRAINT IF EXISTS notification_outbox_event_chk;
ALTER TABLE public.notification_outbox
    ADD CONSTRAINT notification_outbox_event_chk CHECK (event_type IN (
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring',
        'quote_sent_to_customer', 'test'
    ));

ALTER TABLE public.order_quote_event
    DROP CONSTRAINT IF EXISTS order_quote_event_event_type_check;
ALTER TABLE public.order_quote_event
    ADD CONSTRAINT order_quote_event_event_type_check
    CHECK (event_type IN ('shared', 'viewed', 'accepted', 'rejected', 'revoked', 'emailed'));


-- ────────────────────────────────────────────────────────────────────────────
-- 2. Datos para el formulario
-- ────────────────────────────────────────────────────────────────────────────
/**
 * {enabled, recipient}. `notification_settings` solo la leen owner/admin, así
 * que un miembro no podría saber de otra forma si el envío está activo.
 */
CREATE OR REPLACE FUNCTION public.order_quote_email_defaults(p_order_id UUID)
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
        'recipient', COALESCE(
            NULLIF(btrim(v_order.customer_email), ''),
            (SELECT NULLIF(btrim(p.email), '') FROM public.partner p WHERE p.id = v_order.partner_id)
        )
    );
END;
$$;

COMMENT ON FUNCTION public.order_quote_email_defaults(UUID) IS
    'Correo sugerido del cliente y si la empresa tiene activo el envío por correo (TRY-127).';

REVOKE ALL ON FUNCTION public.order_quote_email_defaults(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_quote_email_defaults(UUID) TO authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 3. Encolar el correo
-- ────────────────────────────────────────────────────────────────────────────
/**
 * Encola el correo de una cotización compartida y vigente. Lo puede usar quien
 * puede compartirla (cualquier miembro del equipo). Devuelve el id del aviso.
 *
 * El correo sale hacia terceros y, por defecto, con el servidor compartido de
 * Flowbit: por eso el asunto es fijo, el mensaje no admite enlaces y hay tope
 * por cotización (3 por hora) y por empresa (30 por hora).
 */
CREATE OR REPLACE FUNCTION public.order_quote_send_email(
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
    v_id        UUID;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id FOR UPDATE;

    IF v_order.id IS NULL OR NOT public.user_belongs_to_company(v_order.company_id) THEN
        RAISE EXCEPTION 'Orden no encontrada' USING ERRCODE = '42501';
    END IF;
    IF v_order.order_type <> 'sale' OR v_order.quote_token IS NULL
       OR NOT COALESCE(v_order.active, true)
       OR public._quote_effective_status(v_order.quote_status, v_order.order_state, v_order.quote_valid_until) IS DISTINCT FROM 'shared' THEN
        RAISE EXCEPTION 'Solo se envían cotizaciones compartidas y vigentes. Compártela o actualiza su vigencia.'
            USING ERRCODE = '22023', HINT = 'quote_not_active';
    END IF;

    IF length(v_recipient) > 254
       OR v_recipient !~ '^[^[:space:]@<>(),;:"\[\]]+@[^[:space:]@<>(),;:"\[\]]+\.[^[:space:]@<>(),;:"\[\]]{2,}$' THEN
        RAISE EXCEPTION 'Escribe un correo válido para el cliente.'
            USING ERRCODE = '22023', HINT = 'invalid_recipient';
    END IF;
    IF length(v_message) > 1000 THEN
        RAISE EXCEPTION 'El mensaje admite hasta 1000 caracteres.'
            USING ERRCODE = '22023', HINT = 'message_too_long';
    END IF;
    IF v_message ~* '(https?://|www\.)' THEN
        RAISE EXCEPTION 'El mensaje no puede llevar enlaces: el de la cotización ya va incluido.'
            USING ERRCODE = '22023', HINT = 'message_has_links';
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
        WHERE o.entity_type = 'order_quote' AND o.entity_id = v_order.id
          AND o.created_at > now() - interval '1 hour') >= 3 THEN
        RAISE EXCEPTION 'Ya enviaste esta cotización varias veces en la última hora. Espera un poco e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'quote_email_rate_limited';
    END IF;
    IF (SELECT count(*) FROM public.notification_outbox o
        WHERE o.company_id = v_order.company_id AND o.event_type = 'quote_sent_to_customer'
          AND o.created_at > now() - interval '1 hour') >= 30 THEN
        RAISE EXCEPTION 'Tu empresa envió muchas cotizaciones en la última hora. Espera un poco e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'company_email_rate_limited';
    END IF;

    v_name := COALESCE(NULLIF(btrim(v_order.name), ''), 'Cotización');

    INSERT INTO public.notification_outbox (
        company_id, event_type, entity_type, entity_id, payload, recipients,
        status, created_by, updated_by
    ) VALUES (
        v_order.company_id, 'quote_sent_to_customer', 'order_quote', v_order.id,
        jsonb_build_object(
            -- Para el historial de /admin/notifications.
            'headline', 'Cotización ' || v_name || ' enviada al cliente',
            'path', '/admin/orders/' || v_order.id,
            -- Lo que ve el cliente: sin costos ni márgenes.
            'amount', COALESCE(v_order.amount_total, 0),
            'currency', COALESCE(NULLIF(btrim(v_order.currency), ''), public._notification_company_currency(v_order.company_id)),
            'quote', jsonb_build_object(
                'name', v_name,
                'token', v_order.quote_token,
                'valid_until', v_order.quote_valid_until,
                'customer', public._notification_order_customer(v_order),
                'message', v_message
            ),
            'actor_name', public._quote_actor_name()
        ),
        ARRAY[v_recipient], 'pending', auth.uid(), auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.order_quote_send_email(UUID, TEXT, TEXT) IS
    'Encola el correo con el enlace de una cotización compartida y vigente (equipo, máx. 3 por hora por cotización). TRY-127.';

REVOKE ALL ON FUNCTION public.order_quote_send_email(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.order_quote_send_email(UUID, TEXT, TEXT) TO authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 4. Bitácora de la cotización, cuando el correo sale
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.log_quote_email_sent()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.order_quote_event (company_id, order_id, event_type, actor_name, note, created_by)
    SELECT o.company_id, o.id, 'emailed', NULLIF(NEW.payload ->> 'actor_name', ''),
           array_to_string(NEW.recipients, ', '), NEW.created_by
    FROM public."order" o
    WHERE o.id = NEW.entity_id;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    -- El correo ya salió: un fallo aquí no debe devolverlo a la cola.
    RAISE WARNING 'log_quote_email_sent: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.log_quote_email_sent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS log_quote_email_sent ON public.notification_outbox;
CREATE TRIGGER log_quote_email_sent
    AFTER UPDATE OF status ON public.notification_outbox
    FOR EACH ROW
    WHEN (NEW.event_type = 'quote_sent_to_customer' AND NEW.status = 'sent' AND OLD.status IS DISTINCT FROM 'sent')
    EXECUTE FUNCTION public.log_quote_email_sent();


-- ────────────────────────────────────────────────────────────────────────────
-- 5. Reintentar sin cambiar el destinatario del cliente
-- ────────────────────────────────────────────────────────────────────────────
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
