-- TRY-140 · Funciones SECURITY DEFINER: search_path fijo en todas y empresa validada en dos RPC de RR. HH.
--
-- 1. Las que aún no fijaban search_path resuelven nombres con el esquema de quien llama. Se fija `public`,
--    como ya hacen las demás (docs/security-definer.md).
-- 2. payroll_period_status y hr_count_leave_days respondían por id sin comprobar la empresa.
-- scripts/ci/check-definer-guards.sh impide que vuelva a pasar.

-- ─── 1. search_path ─────────────────────────────────────────────────────────
ALTER FUNCTION public.add_pos_cash_movement(p_session_id uuid, p_movement_type pos_movement_type, p_amount numeric, p_reason text) SET search_path = public;
ALTER FUNCTION public.append_crm_lead_order_history() SET search_path = public;
ALTER FUNCTION public.close_pos_session(p_session_id uuid, p_counts jsonb, p_notes text) SET search_path = public;
ALTER FUNCTION public.create_partner_for_company(p_company_id uuid, p_partner jsonb) SET search_path = public;
ALTER FUNCTION public.get_company_members(p_company_id uuid, p_relationship_type partner_relationship_type) SET search_path = public;
ALTER FUNCTION public.get_my_invitations() SET search_path = public;
ALTER FUNCTION public.get_pos_session_summary(p_session_id uuid) SET search_path = public;
ALTER FUNCTION public.is_invited_to_company(p_company_id uuid) SET search_path = public;
ALTER FUNCTION public.is_own_partner(p_partner_id uuid) SET search_path = public;
ALTER FUNCTION public.open_pos_session(p_register_id uuid, p_opening_balance numeric, p_notes text) SET search_path = public;
ALTER FUNCTION public.record_initial_product_stock() SET search_path = public;
ALTER FUNCTION public.remove_company_member(p_rel_id uuid) SET search_path = public;
ALTER FUNCTION public.respond_to_invitation(p_rel_id uuid, p_accept boolean) SET search_path = public;
ALTER FUNCTION public.seed_product_uoms(p_company_id uuid) SET search_path = public;
ALTER FUNCTION public.sync_restock_task_on_stock_change() SET search_path = public;
ALTER FUNCTION public.update_member_role(p_rel_id uuid, p_role partner_company_role) SET search_path = public;
ALTER FUNCTION public.update_partner_for_company(p_partner_id uuid, p_updates jsonb) SET search_path = public;

-- ─── 2. Validación de empresa ───────────────────────────────────────────────
-- La usa la política de payroll_slip: responde al equipo de la empresa y a quien tiene un recibo en ese periodo
-- (un empleado puede no ser del equipo). A los demás, NULL.
CREATE OR REPLACE FUNCTION public.payroll_period_status(p_period_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT pp.status
    FROM public.payroll_period pp
    WHERE pp.id = p_period_id
      AND (
        public.user_belongs_to_company(pp.company_id)
        OR EXISTS (
            SELECT 1 FROM public.payroll_slip s
            WHERE s.period_id = pp.id AND public.hr_is_own_employee(s.employee_id)
        )
      );
$$;

REVOKE ALL ON FUNCTION public.payroll_period_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_period_status(UUID) TO authenticated;

-- Mismo cálculo; ahora solo para el equipo de la empresa o la propia persona. Sin sesión (tareas programadas
-- que disparan el trigger de hr_leave_request) sigue respondiendo: `anon` no tiene EXECUTE.
CREATE OR REPLACE FUNCTION public.hr_count_leave_days(
    p_employee_id UUID,
    p_start       DATE,
    p_end         DATE,
    p_half_day    BOOLEAN DEFAULT false
)
RETURNS NUMERIC LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_employee  public.employee;
    v_days      INTEGER;
BEGIN
    SELECT * INTO v_employee FROM public.employee WHERE id = p_employee_id;

    IF auth.uid() IS NOT NULL
       AND NOT public.user_belongs_to_company(v_employee.company_id)
       AND NOT public.hr_is_own_employee(p_employee_id) THEN
        RAISE EXCEPTION 'Sin acceso al empleado' USING ERRCODE = '42501';
    END IF;

    SELECT count(*)::INTEGER INTO v_days
    FROM generate_series(p_start, p_end, INTERVAL '1 day') AS g(d)
    WHERE NOT EXISTS (
            SELECT 1 FROM public.hr_holiday h
            WHERE h.company_id = v_employee.company_id AND h.holiday_date = g.d::DATE AND h.active IS TRUE
        )
      AND (
        CASE
            WHEN v_employee.work_schedule_id IS NULL THEN EXTRACT(ISODOW FROM g.d) BETWEEN 1 AND 5
            ELSE EXISTS (
                SELECT 1 FROM public.hr_work_schedule_line l
                WHERE l.schedule_id = v_employee.work_schedule_id
                  AND l.weekday = EXTRACT(DOW FROM g.d)::SMALLINT
                  AND l.active IS TRUE
            )
        END
      );

    IF p_half_day AND v_days > 0 THEN
        RETURN 0.5;
    END IF;
    RETURN v_days;
END;
$$;

REVOKE ALL ON FUNCTION public.hr_count_leave_days(UUID, DATE, DATE, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hr_count_leave_days(UUID, DATE, DATE, BOOLEAN) TO authenticated;
