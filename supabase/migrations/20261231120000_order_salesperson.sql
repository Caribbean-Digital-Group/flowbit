-- TRY-158 · Vendedor en la orden de venta.
--
-- order.created_by_partner_id dice quién capturó la orden y no cambia. Quién hizo la venta va aparte,
-- en order.salesperson_partner_id: de ahí salen las metas (y después las comisiones).
--   · Al crear una venta es quien la crea; desde un lead, su responsable; en el POS, quien cobra.
--   · La tienda en línea y las compras no llevan vendedor.
--   · Solo owner/admin lo reasignan, también en una orden confirmada. Queda en la bitácora (audit_log).
-- Documentación: docs/sales-targets.md

-- ── 1. Columna ──────────────────────────────────────────────────────────────
ALTER TABLE public."order"
    ADD COLUMN IF NOT EXISTS salesperson_partner_id UUID REFERENCES public.partner(id) ON DELETE SET NULL;

COMMENT ON COLUMN public."order".salesperson_partner_id IS
    'Quién hizo la venta. NULL en compras y en pedidos de la tienda en línea. Solo owner/admin lo reasignan.';

CREATE INDEX IF NOT EXISTS idx_order_salesperson ON public."order"(salesperson_partner_id);

-- Las ventas existentes conservan a quien las creó: las metas de meses pasados no cambian.
-- Sin triggers: también hay que llenar las archivadas (de solo lectura) y no es una edición que auditar.
ALTER TABLE public."order" DISABLE TRIGGER USER;
UPDATE public."order"
SET salesperson_partner_id = created_by_partner_id
WHERE order_type = 'sale' AND created_by_partner_id IS NOT NULL;
ALTER TABLE public."order" ENABLE TRIGGER USER;

-- ── 2. Reglas ───────────────────────────────────────────────────────────────
-- SECURITY DEFINER: valida el equipo sin depender de lo que ve quien guarda.
CREATE OR REPLACE FUNCTION public.order_salesperson_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_assigned BOOLEAN;
BEGIN
    IF NEW.order_type <> 'sale' THEN
        NEW.salesperson_partner_id := NULL;
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.salesperson_partner_id IS NULL THEN
            NEW.salesperson_partner_id := NEW.created_by_partner_id;
            RETURN NEW;
        END IF;
        v_assigned := NEW.salesperson_partner_id IS DISTINCT FROM NEW.created_by_partner_id;
    ELSE
        -- Una compra en borrador que pasa a venta toma a quien la creó.
        IF OLD.order_type <> 'sale' AND NEW.salesperson_partner_id IS NULL THEN
            NEW.salesperson_partner_id := NEW.created_by_partner_id;
            RETURN NEW;
        END IF;
        v_assigned := NEW.salesperson_partner_id IS DISTINCT FROM OLD.salesperson_partner_id;
    END IF;

    -- pg_trigger_depth() > 1: ON DELETE SET NULL al borrar un contacto, no es una reasignación.
    IF NOT v_assigned OR (NEW.salesperson_partner_id IS NULL AND pg_trigger_depth() > 1) THEN
        RETURN NEW;
    END IF;

    -- auth.uid() nulo = servidor o migración.
    IF auth.uid() IS NOT NULL
       AND current_setting('flowbit.order_salesperson', true) IS DISTINCT FROM 'on'
       AND NOT public.is_company_admin(NEW.company_id) THEN
        RAISE EXCEPTION 'Solo el owner o un administrador puede cambiar el vendedor de una orden'
            USING ERRCODE = '42501';
    END IF;

    IF NEW.salesperson_partner_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company r
        WHERE r.partner_id = NEW.salesperson_partner_id
          AND r.company_id = NEW.company_id
          AND r.relationship_type = 'team'
          AND r.invitation_status = 'accepted'
          AND r.is_active
    ) THEN
        RAISE EXCEPTION 'El vendedor debe ser del equipo de la empresa';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.order_salesperson_before_write() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trigger_order_03_salesperson
    BEFORE INSERT OR UPDATE ON public."order"
    FOR EACH ROW EXECUTE FUNCTION public.order_salesperson_before_write();

-- ── 3. Cotización desde un lead: el vendedor es su responsable ──────────────
CREATE OR REPLACE FUNCTION public.create_quotation_from_lead(p_lead_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_lead     RECORD;
    v_partner  UUID;
    v_order_id UUID;
    v_seller   UUID;
    v_creator  UUID;
    v_name     TEXT;
BEGIN
    SELECT * INTO v_lead FROM public.crm_lead WHERE id = p_lead_id;

    IF v_lead.id IS NULL OR NOT public.user_belongs_to_company(v_lead.company_id) THEN
        RAISE EXCEPTION 'Lead no encontrado';
    END IF;

    v_partner := v_lead.partner_id;

    IF v_partner IS NULL THEN
        v_name := COALESCE(NULLIF(btrim(v_lead.contact_company), ''), NULLIF(btrim(v_lead.contact_name), ''));
        IF v_name IS NULL THEN
            RAISE EXCEPTION 'El lead no tiene contacto: asigna un cliente o captura el nombre del contacto';
        END IF;

        -- Reutiliza un partner de la empresa con el mismo email
        IF NULLIF(btrim(COALESCE(v_lead.contact_email, '')), '') IS NOT NULL THEN
            SELECT p.id INTO v_partner
            FROM public.partner p
            JOIN public.rel_partner_company r ON r.partner_id = p.id
            WHERE r.company_id = v_lead.company_id
              AND lower(p.email) = lower(btrim(v_lead.contact_email))
            ORDER BY p.created_at
            LIMIT 1;
        END IF;

        IF v_partner IS NULL THEN
            INSERT INTO public.partner (name, email, phone, company_type)
            VALUES (
                v_name,
                NULLIF(btrim(COALESCE(v_lead.contact_email, '')), ''),
                NULLIF(btrim(COALESCE(v_lead.contact_phone, '')), ''),
                (CASE WHEN NULLIF(btrim(v_lead.contact_company), '') IS NOT NULL THEN 'company' ELSE 'person' END)::public.partner_type
            )
            RETURNING id INTO v_partner;

            INSERT INTO public.rel_partner_company (
                partner_id, company_id, role, invitation_status,
                relationship_type, is_default, is_active, accepted_at
            ) VALUES (
                v_partner, v_lead.company_id, 'guest', 'accepted',
                'partner', false, true, now()
            );
        END IF;

        UPDATE public.crm_lead SET partner_id = v_partner, updated_by = auth.uid() WHERE id = p_lead_id;
    END IF;

    SELECT id INTO v_creator FROM public.partner WHERE user_id = auth.uid();

    -- El vendedor es el responsable del lead, si sigue en el equipo; si no, el trigger pone a quien crea.
    SELECT r.partner_id INTO v_seller
    FROM public.rel_partner_company r
    WHERE r.company_id = v_lead.company_id
      AND r.partner_id = v_lead.responsible_partner_id
      AND r.relationship_type = 'team'
      AND r.invitation_status = 'accepted'
      AND r.is_active
    LIMIT 1;

    PERFORM set_config('flowbit.order_salesperson', 'on', true);

    INSERT INTO public."order" (
        company_id, order_type, partner_id, created_by_partner_id, salesperson_partner_id, order_state,
        currency, reference, notes, created_by, updated_by
    ) VALUES (
        v_lead.company_id, 'sale', v_partner, v_creator, v_seller, 'draft',
        COALESCE(v_lead.currency, 'MXN'),
        'Lead #' || COALESCE(v_lead.lead_number::TEXT, ''),
        'Cotización del lead «' || v_lead.name || '»',
        auth.uid(), auth.uid()
    )
    RETURNING id INTO v_order_id;

    PERFORM set_config('flowbit.order_salesperson', 'off', true);

    INSERT INTO public.crm_lead_order (lead_id, order_id, created_by)
    VALUES (p_lead_id, v_order_id, auth.uid());

    RETURN jsonb_build_object('order_id', v_order_id, 'partner_id', v_partner);
END;
$$;

REVOKE ALL ON FUNCTION public.create_quotation_from_lead(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_quotation_from_lead(UUID) TO authenticated;

-- ── 4. v_orders: re-expande o.* y agrega el nombre del vendedor ─────────────
DROP VIEW IF EXISTS public.v_orders;
CREATE VIEW public.v_orders
WITH (security_invoker = true)
AS
SELECT
    o.*,
    p.name AS partner_name,
    p.email AS partner_email,
    p.vat AS partner_vat,
    cbp.name AS created_by_partner_name,
    c.name AS company_name,
    c.currency AS company_currency,
    pr.name AS project_name,
    pr.code AS project_code,
    (SELECT COUNT(*) FROM public.order_line ol WHERE ol.order_id = o.id) AS line_count,
    GREATEST(COALESCE(o.amount_total, 0) - COALESCE(o.amount_refunded, 0) - COALESCE(o.amount_paid, 0), 0)
        AS balance_due,
    pm.name AS payment_method_name,
    w.name AS warehouse_name,
    (SELECT COALESCE(NULLIF(btrim(ap.display_name), ''), ap.name)
       FROM public.partner ap
      WHERE o.archived_by IS NOT NULL AND ap.user_id = o.archived_by
      ORDER BY ap.created_at
      LIMIT 1) AS archived_by_name,
    COALESCE(NULLIF(btrim(sp.display_name), ''), sp.name) AS salesperson_name
FROM public."order" o
LEFT JOIN public.partner p ON p.id = o.partner_id
LEFT JOIN public.partner cbp ON cbp.id = o.created_by_partner_id
LEFT JOIN public.partner sp ON sp.id = o.salesperson_partner_id
LEFT JOIN public.company c ON c.id = o.company_id
LEFT JOIN public.project pr ON pr.id = o.project_id
LEFT JOIN public.payment_method pm ON pm.id = o.payment_method_id
LEFT JOIN public.warehouse w ON w.id = o.warehouse_id;

REVOKE ALL ON public.v_orders FROM anon;
GRANT SELECT ON public.v_orders TO authenticated;

-- ── 5. Metas: lo vendido se acredita al vendedor de la orden ────────────────
CREATE OR REPLACE FUNCTION public.get_sales_target_progress(
    p_company_id UUID,
    p_year       INTEGER,
    p_month      INTEGER
)
RETURNS TABLE (partner_id UUID, partner_name TEXT, target NUMERIC, sold NUMERIC)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_from  TIMESTAMPTZ := make_date(p_year, p_month, 1)::TIMESTAMPTZ;
    v_to    TIMESTAMPTZ := (make_date(p_year, p_month, 1) + INTERVAL '1 month')::DATE::TIMESTAMPTZ;
    v_me    UUID := public.current_user_partner_row_id();
    v_admin BOOLEAN := public.is_company_admin(p_company_id);
BEGIN
    IF NOT public.user_belongs_to_company(p_company_id) THEN
        RAISE EXCEPTION 'No tienes acceso a esta empresa' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    WITH sales AS (
        SELECT o.salesperson_partner_id AS seller_id, SUM(l.amount) AS sold
        FROM public.v_revenue_ledger l
        JOIN public."order" o ON o.id = l.order_id
        WHERE l.company_id = p_company_id
          AND l.kind IN ('collection', 'reimbursement')
          AND l.occurred_at >= v_from AND l.occurred_at < v_to
        GROUP BY o.salesperson_partner_id
    ),
    targets AS (
        SELECT t.partner_id AS seller_id, t.amount
        FROM public.sales_target t
        WHERE t.company_id = p_company_id AND t.year = p_year AND t.month = p_month
          AND t.active IS TRUE AND t.amount > 0
    ),
    people AS (
        SELECT r.partner_id AS seller_id FROM public.rel_partner_company r
        WHERE r.company_id = p_company_id AND r.relationship_type = 'team'
          AND r.invitation_status = 'accepted' AND r.is_active
        UNION SELECT s.seller_id FROM sales s WHERE s.seller_id IS NOT NULL
        UNION SELECT t.seller_id FROM targets t WHERE t.seller_id IS NOT NULL
    )
    SELECT NULL::UUID, NULL::TEXT,
           COALESCE((SELECT t.amount FROM targets t WHERE t.seller_id IS NULL), 0),
           COALESCE((SELECT SUM(s.sold) FROM sales s), 0)
    UNION ALL
    (SELECT pe.seller_id,
            COALESCE(NULLIF(btrim(p.display_name), ''), p.name, 'Sin nombre')::TEXT,
            COALESCE(t.amount, 0),
            COALESCE(s.sold, 0)
     FROM people pe
     LEFT JOIN public.partner p ON p.id = pe.seller_id
     LEFT JOIN targets t ON t.seller_id = pe.seller_id
     LEFT JOIN sales s ON s.seller_id = pe.seller_id
     WHERE v_admin OR pe.seller_id = v_me
     ORDER BY 2, 1);
END;
$$;

REVOKE ALL ON FUNCTION public.get_sales_target_progress(UUID, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sales_target_progress(UUID, INTEGER, INTEGER) TO authenticated;
