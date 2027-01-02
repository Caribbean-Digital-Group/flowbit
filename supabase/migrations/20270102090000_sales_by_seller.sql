-- TRY-162 · Ventas por vendedor en el reporte de ventas.
--
--   · v_revenue_ledger expone el vendedor de la orden (columna al final: la vista conserva las demás).
--   · get_sales_by_seller: cobrado del periodo por persona, con las mismas reglas que get_sales_kpis.
--     Owner/admin ve a todos; un miembro, solo lo suyo, igual que en las metas (TRY-126).
-- Documentación: docs/sales-targets.md

-- ── 1. El libro de ingresos lleva al vendedor ───────────────────────────────
CREATE OR REPLACE VIEW public.v_revenue_ledger
WITH (security_invoker = true)
AS
-- Cobros y reembolsos (ventas) / pagos y devoluciones (compras)
SELECT
    op.company_id,
    op.paid_at                                   AS occurred_at,
    CASE
        WHEN o.order_type = 'sale'     AND op.amount > 0 THEN 'collection'
        WHEN o.order_type = 'sale'                       THEN 'reimbursement'
        WHEN o.order_type = 'purchase' AND op.amount > 0 THEN 'supplier_payment'
        ELSE 'supplier_refund'
    END                                          AS kind,
    o.order_type,
    o.origin                                     AS channel,
    op.order_id,
    o.name                                       AS order_name,
    o.partner_id,
    op.payment_method_id,
    op.source,
    op.id                                        AS document_id,
    ROUND(op.amount * fx.rate, 2)                AS amount,
    ROUND(op.amount * fx.rate * COALESCE(o.amount_untaxed / NULLIF(o.amount_total, 0), 1), 2)
                                                 AS amount_net,
    NULL::UUID                                   AS product_id,
    NULL::DECIMAL                                AS quantity,
    o.salesperson_partner_id
FROM public.order_payment op
JOIN public."order" o  ON o.id = op.order_id
JOIN public.company c  ON c.id = o.company_id
CROSS JOIN LATERAL (
    SELECT CASE WHEN o.currency IS DISTINCT FROM c.currency
                THEN COALESCE(NULLIF(o.exchange_rate, 0), 1) ELSE 1 END AS rate
) fx
WHERE op.active
  AND o.active

UNION ALL

-- Costo de lo vendido (salidas) y su reverso (devoluciones de venta)
SELECT
    sm.company_id,
    sm.occurred_at,
    CASE WHEN sm.move_type = 'out' THEN 'cogs' ELSE 'cogs_return' END,
    o.order_type,
    o.origin,
    sm.order_id,
    o.name,
    o.partner_id,
    NULL::UUID,
    'inventory',
    sm.id,
    CASE WHEN sm.move_type = 'out' THEN -sm.total_cost ELSE sm.total_cost END,
    CASE WHEN sm.move_type = 'out' THEN -sm.total_cost ELSE sm.total_cost END,
    sm.product_id,
    sm.signed_quantity,
    o.salesperson_partner_id
FROM public.stock_move sm
JOIN public."order" o ON o.id = sm.order_id
WHERE o.order_type = 'sale'
  AND o.active
  AND sm.origin IN ('sale', 'pos', 'storefront', 'return_in');

-- ── 2. Cobrado por vendedor ─────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_sales_by_seller(
    p_company_id UUID,
    p_from       DATE,
    p_to         DATE
)
RETURNS TABLE (partner_id UUID, partner_name TEXT, net_collected NUMERIC, net_revenue NUMERIC, orders BIGINT)
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
    v_me    UUID := public.current_user_partner_row_id();
    v_admin BOOLEAN := public.is_company_admin(p_company_id);
BEGIN
    IF NOT public.user_belongs_to_company(p_company_id) THEN
        RAISE EXCEPTION 'No tienes acceso a esta empresa' USING ERRCODE = '42501';
    END IF;

    IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN
        RAISE EXCEPTION 'Rango de fechas inválido';
    END IF;

    -- partner_id nulo = ventas sin vendedor (tienda en línea).
    RETURN QUERY
    SELECT s.seller_id,
           CASE WHEN s.seller_id IS NULL THEN NULL
                ELSE COALESCE(NULLIF(btrim(p.display_name), ''), p.name, 'Sin nombre') END::TEXT,
           s.net_collected, s.net_revenue, s.orders
    FROM (
        SELECT l.salesperson_partner_id AS seller_id,
               SUM(l.amount)     AS net_collected,
               SUM(l.amount_net) AS net_revenue,
               COUNT(DISTINCT l.order_id) FILTER (WHERE l.kind = 'collection') AS orders
        FROM public.v_revenue_ledger l
        WHERE l.company_id = p_company_id
          AND l.kind IN ('collection', 'reimbursement')
          AND l.occurred_at >= p_from::TIMESTAMPTZ
          AND l.occurred_at < (p_to + 1)::TIMESTAMPTZ
          AND (v_admin OR l.salesperson_partner_id = v_me)
        GROUP BY l.salesperson_partner_id
    ) s
    LEFT JOIN public.partner p ON p.id = s.seller_id
    ORDER BY s.net_collected DESC, s.seller_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_sales_by_seller(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sales_by_seller(UUID, DATE, DATE) TO authenticated;
