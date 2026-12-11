-- ╔══════════════════════════════════════════════════════════════╗
-- ║  create_project_timesheet (TRY-46, fase 1)                   ║
-- ║  Registro de horas sobre tareas de proyecto                  ║
-- ║  1. project_timesheet: quién trabajó, cuándo y cuántas horas ║
-- ║  2. Trigger BEFORE: empresa y proyecto salen de la tarea     ║
-- ║  3. Trigger AFTER: project_task.actual_hours = suma de horas ║
-- ║  4. Trigger en project_task: las horas reales no se editan   ║
-- ║     a mano mientras la tarea tenga registros                 ║
-- ║  5. RLS: cada quien ve y edita lo suyo; owner/admin todo     ║
-- ╚══════════════════════════════════════════════════════════════╝
--
-- Reglas:
--   · project_id y company_id NO se confían al cliente: se copian de la tarea.
--     Una tarea de otra empresa se rechaza.
--   · partner_id es la persona que trabajó. Si no se envía, es quien registra.
--     Debe ser parte del equipo de la empresa.
--   · Sin DELETE: un registro se archiva (active = false) y deja de sumar.
--   · actual_hours de la tarea solo se recalcula si la tarea tiene al menos un
--     registro (activo o archivado). Las tareas sin registros conservan el valor
--     capturado a mano.
-- Documentación: docs/timesheets.md.

-- ═══════════════════════════════════════════════════════════════════
-- 1. Tabla
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.project_timesheet (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    task_id     UUID NOT NULL REFERENCES public.project_task(id) ON DELETE CASCADE,
    project_id  UUID NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
    partner_id  UUID NOT NULL REFERENCES public.partner(id) ON DELETE RESTRICT,
    work_date   DATE NOT NULL,
    hours       NUMERIC(6, 2) NOT NULL CHECK (hours > 0 AND hours <= 24),
    description TEXT,
    billable    BOOLEAN NOT NULL DEFAULT true,

    active      BOOLEAN DEFAULT true,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now(),
    created_by  UUID REFERENCES auth.users(id),
    updated_by  UUID REFERENCES auth.users(id)
);

COMMENT ON TABLE public.project_timesheet IS
    'Horas trabajadas por persona y día sobre una tarea de proyecto. La suma de los registros activos es project_task.actual_hours.';
COMMENT ON COLUMN public.project_timesheet.project_id IS
    'Copiado de la tarea por trigger; no se acepta del cliente.';
COMMENT ON COLUMN public.project_timesheet.partner_id IS
    'Persona que trabajó (miembro del equipo). Por defecto, quien registra.';

CREATE INDEX IF NOT EXISTS idx_project_timesheet_company      ON public.project_timesheet(company_id);
CREATE INDEX IF NOT EXISTS idx_project_timesheet_active       ON public.project_timesheet(active);
CREATE INDEX IF NOT EXISTS idx_project_timesheet_task         ON public.project_timesheet(task_id);
CREATE INDEX IF NOT EXISTS idx_project_timesheet_project      ON public.project_timesheet(project_id);
CREATE INDEX IF NOT EXISTS idx_project_timesheet_partner_date ON public.project_timesheet(company_id, partner_id, work_date);

ALTER TABLE public.project_timesheet ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_project_timesheet_updated_at ON public.project_timesheet;
CREATE TRIGGER update_project_timesheet_updated_at
    BEFORE UPDATE ON public.project_timesheet
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ═══════════════════════════════════════════════════════════════════
-- 2. BEFORE INSERT/UPDATE: empresa, proyecto y persona consistentes
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.project_timesheet_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_task_company UUID;
    v_task_project UUID;
BEGIN
    SELECT company_id, project_id INTO v_task_company, v_task_project
    FROM public.project_task
    WHERE id = NEW.task_id;

    IF v_task_company IS NULL THEN
        RAISE EXCEPTION 'Tarea no encontrada' USING ERRCODE = '23503';
    END IF;

    IF NEW.company_id IS NOT NULL AND NEW.company_id <> v_task_company THEN
        RAISE EXCEPTION 'La tarea no pertenece a esta empresa' USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'UPDATE' AND v_task_company <> OLD.company_id THEN
        RAISE EXCEPTION 'No se puede mover un registro de horas a otra empresa' USING ERRCODE = '42501';
    END IF;

    NEW.company_id := v_task_company;
    NEW.project_id := v_task_project;
    NEW.partner_id := COALESCE(NEW.partner_id, public.current_user_partner_row_id());

    IF NEW.partner_id IS NULL THEN
        RAISE EXCEPTION 'No se pudo identificar a la persona que trabajó' USING ERRCODE = '23502';
    END IF;

    -- Solo personas del equipo de la empresa (no clientes ni proveedores).
    IF (TG_OP = 'INSERT' OR NEW.partner_id IS DISTINCT FROM OLD.partner_id)
       AND NOT EXISTS (
            SELECT 1
            FROM public.rel_partner_company rpc
            WHERE rpc.company_id = v_task_company
              AND rpc.partner_id = NEW.partner_id
              AND rpc.relationship_type = 'team'
              AND rpc.invitation_status = 'accepted'
              AND rpc.is_active = true
       ) THEN
        RAISE EXCEPTION 'La persona no forma parte del equipo de esta empresa' USING ERRCODE = '42501';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.project_timesheet_before_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS project_timesheet_before_write ON public.project_timesheet;
CREATE TRIGGER project_timesheet_before_write
    BEFORE INSERT OR UPDATE ON public.project_timesheet
    FOR EACH ROW EXECUTE FUNCTION public.project_timesheet_before_write();

-- ═══════════════════════════════════════════════════════════════════
-- 3. Horas reales de la tarea = suma de registros activos
-- ═══════════════════════════════════════════════════════════════════

/** Suma de horas activas de una tarea, o NULL si la tarea no tiene registros. Interna. */
CREATE OR REPLACE FUNCTION public.project_task_timesheet_hours(p_task_id UUID)
RETURNS NUMERIC
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT CASE
        WHEN COUNT(*) = 0 THEN NULL
        ELSE COALESCE(SUM(hours) FILTER (WHERE active IS TRUE), 0)
    END
    FROM public.project_timesheet
    WHERE task_id = p_task_id;
$$;

REVOKE ALL ON FUNCTION public.project_task_timesheet_hours(UUID) FROM PUBLIC, anon, authenticated;

/** Recalcula project_task.actual_hours de una tarea con registros. Interna. */
CREATE OR REPLACE FUNCTION public.sync_project_task_logged_hours(p_task_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_hours NUMERIC;
BEGIN
    IF p_task_id IS NULL THEN
        RETURN;
    END IF;

    v_hours := public.project_task_timesheet_hours(p_task_id);
    IF v_hours IS NULL THEN
        RETURN;
    END IF;

    UPDATE public.project_task
    SET actual_hours = v_hours
    WHERE id = p_task_id
      AND actual_hours IS DISTINCT FROM v_hours;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_project_task_logged_hours(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.project_timesheet_after_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        PERFORM public.sync_project_task_logged_hours(OLD.task_id);
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.task_id IS DISTINCT FROM OLD.task_id) THEN
        PERFORM public.sync_project_task_logged_hours(NEW.task_id);
    END IF;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.project_timesheet_after_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS project_timesheet_after_write ON public.project_timesheet;
CREATE TRIGGER project_timesheet_after_write
    AFTER INSERT OR UPDATE OF task_id, hours, active OR DELETE ON public.project_timesheet
    FOR EACH ROW EXECUTE FUNCTION public.project_timesheet_after_write();

-- ═══════════════════════════════════════════════════════════════════
-- 4. project_task: con registros, actual_hours no se escribe a mano
-- ═══════════════════════════════════════════════════════════════════
-- Formularios que envían actual_hours (detalle de tarea, panel del proyecto)
-- no pueden pisar la suma de los registros.
CREATE OR REPLACE FUNCTION public.project_task_keep_logged_hours()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_hours NUMERIC;
BEGIN
    v_hours := public.project_task_timesheet_hours(NEW.id);
    IF v_hours IS NOT NULL THEN
        NEW.actual_hours := v_hours;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.project_task_keep_logged_hours() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS project_task_keep_logged_hours ON public.project_task;
CREATE TRIGGER project_task_keep_logged_hours
    BEFORE UPDATE OF actual_hours ON public.project_task
    FOR EACH ROW
    WHEN (NEW.actual_hours IS DISTINCT FROM OLD.actual_hours)
    EXECUTE FUNCTION public.project_task_keep_logged_hours();

-- ═══════════════════════════════════════════════════════════════════
-- 5. RLS
-- ═══════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Members view own timesheets, admins all" ON public.project_timesheet;
CREATE POLICY "Members view own timesheets, admins all" ON public.project_timesheet
    FOR SELECT USING (
        public.user_belongs_to_company(company_id)
        AND (public.is_own_partner(partner_id) OR public.is_company_admin(company_id))
    );

DROP POLICY IF EXISTS "Members log own timesheets, admins any" ON public.project_timesheet;
CREATE POLICY "Members log own timesheets, admins any" ON public.project_timesheet
    FOR INSERT WITH CHECK (
        public.user_belongs_to_company(company_id)
        AND (public.is_own_partner(partner_id) OR public.is_company_admin(company_id))
    );

DROP POLICY IF EXISTS "Members edit own timesheets, admins any" ON public.project_timesheet;
CREATE POLICY "Members edit own timesheets, admins any" ON public.project_timesheet
    FOR UPDATE
    USING (
        public.user_belongs_to_company(company_id)
        AND (public.is_own_partner(partner_id) OR public.is_company_admin(company_id))
    )
    WITH CHECK (
        public.user_belongs_to_company(company_id)
        AND (public.is_own_partner(partner_id) OR public.is_company_admin(company_id))
    );

-- Sin política de DELETE: se archiva con active = false.
REVOKE ALL ON public.project_timesheet FROM anon;
REVOKE DELETE, TRUNCATE ON public.project_timesheet FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON public.project_timesheet TO authenticated;
