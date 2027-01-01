-- Servicios (TRY-170): generación de cargos recurrentes.
--
-- Cada periodo de un servicio activo se cobra con una orden de venta en borrador, por adelantado
-- (el día que inicia el periodo). `service_contract_charge` guarda un renglón por periodo y su
-- UNIQUE (service_contract_id, period_start) hace la generación idempotente.
--
--   · generate_service_charges()            proceso programado (pg_cron, cada hora). Interno.
--   · generate_service_contract_charge(id)  «Generar ahora», owner/admin.
--   · regenerate_service_contract_charge(id) vuelve a crear la orden de un cargo cancelado, owner/admin.
--
-- Las órdenes generadas conservan `origin = 'dashboard'`: se reconocen por `service_contract_id`.
-- Un canal propio cambiaría el reporte de ventas por canal y queda fuera de esta fase.

-- ═══════════════════════════════════════════════════════════════════
-- 1. La orden de un cargo recurrente no se desliga de su servicio
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.order_service_contract_before_write()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_trusted BOOLEAN := auth.uid() IS NULL
                         OR current_setting('flowbit.service_contract_sync', true) IS NOT DISTINCT FROM 'on';
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.service_contract_id IS NOT DISTINCT FROM OLD.service_contract_id THEN
        RETURN NEW;
    END IF;
    -- pg_trigger_depth() > 1: ON DELETE SET NULL al borrar el servicio, no es una edición.
    IF TG_OP = 'UPDATE' AND NOT v_trusted AND pg_trigger_depth() <= 1
       AND EXISTS (SELECT 1 FROM public.service_contract_charge ch WHERE ch.order_id = OLD.id) THEN
        RAISE EXCEPTION 'Esta orden es un cargo recurrente: no se desliga de su servicio';
    END IF;
    IF NEW.service_contract_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF NEW.order_type <> 'sale' THEN
        RAISE EXCEPTION 'Solo una orden de venta se liga a un servicio';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.service_contract c
                   WHERE c.id = NEW.service_contract_id AND c.company_id = NEW.company_id) THEN
        RAISE EXCEPTION 'El servicio no es de esta empresa' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.order_service_contract_before_write() FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 2. La orden de un periodo
-- ═══════════════════════════════════════════════════════════════════
-- «15 ene 2027», sin depender del idioma de la sesión.
CREATE OR REPLACE FUNCTION public._service_contract_date_label(p_date DATE)
RETURNS TEXT LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
    SELECT EXTRACT(DAY FROM p_date)::INTEGER::TEXT || ' '
        || (ARRAY['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'])[EXTRACT(MONTH FROM p_date)::INTEGER]
        || ' ' || EXTRACT(YEAR FROM p_date)::INTEGER::TEXT;
$$;

REVOKE ALL ON FUNCTION public._service_contract_date_label(DATE) FROM PUBLIC, anon, authenticated;

-- Crea la orden de venta en borrador de un periodo, con los conceptos vigentes el día que inicia.
-- No valida permisos: solo la llaman las funciones de esta migración.
CREATE OR REPLACE FUNCTION public._service_contract_create_order(
    p_contract_id UUID, p_period_start DATE, p_period_end DATE
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract;
    v_order_id UUID;
    v_seller   UUID;
    v_creator  UUID := public.current_user_partner_row_id();
BEGIN
    SELECT * INTO v_contract FROM public.service_contract WHERE id = p_contract_id;
    IF v_contract.id IS NULL THEN
        RAISE EXCEPTION 'Servicio no encontrado';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.service_contract_line l
        WHERE l.service_contract_id = p_contract_id AND l.active
          AND (l.valid_from IS NULL OR l.valid_from <= p_period_start)
          AND (l.valid_to IS NULL OR l.valid_to >= p_period_start)
    ) THEN
        RAISE EXCEPTION 'El servicio no tiene conceptos vigentes para el periodo que inicia el %',
            public._service_contract_date_label(p_period_start);
    END IF;

    -- El vendedor del servicio, si sigue en el equipo.
    SELECT r.partner_id INTO v_seller
    FROM public.rel_partner_company r
    WHERE r.company_id = v_contract.company_id
      AND r.partner_id = v_contract.salesperson_partner_id
      AND r.relationship_type = 'team'
      AND r.invitation_status = 'accepted'
      AND r.is_active
    LIMIT 1;

    PERFORM set_config('flowbit.order_salesperson', 'on', true);
    INSERT INTO public."order" (
        company_id, order_type, partner_id, created_by_partner_id, salesperson_partner_id, order_state,
        order_date, payment_due_date, currency, tax_included, reference, notes,
        service_contract_id, created_by, updated_by
    ) VALUES (
        v_contract.company_id, 'sale', v_contract.partner_id, v_creator, v_seller, 'draft',
        p_period_start, p_period_start + v_contract.payment_term_days, v_contract.currency, false,
        v_contract.contract_number,
        'Servicio ' || v_contract.contract_number || ' · ' || v_contract.name
            || ' · periodo del ' || public._service_contract_date_label(p_period_start)
            || ' al ' || public._service_contract_date_label(p_period_end),
        p_contract_id, auth.uid(), auth.uid()
    )
    RETURNING id INTO v_order_id;
    PERFORM set_config('flowbit.order_salesperson', 'off', true);

    INSERT INTO public.order_line (order_id, product_id, description, quantity, unit_price, tax_rate, uom_id, sequence)
    SELECT v_order_id, l.product_id, l.description, l.quantity, l.unit_price, l.tax_rate, p.uom_id,
           (row_number() OVER (ORDER BY l.is_base_rate DESC, l.sequence, l.created_at, l.id))::INTEGER * 10
    FROM public.service_contract_line l
    JOIN public.product p ON p.id = l.product_id
    WHERE l.service_contract_id = p_contract_id AND l.active
      AND (l.valid_from IS NULL OR l.valid_from <= p_period_start)
      AND (l.valid_to IS NULL OR l.valid_to >= p_period_start);

    RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public._service_contract_create_order(UUID, DATE, DATE) FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 3. Cargos pendientes de un servicio
-- ═══════════════════════════════════════════════════════════════════
-- Genera los periodos que ya iniciaron (hasta p_max por llamada) y mueve el próximo corte.
-- Devuelve las órdenes creadas. Un periodo que ya tiene cargo se salta: correrla dos veces no duplica.
CREATE OR REPLACE FUNCTION public._service_contract_generate_due(p_id UUID, p_max INTEGER DEFAULT 12)
RETURNS UUID[] LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract;
    v_today    DATE;
    v_index    INTEGER;
    v_start    DATE;
    v_end      DATE;
    v_charge   UUID;
    v_order    UUID;
    v_name     TEXT;
    v_amount   NUMERIC;
    v_orders   UUID[] := '{}';
    v_next     DATE;
BEGIN
    SELECT * INTO v_contract FROM public.service_contract WHERE id = p_id FOR UPDATE;
    IF v_contract.id IS NULL OR v_contract.status <> 'active' OR v_contract.next_charge_date IS NULL THEN
        RETURN v_orders;
    END IF;

    v_today := public.service_contract_today(v_contract.company_id);
    v_index := public.service_contract_period_index_from(
        v_contract.start_date, v_contract.billing_period, v_contract.billing_interval, v_contract.next_charge_date);

    LOOP
        v_start := public.service_contract_period_start(
            v_contract.start_date, v_contract.billing_period, v_contract.billing_interval, v_index);
        EXIT WHEN v_start > v_today OR v_start > v_contract.end_date
               OR cardinality(v_orders) >= GREATEST(COALESCE(p_max, 12), 1);
        v_end := public.service_contract_period_start(
            v_contract.start_date, v_contract.billing_period, v_contract.billing_interval, v_index + 1) - 1;

        v_charge := NULL;
        INSERT INTO public.service_contract_charge
            (company_id, service_contract_id, period_start, period_end, created_by, updated_by)
        VALUES (v_contract.company_id, p_id, v_start, v_end, auth.uid(), auth.uid())
        ON CONFLICT (service_contract_id, period_start) DO NOTHING
        RETURNING id INTO v_charge;

        IF v_charge IS NOT NULL THEN
            v_order := public._service_contract_create_order(p_id, v_start, v_end);
            SELECT o.name, COALESCE(o.amount_untaxed, 0) INTO v_name, v_amount FROM public."order" o WHERE o.id = v_order;
            UPDATE public.service_contract_charge SET order_id = v_order, amount_untaxed = v_amount WHERE id = v_charge;
            PERFORM public._service_contract_log(p_id, 'charge_generated',
                jsonb_build_object('period_start', v_start, 'period_end', v_end, 'order_id', v_order,
                                   'order_name', v_name, 'amount_untaxed', v_amount));
            v_orders := v_orders || v_order;
        END IF;

        v_index := v_index + 1;
    END LOOP;

    -- Sin más periodos dentro de la vigencia no hay próximo corte; el servicio termina al pasar su fecha de fin.
    v_next := CASE WHEN v_start > v_contract.end_date THEN NULL ELSE v_start END;
    IF v_next IS DISTINCT FROM v_contract.next_charge_date THEN
        PERFORM set_config('flowbit.service_contract_sync', 'on', true);
        UPDATE public.service_contract SET next_charge_date = v_next WHERE id = p_id;
        PERFORM set_config('flowbit.service_contract_sync', 'off', true);
    END IF;

    RETURN v_orders;
END;
$$;

REVOKE ALL ON FUNCTION public._service_contract_generate_due(UUID, INTEGER) FROM PUBLIC, anon, authenticated;

-- Termina un servicio cuya vigencia ya pasó y que no tiene periodos por generar.
CREATE OR REPLACE FUNCTION public._service_contract_end_due(p_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract;
BEGIN
    SELECT * INTO v_contract FROM public.service_contract WHERE id = p_id FOR UPDATE;
    IF v_contract.id IS NULL
       OR v_contract.status NOT IN ('active', 'paused')
       OR v_contract.end_date >= public.service_contract_today(v_contract.company_id)
       OR (v_contract.status = 'active' AND v_contract.next_charge_date IS NOT NULL) THEN
        RETURN false;
    END IF;

    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    UPDATE public.service_contract
       SET status = 'ended', next_charge_date = NULL, paused_at = NULL
     WHERE id = p_id;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    PERFORM public._service_contract_log(p_id, 'ended', jsonb_build_object('end_date', v_contract.end_date));
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public._service_contract_end_due(UUID) FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 4. Proceso programado
-- ═══════════════════════════════════════════════════════════════════
-- Recorre los servicios activos con corte vencido. Un servicio que falla no detiene a los demás:
-- su error queda en el historial (una vez al día) y se reintenta en la siguiente corrida.
CREATE OR REPLACE FUNCTION public.generate_service_charges(p_limit INTEGER DEFAULT 500)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    -- Un día de margen: «hoy» depende de la zona horaria de cada empresa y se decide por servicio.
    v_horizon   DATE := (now() AT TIME ZONE 'UTC')::DATE + 1;
    v_row       RECORD;
    v_orders    UUID[];
    v_message   TEXT;
    v_contracts INTEGER := 0;
    v_charges   INTEGER := 0;
    v_failed    INTEGER := 0;
    v_ended     INTEGER := 0;
BEGIN
    FOR v_row IN
        SELECT c.id FROM public.service_contract c
        WHERE c.status = 'active' AND c.next_charge_date IS NOT NULL AND c.next_charge_date <= v_horizon
        ORDER BY c.next_charge_date, c.id
        LIMIT GREATEST(COALESCE(p_limit, 500), 1)
    LOOP
        BEGIN
            v_orders := public._service_contract_generate_due(v_row.id);
            IF cardinality(v_orders) > 0 THEN
                v_contracts := v_contracts + 1;
                v_charges := v_charges + cardinality(v_orders);
            END IF;
        EXCEPTION WHEN OTHERS THEN
            GET STACKED DIAGNOSTICS v_message = MESSAGE_TEXT;
            v_failed := v_failed + 1;
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM public.service_contract_event e
                    WHERE e.service_contract_id = v_row.id AND e.event_type = 'charge_failed'
                      AND e.created_at > now() - INTERVAL '20 hours'
                      AND e.details->>'error' = left(v_message, 500)
                ) THEN
                    PERFORM public._service_contract_log(v_row.id, 'charge_failed',
                        jsonb_build_object('error', left(v_message, 500)));
                END IF;
            EXCEPTION WHEN OTHERS THEN
                NULL;
            END;
        END;
    END LOOP;

    FOR v_row IN
        SELECT c.id FROM public.service_contract c
        WHERE c.status IN ('active', 'paused') AND c.end_date < v_horizon
        ORDER BY c.end_date, c.id
        LIMIT GREATEST(COALESCE(p_limit, 500), 1)
    LOOP
        BEGIN
            IF public._service_contract_end_due(v_row.id) THEN
                v_ended := v_ended + 1;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_failed := v_failed + 1;
        END;
    END LOOP;

    RETURN jsonb_build_object('contracts', v_contracts, 'charges', v_charges, 'ended', v_ended, 'failed', v_failed);
END;
$$;

COMMENT ON FUNCTION public.generate_service_charges(INTEGER) IS
    'Genera las órdenes de los periodos que ya iniciaron y termina los servicios vencidos. La llama pg_cron; nadie desde el cliente.';

REVOKE ALL ON FUNCTION public.generate_service_charges(INTEGER) FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 5. «Generar ahora» y regenerar un cargo cancelado (solo owner/admin)
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.generate_service_contract_charge(p_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract := public._service_contract_for_admin(p_id);
    v_orders   UUID[];
BEGIN
    IF NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_contract.status <> 'active' THEN
        RAISE EXCEPTION 'Solo un servicio activo genera cargos';
    END IF;

    v_orders := public._service_contract_generate_due(p_id);
    PERFORM public._service_contract_end_due(p_id);

    RETURN jsonb_build_object(
        'generated', cardinality(v_orders),
        'order_ids', to_jsonb(v_orders),
        'next_charge_date', (SELECT c.next_charge_date FROM public.service_contract c WHERE c.id = p_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.regenerate_service_contract_charge(p_charge_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_charge   public.service_contract_charge;
    v_contract public.service_contract;
    v_order    UUID;
    v_name     TEXT;
    v_amount   NUMERIC;
BEGIN
    SELECT * INTO v_charge FROM public.service_contract_charge WHERE id = p_charge_id FOR UPDATE;
    IF v_charge.id IS NULL OR NOT public.is_company_admin(v_charge.company_id) THEN
        RAISE EXCEPTION 'Solo el owner o un administrador puede hacer esto con el servicio' USING ERRCODE = '42501';
    END IF;
    v_contract := public._service_contract_for_admin(v_charge.service_contract_id);

    IF v_charge.status <> 'cancelled' THEN
        RAISE EXCEPTION 'Este cargo ya tiene su orden';
    END IF;
    IF v_contract.status NOT IN ('active', 'paused', 'ended') THEN
        RAISE EXCEPTION 'El servicio está cancelado: ya no genera cargos';
    END IF;

    v_order := public._service_contract_create_order(v_contract.id, v_charge.period_start, v_charge.period_end);
    SELECT o.name, COALESCE(o.amount_untaxed, 0) INTO v_name, v_amount FROM public."order" o WHERE o.id = v_order;
    UPDATE public.service_contract_charge
       SET status = 'generated', order_id = v_order, amount_untaxed = v_amount, updated_by = auth.uid()
     WHERE id = p_charge_id;

    PERFORM public._service_contract_log(v_contract.id, 'charge_generated',
        jsonb_build_object('period_start', v_charge.period_start, 'period_end', v_charge.period_end,
                           'order_id', v_order, 'order_name', v_name, 'amount_untaxed', v_amount,
                           'regenerated', true));

    RETURN jsonb_build_object('order_id', v_order, 'charge_id', p_charge_id);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_service_contract_charge(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.regenerate_service_contract_charge(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_service_contract_charge(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.regenerate_service_contract_charge(UUID) TO authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 6. El cargo sigue a su orden
-- ═══════════════════════════════════════════════════════════════════
-- Orden cancelada o borrada: el cargo queda cancelado y se puede regenerar. Si la orden se reabre,
-- el cargo vuelve a generado. Un fallo aquí nunca rompe la operación sobre la orden.
CREATE OR REPLACE FUNCTION public.service_contract_charge_follow_order()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order  RECORD;
    v_charge RECORD;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_order := OLD;
    ELSE
        v_order := NEW;
    END IF;

    BEGIN
        IF TG_OP = 'DELETE' OR (NEW.order_state = 'cancel' AND OLD.order_state <> 'cancel') THEN
            FOR v_charge IN
                UPDATE public.service_contract_charge
                   SET status = 'cancelled'
                 WHERE order_id = v_order.id AND status = 'generated'
                RETURNING service_contract_id, period_start, period_end
            LOOP
                PERFORM public._service_contract_log(v_charge.service_contract_id, 'charge_cancelled',
                    jsonb_build_object('period_start', v_charge.period_start, 'period_end', v_charge.period_end,
                                       'order_id', v_order.id, 'order_name', v_order.name,
                                       'order_deleted', TG_OP = 'DELETE'));
            END LOOP;
        ELSIF OLD.order_state = 'cancel' AND NEW.order_state <> 'cancel' THEN
            UPDATE public.service_contract_charge
               SET status = 'generated'
             WHERE order_id = v_order.id AND status = 'cancelled';
        END IF;
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.service_contract_charge_follow_order() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_order_service_charge_state ON public."order";
CREATE TRIGGER trg_order_service_charge_state
    AFTER UPDATE OF order_state ON public."order"
    FOR EACH ROW
    WHEN (OLD.service_contract_id IS NOT NULL AND OLD.order_state IS DISTINCT FROM NEW.order_state)
    EXECUTE FUNCTION public.service_contract_charge_follow_order();

DROP TRIGGER IF EXISTS trg_order_service_charge_delete ON public."order";
CREATE TRIGGER trg_order_service_charge_delete
    BEFORE DELETE ON public."order"
    FOR EACH ROW
    WHEN (OLD.service_contract_id IS NOT NULL)
    EXECUTE FUNCTION public.service_contract_charge_follow_order();

-- ═══════════════════════════════════════════════════════════════════
-- 7. pg_cron: cada hora, para que el cargo salga en las primeras horas del día de cada empresa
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
            PERFORM cron.unschedule('service-charges');
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
        PERFORM cron.schedule('service-charges', '17 * * * *', 'SELECT public.generate_service_charges()');
    END IF;
END
$do$;
