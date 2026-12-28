-- TRY-148 · RLS: la empresa se resuelve una vez por consulta y no una vez por fila (grupo 1: tablas grandes).
--
-- `user_belongs_to_company(company_id)` depende de la fila, así que PostgreSQL la ejecuta en cada una.
-- `company_id = ANY (ARRAY(SELECT my_company_ids()))` no depende de ella: se calcula una vez, antes de leer.
-- Se usa ANY (ARRAY(…)) y no IN (SELECT …): dentro de un EXISTS, IN se vuelve un semi join que llama la función
-- por cada fila otra vez, y v_order_lines salía más lenta que antes.
-- El acceso es el mismo. Solo cambia USING; los WITH CHECK (altas y ediciones) siguen con los helpers.
-- Ver docs/security-definer.md.

-- Las dos funciones preguntan al helper por cada empresa de la persona en lugar de copiar sus condiciones:
-- si la regla de pertenencia cambia, cambia en un solo lugar.
CREATE OR REPLACE FUNCTION public.my_company_ids()
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER ROWS 5
SET search_path = public
AS $$
    SELECT c.company_id
    FROM (
        SELECT DISTINCT rpc.company_id
        FROM public.rel_partner_company rpc
        JOIN public.partner p ON p.id = rpc.partner_id
        WHERE p.user_id = auth.uid()
    ) c
    WHERE public.user_belongs_to_company(c.company_id);
$$;

CREATE OR REPLACE FUNCTION public.my_admin_company_ids()
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER ROWS 5
SET search_path = public
AS $$
    SELECT c.company_id
    FROM (
        SELECT DISTINCT rpc.company_id
        FROM public.rel_partner_company rpc
        JOIN public.partner p ON p.id = rpc.partner_id
        WHERE p.user_id = auth.uid()
    ) c
    WHERE public.is_company_admin(c.company_id);
$$;

COMMENT ON FUNCTION public.my_company_ids() IS 'Empresas donde la persona es del equipo. En RLS: company_id = ANY (ARRAY(SELECT my_company_ids()))';
COMMENT ON FUNCTION public.my_admin_company_ids() IS 'Empresas donde la persona es owner o admin. En RLS: company_id = ANY (ARRAY(SELECT my_admin_company_ids()))';

-- `anon` también, como los demás helpers de RLS: sin sesión no devuelven filas.
REVOKE ALL ON FUNCTION public.my_company_ids(), public.my_admin_company_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_company_ids(), public.my_admin_company_ids() TO anon, authenticated, service_role;

-- ─── Ventas ───
ALTER POLICY "Users can delete draft company orders" ON public."order"
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())) AND order_state = 'draft');
ALTER POLICY "Users can view company orders" ON public."order"
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can update company orders" ON public."order"
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can delete order lines" ON public.order_line
    USING (EXISTS (
        SELECT 1 FROM public."order" o
        WHERE o.id = order_line.order_id AND o.company_id = ANY (ARRAY(SELECT public.my_company_ids())) AND o.order_state = 'draft'
    ));
ALTER POLICY "Users can view order lines" ON public.order_line
    USING (EXISTS (
        SELECT 1 FROM public."order" o
        WHERE o.id = order_line.order_id AND o.company_id = ANY (ARRAY(SELECT public.my_company_ids()))
    ));
ALTER POLICY "Users can update order lines" ON public.order_line
    USING (EXISTS (
        SELECT 1 FROM public."order" o
        WHERE o.id = order_line.order_id AND o.company_id = ANY (ARRAY(SELECT public.my_company_ids())) AND o.order_state = 'draft'
    ));
ALTER POLICY "Users can view company order payments" ON public.order_payment
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company refunds" ON public.order_refund
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company refund lines" ON public.order_refund_line
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));

-- ─── Inventario ───
ALTER POLICY "Users can delete company products" ON public.product
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company products" ON public.product
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can update company products" ON public.product
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company stock moves" ON public.stock_move
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company stock quants" ON public.stock_quant
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can manage company pickings" ON public.picking
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company pickings" ON public.picking
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can manage picking lines" ON public.picking_line
    USING (EXISTS (
        SELECT 1 FROM public.picking p
        WHERE p.id = picking_line.picking_id AND p.company_id = ANY (ARRAY(SELECT public.my_company_ids())) AND p.status IN ('borrador', 'publicado')
    ));
ALTER POLICY "Users can view picking lines" ON public.picking_line
    USING (EXISTS (
        SELECT 1 FROM public.picking p
        WHERE p.id = picking_line.picking_id AND p.company_id = ANY (ARRAY(SELECT public.my_company_ids()))
    ));

-- ─── Proyectos y CRM ───
ALTER POLICY "Users can delete company projects" ON public.project
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company projects" ON public.project
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can update company projects" ON public.project
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can manage project tasks" ON public.project_task
    USING (EXISTS (
        SELECT 1 FROM public.project p
        WHERE p.id = project_task.project_id AND p.company_id = ANY (ARRAY(SELECT public.my_company_ids()))
    ));
ALTER POLICY "Users can view project tasks" ON public.project_task
    USING (EXISTS (
        SELECT 1 FROM public.project p
        WHERE p.id = project_task.project_id AND p.company_id = ANY (ARRAY(SELECT public.my_company_ids()))
    ));
ALTER POLICY "Users can manage company crm leads" ON public.crm_lead
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company crm leads" ON public.crm_lead
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can manage company crm activities" ON public.crm_activity
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "Users can view company crm activities" ON public.crm_activity
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));

-- ─── Gastos, asistencias y bitácora ───
ALTER POLICY "expense_select_company" ON public.expense
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "expense_update_company" ON public.expense
    USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())));
ALTER POLICY "hr_attendance_select_own_or_admin" ON public.hr_attendance
    USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())) OR public.hr_is_own_employee(employee_id));
ALTER POLICY "hr_attendance_admin_update" ON public.hr_attendance
    USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())));
ALTER POLICY "hr_attendance_day_select_own_or_admin" ON public.hr_attendance_day
    USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())) OR public.hr_is_own_employee(employee_id));
ALTER POLICY "audit_log_select_admin" ON public.audit_log
    USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())));
