-- TRY-168 · Servicios (1/6): contratos de un cliente con cobro recurrente.
--
-- Un servicio (`service_contract`) es un contrato que la empresa cobra cada semana, mes o año mientras
-- dure. Cada cobro será una orden de venta ligada con `order.service_contract_id` (la generación llega
-- en TRY-170). Esta migración deja el modelo, los permisos y el ciclo de vida:
--
--   · `product.is_rate` marca un producto como tarifa de servicio.
--   · `service_type` es el catálogo de tipos de servicio.
--   · `service_contract_line` guarda lo que se cobra cada periodo: una tarifa base y cargos extra. El
--     precio se copia al contrato; un cambio de tarifa cierra la línea vigente y abre otra con fecha.
--   · `service_contract_charge` tendrá un renglón por periodo cobrado; su UNIQUE hace idempotente la
--     generación.
--   · `service_contract_event` es el historial, de solo lectura.
--
-- Todo el equipo ve los servicios y crea borradores; solo owner/admin los activa, cambia la tarifa,
-- pausa, reanuda, renueva y cancela, siempre por RPC. Se llaman `service_contract*` porque
-- `product_type = 'service'` ya existe y es otra cosa.
-- SPEC: docs/specs/services.md

-- ═══════════════════════════════════════════════════════════════════
-- 1. Tarifas: un producto con is_rate
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE public.product
    ADD COLUMN IF NOT EXISTS is_rate BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.product
    ADD CONSTRAINT product_rate_not_stockable_chk CHECK (NOT is_rate OR is_stockable IS NOT TRUE);

COMMENT ON COLUMN public.product.is_rate IS 'Tarifa de servicio: se puede elegir como tarifa base de un contrato. No lleva inventario.';

CREATE INDEX IF NOT EXISTS idx_product_is_rate ON public.product(company_id) WHERE is_rate;

-- ═══════════════════════════════════════════════════════════════════
-- 2. Catálogo de tipos de servicio
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.service_type (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    name        TEXT NOT NULL CHECK (btrim(name) <> ''),
    description TEXT,
    color       TEXT,
    -- Valores sugeridos al elegir el tipo en un servicio nuevo.
    default_billing_period   TEXT NOT NULL DEFAULT 'monthly'
        CHECK (default_billing_period IN ('weekly', 'monthly', 'yearly')),
    default_billing_interval INTEGER NOT NULL DEFAULT 1 CHECK (default_billing_interval BETWEEN 1 AND 24),
    default_rate_product_id  UUID REFERENCES public.product(id) ON DELETE SET NULL,

    active      BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    created_by  UUID DEFAULT auth.uid() REFERENCES auth.users(id),
    updated_by  UUID REFERENCES auth.users(id)
);

COMMENT ON TABLE public.service_type IS 'Catálogo de tipos de servicio (contratos con cobro recurrente).';

ALTER TABLE public.service_type ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_service_type_updated_at
    BEFORE UPDATE ON public.service_type
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_service_type_company ON public.service_type(company_id);
CREATE INDEX idx_service_type_active  ON public.service_type(active);
CREATE UNIQUE INDEX uq_service_type_name ON public.service_type(company_id, lower(btrim(name))) WHERE active;

CREATE POLICY service_type_select ON public.service_type
    FOR SELECT TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));

CREATE POLICY service_type_insert_admin ON public.service_type
    FOR INSERT TO authenticated
    WITH CHECK (public.is_company_admin(company_id));

CREATE POLICY service_type_update_admin ON public.service_type
    FOR UPDATE TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())))
    WITH CHECK (public.is_company_admin(company_id));

-- ═══════════════════════════════════════════════════════════════════
-- 3. El servicio (contrato)
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.service_contract (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    -- Vacío al crear = folio consecutivo de la empresa (CT-000001). Se puede escribir el del contrato firmado.
    contract_number TEXT NOT NULL DEFAULT '',
    name            TEXT NOT NULL CHECK (btrim(name) <> ''),
    partner_id      UUID NOT NULL REFERENCES public.partner(id) ON DELETE RESTRICT,
    salesperson_partner_id UUID REFERENCES public.partner(id) ON DELETE SET NULL,
    service_type_id UUID REFERENCES public.service_type(id) ON DELETE SET NULL,
    lead_id         UUID REFERENCES public.crm_lead(id) ON DELETE SET NULL,

    start_date      DATE NOT NULL,
    end_date        DATE NOT NULL,
    billing_period  TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_period IN ('weekly', 'monthly', 'yearly')),
    -- Cada cuántos periodos se cobra: 2 con 'weekly' es quincenal, 3 con 'monthly' es trimestral.
    billing_interval INTEGER NOT NULL DEFAULT 1 CHECK (billing_interval BETWEEN 1 AND 24),
    -- Próximo corte. Lo fijan los RPC y la generación de cargos, nunca el cliente.
    next_charge_date DATE,
    payment_term_days  INTEGER NOT NULL DEFAULT 0 CHECK (payment_term_days BETWEEN 0 AND 365),
    expiry_notice_days INTEGER NOT NULL DEFAULT 30 CHECK (expiry_notice_days BETWEEN 0 AND 365),
    currency        TEXT NOT NULL DEFAULT 'MXN',

    description     TEXT,
    terms           TEXT,
    internal_notes  TEXT,

    status          TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'active', 'paused', 'ended', 'cancelled')),
    paused_at       TIMESTAMPTZ,
    cancelled_at    TIMESTAMPTZ,
    cancel_reason   TEXT,

    active      BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    created_by  UUID DEFAULT auth.uid() REFERENCES auth.users(id),
    updated_by  UUID REFERENCES auth.users(id),

    CONSTRAINT service_contract_dates_chk CHECK (end_date >= start_date),
    CONSTRAINT uq_service_contract_number UNIQUE (company_id, contract_number)
);

COMMENT ON TABLE public.service_contract IS 'Servicio: contrato de un cliente que se cobra de forma recurrente con órdenes de venta.';
COMMENT ON COLUMN public.service_contract.status IS 'Solo cambia por RPC: activate/pause/resume/renew/cancel_service_contract.';
COMMENT ON COLUMN public.service_contract.next_charge_date IS 'Inicio del siguiente periodo por cobrar. No se escribe desde el cliente.';

ALTER TABLE public.service_contract ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_service_contract_updated_at
    BEFORE UPDATE ON public.service_contract
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_service_contract_company     ON public.service_contract(company_id);
CREATE INDEX idx_service_contract_active      ON public.service_contract(active);
CREATE INDEX idx_service_contract_partner     ON public.service_contract(partner_id);
CREATE INDEX idx_service_contract_salesperson ON public.service_contract(salesperson_partner_id);
CREATE INDEX idx_service_contract_type        ON public.service_contract(service_type_id);
CREATE INDEX idx_service_contract_lead        ON public.service_contract(lead_id);
CREATE INDEX idx_service_contract_due         ON public.service_contract(next_charge_date) WHERE status = 'active';

-- ═══════════════════════════════════════════════════════════════════
-- 4. Conceptos que se cobran cada periodo
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.service_contract_line (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- La toma un trigger del servicio.
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    service_contract_id UUID NOT NULL REFERENCES public.service_contract(id) ON DELETE CASCADE,

    product_id  UUID NOT NULL REFERENCES public.product(id) ON DELETE RESTRICT,
    description TEXT NOT NULL,
    quantity    NUMERIC(14,4) NOT NULL DEFAULT 1 CHECK (quantity > 0),
    -- Sin impuestos, en la moneda del servicio.
    unit_price  NUMERIC(14,2) NOT NULL CHECK (unit_price >= 0),
    tax_rate    NUMERIC(6,3) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 100),
    is_base_rate BOOLEAN NOT NULL DEFAULT false,
    sequence    INTEGER NOT NULL DEFAULT 10,
    -- Vigencia: la línea se cobra en los periodos que inician entre estas fechas. NULL = sin límite.
    valid_from  DATE,
    valid_to    DATE,

    active      BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    created_by  UUID DEFAULT auth.uid() REFERENCES auth.users(id),
    updated_by  UUID REFERENCES auth.users(id),

    CONSTRAINT service_contract_line_validity_chk
        CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from)
);

COMMENT ON TABLE public.service_contract_line IS 'Conceptos recurrentes de un servicio: la tarifa base y los cargos extra.';
COMMENT ON COLUMN public.service_contract_line.unit_price IS 'Precio pactado sin impuestos. No sigue al precio del producto.';

ALTER TABLE public.service_contract_line ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_service_contract_line_updated_at
    BEFORE UPDATE ON public.service_contract_line
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_service_contract_line_company  ON public.service_contract_line(company_id);
CREATE INDEX idx_service_contract_line_active   ON public.service_contract_line(active);
CREATE INDEX idx_service_contract_line_contract ON public.service_contract_line(service_contract_id);
CREATE INDEX idx_service_contract_line_product  ON public.service_contract_line(product_id);
-- Una sola tarifa base vigente por servicio.
CREATE UNIQUE INDEX uq_service_contract_line_base ON public.service_contract_line(service_contract_id)
    WHERE is_base_rate AND active AND valid_to IS NULL;

-- ═══════════════════════════════════════════════════════════════════
-- 5. Cargos por periodo e historial (solo lectura para el cliente)
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.service_contract_charge (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    service_contract_id UUID NOT NULL REFERENCES public.service_contract(id) ON DELETE CASCADE,

    period_start DATE NOT NULL,
    period_end   DATE NOT NULL,
    order_id     UUID REFERENCES public."order"(id) ON DELETE SET NULL,
    amount_untaxed NUMERIC(14,2) NOT NULL DEFAULT 0,
    status       TEXT NOT NULL DEFAULT 'generated' CHECK (status IN ('generated', 'cancelled')),

    active      BOOLEAN NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    created_by  UUID REFERENCES auth.users(id),
    updated_by  UUID REFERENCES auth.users(id),

    CONSTRAINT service_contract_charge_period_chk CHECK (period_end >= period_start),
    -- Un periodo se cobra una sola vez: la generación puede correr dos veces sin duplicar.
    CONSTRAINT uq_service_contract_charge_period UNIQUE (service_contract_id, period_start)
);

COMMENT ON TABLE public.service_contract_charge IS 'Un renglón por periodo cobrado de un servicio, con la orden de venta que lo cobra.';

ALTER TABLE public.service_contract_charge ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_service_contract_charge_updated_at
    BEFORE UPDATE ON public.service_contract_charge
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_service_contract_charge_company  ON public.service_contract_charge(company_id);
CREATE INDEX idx_service_contract_charge_active   ON public.service_contract_charge(active);
CREATE INDEX idx_service_contract_charge_order    ON public.service_contract_charge(order_id);

CREATE POLICY service_contract_charge_select ON public.service_contract_charge
    FOR SELECT TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));

CREATE TABLE IF NOT EXISTS public.service_contract_event (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    service_contract_id UUID NOT NULL REFERENCES public.service_contract(id) ON DELETE CASCADE,

    event_type  TEXT NOT NULL CHECK (event_type IN (
        'created', 'activated', 'rate_changed', 'line_added', 'line_changed',
        'paused', 'resumed', 'renewed', 'cancelled', 'ended',
        'charge_generated', 'charge_cancelled', 'charge_failed')),
    note        TEXT,
    details     JSONB NOT NULL DEFAULT '{}'::jsonb,
    actor_partner_id UUID REFERENCES public.partner(id) ON DELETE SET NULL,

    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  UUID REFERENCES auth.users(id)
);

COMMENT ON TABLE public.service_contract_event IS 'Historial de un servicio. Lo escriben los RPC y los triggers; nadie desde el cliente.';

ALTER TABLE public.service_contract_event ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_service_contract_event_company  ON public.service_contract_event(company_id);
CREATE INDEX idx_service_contract_event_contract ON public.service_contract_event(service_contract_id, created_at DESC);

CREATE POLICY service_contract_event_select ON public.service_contract_event
    FOR SELECT TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));

-- ═══════════════════════════════════════════════════════════════════
-- 6. Órdenes ligadas al servicio
-- ═══════════════════════════════════════════════════════════════════
ALTER TABLE public."order"
    ADD COLUMN IF NOT EXISTS service_contract_id UUID REFERENCES public.service_contract(id) ON DELETE SET NULL;

COMMENT ON COLUMN public."order".service_contract_id IS 'Servicio al que pertenece la orden: un cargo recurrente o una orden ligada a mano.';

CREATE INDEX IF NOT EXISTS idx_order_service_contract ON public."order"(service_contract_id)
    WHERE service_contract_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.order_service_contract_before_write()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.service_contract_id IS NULL
       OR (TG_OP = 'UPDATE' AND NEW.service_contract_id IS NOT DISTINCT FROM OLD.service_contract_id) THEN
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

CREATE TRIGGER trg_order_service_contract_before_write
    BEFORE INSERT OR UPDATE OF service_contract_id ON public."order"
    FOR EACH ROW EXECUTE FUNCTION public.order_service_contract_before_write();

REVOKE ALL ON FUNCTION public.order_service_contract_before_write() FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 7. Periodos de cobro (puro; su espejo en el cliente llega con TRY-170)
-- ═══════════════════════════════════════════════════════════════════
-- Inicio del periodo n (0 = el primero). Se calcula siempre desde la fecha de inicio, así un contrato
-- que empieza el 31 corta el último día de los meses cortos y vuelve al 31 en los largos.
CREATE OR REPLACE FUNCTION public.service_contract_period_start(
    p_start DATE, p_period TEXT, p_interval INTEGER, p_index INTEGER
)
RETURNS DATE LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
    SELECT CASE p_period
        WHEN 'weekly'  THEN p_start + (p_index * p_interval * 7)
        WHEN 'monthly' THEN (p_start + make_interval(months => p_index * p_interval))::DATE
        WHEN 'yearly'  THEN (p_start + make_interval(years => p_index * p_interval))::DATE
    END;
$$;

-- Primer periodo que inicia en p_date o después.
CREATE OR REPLACE FUNCTION public.service_contract_period_index_from(
    p_start DATE, p_period TEXT, p_interval INTEGER, p_date DATE
)
RETURNS INTEGER LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $$
DECLARE
    v_days  INTEGER := p_date - p_start;
    v_index INTEGER;
BEGIN
    IF v_days <= 0 THEN
        RETURN 0;
    END IF;
    -- Estimación por debajo; el ciclo ajusta los pocos periodos que falten.
    v_index := GREATEST(0, CASE p_period
        WHEN 'weekly'  THEN v_days / (7 * p_interval)
        WHEN 'monthly' THEN v_days / (31 * p_interval) - 1
        ELSE v_days / (366 * p_interval) - 1
    END);
    WHILE public.service_contract_period_start(p_start, p_period, p_interval, v_index) < p_date LOOP
        v_index := v_index + 1;
    END LOOP;
    RETURN v_index;
END;
$$;

-- «Hoy» de la empresa: la zona horaria de sus ajustes de RR. HH.; si no los tiene, la de México.
CREATE OR REPLACE FUNCTION public.service_contract_today(p_company_id UUID)
RETURNS DATE LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT (now() AT TIME ZONE COALESCE(
        (SELECT NULLIF(btrim(s.timezone), '') FROM public.hr_settings s WHERE s.company_id = p_company_id),
        'America/Mexico_City'))::DATE;
$$;

REVOKE ALL ON FUNCTION public.service_contract_period_start(DATE, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.service_contract_period_index_from(DATE, TEXT, INTEGER, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.service_contract_period_start(DATE, TEXT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.service_contract_period_index_from(DATE, TEXT, INTEGER, DATE) TO authenticated;
REVOKE ALL ON FUNCTION public.service_contract_today(UUID) FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 8. Historial
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public._service_contract_log(
    p_contract_id UUID, p_event TEXT, p_details JSONB DEFAULT '{}'::jsonb, p_note TEXT DEFAULT NULL
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.service_contract_event
        (company_id, service_contract_id, event_type, note, details, actor_partner_id, created_by)
    SELECT c.company_id, c.id, p_event, NULLIF(btrim(p_note), ''), COALESCE(p_details, '{}'::jsonb),
           public.current_user_partner_row_id(), auth.uid()
    FROM public.service_contract c WHERE c.id = p_contract_id;
END;
$$;

REVOKE ALL ON FUNCTION public._service_contract_log(UUID, TEXT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 9. Reglas del servicio al escribir
-- ═══════════════════════════════════════════════════════════════════
-- `flowbit.service_contract_sync` = 'on' lo ponen los RPC de esta migración (y merge_partner) para los
-- cambios que el cliente no puede hacer directo. Sin sesión (servidor, migraciones) también se confía.
CREATE OR REPLACE FUNCTION public.service_contract_before_write()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_trusted BOOLEAN := auth.uid() IS NULL
                         OR current_setting('flowbit.service_contract_sync', true) IS NOT DISTINCT FROM 'on';
    v_me      UUID;
    v_next    INTEGER;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NOT v_trusted THEN
            -- Un servicio nace en borrador y a nombre de quien lo crea.
            NEW.status := 'draft';
            NEW.next_charge_date := NULL;
            NEW.paused_at := NULL;
            NEW.cancelled_at := NULL;
            NEW.cancel_reason := NULL;
            NEW.created_by := auth.uid();
            NEW.updated_by := auth.uid();
            v_me := public.current_user_partner_row_id();
            IF NEW.salesperson_partner_id IS NULL THEN
                NEW.salesperson_partner_id := v_me;
            END IF;
            IF NEW.salesperson_partner_id IS DISTINCT FROM v_me AND NOT public.is_company_admin(NEW.company_id) THEN
                RAISE EXCEPTION 'Solo el owner o un administrador puede asignar el servicio a otro vendedor'
                    USING ERRCODE = '42501';
            END IF;
        END IF;
    ELSE
        IF NEW.company_id IS DISTINCT FROM OLD.company_id THEN
            RAISE EXCEPTION 'Un servicio no cambia de empresa';
        END IF;
        IF NOT v_trusted THEN
            NEW.created_by := OLD.created_by;
            IF (NEW.status, NEW.next_charge_date, NEW.paused_at, NEW.cancelled_at, NEW.cancel_reason)
               IS DISTINCT FROM (OLD.status, OLD.next_charge_date, OLD.paused_at, OLD.cancelled_at, OLD.cancel_reason) THEN
                RAISE EXCEPTION 'El estado de un servicio solo cambia con sus acciones (activar, pausar, renovar, cancelar)'
                    USING ERRCODE = '42501';
            END IF;
            IF OLD.status <> 'draft'
               AND (NEW.partner_id, NEW.start_date, NEW.end_date, NEW.billing_period, NEW.billing_interval, NEW.currency)
                   IS DISTINCT FROM
                   (OLD.partner_id, OLD.start_date, OLD.end_date, OLD.billing_period, OLD.billing_interval, OLD.currency) THEN
                RAISE EXCEPTION 'Cliente, vigencia, periodicidad y moneda solo se editan mientras el servicio está en borrador';
            END IF;
            IF NEW.salesperson_partner_id IS DISTINCT FROM OLD.salesperson_partner_id
               AND NOT (NEW.salesperson_partner_id IS NULL AND pg_trigger_depth() > 1)
               AND NOT public.is_company_admin(NEW.company_id) THEN
                RAISE EXCEPTION 'Solo el owner o un administrador puede cambiar el vendedor de un servicio'
                    USING ERRCODE = '42501';
            END IF;
            IF OLD.active AND NOT NEW.active AND OLD.status IN ('active', 'paused') THEN
                RAISE EXCEPTION 'Cancela el servicio antes de archivarlo';
            END IF;
        END IF;
    END IF;

    -- Referencias: todo es de la misma empresa y el vendedor es del equipo.
    IF TG_OP = 'INSERT' OR NEW.partner_id IS DISTINCT FROM OLD.partner_id THEN
        IF NOT EXISTS (SELECT 1 FROM public.rel_partner_company r
                       WHERE r.partner_id = NEW.partner_id AND r.company_id = NEW.company_id) THEN
            RAISE EXCEPTION 'El cliente no es un contacto de esta empresa' USING ERRCODE = '42501';
        END IF;
    END IF;
    IF NEW.salesperson_partner_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.salesperson_partner_id IS DISTINCT FROM OLD.salesperson_partner_id) THEN
        IF NOT EXISTS (SELECT 1 FROM public.rel_partner_company r
                       WHERE r.partner_id = NEW.salesperson_partner_id AND r.company_id = NEW.company_id
                         AND r.relationship_type = 'team' AND r.invitation_status = 'accepted' AND r.is_active) THEN
            RAISE EXCEPTION 'El vendedor debe ser una persona del equipo de la empresa';
        END IF;
    END IF;
    IF NEW.service_type_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.service_type_id IS DISTINCT FROM OLD.service_type_id)
       AND NOT EXISTS (SELECT 1 FROM public.service_type t
                       WHERE t.id = NEW.service_type_id AND t.company_id = NEW.company_id) THEN
        RAISE EXCEPTION 'El tipo de servicio no es de esta empresa' USING ERRCODE = '42501';
    END IF;
    IF NEW.lead_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.lead_id IS DISTINCT FROM OLD.lead_id)
       AND NOT EXISTS (SELECT 1 FROM public.crm_lead l
                       WHERE l.id = NEW.lead_id AND l.company_id = NEW.company_id) THEN
        RAISE EXCEPTION 'El lead no es de esta empresa' USING ERRCODE = '42501';
    END IF;

    -- Folio: consecutivo por empresa cuando llega vacío.
    NEW.contract_number := NULLIF(btrim(COALESCE(NEW.contract_number, '')), '');
    IF NEW.contract_number IS NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('service_contract_number:' || NEW.company_id::TEXT, 0));
        SELECT COALESCE(MAX(substring(c.contract_number FROM '^CT-(\d{1,9})$')::INTEGER), 0) + 1 INTO v_next
        FROM public.service_contract c WHERE c.company_id = NEW.company_id;
        NEW.contract_number := 'CT-' || lpad(v_next::TEXT, 6, '0');
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_service_contract_before_write
    BEFORE INSERT OR UPDATE ON public.service_contract
    FOR EACH ROW EXECUTE FUNCTION public.service_contract_before_write();

CREATE OR REPLACE FUNCTION public.service_contract_after_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public._service_contract_log(NEW.id, 'created',
        jsonb_build_object('contract_number', NEW.contract_number, 'lead_id', NEW.lead_id));
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_service_contract_after_insert
    AFTER INSERT ON public.service_contract
    FOR EACH ROW EXECUTE FUNCTION public.service_contract_after_insert();

REVOKE ALL ON FUNCTION public.service_contract_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.service_contract_after_insert() FROM PUBLIC, anon, authenticated;

-- Todo el equipo lee. Crear: cualquiera del equipo (el trigger lo deja en borrador). Editar: owner/admin,
-- o quien lo creó mientras siga en borrador. Sin DELETE: se archiva.
CREATE POLICY service_contract_select ON public.service_contract
    FOR SELECT TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));

CREATE POLICY service_contract_insert ON public.service_contract
    FOR INSERT TO authenticated
    WITH CHECK (public.user_belongs_to_company(company_id));

CREATE POLICY service_contract_update ON public.service_contract
    FOR UPDATE TO authenticated
    USING (
        company_id = ANY (ARRAY(SELECT public.my_admin_company_ids()))
        OR (company_id = ANY (ARRAY(SELECT public.my_company_ids()))
            AND status = 'draft' AND created_by = (SELECT auth.uid()))
    )
    WITH CHECK (
        public.is_company_admin(company_id)
        OR (public.user_belongs_to_company(company_id) AND status = 'draft' AND created_by = (SELECT auth.uid()))
    );

-- ═══════════════════════════════════════════════════════════════════
-- 10. Reglas de los conceptos al escribir
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.service_contract_line_before_write()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_trusted  BOOLEAN := auth.uid() IS NULL
                          OR current_setting('flowbit.service_contract_sync', true) IS NOT DISTINCT FROM 'on';
    v_contract public.service_contract;
    v_product  public.product;
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.service_contract_id IS DISTINCT FROM OLD.service_contract_id THEN
        RAISE EXCEPTION 'Un concepto no cambia de servicio';
    END IF;

    SELECT * INTO v_contract FROM public.service_contract WHERE id = NEW.service_contract_id;
    IF v_contract.id IS NULL THEN
        RAISE EXCEPTION 'El servicio no existe';
    END IF;
    NEW.company_id := v_contract.company_id;

    SELECT * INTO v_product FROM public.product WHERE id = NEW.product_id;
    IF v_product.id IS NULL OR v_product.company_id <> v_contract.company_id THEN
        RAISE EXCEPTION 'El producto no es de esta empresa' USING ERRCODE = '42501';
    END IF;
    IF NEW.is_base_rate AND NEW.active AND NOT v_product.is_rate THEN
        RAISE EXCEPTION 'La tarifa base debe ser un producto marcado como tarifa de servicio';
    END IF;

    IF NULLIF(btrim(COALESCE(NEW.description, '')), '') IS NULL THEN
        NEW.description := COALESCE(NULLIF(btrim(v_product.display_name), ''), v_product.name);
    END IF;

    IF NOT v_trusted THEN
        IF TG_OP = 'INSERT' THEN
            NEW.created_by := auth.uid();
        ELSE
            NEW.created_by := OLD.created_by;
        END IF;
        NEW.updated_by := auth.uid();

        IF v_contract.status = 'draft' THEN
            -- En borrador no hay vigencias: todo aplica desde el inicio.
            NEW.valid_from := NULL;
            NEW.valid_to := NULL;
        ELSIF v_contract.status = 'cancelled' THEN
            RAISE EXCEPTION 'Un servicio cancelado ya no se modifica';
        ELSIF NEW.is_base_rate OR (TG_OP = 'UPDATE' AND OLD.is_base_rate) THEN
            RAISE EXCEPTION 'La tarifa base de un servicio activo se cambia con «Cambiar tarifa»'
                USING ERRCODE = '42501';
        ELSE
            -- Cargos extra de un servicio ya activo: los cambia owner/admin (RLS) y queda en el historial.
            PERFORM public._service_contract_log(
                v_contract.id,
                CASE WHEN TG_OP = 'INSERT' THEN 'line_added' ELSE 'line_changed' END,
                jsonb_build_object('description', NEW.description, 'quantity', NEW.quantity,
                                   'unit_price', NEW.unit_price, 'active', NEW.active,
                                   'valid_from', NEW.valid_from, 'valid_to', NEW.valid_to));
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_service_contract_line_before_write
    BEFORE INSERT OR UPDATE ON public.service_contract_line
    FOR EACH ROW EXECUTE FUNCTION public.service_contract_line_before_write();

REVOKE ALL ON FUNCTION public.service_contract_line_before_write() FROM PUBLIC, anon, authenticated;

CREATE POLICY service_contract_line_select ON public.service_contract_line
    FOR SELECT TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));

CREATE POLICY service_contract_line_insert ON public.service_contract_line
    FOR INSERT TO authenticated
    WITH CHECK (
        public.is_company_admin(company_id)
        OR (public.user_belongs_to_company(company_id) AND EXISTS (
            SELECT 1 FROM public.service_contract c
            WHERE c.id = service_contract_id AND c.status = 'draft' AND c.created_by = (SELECT auth.uid())))
    );

CREATE POLICY service_contract_line_update ON public.service_contract_line
    FOR UPDATE TO authenticated
    USING (
        company_id = ANY (ARRAY(SELECT public.my_admin_company_ids()))
        OR (company_id = ANY (ARRAY(SELECT public.my_company_ids())) AND EXISTS (
            SELECT 1 FROM public.service_contract c
            WHERE c.id = service_contract_id AND c.status = 'draft' AND c.created_by = (SELECT auth.uid())))
    )
    WITH CHECK (
        public.is_company_admin(company_id)
        OR (public.user_belongs_to_company(company_id) AND EXISTS (
            SELECT 1 FROM public.service_contract c
            WHERE c.id = service_contract_id AND c.status = 'draft' AND c.created_by = (SELECT auth.uid())))
    );

-- ═══════════════════════════════════════════════════════════════════
-- 11. Ciclo de vida (solo owner/admin)
-- ═══════════════════════════════════════════════════════════════════
-- Toma el servicio con candado y comprueba que quien llama administra su empresa.
CREATE OR REPLACE FUNCTION public._service_contract_for_admin(p_id UUID)
RETURNS public.service_contract LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract;
BEGIN
    SELECT * INTO v_contract FROM public.service_contract WHERE id = p_id FOR UPDATE;
    IF v_contract.id IS NULL OR NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Solo el owner o un administrador puede hacer esto con el servicio' USING ERRCODE = '42501';
    END IF;
    RETURN v_contract;
END;
$$;

REVOKE ALL ON FUNCTION public._service_contract_for_admin(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.activate_service_contract(p_id UUID)
RETURNS public.service_contract LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract := public._service_contract_for_admin(p_id);
BEGIN
    IF NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_contract.status <> 'draft' THEN
        RAISE EXCEPTION 'Solo un servicio en borrador se puede activar';
    END IF;
    IF NOT v_contract.active THEN
        RAISE EXCEPTION 'El servicio está archivado';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.service_contract_line l
                   WHERE l.service_contract_id = p_id AND l.is_base_rate AND l.active AND l.valid_to IS NULL) THEN
        RAISE EXCEPTION 'Agrega la tarifa base antes de activar el servicio';
    END IF;

    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    UPDATE public.service_contract
       SET status = 'active', next_charge_date = start_date, updated_by = auth.uid()
     WHERE id = p_id
    RETURNING * INTO v_contract;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    PERFORM public._service_contract_log(p_id, 'activated',
        jsonb_build_object('start_date', v_contract.start_date, 'end_date', v_contract.end_date));
    RETURN v_contract;
END;
$$;

-- Cambia la tarifa base desde p_effective_date: aplica a los periodos que inician ese día o después.
-- Los cargos ya generados no cambian.
CREATE OR REPLACE FUNCTION public.change_service_contract_rate(
    p_id             UUID,
    p_unit_price     NUMERIC,
    p_effective_date DATE,
    p_product_id     UUID DEFAULT NULL,
    p_note           TEXT DEFAULT NULL
)
RETURNS public.service_contract LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract := public._service_contract_for_admin(p_id);
    v_line     public.service_contract_line;
    v_product  public.product;
BEGIN
    IF NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_contract.status NOT IN ('active', 'paused') THEN
        RAISE EXCEPTION 'La tarifa se cambia así solo en un servicio activo o pausado';
    END IF;
    IF p_unit_price IS NULL OR p_unit_price < 0 THEN
        RAISE EXCEPTION 'La tarifa no puede ser negativa';
    END IF;
    IF p_effective_date IS NULL OR p_effective_date < v_contract.start_date OR p_effective_date > v_contract.end_date THEN
        RAISE EXCEPTION 'La fecha de vigencia debe estar dentro del contrato';
    END IF;

    SELECT * INTO v_line FROM public.service_contract_line l
    WHERE l.service_contract_id = p_id AND l.is_base_rate AND l.active AND l.valid_to IS NULL
    FOR UPDATE;
    IF v_line.id IS NULL THEN
        RAISE EXCEPTION 'El servicio no tiene tarifa base vigente';
    END IF;

    SELECT * INTO v_product FROM public.product WHERE id = COALESCE(p_product_id, v_line.product_id);
    IF v_product.id IS NULL OR v_product.company_id <> v_contract.company_id OR NOT v_product.is_rate THEN
        RAISE EXCEPTION 'La tarifa debe ser un producto de la empresa marcado como tarifa de servicio';
    END IF;

    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    IF COALESCE(v_line.valid_from, v_contract.start_date) >= p_effective_date THEN
        -- La línea vigente todavía no aplicaba antes de esa fecha: se corrige en su lugar.
        UPDATE public.service_contract_line
           SET unit_price = p_unit_price,
               product_id = v_product.id,
               description = CASE WHEN v_product.id = v_line.product_id THEN description
                                  ELSE COALESCE(NULLIF(btrim(v_product.display_name), ''), v_product.name) END,
               tax_rate = CASE WHEN v_product.id = v_line.product_id THEN tax_rate
                               ELSE COALESCE(v_product.tax_rate, 0) END,
               updated_by = auth.uid()
         WHERE id = v_line.id;
    ELSE
        UPDATE public.service_contract_line
           SET valid_to = p_effective_date - 1, updated_by = auth.uid()
         WHERE id = v_line.id;
        INSERT INTO public.service_contract_line
            (company_id, service_contract_id, product_id, description, quantity, unit_price, tax_rate,
             is_base_rate, sequence, valid_from, created_by, updated_by)
        VALUES
            (v_contract.company_id, p_id, v_product.id,
             CASE WHEN v_product.id = v_line.product_id THEN v_line.description
                  ELSE COALESCE(NULLIF(btrim(v_product.display_name), ''), v_product.name) END,
             v_line.quantity, p_unit_price,
             CASE WHEN v_product.id = v_line.product_id THEN v_line.tax_rate ELSE COALESCE(v_product.tax_rate, 0) END,
             true, v_line.sequence, p_effective_date, auth.uid(), auth.uid());
    END IF;
    UPDATE public.service_contract SET updated_by = auth.uid() WHERE id = p_id RETURNING * INTO v_contract;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    PERFORM public._service_contract_log(p_id, 'rate_changed',
        jsonb_build_object('old_unit_price', v_line.unit_price, 'new_unit_price', p_unit_price,
                           'old_product_id', v_line.product_id, 'new_product_id', v_product.id,
                           'effective_date', p_effective_date),
        p_note);
    RETURN v_contract;
END;
$$;

CREATE OR REPLACE FUNCTION public.pause_service_contract(p_id UUID, p_note TEXT DEFAULT NULL)
RETURNS public.service_contract LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract := public._service_contract_for_admin(p_id);
BEGIN
    IF NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_contract.status <> 'active' THEN
        RAISE EXCEPTION 'Solo un servicio activo se puede pausar';
    END IF;

    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    UPDATE public.service_contract SET status = 'paused', paused_at = now(), updated_by = auth.uid()
     WHERE id = p_id RETURNING * INTO v_contract;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    PERFORM public._service_contract_log(p_id, 'paused', '{}'::jsonb, p_note);
    RETURN v_contract;
END;
$$;

-- Al reanudar, el siguiente cargo es el primer periodo que inicia hoy o después: lo pausado no se cobra.
CREATE OR REPLACE FUNCTION public.resume_service_contract(p_id UUID, p_note TEXT DEFAULT NULL)
RETURNS public.service_contract LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract := public._service_contract_for_admin(p_id);
    v_from     DATE;
    v_next     DATE;
BEGIN
    IF NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_contract.status <> 'paused' THEN
        RAISE EXCEPTION 'Solo un servicio pausado se puede reanudar';
    END IF;

    v_from := GREATEST(public.service_contract_today(v_contract.company_id),
                       COALESCE(v_contract.next_charge_date, v_contract.start_date));
    v_next := public.service_contract_period_start(
        v_contract.start_date, v_contract.billing_period, v_contract.billing_interval,
        public.service_contract_period_index_from(
            v_contract.start_date, v_contract.billing_period, v_contract.billing_interval, v_from));

    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    UPDATE public.service_contract
       SET status = 'active', paused_at = NULL, next_charge_date = v_next, updated_by = auth.uid()
     WHERE id = p_id RETURNING * INTO v_contract;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    PERFORM public._service_contract_log(p_id, 'resumed', jsonb_build_object('next_charge_date', v_next), p_note);
    RETURN v_contract;
END;
$$;

-- Extiende la vigencia. Un servicio terminado vuelve a activo y sigue cobrando donde se quedó.
CREATE OR REPLACE FUNCTION public.renew_service_contract(p_id UUID, p_new_end_date DATE, p_note TEXT DEFAULT NULL)
RETURNS public.service_contract LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract := public._service_contract_for_admin(p_id);
    v_old_end  DATE := v_contract.end_date;
    v_next     DATE := v_contract.next_charge_date;
BEGIN
    IF NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_contract.status NOT IN ('active', 'paused', 'ended') THEN
        RAISE EXCEPTION 'Solo un servicio activo, pausado o terminado se puede renovar';
    END IF;
    IF p_new_end_date IS NULL OR p_new_end_date <= v_old_end THEN
        RAISE EXCEPTION 'La nueva fecha de fin debe ser posterior a la actual';
    END IF;

    IF v_next IS NULL THEN
        v_next := public.service_contract_period_start(
            v_contract.start_date, v_contract.billing_period, v_contract.billing_interval,
            public.service_contract_period_index_from(
                v_contract.start_date, v_contract.billing_period, v_contract.billing_interval, v_old_end + 1));
    END IF;

    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    UPDATE public.service_contract
       SET end_date = p_new_end_date,
           status = CASE WHEN status = 'ended' THEN 'active' ELSE status END,
           next_charge_date = v_next,
           updated_by = auth.uid()
     WHERE id = p_id RETURNING * INTO v_contract;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    PERFORM public._service_contract_log(p_id, 'renewed',
        jsonb_build_object('old_end_date', v_old_end, 'new_end_date', p_new_end_date), p_note);
    RETURN v_contract;
END;
$$;

-- Cancela y deja de cobrar. Las órdenes ya generadas no se tocan.
CREATE OR REPLACE FUNCTION public.cancel_service_contract(p_id UUID, p_reason TEXT)
RETURNS public.service_contract LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_contract public.service_contract := public._service_contract_for_admin(p_id);
    v_reason   TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
    IF NOT public.is_company_admin(v_contract.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_contract.status NOT IN ('draft', 'active', 'paused') THEN
        RAISE EXCEPTION 'Este servicio ya no se puede cancelar';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'Indica el motivo de la cancelación';
    END IF;

    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    UPDATE public.service_contract
       SET status = 'cancelled', cancelled_at = now(), cancel_reason = left(v_reason, 1000),
           next_charge_date = NULL, paused_at = NULL, updated_by = auth.uid()
     WHERE id = p_id RETURNING * INTO v_contract;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    PERFORM public._service_contract_log(p_id, 'cancelled', jsonb_build_object('reason', left(v_reason, 1000)));
    RETURN v_contract;
END;
$$;

REVOKE ALL ON FUNCTION public.activate_service_contract(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.change_service_contract_rate(UUID, NUMERIC, DATE, UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.pause_service_contract(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resume_service_contract(UUID, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.renew_service_contract(UUID, DATE, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_service_contract(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_service_contract(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_service_contract_rate(UUID, NUMERIC, DATE, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pause_service_contract(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resume_service_contract(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.renew_service_contract(UUID, DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_service_contract(UUID, TEXT) TO authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 12. Bitácora de auditoría
-- ═══════════════════════════════════════════════════════════════════
DROP TRIGGER IF EXISTS audit_service_contract_change ON public.service_contract;
CREATE TRIGGER audit_service_contract_change
    AFTER INSERT OR UPDATE OR DELETE ON public.service_contract
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- ═══════════════════════════════════════════════════════════════════
-- 13. Fusión de contactos: los servicios del contacto retirado pasan al destino
-- ═══════════════════════════════════════════════════════════════════
-- Misma función de 20261228120000_merge_partners.sql, con el bloque de servicios agregado.
CREATE OR REPLACE FUNCTION public.merge_partner(
    p_company_id UUID,
    p_source     UUID,
    p_target     UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user             UUID := auth.uid();
    v_source           public.partner;
    v_target           public.partner;
    v_blocker          TEXT;
    v_moved            JSONB;
    v_merge_id         UUID;
    v_source_exclusive BOOLEAN;
    v_target_exclusive BOOLEAN;
    v_supplier         RECORD;
    v_existing         UUID;
BEGIN
    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Only company owners or admins can merge contacts' USING ERRCODE = '42501';
    END IF;

    -- Siempre en el mismo orden, para que dos fusiones cruzadas no se bloqueen
    -- entre sí. El candado también detiene órdenes nuevas sobre estos contactos.
    PERFORM 1 FROM public.partner WHERE id IN (p_source, p_target) ORDER BY id FOR UPDATE;

    v_blocker := public._partner_merge_blocker(p_company_id, p_source, p_target);
    IF v_blocker IS NOT NULL THEN
        RAISE EXCEPTION 'Contacts cannot be merged: %', v_blocker
            USING ERRCODE = '22023', DETAIL = v_blocker;
    END IF;

    SELECT * INTO v_source FROM public.partner WHERE id = p_source;
    SELECT * INTO v_target FROM public.partner WHERE id = p_target;
    v_moved := public._partner_merge_counts(p_company_id, p_source);

    v_source_exclusive := NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company WHERE partner_id = p_source AND company_id <> p_company_id);
    v_target_exclusive := v_target.user_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company WHERE partner_id = p_target AND company_id <> p_company_id);

    -- Órdenes: `order_sync` permite cambiar el contacto de las archivadas, que
    -- son de solo lectura. No se toca ningún otro campo.
    PERFORM set_config('flowbit.order_sync', 'on', true);
    UPDATE public."order" SET partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND partner_id = p_source;
    PERFORM set_config('flowbit.order_sync', 'off', true);

    UPDATE public.expense SET partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND partner_id = p_source;

    -- Servicios: el cliente de un contrato activo no se edita a mano; aquí sí se pasa al destino.
    PERFORM set_config('flowbit.service_contract_sync', 'on', true);
    UPDATE public.service_contract SET partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND partner_id = p_source;
    PERFORM set_config('flowbit.service_contract_sync', 'off', true);

    UPDATE public.crm_lead
       SET partner_id = CASE WHEN partner_id = p_source THEN p_target ELSE partner_id END,
           responsible_partner_id = CASE WHEN responsible_partner_id = p_source THEN p_target ELSE responsible_partner_id END,
           updated_by = v_user
     WHERE company_id = p_company_id AND p_source IN (partner_id, responsible_partner_id);
    UPDATE public.crm_activity SET responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND responsible_partner_id = p_source;

    UPDATE public.project SET responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND responsible_partner_id = p_source;
    UPDATE public.project_task SET responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND responsible_partner_id = p_source;

    UPDATE public.pos_register SET default_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND default_partner_id = p_source;
    UPDATE public.inventory_settings SET restock_responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND restock_responsible_partner_id = p_source;

    -- Perfil de autor del blog: uno por contacto y empresa.
    UPDATE public.website_author a SET partner_id = p_target, updated_by = v_user
     WHERE a.company_id = p_company_id AND a.partner_id = p_source
       AND NOT EXISTS (SELECT 1 FROM public.website_author t
                       WHERE t.company_id = p_company_id AND t.partner_id = p_target);

    -- Lista de precios: una por contacto. Si el destino ya tiene la suya, manda esa.
    UPDATE public.partner_pricelist pp SET partner_id = p_target, updated_by = v_user
     WHERE pp.company_id = p_company_id AND pp.partner_id = p_source
       AND NOT EXISTS (SELECT 1 FROM public.partner_pricelist t
                       WHERE t.company_id = p_company_id AND t.partner_id = p_target);
    UPDATE public.partner_pricelist SET active = false, updated_by = v_user
     WHERE company_id = p_company_id AND partner_id = p_source AND active IS TRUE;

    -- Proveedor por producto: si el destino ya surte el producto se conservan sus
    -- condiciones, se archiva la fila del origen y se hereda la marca de preferido.
    FOR v_supplier IN
        SELECT id, product_id, is_preferred, active FROM public.product_supplier
        WHERE company_id = p_company_id AND partner_id = p_source
        ORDER BY id
    LOOP
        v_existing := NULL;
        IF v_supplier.active IS TRUE THEN
            SELECT id INTO v_existing FROM public.product_supplier
            WHERE product_id = v_supplier.product_id AND partner_id = p_target AND active IS TRUE;
        END IF;

        IF v_existing IS NULL THEN
            UPDATE public.product_supplier SET partner_id = p_target, updated_by = v_user WHERE id = v_supplier.id;
        ELSE
            UPDATE public.product_supplier SET active = false, updated_by = v_user WHERE id = v_supplier.id;
            IF v_supplier.is_preferred THEN
                UPDATE public.product_supplier SET is_preferred = true, updated_by = v_user WHERE id = v_existing;
            END IF;
        END IF;
    END LOOP;
    UPDATE public.product SET default_supplier_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND default_supplier_id = p_source;

    -- Jerarquía: si el destino cuelga del origen, primero sube de nivel, para no
    -- cerrar un ciclo al heredar los demás contactos.
    IF EXISTS (
        WITH RECURSIVE ancestors AS (
            SELECT v_target.parent_id AS id
            UNION
            SELECT p.parent_id FROM public.partner p JOIN ancestors a ON p.id = a.id
        )
        SELECT 1 FROM ancestors WHERE id = p_source
    ) THEN
        UPDATE public.partner SET parent_id = v_source.parent_id, updated_by = v_user WHERE id = p_target;
    END IF;
    UPDATE public.partner c SET parent_id = p_target, updated_by = v_user
     WHERE c.parent_id = p_source AND c.id <> p_target
       AND EXISTS (SELECT 1 FROM public.rel_partner_company r WHERE r.partner_id = c.id AND r.company_id = p_company_id)
       AND NOT EXISTS (SELECT 1 FROM public.rel_partner_company r WHERE r.partner_id = c.id AND r.company_id <> p_company_id);

    -- Datos que el destino no tiene. Si tiene cuenta o lo usa otra empresa, su
    -- ficha no se toca. El límite de crédito nunca se hereda ni se suma.
    IF v_target_exclusive THEN
        INSERT INTO public.partner_category_rel (partner_id, category_id)
        SELECT p_target, category_id FROM public.partner_category_rel WHERE partner_id = p_source
        ON CONFLICT DO NOTHING;

        UPDATE public.partner t SET
            ref       = COALESCE(NULLIF(t.ref, ''), v_source.ref),
            title     = COALESCE(t.title, v_source.title),
            function  = COALESCE(NULLIF(t.function, ''), v_source.function),
            email     = COALESCE(NULLIF(t.email, ''), v_source.email),
            phone     = COALESCE(NULLIF(t.phone, ''), v_source.phone),
            mobile    = COALESCE(NULLIF(t.mobile, ''), v_source.mobile),
            website   = COALESCE(NULLIF(t.website, ''), v_source.website),
            vat       = COALESCE(NULLIF(t.vat, ''), v_source.vat),
            barcode   = COALESCE(NULLIF(t.barcode, ''), v_source.barcode),
            birthdate = COALESCE(t.birthdate, v_source.birthdate),
            avatar_url = COALESCE(NULLIF(t.avatar_url, ''), v_source.avatar_url),
            comment   = NULLIF(concat_ws(E'\n', NULLIF(btrim(t.comment), ''), NULLIF(btrim(v_source.comment), '')), ''),
            updated_by = v_user
         WHERE t.id = p_target;

        -- El domicilio se hereda completo o no se hereda: mezclar dos es peor.
        UPDATE public.partner t SET
            street = v_source.street, street2 = v_source.street2, city = v_source.city,
            state = v_source.state, zip = v_source.zip, country_code = v_source.country_code
         WHERE t.id = p_target
           AND COALESCE(NULLIF(t.street, ''), NULLIF(t.city, ''), NULLIF(t.zip, '')) IS NULL;
    END IF;

    -- El origen deja de ser contacto de esta empresa.
    UPDATE public.rel_partner_company SET is_active = false
     WHERE company_id = p_company_id AND partner_id = p_source AND relationship_type = 'partner';

    -- Si nadie más lo usa, se archiva. Se le quita el correo porque el registro
    -- de cuentas enlaza por correo y revivirían la ficha retirada; queda en el registro.
    IF v_source_exclusive THEN
        UPDATE public.partner SET active = false, email = NULL, updated_by = v_user WHERE id = p_source;
    END IF;

    INSERT INTO public.partner_merge (
        company_id, source_partner_id, target_partner_id, description, moved, source_snapshot, created_by
    ) VALUES (
        p_company_id, p_source, p_target,
        format('%s → %s', COALESCE(NULLIF(v_source.display_name, ''), v_source.name), COALESCE(NULLIF(v_target.display_name, ''), v_target.name)),
        v_moved, to_jsonb(v_source), v_user
    ) RETURNING id INTO v_merge_id;

    RETURN jsonb_build_object('merge_id', v_merge_id, 'target_id', p_target, 'moved', v_moved);
END;
$$;

REVOKE ALL ON FUNCTION public.merge_partner(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_partner(UUID, UUID, UUID) TO authenticated;
