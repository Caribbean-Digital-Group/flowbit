-- ╔══════════════════════════════════════════════════════════════╗
-- ║  create_expense_budget (TRY-92)                              ║
-- ║  1. expense_budget: presupuesto mensual por categoría        ║
-- ║  2. Trigger de integridad multi-tenant                       ║
-- ║  3. RLS: el equipo lee; solo owner/admin escribe             ║
-- ║  4. RPC get_expense_budget_status: presupuesto vs. ejercido  ║
-- ╚══════════════════════════════════════════════════════════════╝
--
-- Ejercido = la misma cifra del estado de resultados: gastos en estado 'paid',
-- por su total (amount + tax_amount), en el mes de paid_at. Así el presupuesto
-- y el reporte nunca se contradicen.
-- Los avisos del 80 % y del 100 % se derivan en el panel a partir de este RPC;
-- no se guardan.
-- Documentación: docs/expenses.md

-- ═══════════════════════════════════════════════════════════════════
-- 1. expense_budget
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.expense_budget (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    category_id UUID NOT NULL REFERENCES public.expense_category(id) ON DELETE CASCADE,
    year        INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    month       INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
    -- Monto presupuestado con IVA (se compara contra el total de los gastos pagados).
    amount      NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),

    active      BOOLEAN DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    created_by  UUID REFERENCES auth.users(id),
    updated_by  UUID REFERENCES auth.users(id),

    -- Un solo renglón por categoría y mes: el panel guarda con upsert sobre esta llave.
    CONSTRAINT uq_expense_budget_category_month UNIQUE (company_id, category_id, year, month)
);

COMMENT ON TABLE public.expense_budget IS
    'Presupuesto mensual por categoría de gasto. Se compara contra los gastos pagados del mes (base de caja).';
COMMENT ON COLUMN public.expense_budget.amount IS
    'Monto presupuestado con IVA. 0 equivale a «sin presupuesto».';

ALTER TABLE public.expense_budget ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_expense_budget_updated_at ON public.expense_budget;
CREATE TRIGGER update_expense_budget_updated_at
    BEFORE UPDATE ON public.expense_budget
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_expense_budget_company  ON public.expense_budget(company_id);
CREATE INDEX IF NOT EXISTS idx_expense_budget_active   ON public.expense_budget(active);
CREATE INDEX IF NOT EXISTS idx_expense_budget_period   ON public.expense_budget(company_id, year, month);
CREATE INDEX IF NOT EXISTS idx_expense_budget_category ON public.expense_budget(category_id);

-- ═══════════════════════════════════════════════════════════════════
-- 2. Integridad: la categoría pertenece a la empresa del presupuesto
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.expense_budget_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.company_id IS DISTINCT FROM OLD.company_id THEN
        RAISE EXCEPTION 'No se puede cambiar la empresa de un presupuesto';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.expense_category c
        WHERE c.id = NEW.category_id AND c.company_id = NEW.company_id
    ) THEN
        RAISE EXCEPTION 'La categoría no pertenece a la empresa';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_expense_budget_before_write ON public.expense_budget;
CREATE TRIGGER trg_expense_budget_before_write
    BEFORE INSERT OR UPDATE ON public.expense_budget
    FOR EACH ROW EXECUTE FUNCTION public.expense_budget_before_write();

REVOKE ALL ON FUNCTION public.expense_budget_before_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.expense_budget_before_write() FROM anon;

-- ═══════════════════════════════════════════════════════════════════
-- 3. RLS — cualquier miembro lee; solo owner/admin crea y edita.
--    Sin política DELETE: para quitar un presupuesto se pone en 0.
-- ═══════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS expense_budget_select_company ON public.expense_budget;
CREATE POLICY expense_budget_select_company ON public.expense_budget
    FOR SELECT TO authenticated
    USING (public.user_belongs_to_company(company_id));

DROP POLICY IF EXISTS expense_budget_insert_admin ON public.expense_budget;
CREATE POLICY expense_budget_insert_admin ON public.expense_budget
    FOR INSERT TO authenticated
    WITH CHECK (public.is_company_admin(company_id));

DROP POLICY IF EXISTS expense_budget_update_admin ON public.expense_budget;
CREATE POLICY expense_budget_update_admin ON public.expense_budget
    FOR UPDATE TO authenticated
    USING (public.is_company_admin(company_id))
    WITH CHECK (public.is_company_admin(company_id));

-- ═══════════════════════════════════════════════════════════════════
-- 4. get_expense_budget_status — presupuesto vs. ejercido de un mes
--    SECURITY INVOKER: respeta el RLS de expense, expense_category y
--    expense_budget, así que solo devuelve datos de empresas propias.
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.get_expense_budget_status(
    p_company_id UUID,
    p_year       INTEGER,
    p_month      INTEGER
)
RETURNS TABLE (
    category_id   UUID,
    category_name TEXT,
    budget        NUMERIC,
    spent         NUMERIC
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    WITH bounds AS (
        SELECT make_date(p_year, p_month, 1) AS first_day,
               (make_date(p_year, p_month, 1) + INTERVAL '1 month')::date AS next_month
    ),
    budgets AS (
        SELECT b.category_id, sum(b.amount) AS budget
        FROM public.expense_budget b
        WHERE b.company_id = p_company_id
          AND b.year = p_year
          AND b.month = p_month
          AND b.active IS TRUE
          AND b.amount > 0
        GROUP BY b.category_id
    ),
    spent AS (
        SELECT e.category_id, sum(e.amount + e.tax_amount) AS spent
        FROM public.expense e, bounds
        WHERE e.company_id = p_company_id
          AND e.active IS TRUE
          AND e.status = 'paid'
          AND e.category_id IS NOT NULL
          AND coalesce(e.paid_at, e.expense_date) >= bounds.first_day
          AND coalesce(e.paid_at, e.expense_date) <  bounds.next_month
        GROUP BY e.category_id
    )
    SELECT b.category_id,
           c.name::text AS category_name,
           b.budget,
           coalesce(s.spent, 0) AS spent
    FROM budgets b
    JOIN public.expense_category c ON c.id = b.category_id
    LEFT JOIN spent s ON s.category_id = b.category_id
    ORDER BY c.name;
$$;

COMMENT ON FUNCTION public.get_expense_budget_status(UUID, INTEGER, INTEGER) IS
    'Presupuesto y ejercido (gastos pagados con IVA) por categoría en un mes. Solo categorías con presupuesto > 0.';

REVOKE ALL ON FUNCTION public.get_expense_budget_status(UUID, INTEGER, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_expense_budget_status(UUID, INTEGER, INTEGER) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_expense_budget_status(UUID, INTEGER, INTEGER) TO authenticated;
