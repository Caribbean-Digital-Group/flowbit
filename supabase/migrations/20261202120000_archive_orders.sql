-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  TRY-87 — Archivar órdenes de venta y compra                               ║
-- ╠══════════════════════════════════════════════════════════════════════════╣
-- ║  1. Columnas            — order.active, archived_at, archived_by           ║
-- ║  2. Guardas             — campos protegidos y orden archivada = solo lectura║
-- ║  3. RPC                 — archive_order / unarchive_order                  ║
-- ║  4. Vistas              — v_orders, v_order_lines, v_revenue_ledger        ║
-- ║  5. Reportes            — get_sales_kpis, get_dashboard_snapshot,          ║
-- ║                           get_aging_report, get_partner_statement          ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
--
-- Archivar es un «eliminar sin eliminar»: la orden deja de aparecer en
-- listados, tablero y reportes, pero sigue en la base y se puede restaurar.
--
-- Reglas (docs/sales-flow-analysis.md §10):
--   · Solo owner/admin archivan o restauran: cambia lo que muestran los
--     reportes de toda la empresa.
--   · Solo se archivan órdenes cerradas: borrador, cancelada, o confirmada ya
--     entregada (o sin entrega) y pagada o condonada, sin pickings abiertos.
--     Así una orden archivada nunca tiene saldo ni reservas de inventario:
--     cuentas por cobrar, estado de cuenta y existencias siguen cuadrando.
--   · Una orden archivada es de solo lectura (ni edición, ni líneas, pagos,
--     devoluciones o pickings nuevos) hasta restaurarla.
--   · El inventario no cambia: los stock_move reflejan lo que pasó físicamente.
--   · Los reportes de dinero (libro de ingresos, KPIs, estado de resultados,
--     tablero) excluyen las archivadas.


-- ════════════════════════════════════════════════════════════════════════════
-- 1. Columnas
-- ════════════════════════════════════════════════════════════════════════════
ALTER TABLE public."order"
    ADD COLUMN IF NOT EXISTS active      BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES auth.users(id);

COMMENT ON COLUMN public."order".active IS
    'false = orden archivada: oculta de listados y reportes. Solo cambia con archive_order / unarchive_order.';
COMMENT ON COLUMN public."order".archived_at IS 'Cuándo se archivó la orden (NULL si está activa).';
COMMENT ON COLUMN public."order".archived_by IS 'Usuario que archivó la orden (NULL si está activa).';

CREATE INDEX IF NOT EXISTS idx_order_company_active ON public."order"(company_id, active);


-- ════════════════════════════════════════════════════════════════════════════
-- 2. Guardas
-- ════════════════════════════════════════════════════════════════════════════
/**
 * Protege los campos de archivo y vuelve de solo lectura una orden archivada.
 *
 *   · Los campos active / archived_at / archived_by solo cambian cuando
 *     archive_order / unarchive_order activan `flowbit.order_archive`.
 *   · Una orden archivada rechaza cualquier UPDATE directo (formulario, RPC
 *     como post_order o cancel_order). Se permiten los recálculos derivados
 *     (`flowbit.order_sync`) y los disparados por otros triggers o acciones de
 *     llave foránea (pg_trigger_depth() > 1), que no son edición del usuario.
 */
CREATE OR REPLACE FUNCTION public.protect_order_archive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF current_setting('flowbit.order_archive', true) = 'on' THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        NEW.active      := true;
        NEW.archived_at := NULL;
        NEW.archived_by := NULL;
        RETURN NEW;
    END IF;

    IF OLD.active = false
       AND current_setting('flowbit.order_sync', true) IS DISTINCT FROM 'on'
       AND pg_trigger_depth() = 1 THEN
        RAISE EXCEPTION 'La orden % está archivada. Restáurala para modificarla.', COALESCE(OLD.name, '');
    END IF;

    NEW.active      := OLD.active;
    NEW.archived_at := OLD.archived_at;
    NEW.archived_by := OLD.archived_by;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_order_02_protect_archive_fields ON public."order";
CREATE TRIGGER trigger_order_02_protect_archive_fields
    BEFORE INSERT OR UPDATE ON public."order"
    FOR EACH ROW EXECUTE FUNCTION public.protect_order_archive_fields();

/**
 * Rechaza cambios directos en lo que cuelga de una orden archivada:
 * líneas, pagos (incluida su anulación), devoluciones y pickings nuevos.
 */
CREATE OR REPLACE FUNCTION public.guard_archived_order_children()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order_id UUID;
    v_name     TEXT;
BEGIN
    IF pg_trigger_depth() > 1
       OR current_setting('flowbit.order_sync', true) = 'on' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    IF TG_OP = 'DELETE' THEN
        v_order_id := OLD.order_id;
    ELSE
        v_order_id := NEW.order_id;
    END IF;

    IF v_order_id IS NOT NULL THEN
        SELECT o.name INTO v_name
        FROM public."order" o
        WHERE o.id = v_order_id AND o.active = false;

        IF FOUND THEN
            RAISE EXCEPTION 'La orden % está archivada. Restáurala para modificarla.', COALESCE(v_name, '');
        END IF;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.guard_archived_order_children() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_order_line_guard_archived ON public.order_line;
CREATE TRIGGER trigger_order_line_guard_archived
    BEFORE INSERT OR UPDATE OR DELETE ON public.order_line
    FOR EACH ROW EXECUTE FUNCTION public.guard_archived_order_children();

DROP TRIGGER IF EXISTS trigger_order_payment_guard_archived ON public.order_payment;
CREATE TRIGGER trigger_order_payment_guard_archived
    BEFORE INSERT OR UPDATE ON public.order_payment
    FOR EACH ROW EXECUTE FUNCTION public.guard_archived_order_children();

DROP TRIGGER IF EXISTS trigger_order_refund_guard_archived ON public.order_refund;
CREATE TRIGGER trigger_order_refund_guard_archived
    BEFORE INSERT OR UPDATE ON public.order_refund
    FOR EACH ROW EXECUTE FUNCTION public.guard_archived_order_children();

DROP TRIGGER IF EXISTS trigger_picking_guard_archived ON public.picking;
CREATE TRIGGER trigger_picking_guard_archived
    BEFORE INSERT ON public.picking
    FOR EACH ROW EXECUTE FUNCTION public.guard_archived_order_children();


-- ════════════════════════════════════════════════════════════════════════════
-- 3. RPC
-- ════════════════════════════════════════════════════════════════════════════
/**
 * Motivo por el que una orden no se puede archivar, o NULL si se puede.
 * Espejo en el cliente: `orderArchiveBlocker` de app/utils/orderArchive.ts.
 */
CREATE OR REPLACE FUNCTION public.order_archive_blocker(p_order_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id;

    IF v_order.id IS NULL THEN
        RETURN 'La orden no existe.';
    END IF;

    IF NOT v_order.active THEN
        RETURN 'La orden ya está archivada.';
    END IF;

    IF v_order.order_state = 'posted' THEN
        IF v_order.delivery_status NOT IN ('delivered', 'no_delivery') THEN
            RETURN 'Tiene entregas pendientes. Complétalas o cancela la orden antes de archivarla.';
        END IF;

        IF COALESCE(v_order.payment_status, 'unpaid') NOT IN ('paid', 'condoned')
           AND COALESCE(v_order.amount_total, 0) - COALESCE(v_order.amount_refunded, 0)
               - COALESCE(v_order.amount_paid, 0) > 0.005 THEN
            RETURN 'Tiene saldo pendiente. Registra el pago o condónalo antes de archivarla.';
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.picking pk
        WHERE pk.order_id = p_order_id
          AND pk.active IS DISTINCT FROM false
          AND pk.status IN ('borrador', 'publicado')
    ) THEN
        RETURN 'Tiene movimientos de inventario abiertos. Confírmalos o cancélalos antes de archivarla.';
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.order_archive_blocker(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.archive_order(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order   RECORD;
    v_blocker TEXT;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id FOR UPDATE;

    IF v_order.id IS NULL OR NOT public.user_belongs_to_company(v_order.company_id) THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF NOT public.is_company_admin(v_order.company_id) THEN
        RAISE EXCEPTION 'Solo el owner o un admin pueden archivar órdenes.';
    END IF;

    v_blocker := public.order_archive_blocker(p_order_id);
    IF v_blocker IS NOT NULL THEN
        RAISE EXCEPTION 'No se puede archivar %: %', COALESCE(v_order.name, 'la orden'), v_blocker;
    END IF;

    PERFORM set_config('flowbit.order_archive', 'on', true);

    UPDATE public."order"
    SET active      = false,
        archived_at = now(),
        archived_by = auth.uid(),
        updated_by  = auth.uid()
    WHERE id = p_order_id;

    PERFORM set_config('flowbit.order_archive', 'off', true);

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_order(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_order(UUID) TO authenticated;

COMMENT ON FUNCTION public.archive_order(UUID) IS
    'Archiva una orden cerrada (borrador, cancelada, o entregada y pagada, sin pickings abiertos). Solo owner/admin.';

CREATE OR REPLACE FUNCTION public.unarchive_order(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
BEGIN
    SELECT * INTO v_order FROM public."order" WHERE id = p_order_id FOR UPDATE;

    IF v_order.id IS NULL OR NOT public.user_belongs_to_company(v_order.company_id) THEN
        RAISE EXCEPTION 'Order not found';
    END IF;

    IF NOT public.is_company_admin(v_order.company_id) THEN
        RAISE EXCEPTION 'Solo el owner o un admin pueden restaurar órdenes.';
    END IF;

    IF v_order.active THEN
        RAISE EXCEPTION 'La orden % no está archivada.', COALESCE(v_order.name, '');
    END IF;

    PERFORM set_config('flowbit.order_archive', 'on', true);

    UPDATE public."order"
    SET active      = true,
        archived_at = NULL,
        archived_by = NULL,
        updated_by  = auth.uid()
    WHERE id = p_order_id;

    PERFORM set_config('flowbit.order_archive', 'off', true);

    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.unarchive_order(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unarchive_order(UUID) TO authenticated;

COMMENT ON FUNCTION public.unarchive_order(UUID) IS
    'Restaura una orden archivada: vuelve a listados y reportes. Solo owner/admin.';


-- ════════════════════════════════════════════════════════════════════════════
-- 4. Vistas
-- ════════════════════════════════════════════════════════════════════════════
-- v_orders conserva todas las órdenes (la vista «Archivadas» y el detalle la
-- leen); los listados filtran por `active`. Se recrea para re-expandir o.*.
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
      LIMIT 1) AS archived_by_name
FROM public."order" o
LEFT JOIN public.partner p ON p.id = o.partner_id
LEFT JOIN public.partner cbp ON cbp.id = o.created_by_partner_id
LEFT JOIN public.company c ON c.id = o.company_id
LEFT JOIN public.project pr ON pr.id = o.project_id
LEFT JOIN public.payment_method pm ON pm.id = o.payment_method_id
LEFT JOIN public.warehouse w ON w.id = o.warehouse_id;

REVOKE ALL ON public.v_orders FROM anon;
GRANT SELECT ON public.v_orders TO authenticated;

-- v_order_lines: agrega order_active al final (el listado oculta las archivadas)
CREATE OR REPLACE VIEW public.v_order_lines
WITH (security_invoker = true)
AS
SELECT
    ol.*,
    o.name AS order_name,
    o.order_type,
    o.order_state,
    o.partner_id,
    o.company_id,
    o.currency,
    p.name AS product_name,
    p.sku AS product_sku,
    p.barcode AS product_barcode,
    uom.name AS uom_name,
    uom.code AS uom_code,
    public.order_line_pending_quantity(ol.quantity, ol.quantity_delivered,
                                       ol.quantity_returned, ol.quantity_refunded) AS quantity_pending,
    ROUND(ol.subtotal * (1 - ol.quantity_refunded / NULLIF(ol.quantity, 0)) - ol.cost_delivered, 2)
        AS margin_real,
    o.active AS order_active
FROM public.order_line ol
JOIN public."order" o ON o.id = ol.order_id
LEFT JOIN public.product p ON p.id = ol.product_id
LEFT JOIN public.product_uom uom ON uom.id = ol.uom_id;

-- v_revenue_ledger: excluye órdenes archivadas (reporte de ventas y estado de resultados)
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
    NULL::DECIMAL                                AS quantity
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
    sm.signed_quantity
FROM public.stock_move sm
JOIN public."order" o ON o.id = sm.order_id
WHERE o.order_type = 'sale'
  AND o.active
  AND sm.origin IN ('sale', 'pos', 'storefront', 'return_in');

COMMENT ON VIEW public.v_revenue_ledger IS
    'Ingreso reconocido al cobrar (cobros/reembolsos con IVA y neto) y costo de lo vendido, por fecha y canal, en moneda de la empresa. Excluye órdenes archivadas.';


-- ════════════════════════════════════════════════════════════════════════════
-- 5. Reportes
-- ════════════════════════════════════════════════════════════════════════════
-- get_sales_kpis: el libro ya excluye las archivadas; aquí se filtran las
-- consultas directas a `order` y `order_refund`.
CREATE OR REPLACE FUNCTION public.get_sales_kpis(
    p_company_id UUID,
    p_from       DATE,
    p_to         DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_from     TIMESTAMPTZ;
    v_to       TIMESTAMPTZ;
    v_currency TEXT;
    v_totals   JSONB;
    v_channels JSONB;
    v_monthly  JSONB;
    v_methods  JSONB;
    v_products JSONB;
    v_campaigns JSONB;
    v_receivables JSONB;
    v_payables JSONB;
    v_deliveries JSONB;
    v_refunds  JSONB;
    v_orders   JSONB;
BEGIN
    IF NOT public.user_belongs_to_company(p_company_id) THEN
        RAISE EXCEPTION 'No tienes acceso a esta empresa';
    END IF;

    IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN
        RAISE EXCEPTION 'Rango de fechas inválido';
    END IF;

    v_from := p_from::TIMESTAMPTZ;
    v_to   := (p_to + 1)::TIMESTAMPTZ;
    SELECT COALESCE(currency, 'MXN') INTO v_currency FROM public.company WHERE id = p_company_id;

    -- Libro del periodo
    CREATE TEMP TABLE IF NOT EXISTS _kpi_ledger ON COMMIT DROP AS
        SELECT * FROM public.v_revenue_ledger WHERE false;
    TRUNCATE _kpi_ledger;
    INSERT INTO _kpi_ledger
        SELECT * FROM public.v_revenue_ledger
        WHERE company_id = p_company_id AND occurred_at >= v_from AND occurred_at < v_to;

    -- Totales
    SELECT jsonb_build_object(
        'collected',        COALESCE(SUM(amount)     FILTER (WHERE kind = 'collection'), 0),
        'reimbursed',       COALESCE(-SUM(amount)    FILTER (WHERE kind = 'reimbursement'), 0),
        'net_collected',    COALESCE(SUM(amount)     FILTER (WHERE kind IN ('collection', 'reimbursement')), 0),
        'net_revenue',      COALESCE(SUM(amount_net) FILTER (WHERE kind IN ('collection', 'reimbursement')), 0),
        'tax_collected',    COALESCE(SUM(amount - amount_net) FILTER (WHERE kind IN ('collection', 'reimbursement')), 0),
        'cogs',             COALESCE(-SUM(amount)    FILTER (WHERE kind IN ('cogs', 'cogs_return')), 0),
        'purchases_paid',   COALESCE(SUM(amount)     FILTER (WHERE kind IN ('supplier_payment', 'supplier_refund')), 0),
        'paying_orders',    COUNT(DISTINCT order_id) FILTER (WHERE kind = 'collection'),
        'units_sold',       COALESCE(-SUM(quantity)  FILTER (WHERE kind IN ('cogs', 'cogs_return')), 0)
    ) INTO v_totals
    FROM _kpi_ledger;

    v_totals := v_totals || jsonb_build_object(
        'gross_margin', (v_totals->>'net_revenue')::DECIMAL - (v_totals->>'cogs')::DECIMAL,
        'margin_percent', CASE WHEN (v_totals->>'net_revenue')::DECIMAL > 0
            THEN ROUND(((v_totals->>'net_revenue')::DECIMAL - (v_totals->>'cogs')::DECIMAL)
                       / (v_totals->>'net_revenue')::DECIMAL * 100, 2)
            ELSE 0 END,
        'net_cash_flow', (v_totals->>'net_collected')::DECIMAL - (v_totals->>'purchases_paid')::DECIMAL,
        'average_ticket', CASE WHEN (v_totals->>'paying_orders')::INT > 0
            THEN ROUND((v_totals->>'collected')::DECIMAL / (v_totals->>'paying_orders')::INT, 2)
            ELSE 0 END,
        'currency', v_currency
    );

    -- Por canal
    SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'net_revenue')::DECIMAL DESC), '[]'::jsonb) INTO v_channels
    FROM (
        SELECT jsonb_build_object(
            'channel', channel,
            'net_collected', COALESCE(SUM(amount) FILTER (WHERE kind IN ('collection', 'reimbursement')), 0),
            'net_revenue', COALESCE(SUM(amount_net) FILTER (WHERE kind IN ('collection', 'reimbursement')), 0),
            'cogs', COALESCE(-SUM(amount) FILTER (WHERE kind IN ('cogs', 'cogs_return')), 0),
            'orders', COUNT(DISTINCT order_id) FILTER (WHERE kind = 'collection')
        ) AS x
        FROM _kpi_ledger
        WHERE order_type = 'sale'
        GROUP BY channel
    ) s;

    -- Serie mensual (ingresos cobrados vs. pagos a proveedores)
    SELECT COALESCE(jsonb_agg(x ORDER BY x->>'month'), '[]'::jsonb) INTO v_monthly
    FROM (
        SELECT jsonb_build_object(
            'month', to_char(m.month, 'YYYY-MM'),
            'income', COALESCE(SUM(l.amount) FILTER (WHERE l.kind IN ('collection', 'reimbursement')), 0),
            'income_net', COALESCE(SUM(l.amount_net) FILTER (WHERE l.kind IN ('collection', 'reimbursement')), 0),
            'expense', COALESCE(SUM(l.amount) FILTER (WHERE l.kind IN ('supplier_payment', 'supplier_refund')), 0),
            'cogs', COALESCE(-SUM(l.amount) FILTER (WHERE l.kind IN ('cogs', 'cogs_return')), 0),
            'income_count', COUNT(DISTINCT l.order_id) FILTER (WHERE l.kind = 'collection'),
            'expense_count', COUNT(DISTINCT l.order_id) FILTER (WHERE l.kind = 'supplier_payment')
        ) AS x
        FROM generate_series(date_trunc('month', p_from::TIMESTAMP), date_trunc('month', p_to::TIMESTAMP), INTERVAL '1 month') AS m(month)
        LEFT JOIN _kpi_ledger l ON date_trunc('month', l.occurred_at AT TIME ZONE 'UTC') = m.month
        GROUP BY m.month
    ) s;

    -- Por método de pago
    SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'amount')::DECIMAL DESC), '[]'::jsonb) INTO v_methods
    FROM (
        SELECT jsonb_build_object(
            'payment_method_id', l.payment_method_id,
            'name', COALESCE(pm.name, CASE WHEN l.source = 'stripe' THEN 'Tarjeta (Stripe)' ELSE 'Sin método' END),
            'amount', SUM(l.amount),
            'count', COUNT(*)
        ) AS x
        FROM _kpi_ledger l
        LEFT JOIN public.payment_method pm ON pm.id = l.payment_method_id
        WHERE l.kind IN ('collection', 'reimbursement')
        GROUP BY l.payment_method_id, pm.name, l.source = 'stripe'
    ) s;

    -- Productos más vendidos (unidades entregadas en el periodo)
    SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'revenue')::DECIMAL DESC), '[]'::jsonb) INTO v_products
    FROM (
        SELECT jsonb_build_object(
            'product_id', l.product_id,
            'name', MAX(COALESCE(NULLIF(btrim(p.display_name), ''), p.name)),
            'units', -SUM(l.quantity),
            'cogs', -SUM(l.amount),
            'revenue', ROUND(SUM(-l.quantity * COALESCE(pr.unit_net, 0)), 2)
        ) AS x
        FROM _kpi_ledger l
        JOIN public.product p ON p.id = l.product_id
        LEFT JOIN LATERAL (
            SELECT SUM(ol.subtotal) / NULLIF(SUM(ol.quantity), 0) AS unit_net
            FROM public.order_line ol
            WHERE ol.order_id = l.order_id AND ol.product_id = l.product_id
        ) pr ON true
        WHERE l.kind IN ('cogs', 'cogs_return')
        GROUP BY l.product_id
        ORDER BY ROUND(SUM(-l.quantity * COALESCE(pr.unit_net, 0)), 2) DESC
        LIMIT 10
    ) s;

    -- Campañas (cobrado neto por fuente / campaña)
    SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'net_collected')::DECIMAL DESC), '[]'::jsonb) INTO v_campaigns
    FROM (
        SELECT jsonb_build_object(
            'utm_source', COALESCE(a.utm_source, '(directo)'),
            'utm_campaign', COALESCE(a.utm_campaign, '—'),
            'net_collected', SUM(l.amount),
            'orders', COUNT(DISTINCT l.order_id)
        ) AS x
        FROM _kpi_ledger l
        JOIN public.v_order_attribution a ON a.order_id = l.order_id
        WHERE l.kind IN ('collection', 'reimbursement')
          AND (a.utm_source IS NOT NULL OR a.utm_campaign IS NOT NULL OR a.origin = 'storefront')
        GROUP BY COALESCE(a.utm_source, '(directo)'), COALESCE(a.utm_campaign, '—')
        LIMIT 20
    ) s;

    -- Cuentas por cobrar (a la fecha, con antigüedad)
    SELECT jsonb_build_object(
        'total', COALESCE(SUM(b.balance), 0),
        'count', COUNT(*),
        'current', COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue <= 0), 0),
        'd1_30',   COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue BETWEEN 1 AND 30), 0),
        'd31_60',  COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue BETWEEN 31 AND 60), 0),
        'd61_90',  COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue BETWEEN 61 AND 90), 0),
        'd90_plus', COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue > 90), 0)
    ) INTO v_receivables
    FROM (
        SELECT
            (o.amount_total - o.amount_refunded - o.amount_paid)
                * CASE WHEN o.currency IS DISTINCT FROM c.currency
                       THEN COALESCE(NULLIF(o.exchange_rate, 0), 1) ELSE 1 END AS balance,
            CURRENT_DATE - COALESCE(o.payment_due_date, o.confirmation_date::DATE, o.order_date) AS days_overdue
        FROM public."order" o
        JOIN public.company c ON c.id = o.company_id
        WHERE o.company_id = p_company_id
          AND o.active
          AND o.order_type = 'sale'
          AND o.order_state = 'posted'
          AND o.payment_status NOT IN ('paid', 'condoned')
          AND o.amount_total - o.amount_refunded - o.amount_paid > 0.005
    ) b;

    -- Cuentas por pagar (proveedores)
    SELECT jsonb_build_object(
        'total', COALESCE(SUM(o.amount_total - o.amount_refunded - o.amount_paid), 0),
        'count', COUNT(*)
    ) INTO v_payables
    FROM public."order" o
    WHERE o.company_id = p_company_id
      AND o.active
      AND o.order_type = 'purchase'
      AND o.order_state = 'posted'
      AND o.payment_status NOT IN ('paid', 'condoned')
      AND o.amount_total - o.amount_refunded - o.amount_paid > 0.005;

    -- Entregas pendientes (a la fecha)
    SELECT jsonb_build_object(
        'orders', COUNT(DISTINCT o.id),
        'units', COALESCE(SUM(public.order_line_pending_quantity(ol.quantity, ol.quantity_delivered,
                                                                 ol.quantity_returned, ol.quantity_refunded)), 0),
        'value', COALESCE(ROUND(SUM(
            public.order_line_pending_quantity(ol.quantity, ol.quantity_delivered, ol.quantity_returned, ol.quantity_refunded)
            * ol.subtotal / NULLIF(ol.quantity, 0)), 2), 0)
    ) INTO v_deliveries
    FROM public."order" o
    JOIN public.order_line ol ON ol.order_id = o.id
    JOIN public.product p ON p.id = ol.product_id AND COALESCE(p.is_stockable, true)
    WHERE o.company_id = p_company_id
      AND o.active
      AND o.order_type = 'sale'
      AND o.order_state = 'posted'
      AND o.delivery_status IN ('pending', 'partial');

    -- Devoluciones del periodo
    SELECT jsonb_build_object(
        'count', COUNT(*),
        'total', COALESCE(SUM(rf.amount_total), 0),
        'reimbursed', COALESCE(SUM(rf.amount_reimbursed), 0)
    ) INTO v_refunds
    FROM public.order_refund rf
    JOIN public."order" o ON o.id = rf.order_id
    WHERE rf.company_id = p_company_id AND rf.active AND o.active
      AND rf.created_at >= v_from AND rf.created_at < v_to;

    -- Órdenes confirmadas en el periodo (referencia: lo vendido, cobrado o no)
    SELECT jsonb_build_object(
        'count', COUNT(*),
        'total', COALESCE(SUM(amount_total), 0),
        'untaxed', COALESCE(SUM(amount_untaxed), 0)
    ) INTO v_orders
    FROM public."order"
    WHERE company_id = p_company_id
      AND active
      AND order_type = 'sale'
      AND order_state = 'posted'
      AND confirmation_date >= v_from AND confirmation_date < v_to;

    RETURN jsonb_build_object(
        'from', p_from,
        'to', p_to,
        'totals', v_totals,
        'by_channel', v_channels,
        'monthly', v_monthly,
        'by_payment_method', v_methods,
        'top_products', v_products,
        'by_campaign', v_campaigns,
        'receivables', v_receivables,
        'payables', v_payables,
        'pending_deliveries', v_deliveries,
        'refunds', v_refunds,
        'orders_confirmed', v_orders
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_sales_kpis(UUID, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sales_kpis(UUID, DATE, DATE) TO authenticated;

COMMENT ON FUNCTION public.get_sales_kpis(UUID, DATE, DATE) IS
    'KPIs de ventas en base de caja: cobrado, neto sin IVA, costo de lo vendido, margen, canales, métodos, productos, campañas, cartera, entregas y devoluciones. Excluye órdenes archivadas.';


-- get_dashboard_snapshot: mismas reglas que TRY-33, sin órdenes archivadas
CREATE OR REPLACE FUNCTION public.get_dashboard_snapshot(
    p_company_id   UUID,
    p_from         DATE,
    p_to           DATE,
    p_compare_from DATE DEFAULT NULL,
    p_compare_to   DATE DEFAULT NULL,
    p_today        DATE DEFAULT CURRENT_DATE,
    p_tz           TEXT DEFAULT 'UTC'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_tz        TEXT := COALESCE(NULLIF(TRIM(p_tz), ''), 'UTC');
    v_today     DATE := COALESCE(p_today, CURRENT_DATE);
    v_currency  TEXT;
    v_result    JSONB;
BEGIN
    IF NOT public.user_belongs_to_company(p_company_id) THEN
        RAISE EXCEPTION 'No tienes acceso a esta empresa';
    END IF;

    IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN
        RAISE EXCEPTION 'Periodo inválido';
    END IF;

    -- Zona horaria desconocida → UTC, en lugar de fallar todo el tablero.
    IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_tz) THEN
        v_tz := 'UTC';
    END IF;

    SELECT COALESCE(NULLIF(UPPER(TRIM(c.currency)), ''), 'MXN') INTO v_currency
    FROM public.company c WHERE c.id = p_company_id;
    v_currency := COALESCE(v_currency, 'MXN');

    WITH
    orders AS (
        SELECT
            o.order_type,
            o.order_state,
            o.order_date,
            COALESCE(NULLIF(UPPER(TRIM(o.currency)), ''), v_currency) AS currency,
            COALESCE(o.amount_total, 0) AS amount
        FROM public.v_orders o
        WHERE o.company_id = p_company_id
          AND o.active
    ),
    partners AS (
        SELECT p.*
        FROM public.partner p
        WHERE p.id IN (
            SELECT r.partner_id
            FROM public.rel_partner_company r
            WHERE r.company_id = p_company_id
              AND r.relationship_type = 'partner'
              AND r.is_active = true
        )
    ),
    projects AS (
        SELECT * FROM public.v_projects
        WHERE company_id = p_company_id AND active = true
    ),
    tasks AS (
        SELECT * FROM public.v_project_tasks
        WHERE company_id = p_company_id AND active = true
    ),
    leads AS (
        SELECT
            l.*,
            COALESCE(NULLIF(UPPER(TRIM(l.currency)), ''), v_currency) AS norm_currency,
            COALESCE(
                l.actual_close_date,
                (l.stage_changed_at AT TIME ZONE v_tz)::DATE,
                (l.updated_at AT TIME ZONE v_tz)::DATE
            ) AS close_day,
            (l.created_at AT TIME ZONE v_tz)::DATE AS created_day,
            NOT COALESCE(l.is_won, false) AND NOT COALESCE(l.is_lost, false) AS is_open
        FROM public.v_crm_leads l
        WHERE l.company_id = p_company_id AND l.active = true
    ),
    overdue_tasks AS (
        SELECT * FROM tasks
        WHERE due_date < v_today AND status IN ('pending', 'in_progress')
    )
    SELECT jsonb_build_object(
        'company_currency', v_currency,

        'currencies', COALESCE(
            (SELECT jsonb_agg(DISTINCT currency ORDER BY currency) FROM orders),
            '[]'::jsonb
        ),

        'counts', jsonb_build_object(
            'active_partners', (SELECT COUNT(*) FROM partners WHERE active IS DISTINCT FROM false),
            'active_products', (SELECT COUNT(*) FROM public.product
                                WHERE company_id = p_company_id AND status = 'active'),
            'active_projects', (SELECT COUNT(*) FROM projects WHERE status = 'in_progress'),
            'average_project_progress', COALESCE(
                (SELECT ROUND(AVG(COALESCE(progress, 0))) FROM projects WHERE status = 'in_progress'),
                0
            )
        ),

        'drafts', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'currency', d.currency,
                'sale_amount', d.sale_amount,
                'sale_count', d.sale_count,
                'purchase_amount', d.purchase_amount,
                'purchase_count', d.purchase_count
            ) ORDER BY d.currency)
            FROM (
                SELECT
                    currency,
                    COALESCE(SUM(amount) FILTER (WHERE order_type = 'sale'), 0)     AS sale_amount,
                    COUNT(*) FILTER (WHERE order_type = 'sale')                     AS sale_count,
                    COALESCE(SUM(amount) FILTER (WHERE order_type = 'purchase'), 0) AS purchase_amount,
                    COUNT(*) FILTER (WHERE order_type = 'purchase')                 AS purchase_count
                FROM orders
                WHERE order_state = 'draft'
                GROUP BY currency
            ) d
        ), '[]'::jsonb),

        'posted_daily', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'day', d.order_date,
                'currency', d.currency,
                'sale_amount', d.sale_amount,
                'sale_count', d.sale_count,
                'purchase_amount', d.purchase_amount,
                'purchase_count', d.purchase_count
            ) ORDER BY d.order_date, d.currency)
            FROM (
                SELECT
                    order_date,
                    currency,
                    COALESCE(SUM(amount) FILTER (WHERE order_type = 'sale'), 0)     AS sale_amount,
                    COUNT(*) FILTER (WHERE order_type = 'sale')                     AS sale_count,
                    COALESCE(SUM(amount) FILTER (WHERE order_type = 'purchase'), 0) AS purchase_amount,
                    COUNT(*) FILTER (WHERE order_type = 'purchase')                 AS purchase_count
                FROM orders
                WHERE order_state = 'posted'
                  AND order_type IN ('sale', 'purchase')
                  AND (
                      order_date BETWEEN p_from AND p_to
                      OR (p_compare_from IS NOT NULL AND p_compare_to IS NOT NULL
                          AND order_date BETWEEN p_compare_from AND p_compare_to)
                  )
                GROUP BY order_date, currency
            ) d
        ), '[]'::jsonb),

        'attention', jsonb_build_object(
            'overdue_tasks', (SELECT COUNT(*) FROM overdue_tasks),
            'oldest_overdue_task', (
                SELECT COALESCE(NULLIF(TRIM(name), ''), code, 'Tarea')
                FROM overdue_tasks
                ORDER BY due_date ASC, created_at DESC
                LIMIT 1
            ),
            'pending_approvals', (
                SELECT COUNT(*) FROM public.v_approval_requests
                WHERE company_id = p_company_id AND status = 'published'
            ),
            'crm_overdue_activities', (
                SELECT COALESCE(SUM(COALESCE(overdue_activity_count, 0)), 0) FROM leads WHERE is_open
            ),
            'crm_leads_with_overdue', (
                SELECT COUNT(*) FROM leads WHERE is_open AND COALESCE(overdue_activity_count, 0) > 0
            ),
            'crm_rotting_leads', (
                SELECT COUNT(*) FROM leads WHERE is_open AND is_rotting = true
            ),
            'open_pickings', (
                SELECT COUNT(*) FROM public.v_pickings
                WHERE company_id = p_company_id AND status IN ('borrador', 'publicado')
            )
        ),

        'crm', jsonb_build_object(
            'created', (SELECT COUNT(*) FROM leads WHERE created_day BETWEEN p_from AND p_to),
            'won', (SELECT COUNT(*) FROM leads
                    WHERE COALESCE(is_won, false) AND close_day BETWEEN p_from AND p_to),
            'lost', (SELECT COUNT(*) FROM leads
                     WHERE NOT COALESCE(is_won, false) AND COALESCE(is_lost, false)
                       AND close_day BETWEEN p_from AND p_to),
            'open_count', (SELECT COUNT(*) FROM leads WHERE is_open),
            'by_currency', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'currency', c.norm_currency,
                    'won_amount', c.won_amount,
                    'open_amount', c.open_amount,
                    'weighted_amount', c.weighted_amount
                ) ORDER BY c.norm_currency)
                FROM (
                    SELECT
                        norm_currency,
                        COALESCE(SUM(COALESCE(won_amount, amount, 0)) FILTER (
                            WHERE COALESCE(is_won, false) AND close_day BETWEEN p_from AND p_to
                        ), 0) AS won_amount,
                        COALESCE(SUM(COALESCE(amount, 0)) FILTER (WHERE is_open), 0) AS open_amount,
                        COALESCE(SUM(
                            COALESCE(amount, 0) * COALESCE(probability, stage_probability, 0) / 100.0
                        ) FILTER (WHERE is_open), 0) AS weighted_amount
                    FROM leads
                    GROUP BY norm_currency
                ) c
            ), '[]'::jsonb)
        ),

        'recent', jsonb_build_object(
            'orders', COALESCE((
                SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
                FROM (SELECT * FROM public.v_orders WHERE company_id = p_company_id AND active
                      ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 6) x
            ), '[]'::jsonb),
            'pickings', COALESCE((
                SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
                FROM (SELECT * FROM public.v_pickings WHERE company_id = p_company_id
                      ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 4) x
            ), '[]'::jsonb),
            'approvals', COALESCE((
                SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
                FROM (SELECT * FROM public.v_approval_requests WHERE company_id = p_company_id
                      ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 4) x
            ), '[]'::jsonb),
            'projects', COALESCE((
                SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
                FROM (SELECT * FROM projects ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 4) x
            ), '[]'::jsonb),
            'tasks', COALESCE((
                SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
                FROM (SELECT * FROM tasks ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 4) x
            ), '[]'::jsonb),
            'leads', COALESCE((
                SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
                FROM (SELECT * FROM public.v_crm_leads WHERE company_id = p_company_id AND active = true
                      ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 4) x
            ), '[]'::jsonb),
            'partners', COALESCE((
                SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
                FROM (SELECT * FROM partners ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 3) x
            ), '[]'::jsonb)
        ),

        'public_projects', COALESCE((
            SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC NULLS LAST)
            FROM (SELECT * FROM projects WHERE is_public = true
                  ORDER BY created_at DESC NULLS LAST, id DESC LIMIT 4) x
        ), '[]'::jsonb)
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.get_dashboard_snapshot(UUID, DATE, DATE, DATE, DATE, DATE, TEXT) IS
    'Foto agregada del tablero principal (TRY-33): conteos, borradores, atención, CRM, actividad reciente. Excluye órdenes archivadas. SECURITY INVOKER: respeta RLS.';

REVOKE ALL ON FUNCTION public.get_dashboard_snapshot(UUID, DATE, DATE, DATE, DATE, DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_dashboard_snapshot(UUID, DATE, DATE, DATE, DATE, DATE, TEXT) TO authenticated;


-- get_aging_report: una orden archivada nunca tiene saldo; el filtro es defensivo
CREATE OR REPLACE FUNCTION public.get_aging_report(
    p_company_id UUID,
    p_order_type public.order_type DEFAULT 'sale',
    p_as_of      DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_as_of    DATE := COALESCE(p_as_of, CURRENT_DATE);
    v_currency TEXT;
    v_totals   JSONB;
    v_partners JSONB;
BEGIN
    IF NOT public.user_belongs_to_company(p_company_id) THEN
        RAISE EXCEPTION 'No tienes acceso a esta empresa';
    END IF;

    SELECT COALESCE(c.currency, 'MXN') INTO v_currency
    FROM public.company c WHERE c.id = p_company_id;

    WITH open_orders AS (
        SELECT
            o.partner_id,
            ROUND((o.amount_total - o.amount_refunded - o.amount_paid)
                * CASE WHEN o.currency IS DISTINCT FROM v_currency
                       THEN COALESCE(NULLIF(o.exchange_rate, 0), 1) ELSE 1 END, 2) AS balance,
            v_as_of - COALESCE(o.payment_due_date, o.confirmation_date::DATE, o.order_date) AS days_overdue
        FROM public."order" o
        WHERE o.company_id = p_company_id
          AND o.active
          AND o.order_type = p_order_type
          AND o.order_state = 'posted'
          AND COALESCE(o.payment_status, 'unpaid') NOT IN ('paid', 'condoned')
          AND o.amount_total - o.amount_refunded - o.amount_paid > 0.005
    ),
    by_partner AS (
        SELECT
            b.partner_id,
            COUNT(*)                                                                  AS order_count,
            SUM(b.balance)                                                            AS total,
            COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue <= 0), 0)            AS current,
            COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue BETWEEN 1 AND 30), 0)  AS d1_30,
            COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue BETWEEN 31 AND 60), 0) AS d31_60,
            COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue BETWEEN 61 AND 90), 0) AS d61_90,
            COALESCE(SUM(b.balance) FILTER (WHERE b.days_overdue > 90), 0)            AS d90_plus,
            GREATEST(MAX(b.days_overdue), 0)                                          AS max_days_overdue
        FROM open_orders b
        GROUP BY b.partner_id
    )
    SELECT
        jsonb_build_object(
            'count',    COALESCE(SUM(bp.order_count), 0),
            'partners', COUNT(*),
            'total',    COALESCE(SUM(bp.total), 0),
            'current',  COALESCE(SUM(bp.current), 0),
            'd1_30',    COALESCE(SUM(bp.d1_30), 0),
            'd31_60',   COALESCE(SUM(bp.d31_60), 0),
            'd61_90',   COALESCE(SUM(bp.d61_90), 0),
            'd90_plus', COALESCE(SUM(bp.d90_plus), 0)
        ),
        COALESCE(jsonb_agg(jsonb_build_object(
            'partner_id',       bp.partner_id,
            'partner_name',     COALESCE(NULLIF(btrim(p.name), ''), '—'),
            'partner_email',    p.email,
            'partner_phone',    p.phone,
            'order_count',      bp.order_count,
            'total',            bp.total,
            'current',          bp.current,
            'd1_30',            bp.d1_30,
            'd31_60',           bp.d31_60,
            'd61_90',           bp.d61_90,
            'd90_plus',         bp.d90_plus,
            'max_days_overdue', bp.max_days_overdue
        ) ORDER BY bp.total DESC, p.name), '[]'::JSONB)
    INTO v_totals, v_partners
    FROM by_partner bp
    LEFT JOIN public.partner p ON p.id = bp.partner_id;

    RETURN jsonb_build_object(
        'as_of',      v_as_of,
        'order_type', p_order_type,
        'currency',   v_currency,
        'totals',     v_totals,
        'partners',   v_partners
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_aging_report(UUID, public.order_type, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_aging_report(UUID, public.order_type, DATE) TO authenticated;


-- get_partner_statement: sin órdenes archivadas. Una orden archivada pagada
-- tiene saldo 0 (cargos y abonos se cancelan); una condonada deja de sumar el
-- importe que ya no se va a cobrar.
CREATE OR REPLACE FUNCTION public.get_partner_statement(
    p_company_id UUID,
    p_partner_id UUID,
    p_order_type public.order_type DEFAULT 'sale',
    p_from       DATE DEFAULT NULL,
    p_as_of      DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_as_of    DATE := COALESCE(p_as_of, CURRENT_DATE);
    v_currency TEXT;
    v_partner  JSONB;
    v_opening  NUMERIC := 0;
    v_entries  JSONB;
    v_open     JSONB;
BEGIN
    IF NOT public.user_belongs_to_company(p_company_id) THEN
        RAISE EXCEPTION 'No tienes acceso a esta empresa';
    END IF;

    SELECT COALESCE(c.currency, 'MXN') INTO v_currency
    FROM public.company c WHERE c.id = p_company_id;

    SELECT jsonb_build_object(
        'id', p.id, 'name', p.name, 'email', p.email, 'phone', p.phone, 'vat', p.vat
    ) INTO v_partner
    FROM public.partner p WHERE p.id = p_partner_id;

    WITH orders AS (
        SELECT
            o.id, o.name, o.currency,
            COALESCE(o.confirmation_date::DATE, o.order_date) AS posted_on,
            CASE WHEN o.currency IS DISTINCT FROM v_currency
                 THEN COALESCE(NULLIF(o.exchange_rate, 0), 1) ELSE 1 END AS rate,
            o.amount_total
        FROM public."order" o
        WHERE o.company_id = p_company_id
          AND o.active
          AND o.partner_id = p_partner_id
          AND o.order_type = p_order_type
          AND o.order_state = 'posted'
    ),
    movements AS (
        -- Orden confirmada: cargo por el total
        SELECT o.posted_on AS entry_date, 'order'::TEXT AS kind, o.id AS order_id, o.name AS order_name,
               o.name AS reference, ROUND(o.amount_total * o.rate, 2) AS charge, 0::NUMERIC AS credit,
               o.posted_on::TIMESTAMPTZ AS sort_at
        FROM orders o
        UNION ALL
        -- Cobros / pagos (positivos = abono). Un reembolso entregado al cliente
        -- llega como pago negativo: se muestra como cargo.
        SELECT op.paid_at::DATE,
               CASE WHEN op.amount < 0 THEN 'reimbursement' ELSE 'payment' END,
               o.id, o.name, COALESCE(NULLIF(btrim(op.reference), ''), pm.name),
               CASE WHEN op.amount < 0 THEN ROUND(-op.amount * o.rate, 2) ELSE 0 END,
               CASE WHEN op.amount > 0 THEN ROUND(op.amount * o.rate, 2) ELSE 0 END,
               op.paid_at
        FROM public.order_payment op
        JOIN orders o ON o.id = op.order_id
        LEFT JOIN public.payment_method pm ON pm.id = op.payment_method_id
        WHERE op.active = true
        UNION ALL
        -- Devoluciones: abono por el total devuelto
        SELECT rf.created_at::DATE, 'refund', o.id, o.name, COALESCE(rf.name, rf.reason),
               0, ROUND(rf.amount_total * o.rate, 2), rf.created_at
        FROM public.order_refund rf
        JOIN orders o ON o.id = rf.order_id
        WHERE rf.active = true
    )
    SELECT
        COALESCE(SUM(m.charge - m.credit) FILTER (WHERE p_from IS NOT NULL AND m.entry_date < p_from), 0),
        COALESCE(jsonb_agg(jsonb_build_object(
            'date',       m.entry_date,
            'kind',       m.kind,
            'order_id',   m.order_id,
            'order_name', m.order_name,
            'reference',  m.reference,
            'charge',     m.charge,
            'credit',     m.credit
        ) ORDER BY m.sort_at, m.kind) FILTER (WHERE (p_from IS NULL OR m.entry_date >= p_from) AND m.entry_date <= v_as_of), '[]'::JSONB)
    INTO v_opening, v_entries
    FROM movements m;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'order_id',     x.id,
        'order_name',   x.name,
        'order_date',   x.order_date,
        'due_date',     x.due_date,
        'days_overdue', v_as_of - x.due_date,
        'currency',     x.currency,
        'amount_total', x.amount_total,
        'balance',      x.balance
    ) ORDER BY x.due_date, x.name), '[]'::JSONB)
    INTO v_open
    FROM (
        SELECT
            o.id, o.name, o.order_date, o.currency, o.amount_total,
            COALESCE(o.payment_due_date, o.confirmation_date::DATE, o.order_date) AS due_date,
            ROUND((o.amount_total - o.amount_refunded - o.amount_paid)
                * CASE WHEN o.currency IS DISTINCT FROM v_currency
                       THEN COALESCE(NULLIF(o.exchange_rate, 0), 1) ELSE 1 END, 2) AS balance
        FROM public."order" o
        WHERE o.company_id = p_company_id
          AND o.active
          AND o.partner_id = p_partner_id
          AND o.order_type = p_order_type
          AND o.order_state = 'posted'
          AND COALESCE(o.payment_status, 'unpaid') NOT IN ('paid', 'condoned')
          AND o.amount_total - o.amount_refunded - o.amount_paid > 0.005
    ) x;

    RETURN jsonb_build_object(
        'as_of',           v_as_of,
        'from',            p_from,
        'order_type',      p_order_type,
        'currency',        v_currency,
        'partner',         v_partner,
        'opening_balance', v_opening,
        'entries',         v_entries,
        'open_orders',     v_open
    );
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_statement(UUID, UUID, public.order_type, DATE, DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_partner_statement(UUID, UUID, public.order_type, DATE, DATE) TO authenticated;
