-- Servicios (TRY-172): avisos y resumen.
--
-- La orden de cada cargo recurrente nace en borrador: si nadie la revisa y la confirma, no se
-- cobra. Y un contrato que vence sin que nadie lo note se pierde sin renovar. Esta migración:
--
--   1. Suma dos eventos a los avisos por correo (TRY-35): `service_charge_generated` y
--      `service_contract_expiring`. Entran en los eventos por defecto de las empresas que
--      configuren sus avisos desde ahora; las que ya tienen fila los activan en /admin/notifications.
--   2. Cargo generado: trigger sobre el historial del servicio (`service_contract_event`, de solo
--      inserción). Una vez por cargo; traga sus errores, así que nunca rompe la generación.
--   3. Contrato por vencer: `enqueue_expiring_service_contract_notifications()`, que pg_cron llama
--      cada hora. Usa los días de aviso de cada servicio (`expiry_notice_days`) y el día de la
--      empresa. Una vez por servicio y fecha de fin: si se renueva, vuelve a avisar.
--   4. `service_contract_summary()`: ingreso recurrente mensual, servicios por vencer y cargos por
--      revisar, para el listado, el dashboard y la campana. Sin SECURITY DEFINER: manda el RLS.
--
-- No hay tablas ni columnas nuevas. Documentación: docs/notifications.md y docs/specs/services.md.

-- ═══════════════════════════════════════════════════════════════════
-- 1. Catálogo de eventos
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE public.notification_settings
    DROP CONSTRAINT IF EXISTS notification_settings_events_chk;
ALTER TABLE public.notification_settings
    ADD CONSTRAINT notification_settings_events_chk CHECK (enabled_events <@ ARRAY[
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring',
        'storefront_order_created',
        'service_charge_generated', 'service_contract_expiring'
    ]::TEXT[]);

ALTER TABLE public.notification_settings
    ALTER COLUMN enabled_events SET DEFAULT ARRAY[
        'payment_received', 'approval_submitted', 'approval_decided', 'expense_created',
        'quote_accepted', 'storefront_order_created',
        'service_charge_generated', 'service_contract_expiring'
    ]::TEXT[];

ALTER TABLE public.notification_outbox
    DROP CONSTRAINT IF EXISTS notification_outbox_event_chk;
ALTER TABLE public.notification_outbox
    ADD CONSTRAINT notification_outbox_event_chk CHECK (event_type IN (
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring',
        'storefront_order_created',
        'service_charge_generated', 'service_contract_expiring',
        'quote_sent_to_customer', 'team_invitation', 'test'
    ));

-- Servicios por fecha de fin (avisos y resumen).
CREATE INDEX IF NOT EXISTS idx_service_contract_open_end_date
    ON public.service_contract (end_date)
    WHERE status IN ('active', 'paused');

-- ═══════════════════════════════════════════════════════════════════
-- 2. Datos comunes del correo de un servicio (internas)
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public._notification_partner_name(p_partner_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.name), ''))
    FROM public.partner p WHERE p.id = p_partner_id;
$$;

REVOKE ALL ON FUNCTION public._notification_partner_name(UUID) FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 3. Cargo generado: hay una orden por revisar
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.notify_on_service_charge_generated()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract;
    v_order    public."order"%ROWTYPE;
    v_customer TEXT;
    v_seller   TEXT;
    v_name     TEXT;
    v_start    DATE;
    v_end      DATE;
BEGIN
    SELECT * INTO v_contract FROM public.service_contract WHERE id = NEW.service_contract_id;
    SELECT * INTO v_order FROM public."order" WHERE id = (NEW.details->>'order_id')::UUID;
    -- La empresa sale del servicio, no del evento.
    IF v_contract.id IS NULL OR v_order.id IS NULL OR v_order.company_id <> v_contract.company_id THEN
        RETURN NULL;
    END IF;

    v_customer := public._notification_partner_name(v_contract.partner_id);
    v_seller   := public._notification_partner_name(v_contract.salesperson_partner_id);
    v_name     := COALESCE(NULLIF(btrim(v_order.name), ''), 'Orden');
    v_start    := (NEW.details->>'period_start')::DATE;
    v_end      := (NEW.details->>'period_end')::DATE;

    PERFORM public._enqueue_notification(
        v_contract.company_id,
        'service_charge_generated',
        'order',
        v_order.id,
        jsonb_build_object(
            'headline', 'Cargo por revisar del servicio ' || v_contract.contract_number
                        || COALESCE(' · ' || v_customer, ''),
            'amount', COALESCE(v_order.amount_total, 0),
            'currency', COALESCE(NULLIF(btrim(v_order.currency), ''), public._notification_company_currency(v_contract.company_id)),
            'details', public._jsonb_compact(jsonb_build_array(
                jsonb_build_object('label', 'Servicio', 'value', v_contract.contract_number || ' · ' || v_contract.name),
                CASE WHEN v_customer IS NOT NULL THEN jsonb_build_object('label', 'Cliente', 'value', v_customer) END,
                CASE WHEN v_start IS NOT NULL AND v_end IS NOT NULL
                     THEN jsonb_build_object('label', 'Periodo', 'value',
                              'Del ' || public._service_contract_date_label(v_start)
                              || ' al ' || public._service_contract_date_label(v_end)) END,
                jsonb_build_object('label', 'Orden', 'value', v_name || ' (borrador)'),
                CASE WHEN v_order.payment_due_date IS NOT NULL
                     THEN jsonb_build_object('label', 'Vence el pago', 'value', public._service_contract_date_label(v_order.payment_due_date)) END,
                CASE WHEN v_seller IS NOT NULL THEN jsonb_build_object('label', 'Vendedor', 'value', v_seller) END,
                jsonb_build_object('label', 'Siguiente paso', 'value', 'Revisa la orden y confírmala para cobrar este periodo.')
            )),
            'path', '/admin/orders/' || v_order.id
        ),
        -- Una vez por cargo; regenerar un cargo cancelado es otro evento y avisa de nuevo.
        'service_charge:' || NEW.id
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_on_service_charge_generated: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_service_charge_generated() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_service_charge_generated_email ON public.service_contract_event;
CREATE TRIGGER notify_service_charge_generated_email
    AFTER INSERT ON public.service_contract_event
    FOR EACH ROW
    WHEN (NEW.event_type = 'charge_generated')
    EXECUTE FUNCTION public.notify_on_service_charge_generated();

-- ═══════════════════════════════════════════════════════════════════
-- 4. Contrato por vencer
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.enqueue_expiring_service_contract_notifications(p_limit INTEGER DEFAULT 200)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    -- Un día de margen: «hoy» depende de la zona horaria de cada empresa y se decide por servicio.
    v_horizon  DATE := (now() AT TIME ZONE 'UTC')::DATE + 1;
    v_contract public.service_contract;
    v_today    DATE;
    v_left     INTEGER;
    v_when     TEXT;
    v_customer TEXT;
    v_seller   TEXT;
    v_amount   NUMERIC;
    v_count    INTEGER := 0;
BEGIN
    FOR v_contract IN
        SELECT c.*
        FROM public.service_contract c
        JOIN public.notification_settings s
          ON s.company_id = c.company_id
         AND s.active IS NOT FALSE
         AND s.enabled
         AND 'service_contract_expiring' = ANY (s.enabled_events)
        WHERE c.status IN ('active', 'paused')
          AND c.active
          AND c.end_date <= v_horizon + c.expiry_notice_days
          AND NOT EXISTS (
              SELECT 1 FROM public.notification_outbox n
              WHERE n.dedupe_key = 'service_expiring:' || c.id || ':' || c.end_date
          )
        ORDER BY c.end_date, c.id
        LIMIT GREATEST(COALESCE(p_limit, 200), 1)
    LOOP
        BEGIN
            v_today := public.service_contract_today(v_contract.company_id);
            v_left  := v_contract.end_date - v_today;
            -- Ya venció (lo termina el proceso de cargos) o todavía no entra en su ventana de aviso.
            CONTINUE WHEN v_left < 0 OR v_left > v_contract.expiry_notice_days;

            v_when := CASE v_left WHEN 0 THEN 'vence hoy' WHEN 1 THEN 'vence mañana'
                                  ELSE 'vence en ' || v_left || ' días' END;
            v_customer := public._notification_partner_name(v_contract.partner_id);
            v_seller   := public._notification_partner_name(v_contract.salesperson_partner_id);

            SELECT COALESCE(sum(l.quantity * l.unit_price), 0) INTO v_amount
            FROM public.service_contract_line l
            WHERE l.service_contract_id = v_contract.id AND l.active
              AND (l.valid_from IS NULL OR l.valid_from <= v_today)
              AND (l.valid_to IS NULL OR l.valid_to >= v_today);

            IF public._enqueue_notification(
                v_contract.company_id,
                'service_contract_expiring',
                'service_contract',
                v_contract.id,
                jsonb_build_object(
                    'headline', 'El servicio ' || v_contract.contract_number
                                || COALESCE(' de ' || v_customer, '') || ' ' || v_when,
                    'amount', v_amount,
                    'currency', COALESCE(NULLIF(btrim(v_contract.currency), ''), public._notification_company_currency(v_contract.company_id)),
                    'details', public._jsonb_compact(jsonb_build_array(
                        jsonb_build_object('label', 'Servicio', 'value', v_contract.contract_number || ' · ' || v_contract.name),
                        CASE WHEN v_customer IS NOT NULL THEN jsonb_build_object('label', 'Cliente', 'value', v_customer) END,
                        jsonb_build_object('label', 'Termina el', 'value', public._service_contract_date_label(v_contract.end_date)),
                        jsonb_build_object('label', 'Importe', 'value', 'Por periodo, sin impuestos'),
                        CASE WHEN v_contract.status = 'paused'
                             THEN jsonb_build_object('label', 'Estado', 'value', 'Pausado') END,
                        CASE WHEN v_seller IS NOT NULL THEN jsonb_build_object('label', 'Vendedor', 'value', v_seller) END,
                        jsonb_build_object('label', 'Siguiente paso', 'value', 'Habla con el cliente y renueva el servicio desde su ficha; si no, terminará en esa fecha.')
                    )),
                    'path', '/admin/services/' || v_contract.id
                ),
                'service_expiring:' || v_contract.id || ':' || v_contract.end_date
            ) IS NOT NULL THEN
                v_count := v_count + 1;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'enqueue_expiring_service_contract_notifications (%): % (%)', v_contract.id, SQLERRM, SQLSTATE;
        END;
    END LOOP;

    RETURN v_count;
END;
$$;

COMMENT ON FUNCTION public.enqueue_expiring_service_contract_notifications(INTEGER) IS
    'Encola el aviso de los servicios que entran en su ventana de vencimiento. La llama pg_cron; nadie desde el cliente.';

REVOKE ALL ON FUNCTION public.enqueue_expiring_service_contract_notifications(INTEGER) FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 5. Resumen: ingreso recurrente, por vencer y cargos por revisar
-- ═══════════════════════════════════════════════════════════════════
-- Ingreso recurrente mensual de un importe por periodo: un año son 52 semanas o 12 meses.
CREATE OR REPLACE FUNCTION public.service_contract_monthly_amount(p_amount NUMERIC, p_period TEXT, p_interval INTEGER)
RETURNS NUMERIC LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
    -- Se multiplica antes de dividir, para que 12,000 al año den 1,000 exactos.
    SELECT COALESCE(p_amount, 0) * CASE p_period WHEN 'weekly' THEN 52 ELSE 1 END
         / (GREATEST(COALESCE(p_interval, 1), 1) * CASE p_period WHEN 'monthly' THEN 1 ELSE 12 END);
$$;

-- `p_today` es el día de quien consulta (el mismo que usa el listado). Con `p_salesperson_partner_id`
-- «por vencer» y «cargos por revisar» se limitan a los servicios de esa persona (la campana de un miembro).
CREATE OR REPLACE FUNCTION public.service_contract_summary(
    p_company_id UUID,
    p_today DATE DEFAULT NULL,
    p_salesperson_partner_id UUID DEFAULT NULL
)
RETURNS JSONB LANGUAGE sql STABLE
SET search_path = public
AS $$
    WITH params AS (
        SELECT COALESCE(p_today, CURRENT_DATE) AS today
    ),
    contracts AS (
        SELECT c.* FROM public.service_contract c
        WHERE c.company_id = p_company_id AND c.active
    ),
    recurring AS (
        SELECT c.currency,
               count(DISTINCT c.id) AS contracts,
               round(sum(public.service_contract_monthly_amount(
                   l.quantity * l.unit_price, c.billing_period, c.billing_interval)), 2) AS amount
        FROM contracts c
        CROSS JOIN params
        JOIN public.service_contract_line l
          ON l.service_contract_id = c.id AND l.active
         AND (l.valid_from IS NULL OR l.valid_from <= params.today)
         AND (l.valid_to IS NULL OR l.valid_to >= params.today)
        WHERE c.status = 'active'
        GROUP BY c.currency
    ),
    expiring AS (
        SELECT c.id, c.contract_number, c.name, c.end_date, c.status,
               COALESCE(NULLIF(btrim(p.display_name), ''), p.name) AS partner_name
        FROM contracts c
        CROSS JOIN params
        LEFT JOIN public.partner p ON p.id = c.partner_id
        WHERE c.status IN ('active', 'paused')
          AND c.end_date BETWEEN params.today AND params.today + c.expiry_notice_days
          AND (p_salesperson_partner_id IS NULL OR c.salesperson_partner_id = p_salesperson_partner_id)
    ),
    pending AS (
        SELECT ch.id, ch.period_start, ch.period_end,
               o.id AS order_id, o.name AS order_name, COALESCE(o.amount_total, 0) AS amount_total, o.currency,
               c.id AS contract_id, c.contract_number, c.name AS contract_name,
               COALESCE(NULLIF(btrim(p.display_name), ''), p.name) AS partner_name
        FROM public.service_contract_charge ch
        JOIN public.service_contract c ON c.id = ch.service_contract_id
        JOIN public."order" o ON o.id = ch.order_id
        LEFT JOIN public.partner p ON p.id = c.partner_id
        WHERE ch.company_id = p_company_id
          AND ch.status = 'generated'
          AND o.order_state = 'draft'
          AND COALESCE(o.active, true)
          AND (p_salesperson_partner_id IS NULL OR c.salesperson_partner_id = p_salesperson_partner_id)
    )
    SELECT jsonb_build_object(
        'active_count', (SELECT count(*) FROM contracts WHERE status = 'active'),
        'recurring', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                'currency', r.currency, 'amount', r.amount, 'contracts', r.contracts)
                ORDER BY r.amount DESC, r.currency) FROM recurring r), '[]'::jsonb),
        'expiring_count', (SELECT count(*) FROM expiring),
        'expiring', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.end_date, e.contract_number)
                              FROM (SELECT * FROM expiring ORDER BY end_date, contract_number LIMIT 5) e), '[]'::jsonb),
        'pending_count', (SELECT count(*) FROM pending),
        'pending', COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.period_start, q.contract_number)
                             FROM (SELECT * FROM pending ORDER BY period_start, contract_number LIMIT 5) q), '[]'::jsonb)
    );
$$;

COMMENT ON FUNCTION public.service_contract_summary(UUID, DATE, UUID) IS
    'Ingreso recurrente mensual (solo servicios activos, sin impuestos, por moneda), servicios por vencer y cargos cuya orden sigue en borrador. Se ejecuta con los permisos de quien consulta.';

REVOKE ALL ON FUNCTION public.service_contract_monthly_amount(NUMERIC, TEXT, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.service_contract_summary(UUID, DATE, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_contract_monthly_amount(NUMERIC, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.service_contract_summary(UUID, DATE, UUID) TO authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 6. pg_cron: el aviso de vencimiento, cada hora (el día cambia a distinta hora en cada empresa)
-- ═══════════════════════════════════════════════════════════════════
DO $do$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron')
       OR EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
        BEGIN
            CREATE EXTENSION IF NOT EXISTS pg_cron;
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        BEGIN
            PERFORM cron.unschedule('service-expiry-notices');
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        PERFORM cron.schedule('service-expiry-notices', '23 * * * *',
                              'SELECT public.enqueue_expiring_service_contract_notifications()');
    END IF;
END
$do$;
