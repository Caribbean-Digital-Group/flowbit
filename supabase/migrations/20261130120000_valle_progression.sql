-- ============================================================================
-- Valle Bit, Fase 3 (TRY-82): experiencia, ranking y avatares del equipo
--
-- La experiencia (XP) la otorga la base, nunca el navegador: triggers sobre las
-- tablas del ERP insertan en `valle_xp_event` cuando alguien completa una tarea,
-- decide una aprobación, cierra un seguimiento de CRM o cumple una misión.
--
--   * Una sola vez por elemento: UNIQUE (source_kind, source_id). Reabrir y
--     volver a completar no suma de nuevo.
--   * Tope diario por persona y empresa, para que crear y cerrar tareas en
--     serie no infle el ranking.
--   * Otorgar XP jamás rompe la operación que lo originó: cualquier error se
--     convierte en WARNING y la transacción del ERP sigue.
--
-- Niveles y logros no se guardan: se derivan del XP y de los conteos que
-- devuelve `valle_get_progress`. No hay XP retroactivo.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Bitácora de experiencia
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.valle_xp_event (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    partner_id  UUID NOT NULL REFERENCES public.partner(id) ON DELETE CASCADE,

    -- task | approval | activity | mission
    source_kind TEXT NOT NULL,
    source_id   UUID NOT NULL,
    xp          INTEGER NOT NULL,
    -- Tarea terminada en su fecha límite o antes
    on_time     BOOLEAN NOT NULL DEFAULT false,
    -- Texto corto para «actividad reciente» (nombre de la tarea, misión…)
    label       TEXT,

    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT valle_xp_event_kind CHECK (source_kind IN ('task', 'approval', 'activity', 'mission')),
    CONSTRAINT valle_xp_event_xp_positive CHECK (xp > 0),
    CONSTRAINT valle_xp_event_once UNIQUE (source_kind, source_id)
);

COMMENT ON TABLE public.valle_xp_event IS
    'Experiencia de Valle Bit (TRY-82). La escriben solo los triggers; es inmutable y sin escritura desde el cliente';

ALTER TABLE public.valle_xp_event ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_valle_xp_event_company ON public.valle_xp_event(company_id, created_at);
CREATE INDEX IF NOT EXISTS idx_valle_xp_event_partner ON public.valle_xp_event(company_id, partner_id, created_at);

-- Cada quien lee solo su propio detalle. El ranking sale del RPC, que respeta
-- el ajuste de la empresa; así no se puede reconstruir leyendo la tabla.
DROP POLICY IF EXISTS valle_xp_event_select_own ON public.valle_xp_event;
CREATE POLICY valle_xp_event_select_own ON public.valle_xp_event
    FOR SELECT TO authenticated
    USING (partner_id = public.current_user_partner_row_id() AND public.is_company_member(company_id));

REVOKE ALL ON public.valle_xp_event FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.valle_xp_event TO authenticated;
GRANT ALL ON public.valle_xp_event TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Ajustes de Valle Bit por empresa
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.valle_settings (
    company_id      UUID PRIMARY KEY REFERENCES public.company(id) ON DELETE CASCADE,
    ranking_enabled BOOLEAN NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by      UUID REFERENCES auth.users(id)
);

COMMENT ON TABLE public.valle_settings IS
    'Ajustes de Valle Bit por empresa (TRY-82). Sin fila = valores por defecto. Se escribe con valle_set_ranking_enabled';

ALTER TABLE public.valle_settings ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_valle_settings_updated_at ON public.valle_settings;
CREATE TRIGGER update_valle_settings_updated_at
    BEFORE UPDATE ON public.valle_settings
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP POLICY IF EXISTS valle_settings_select_team ON public.valle_settings;
CREATE POLICY valle_settings_select_team ON public.valle_settings
    FOR SELECT TO authenticated
    USING (public.is_company_member(company_id));

REVOKE ALL ON public.valle_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.valle_settings TO authenticated;
GRANT ALL ON public.valle_settings TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Otorgar XP (interno)
-- ----------------------------------------------------------------------------
-- Tope de XP que una persona puede ganar por día en una empresa.
CREATE OR REPLACE FUNCTION public.valle_daily_xp_cap()
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 400 $$;

REVOKE ALL ON FUNCTION public.valle_daily_xp_cap() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_daily_xp_cap() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.valle_award_xp(
    p_company_id  UUID,
    p_partner_id  UUID,
    p_source_kind TEXT,
    p_source_id   UUID,
    p_xp          INTEGER,
    p_on_time     BOOLEAN DEFAULT false,
    p_label       TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_today INTEGER;
    v_xp    INTEGER;
BEGIN
    IF p_company_id IS NULL OR p_partner_id IS NULL OR p_source_id IS NULL OR COALESCE(p_xp, 0) <= 0 THEN
        RETURN;
    END IF;
    -- Solo juega el equipo de la empresa (no contactos externos).
    IF NOT public.valle_is_team_partner(p_company_id, p_partner_id) THEN
        RETURN;
    END IF;

    SELECT COALESCE(SUM(xp), 0) INTO v_today
    FROM public.valle_xp_event
    WHERE company_id = p_company_id
      AND partner_id = p_partner_id
      AND created_at >= date_trunc('day', now());

    v_xp := LEAST(p_xp, public.valle_daily_xp_cap() - v_today);
    IF v_xp <= 0 THEN
        RETURN;
    END IF;

    INSERT INTO public.valle_xp_event (company_id, partner_id, source_kind, source_id, xp, on_time, label)
    VALUES (p_company_id, p_partner_id, p_source_kind, p_source_id, v_xp, COALESCE(p_on_time, false), left(p_label, 120))
    ON CONFLICT (source_kind, source_id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
    -- El juego nunca debe tumbar una operación del ERP.
    RAISE WARNING 'valle_award_xp: % (%)', SQLERRM, SQLSTATE;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_award_xp(UUID, UUID, TEXT, UUID, INTEGER, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Triggers sobre las tablas del ERP
-- ----------------------------------------------------------------------------
-- Tarea de proyecto completada: 20–50 según prioridad, +50 % si fue a tiempo.
CREATE OR REPLACE FUNCTION public.valle_xp_on_task_completed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_base    INTEGER;
    v_on_time BOOLEAN;
BEGIN
    v_base := CASE NEW.priority::text
        WHEN 'urgent' THEN 50
        WHEN 'high'   THEN 40
        WHEN 'medium' THEN 30
        ELSE 20
    END;
    v_on_time := NEW.due_date IS NOT NULL AND CURRENT_DATE <= NEW.due_date;

    PERFORM public.valle_award_xp(
        NEW.company_id,
        -- Sin responsable, la gana quien la completó.
        COALESCE(NEW.responsible_partner_id, public.current_user_partner_row_id()),
        'task', NEW.id,
        CASE WHEN v_on_time THEN (v_base * 3) / 2 ELSE v_base END,
        v_on_time, NEW.name
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'valle_xp_on_task_completed: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS valle_xp_task_completed ON public.project_task;
CREATE TRIGGER valle_xp_task_completed
    AFTER UPDATE OF status ON public.project_task
    FOR EACH ROW
    WHEN (NEW.status::text = 'completed' AND OLD.status::text IS DISTINCT FROM 'completed')
    EXECUTE FUNCTION public.valle_xp_on_task_completed();

-- Seguimiento de CRM cerrado: 10.
CREATE OR REPLACE FUNCTION public.valle_xp_on_activity_done()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.valle_award_xp(
        NEW.company_id,
        COALESCE(NEW.responsible_partner_id, public.current_user_partner_row_id()),
        'activity', NEW.id, 10, false, NEW.title
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'valle_xp_on_activity_done: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS valle_xp_activity_done ON public.crm_activity;
CREATE TRIGGER valle_xp_activity_done
    AFTER UPDATE OF status ON public.crm_activity
    FOR EACH ROW
    WHEN (NEW.status::text = 'done' AND OLD.status::text IS DISTINCT FROM 'done')
    EXECUTE FUNCTION public.valle_xp_on_activity_done();

-- Decisión de aprobación (aprobar o rechazar): 15 a quien decide.
CREATE OR REPLACE FUNCTION public.valle_xp_on_approval_decided()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.valle_award_xp(NEW.company_id, NEW.partner_id, 'approval', NEW.id, 15, false, 'Decisión de aprobación');
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'valle_xp_on_approval_decided: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS valle_xp_approval_decided ON public.approval_request_approver;
CREATE TRIGGER valle_xp_approval_decided
    AFTER UPDATE OF status ON public.approval_request_approver
    FOR EACH ROW
    WHEN (NEW.status IN ('approved', 'rejected') AND OLD.status = 'pending')
    EXECUTE FUNCTION public.valle_xp_on_approval_decided();

-- Misión cumplida: 20, 40 u 80 según dificultad, a quien la cumplió.
CREATE OR REPLACE FUNCTION public.valle_xp_on_mission_done()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.valle_award_xp(
        NEW.company_id,
        COALESCE(NEW.completed_by, NEW.assignee_partner_id),
        'mission', NEW.id,
        CASE NEW.difficulty WHEN 'hard' THEN 80 WHEN 'easy' THEN 20 ELSE 40 END,
        NEW.due_date IS NOT NULL AND CURRENT_DATE <= NEW.due_date,
        NEW.title
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'valle_xp_on_mission_done: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS valle_xp_mission_done ON public.valle_mission;
CREATE TRIGGER valle_xp_mission_done
    AFTER UPDATE OF status ON public.valle_mission
    FOR EACH ROW
    WHEN (NEW.status = 'done' AND OLD.status <> 'done')
    EXECUTE FUNCTION public.valle_xp_on_mission_done();

REVOKE ALL ON FUNCTION public.valle_xp_on_task_completed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.valle_xp_on_activity_done() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.valle_xp_on_approval_decided() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.valle_xp_on_mission_done() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. valle_get_progress: mi experiencia y mis conteos en una empresa
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_get_progress(p_company_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_partner UUID := public.current_user_partner_row_id();
    v_result  JSONB;
BEGIN
    IF v_partner IS NULL OR NOT public.is_company_member(p_company_id) THEN
        RAISE EXCEPTION 'Sin acceso a la empresa' USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_build_object(
        'partner_id', v_partner,
        'xp', COALESCE(SUM(e.xp), 0),
        'xp_today', COALESCE(SUM(e.xp) FILTER (WHERE e.created_at >= date_trunc('day', now())), 0),
        'daily_cap', public.valle_daily_xp_cap(),
        'events', COUNT(*),
        'tasks', COUNT(*) FILTER (WHERE e.source_kind = 'task'),
        'tasks_on_time', COUNT(*) FILTER (WHERE e.source_kind = 'task' AND e.on_time),
        'approvals', COUNT(*) FILTER (WHERE e.source_kind = 'approval'),
        'activities', COUNT(*) FILTER (WHERE e.source_kind = 'activity'),
        'missions', COUNT(*) FILTER (WHERE e.source_kind = 'mission'),
        'hard_missions', (
            SELECT COUNT(*) FROM public.valle_xp_event x
            JOIN public.valle_mission m ON m.id = x.source_id
            WHERE x.company_id = p_company_id AND x.partner_id = v_partner
              AND x.source_kind = 'mission' AND m.difficulty = 'hard'
        ),
        'active_days', COUNT(DISTINCT e.created_at::date),
        'ranking_enabled', COALESCE(
            (SELECT s.ranking_enabled FROM public.valle_settings s WHERE s.company_id = p_company_id), true
        ),
        'recent', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'kind', r.source_kind, 'xp', r.xp, 'label', r.label, 'on_time', r.on_time, 'at', r.created_at
            ) ORDER BY r.created_at DESC)
            FROM (
                SELECT x.source_kind, x.xp, x.label, x.on_time, x.created_at
                FROM public.valle_xp_event x
                WHERE x.company_id = p_company_id AND x.partner_id = v_partner
                ORDER BY x.created_at DESC
                LIMIT 8
            ) r
        ), '[]'::jsonb)
    )
    INTO v_result
    FROM public.valle_xp_event e
    WHERE e.company_id = p_company_id AND e.partner_id = v_partner;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_get_progress(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_get_progress(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. valle_get_ranking: XP por persona desde una fecha (NULL = histórico)
--
-- Con el ranking oculto devuelve solo la fila de quien llama. Incluye el XP
-- total de cada persona para mostrar su nivel.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_get_ranking(p_company_id UUID, p_since TIMESTAMPTZ DEFAULT NULL)
RETURNS TABLE (partner_id UUID, xp BIGINT, events BIGINT, total_xp BIGINT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_partner UUID := public.current_user_partner_row_id();
    v_enabled BOOLEAN;
BEGIN
    IF v_partner IS NULL OR NOT public.is_company_member(p_company_id) THEN
        RAISE EXCEPTION 'Sin acceso a la empresa' USING ERRCODE = '42501';
    END IF;

    SELECT COALESCE((SELECT s.ranking_enabled FROM public.valle_settings s WHERE s.company_id = p_company_id), true)
    INTO v_enabled;

    RETURN QUERY
    SELECT e.partner_id,
           COALESCE(SUM(e.xp) FILTER (WHERE p_since IS NULL OR e.created_at >= p_since), 0)::BIGINT,
           COUNT(*) FILTER (WHERE p_since IS NULL OR e.created_at >= p_since)::BIGINT,
           SUM(e.xp)::BIGINT
    FROM public.valle_xp_event e
    WHERE e.company_id = p_company_id
      AND (v_enabled OR e.partner_id = v_partner)
    GROUP BY e.partner_id
    HAVING COUNT(*) FILTER (WHERE p_since IS NULL OR e.created_at >= p_since) > 0
        OR e.partner_id = v_partner
    ORDER BY 2 DESC, 4 DESC, e.partner_id
    LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_get_ranking(UUID, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_get_ranking(UUID, TIMESTAMPTZ) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. valle_set_ranking_enabled: solo el owner muestra u oculta el ranking
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_set_ranking_enabled(p_company_id UUID, p_enabled BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL OR NOT public.is_company_owner_user(p_company_id) THEN
        RAISE EXCEPTION 'Solo el owner puede cambiar el ranking de Valle Bit' USING ERRCODE = '42501';
    END IF;
    IF p_enabled IS NULL THEN
        RAISE EXCEPTION 'Valor no válido' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.valle_settings (company_id, ranking_enabled, updated_by)
    VALUES (p_company_id, p_enabled, auth.uid())
    ON CONFLICT (company_id) DO UPDATE
        SET ranking_enabled = EXCLUDED.ranking_enabled, updated_by = EXCLUDED.updated_by;

    RETURN p_enabled;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_set_ranking_enabled(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_set_ranking_enabled(UUID, BOOLEAN) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. Avatares del equipo: los ven compañeros de alguna empresa en común
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_shares_team_with(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.rel_partner_company mine
        JOIN public.partner me ON me.id = mine.partner_id AND me.user_id = auth.uid()
        JOIN public.rel_partner_company theirs ON theirs.company_id = mine.company_id
        JOIN public.partner them ON them.id = theirs.partner_id AND them.user_id = p_user_id
        WHERE mine.relationship_type = 'team' AND mine.invitation_status = 'accepted' AND mine.is_active = true
          AND theirs.relationship_type = 'team' AND theirs.invitation_status = 'accepted' AND theirs.is_active = true
    );
$$;

REVOKE ALL ON FUNCTION public.valle_shares_team_with(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_shares_team_with(UUID) TO authenticated;

DROP POLICY IF EXISTS valle_avatar_select_team ON public.valle_avatar;
CREATE POLICY valle_avatar_select_team ON public.valle_avatar
    FOR SELECT TO authenticated
    USING (public.valle_shares_team_with(user_id));
