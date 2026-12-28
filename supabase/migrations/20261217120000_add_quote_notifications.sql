-- ════════════════════════════════════════════════════════════════════════════
-- Avisos de cotizaciones: aceptada, rechazada y por vencer (TRY-124)
-- ════════════════════════════════════════════════════════════════════════════
-- Las cotizaciones en línea (TRY-29) se aceptan o rechazan en /q/{token}, pero
-- el equipo solo se enteraba al abrir la orden (o por la campana). Esta
-- migración suma un grupo «Ventas» a los avisos por correo (TRY-35):
--
--   1. Tres eventos nuevos en los CHECK de notification_settings y
--      notification_outbox: quote_accepted, quote_rejected, quote_expiring.
--      «Cotización aceptada» entra en los eventos por defecto de las empresas
--      que configuren sus avisos a partir de ahora; las que ya tienen fila
--      los activan en /admin/notifications.
--   2. Trigger sobre order_quote_event (bitácora de solo inserción): encola
--      aceptada / rechazada. Traga sus errores: un aviso nunca rompe la
--      respuesta del cliente.
--   3. enqueue_expiring_quote_notifications(): RPC de servicio que el
--      despacho programado (/api/notifications/dispatch) llama antes de
--      enviar. Encola una vez por cotización y vigencia (dedupe_key) las
--      cotizaciones compartidas que vencen en los próximos días.
--
-- No hay tablas ni columnas nuevas: los tipos generados no cambian.
-- Documentación: docs/notifications.md y docs/sales-flow-analysis.md §9.

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Catálogo de eventos
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.notification_settings
    DROP CONSTRAINT IF EXISTS notification_settings_events_chk;
ALTER TABLE public.notification_settings
    ADD CONSTRAINT notification_settings_events_chk CHECK (enabled_events <@ ARRAY[
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring'
    ]::TEXT[]);

ALTER TABLE public.notification_settings
    ALTER COLUMN enabled_events SET DEFAULT ARRAY[
        'payment_received', 'approval_submitted', 'approval_decided', 'expense_created', 'quote_accepted'
    ]::TEXT[];

ALTER TABLE public.notification_outbox
    DROP CONSTRAINT IF EXISTS notification_outbox_event_chk;
ALTER TABLE public.notification_outbox
    ADD CONSTRAINT notification_outbox_event_chk CHECK (event_type IN (
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring', 'test'
    ));

-- Búsqueda de cotizaciones compartidas por vigencia (despacho y campana).
CREATE INDEX IF NOT EXISTS idx_order_quote_shared_valid_until
    ON public."order" (quote_valid_until)
    WHERE quote_status = 'shared' AND quote_valid_until IS NOT NULL;


-- ────────────────────────────────────────────────────────────────────────────
-- 2. Datos comunes del correo de una cotización (interna)
-- ────────────────────────────────────────────────────────────────────────────
/** Cliente de la orden: nombre del contacto o el capturado en la orden. */
CREATE OR REPLACE FUNCTION public._notification_order_customer(p_order public."order")
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (SELECT COALESCE(NULLIF(btrim(p.display_name), ''), p.name)
         FROM public.partner p WHERE p.id = p_order.partner_id),
        NULLIF(btrim(p_order.customer_name), '')
    );
$$;

REVOKE ALL ON FUNCTION public._notification_order_customer(public."order") FROM PUBLIC, anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 3. Aceptada / rechazada (trigger sobre la bitácora)
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.notify_on_order_quote_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order    public."order"%ROWTYPE;
    v_customer TEXT;
    v_event    TEXT;
    v_name     TEXT;
BEGIN
    IF NEW.event_type NOT IN ('accepted', 'rejected') THEN
        RETURN NULL;
    END IF;

    -- El company_id sale de la orden, no del evento.
    SELECT * INTO v_order FROM public."order" WHERE id = NEW.order_id;
    IF v_order.id IS NULL THEN
        RETURN NULL;
    END IF;

    v_event    := CASE WHEN NEW.event_type = 'accepted' THEN 'quote_accepted' ELSE 'quote_rejected' END;
    v_customer := public._notification_order_customer(v_order);
    v_name     := COALESCE(NULLIF(btrim(v_order.name), ''), 'Cotización');

    PERFORM public._enqueue_notification(
        v_order.company_id,
        v_event,
        'order',
        v_order.id,
        jsonb_build_object(
            'headline', CASE WHEN v_event = 'quote_accepted'
                             THEN 'Cotización ' || v_name || ' aceptada'
                             ELSE 'Cotización ' || v_name || ' rechazada' END,
            'amount', COALESCE(v_order.amount_total, 0),
            'currency', COALESCE(NULLIF(btrim(v_order.currency), ''), public._notification_company_currency(v_order.company_id)),
            'details', public._jsonb_compact(jsonb_build_array(
                jsonb_build_object('label', 'Orden', 'value', v_name),
                CASE WHEN v_customer IS NOT NULL THEN jsonb_build_object('label', 'Cliente', 'value', v_customer) END,
                CASE WHEN NULLIF(btrim(COALESCE(NEW.actor_name, '')), '') IS NOT NULL
                     THEN jsonb_build_object('label', 'Respondió', 'value', NEW.actor_name) END,
                CASE WHEN NULLIF(btrim(COALESCE(NEW.note, '')), '') IS NOT NULL
                     THEN jsonb_build_object('label', CASE WHEN v_event = 'quote_rejected' THEN 'Motivo' ELSE 'Comentario' END,
                                             'value', left(NEW.note, 500)) END,
                CASE WHEN v_event = 'quote_accepted'
                     THEN jsonb_build_object('label', 'Siguiente paso', 'value', 'La orden quedó confirmada: surtir y cobrar.') END
            )),
            'path', '/admin/orders/' || v_order.id
        ),
        'order_quote_event:' || NEW.id
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_on_order_quote_event: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_order_quote_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_order_quote_event_email ON public.order_quote_event;
CREATE TRIGGER notify_order_quote_event_email
    AFTER INSERT ON public.order_quote_event
    FOR EACH ROW EXECUTE FUNCTION public.notify_on_order_quote_event();


-- ────────────────────────────────────────────────────────────────────────────
-- 4. Por vencer (RPC de servicio, lo llama el despacho programado)
-- ────────────────────────────────────────────────────────────────────────────
/**
 * Encola «Cotización por vencer» para las cotizaciones compartidas, en
 * borrador y sin respuesta cuya vigencia termina entre hoy y hoy + p_days.
 * Solo empresas con el evento activo. Una vez por cotización y vigencia: si
 * el equipo la vuelve a compartir con otra fecha, se avisa de nuevo.
 * Devuelve cuántos avisos encoló.
 */
CREATE OR REPLACE FUNCTION public.enqueue_expiring_quote_notifications(p_days INTEGER DEFAULT 3)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_days     INTEGER := LEAST(GREATEST(COALESCE(p_days, 3), 0), 30);
    v_order    public."order"%ROWTYPE;
    v_customer TEXT;
    v_name     TEXT;
    v_left     INTEGER;
    v_when     TEXT;
    v_count    INTEGER := 0;
BEGIN
    FOR v_order IN
        SELECT o.*
        FROM public."order" o
        JOIN public.notification_settings s
          ON s.company_id = o.company_id
         AND s.active IS NOT FALSE
         AND s.enabled
         AND 'quote_expiring' = ANY (s.enabled_events)
        WHERE o.quote_status = 'shared'
          AND o.order_state = 'draft'
          AND COALESCE(o.active, true)
          AND o.quote_valid_until BETWEEN CURRENT_DATE AND CURRENT_DATE + v_days
          AND NOT EXISTS (
              SELECT 1 FROM public.notification_outbox n
              WHERE n.dedupe_key = 'quote_expiring:' || o.id || ':' || o.quote_valid_until
          )
        ORDER BY o.quote_valid_until
        LIMIT 200
    LOOP
        BEGIN
            v_customer := public._notification_order_customer(v_order);
            v_name     := COALESCE(NULLIF(btrim(v_order.name), ''), 'Cotización');
            v_left     := v_order.quote_valid_until - CURRENT_DATE;
            v_when     := CASE v_left WHEN 0 THEN 'vence hoy' WHEN 1 THEN 'vence mañana'
                                      ELSE 'vence en ' || v_left || ' días' END;

            IF public._enqueue_notification(
                v_order.company_id,
                'quote_expiring',
                'order',
                v_order.id,
                jsonb_build_object(
                    'headline', 'La cotización ' || v_name || ' ' || v_when,
                    'amount', COALESCE(v_order.amount_total, 0),
                    'currency', COALESCE(NULLIF(btrim(v_order.currency), ''), public._notification_company_currency(v_order.company_id)),
                    'details', public._jsonb_compact(jsonb_build_array(
                        jsonb_build_object('label', 'Orden', 'value', v_name),
                        CASE WHEN v_customer IS NOT NULL THEN jsonb_build_object('label', 'Cliente', 'value', v_customer) END,
                        jsonb_build_object('label', 'Vigente hasta', 'value', to_char(v_order.quote_valid_until, 'DD/MM/YYYY')),
                        CASE WHEN v_order.quote_viewed_at IS NULL
                             THEN jsonb_build_object('label', 'Estado', 'value', 'El cliente aún no la abre')
                             ELSE jsonb_build_object('label', 'Estado', 'value', 'El cliente la abrió y no ha respondido') END,
                        jsonb_build_object('label', 'Siguiente paso', 'value', 'Da seguimiento al cliente o extiende la vigencia compartiéndola de nuevo.')
                    )),
                    'path', '/admin/orders/' || v_order.id
                ),
                'quote_expiring:' || v_order.id || ':' || v_order.quote_valid_until
            ) IS NOT NULL THEN
                v_count := v_count + 1;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'enqueue_expiring_quote_notifications (%): % (%)', v_order.id, SQLERRM, SQLSTATE;
        END;
    END LOOP;

    RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_expiring_quote_notifications(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_expiring_quote_notifications(INTEGER) TO service_role;

COMMENT ON FUNCTION public.enqueue_expiring_quote_notifications(INTEGER) IS
    'Encola avisos de cotizaciones por vencer (TRY-124). Solo service_role: lo llama /api/notifications/dispatch.';
