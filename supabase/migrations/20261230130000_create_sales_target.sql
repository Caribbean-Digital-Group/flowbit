-- TRY-126 · Metas de venta mensuales de la empresa y por vendedor.
--
-- Vendido = cobrado neto de reembolsos del mes, con IVA: la misma cifra («Ingresos cobrados») del
-- dashboard y del reporte de ventas, y con los mismos límites de mes. Sale de v_revenue_ledger.
-- Vendedor = quien creó la orden (order.created_by_partner_id). Un pedido de la tienda en línea no
-- tiene vendedor y solo cuenta para la empresa.
-- Documentación: docs/sales-targets.md

CREATE TABLE IF NOT EXISTS public.sales_target (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    -- NULL = meta de toda la empresa.
    partner_id  UUID REFERENCES public.partner(id) ON DELETE CASCADE,
    year        INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    month       INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    -- Con IVA, en la moneda de la empresa. 0 equivale a «sin meta».
    amount      NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),

    active      BOOLEAN DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    -- Por defecto y no desde el panel: un upsert no debe cambiar quién la creó.
    created_by  UUID DEFAULT auth.uid() REFERENCES auth.users(id),
    updated_by  UUID REFERENCES auth.users(id),

    -- NULLS NOT DISTINCT: también hay una sola meta de empresa por mes.
    CONSTRAINT uq_sales_target_month UNIQUE NULLS NOT DISTINCT (company_id, partner_id, year, month)
);

COMMENT ON TABLE public.sales_target IS 'Meta de venta mensual de la empresa (partner_id NULL) o de una persona del equipo.';
COMMENT ON COLUMN public.sales_target.amount IS 'Meta con IVA en la moneda de la empresa. 0 equivale a «sin meta».';

ALTER TABLE public.sales_target ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_sales_target_updated_at
    BEFORE UPDATE ON public.sales_target
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_sales_target_company ON public.sales_target(company_id);
CREATE INDEX idx_sales_target_active  ON public.sales_target(active);
CREATE INDEX idx_sales_target_partner ON public.sales_target(partner_id);

-- La persona debe ser del equipo al darle una meta. Si después sale, su historial se conserva.
CREATE OR REPLACE FUNCTION public.sales_target_before_write()
RETURNS TRIGGER LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND (NEW.company_id, NEW.partner_id) IS DISTINCT FROM (OLD.company_id, OLD.partner_id) THEN
        RAISE EXCEPTION 'No se puede cambiar la empresa ni la persona de una meta';
    END IF;

    IF TG_OP = 'INSERT' AND NEW.partner_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company r
        WHERE r.partner_id = NEW.partner_id
          AND r.company_id = NEW.company_id
          AND r.relationship_type = 'team'
    ) THEN
        RAISE EXCEPTION 'La persona no es del equipo de la empresa';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sales_target_before_write
    BEFORE INSERT OR UPDATE ON public.sales_target
    FOR EACH ROW EXECUTE FUNCTION public.sales_target_before_write();

REVOKE ALL ON FUNCTION public.sales_target_before_write() FROM PUBLIC, anon;

-- El equipo ve la meta de la empresa y la propia; owner/admin, todas, y solo ellos escriben.
-- Sin política DELETE: para quitar una meta se pone en 0.
CREATE POLICY sales_target_select ON public.sales_target
    FOR SELECT TO authenticated
    USING (
        (company_id = ANY (ARRAY(SELECT public.my_company_ids()))
            AND (partner_id IS NULL OR partner_id = (SELECT public.current_user_partner_row_id())))
        OR company_id = ANY (ARRAY(SELECT public.my_admin_company_ids()))
    );

CREATE POLICY sales_target_insert_admin ON public.sales_target
    FOR INSERT TO authenticated
    WITH CHECK (public.is_company_admin(company_id));

CREATE POLICY sales_target_update_admin ON public.sales_target
    FOR UPDATE TO authenticated
    USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())))
    WITH CHECK (public.is_company_admin(company_id));

-- Meta y vendido de un mes. SECURITY INVOKER: respeta el RLS de quien llama.
-- La primera fila (partner_id NULL) es la empresa y siempre está. Owner/admin reciben además a todo el
-- equipo; un miembro, solo su propia fila.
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
        SELECT o.created_by_partner_id AS seller_id, SUM(l.amount) AS sold
        FROM public.v_revenue_ledger l
        JOIN public."order" o ON o.id = l.order_id
        WHERE l.company_id = p_company_id
          AND l.kind IN ('collection', 'reimbursement')
          AND l.occurred_at >= v_from AND l.occurred_at < v_to
        GROUP BY o.created_by_partner_id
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

COMMENT ON FUNCTION public.get_sales_target_progress(UUID, INTEGER, INTEGER) IS
    'Meta y vendido (cobrado neto, con IVA) de un mes: la empresa y, según el rol, todo el equipo o solo quien llama.';

REVOKE ALL ON FUNCTION public.get_sales_target_progress(UUID, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sales_target_progress(UUID, INTEGER, INTEGER) TO authenticated;
