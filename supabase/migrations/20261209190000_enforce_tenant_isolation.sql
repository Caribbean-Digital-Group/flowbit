-- ============================================================================
-- TRY-138 — Aislamiento entre empresas
-- ----------------------------------------------------------------------------
-- `rel_partner_company` guarda dos cosas distintas desde 20260522180000:
--   team    = persona del equipo, con acceso al panel
--   partner = contacto de negocio (cliente o proveedor), sin acceso
-- Los helpers de permisos se escribieron antes y no miraban esa columna. Desde
-- aquí, solo una relación `team` cuenta como pertenencia a la empresa.
--
-- No cambia el acceso del equipo: `get_partner_companies` (el selector de
-- empresa) ya solo devolvía relaciones `team`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helpers de pertenencia: exigen relationship_type = 'team'
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_belongs_to_company(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.rel_partner_company rpc
        JOIN public.partner p ON p.id = rpc.partner_id
        WHERE rpc.company_id = p_company_id
          AND p.user_id = auth.uid()
          AND rpc.relationship_type = 'team'
          AND rpc.invitation_status = 'accepted'
          AND rpc.is_active = true
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_company_member(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.rel_partner_company rpc
        JOIN public.partner p ON p.id = rpc.partner_id
        WHERE rpc.company_id = p_company_id
          AND p.user_id = auth.uid()
          AND rpc.relationship_type = 'team'
          AND rpc.invitation_status = 'accepted'
          AND rpc.is_active = true
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_company_admin(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.rel_partner_company rpc
        JOIN public.partner p ON p.id = rpc.partner_id
        WHERE rpc.company_id = p_company_id
          AND p.user_id = auth.uid()
          AND rpc.relationship_type = 'team'
          AND rpc.role IN ('owner', 'admin')
          AND rpc.invitation_status = 'accepted'
          AND rpc.is_active = true
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_company_owner_user(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.rel_partner_company rpc
        JOIN public.partner p ON p.id = rpc.partner_id
        WHERE rpc.company_id = p_company_id
          AND p.user_id = auth.uid()
          AND rpc.relationship_type = 'team'
          AND rpc.role = 'owner'
          AND rpc.invitation_status = 'accepted'
          AND rpc.is_active = true
    );
$$;

-- Mismo criterio en el motor de aprobaciones, que consulta la tabla directamente.
CREATE OR REPLACE FUNCTION public.approval_is_owner(p_company_id UUID, p_partner_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.rel_partner_company r
        JOIN public.partner p ON p.id = r.partner_id
        WHERE r.company_id = p_company_id
          AND r.partner_id = p_partner_id
          AND r.relationship_type = 'team'
          AND r.role = 'owner'
          AND r.invitation_status = 'accepted'
          AND r.is_active = true
          AND p.user_id IS NOT NULL
    );
$$;

CREATE OR REPLACE FUNCTION public.approval_owner_partners(p_company_id UUID)
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT r.partner_id
    FROM public.rel_partner_company r
    JOIN public.partner p ON p.id = r.partner_id
    WHERE r.company_id = p_company_id
      AND r.relationship_type = 'team'
      AND r.role = 'owner'
      AND r.invitation_status = 'accepted'
      AND r.is_active = true
      AND p.user_id IS NOT NULL
    ORDER BY r.created_at NULLS LAST, r.partner_id;
$$;

CREATE OR REPLACE FUNCTION public.approval_row_visible_to(
    p_partner_id             UUID,
    p_request_id             UUID,
    p_company_id             UUID,
    p_requester_partner_id   UUID,
    p_captured_by_partner_id UUID,
    p_category_id            UUID
)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT p_partner_id IS NOT NULL AND (
        p_requester_partner_id = p_partner_id
        OR p_captured_by_partner_id = p_partner_id
        OR EXISTS (
            SELECT 1 FROM public.rel_partner_company rpc
            WHERE rpc.company_id = p_company_id AND rpc.partner_id = p_partner_id
              AND rpc.relationship_type = 'team'
              AND rpc.role IN ('owner', 'admin') AND rpc.invitation_status = 'accepted' AND rpc.is_active = true
        )
        OR EXISTS (
            SELECT 1 FROM public.approval_request_approver a
            WHERE a.request_id = p_request_id AND a.partner_id = p_partner_id
        )
        OR (
            NOT COALESCE((SELECT c.confidential FROM public.approval_category c WHERE c.id = p_category_id), false)
            AND public.approval_department_manager_of(p_company_id, p_requester_partner_id) = p_partner_id
        )
    );
$$;

-- ----------------------------------------------------------------------------
-- 2. Contactos: cada quien ve el suyo y los de sus empresas
-- ----------------------------------------------------------------------------
-- Quedan las políticas «Users can view own partner» y «Users can view partners
-- of their companies», que cubren todos los usos del panel.
DROP POLICY IF EXISTS "Authenticated users can view active partners" ON public.partner;

-- ----------------------------------------------------------------------------
-- 3. Proyectos: los RPC validan la empresa de la fila
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_project_status(
    p_project_id UUID,
    p_new_status public.project_status
)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_project RECORD;
BEGIN
    SELECT id, company_id, status
    INTO v_project
    FROM public.project
    WHERE id = p_project_id
    FOR UPDATE;

    IF v_project.id IS NULL THEN
        RAISE EXCEPTION 'Project not found';
    END IF;

    IF NOT public.user_belongs_to_company(v_project.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    IF v_project.status = p_new_status THEN
        RETURN true;
    END IF;

    UPDATE public.project
    SET status = p_new_status,
        updated_by = auth.uid()
    WHERE id = p_project_id;

    RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_project_task_status(
    p_task_id UUID,
    p_new_status public.project_task_status
)
RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_task RECORD;
BEGIN
    SELECT id, company_id, status
    INTO v_task
    FROM public.project_task
    WHERE id = p_task_id
    FOR UPDATE;

    IF v_task.id IS NULL THEN
        RAISE EXCEPTION 'Project task not found';
    END IF;

    IF NOT public.user_belongs_to_company(v_task.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    IF v_task.status = p_new_status THEN
        RETURN true;
    END IF;

    UPDATE public.project_task
    SET status = p_new_status,
        updated_by = auth.uid()
    WHERE id = p_task_id;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_project_status(UUID, public.project_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_project_status(UUID, public.project_status) TO authenticated;
REVOKE ALL ON FUNCTION public.set_project_task_status(UUID, public.project_task_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_project_task_status(UUID, public.project_task_status) TO authenticated;

-- El recálculo de montos es interno: solo lo llama el trigger de órdenes. El
-- trigger pasa a SECURITY DEFINER para poder llamarlo sin exponerlo como RPC.
ALTER FUNCTION public.recompute_project_order_amounts(UUID) SET search_path = public;
ALTER FUNCTION public.sync_project_order_amounts() SECURITY DEFINER;
ALTER FUNCTION public.sync_project_order_amounts() SET search_path = public;
REVOKE ALL ON FUNCTION public.recompute_project_order_amounts(UUID) FROM PUBLIC, anon, authenticated;
