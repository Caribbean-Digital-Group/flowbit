-- ============================================================================
-- Valle Bit (TRY-84): insignias de aprendizaje con las guías del manual
--
-- Cada guía del manual es una «lección» de un lugar del mapa. Al leerla dentro
-- del valle y superar el reto de Bit, queda completada para esa persona en esa
-- empresa. A diferencia del progreso de /manual (que vive en el navegador), esto
-- se guarda en la base: es lo que permite insignias estables y un ranking.
--
-- El catálogo de guías vive en el código (app/utils/manual/articles.ts), así que
-- la base no puede validar que un id exista ni que el reto se haya respondido
-- bien. Por eso:
--   * cada lección da poca experiencia (10 XP) y una sola vez;
--   * el aprendizaje tiene tope diario propio (100 XP), además del tope general;
--   * el id se acota por formato y hay un máximo de lecciones por persona.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. `valle_xp_event` admite el tipo «guide»
-- ----------------------------------------------------------------------------
ALTER TABLE public.valle_xp_event DROP CONSTRAINT IF EXISTS valle_xp_event_kind;
ALTER TABLE public.valle_xp_event
    ADD CONSTRAINT valle_xp_event_kind
    CHECK (source_kind IN ('task', 'approval', 'activity', 'mission', 'guide'));

-- ----------------------------------------------------------------------------
-- 2. Lecciones completadas
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.valle_guide_completion (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    partner_id UUID NOT NULL REFERENCES public.partner(id) ON DELETE CASCADE,

    -- Id del artículo del manual (app/utils/manual/articles.ts)
    article_id TEXT NOT NULL,
    xp_awarded INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT valle_guide_completion_article_format CHECK (article_id ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
    CONSTRAINT valle_guide_completion_once UNIQUE (company_id, partner_id, article_id)
);

COMMENT ON TABLE public.valle_guide_completion IS
    'Lecciones del manual completadas en Valle Bit (TRY-84). Inmutable; se escribe solo con valle_complete_guide';

ALTER TABLE public.valle_guide_completion ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_valle_guide_completion_company ON public.valle_guide_completion(company_id);

-- Cada quien lee solo sus lecciones. El ranking sale del RPC, que respeta el
-- ajuste de la empresa.
DROP POLICY IF EXISTS valle_guide_completion_select_own ON public.valle_guide_completion;
CREATE POLICY valle_guide_completion_select_own ON public.valle_guide_completion
    FOR SELECT TO authenticated
    USING (partner_id = public.current_user_partner_row_id() AND public.is_company_member(company_id));

REVOKE ALL ON public.valle_guide_completion FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.valle_guide_completion TO authenticated;
GRANT ALL ON public.valle_guide_completion TO service_role;

-- ----------------------------------------------------------------------------
-- 3. Parámetros del aprendizaje
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_learning_xp_per_guide()
RETURNS INTEGER LANGUAGE sql IMMUTABLE AS $$ SELECT 10 $$;

-- Tope de XP por lecciones al día: diez lecciones. Aprender es poco a poco.
CREATE OR REPLACE FUNCTION public.valle_learning_daily_cap()
RETURNS INTEGER LANGUAGE sql IMMUTABLE AS $$ SELECT 100 $$;

-- Máximo de lecciones por persona y empresa, muy por encima del catálogo real.
CREATE OR REPLACE FUNCTION public.valle_learning_max_guides()
RETURNS INTEGER LANGUAGE sql IMMUTABLE AS $$ SELECT 400 $$;

REVOKE ALL ON FUNCTION public.valle_learning_xp_per_guide() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.valle_learning_daily_cap() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.valle_learning_max_guides() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_learning_xp_per_guide() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.valle_learning_daily_cap() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.valle_learning_max_guides() TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. valle_complete_guide: completar una lección (idempotente)
--
-- Devuelve { completed, already, xp }. `xp` es lo realmente otorgado: puede ser
-- 0 si ya se alcanzó el tope del día; la lección cuenta igual para la insignia.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_complete_guide(p_company_id UUID, p_article_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_partner UUID := public.current_user_partner_row_id();
    v_article TEXT := lower(btrim(COALESCE(p_article_id, '')));
    v_id      UUID;
    v_today   INTEGER;
    v_xp      INTEGER;
    v_awarded INTEGER := 0;
BEGIN
    IF v_partner IS NULL OR NOT public.valle_is_team_partner(p_company_id, v_partner) THEN
        RAISE EXCEPTION 'Sin acceso a la empresa' USING ERRCODE = '42501';
    END IF;
    IF v_article !~ '^[a-z0-9][a-z0-9-]{0,79}$' THEN
        RAISE EXCEPTION 'Guía no válida' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.valle_guide_completion
        WHERE company_id = p_company_id AND partner_id = v_partner AND article_id = v_article
    ) THEN
        RETURN jsonb_build_object('completed', true, 'already', true, 'xp', 0);
    END IF;

    IF (SELECT COUNT(*) FROM public.valle_guide_completion
        WHERE company_id = p_company_id AND partner_id = v_partner) >= public.valle_learning_max_guides() THEN
        RAISE EXCEPTION 'Ya completaste el máximo de lecciones' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.valle_guide_completion (company_id, partner_id, article_id)
    VALUES (p_company_id, v_partner, v_article)
    ON CONFLICT (company_id, partner_id, article_id) DO NOTHING
    RETURNING id INTO v_id;

    -- Dos pestañas a la vez: la segunda no inserta ni vuelve a premiar.
    IF v_id IS NULL THEN
        RETURN jsonb_build_object('completed', true, 'already', true, 'xp', 0);
    END IF;

    SELECT COALESCE(SUM(xp), 0) INTO v_today
    FROM public.valle_xp_event
    WHERE company_id = p_company_id AND partner_id = v_partner
      AND source_kind = 'guide' AND created_at >= date_trunc('day', now());

    v_xp := LEAST(public.valle_learning_xp_per_guide(), public.valle_learning_daily_cap() - v_today);
    IF v_xp > 0 THEN
        PERFORM public.valle_award_xp(p_company_id, v_partner, 'guide', v_id, v_xp, false, v_article);
        -- valle_award_xp aplica además el tope general del día: se lee lo otorgado de verdad.
        SELECT COALESCE((SELECT xp FROM public.valle_xp_event WHERE source_kind = 'guide' AND source_id = v_id), 0)
        INTO v_awarded;
        UPDATE public.valle_guide_completion SET xp_awarded = v_awarded WHERE id = v_id;
    END IF;

    RETURN jsonb_build_object('completed', true, 'already', false, 'xp', v_awarded);
END;
$$;

REVOKE ALL ON FUNCTION public.valle_complete_guide(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_complete_guide(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 5. valle_get_learning_ranking: lecciones por persona
--
-- Incluye los ids para que el cliente calcule las insignias de cada quien con el
-- catálogo del manual. Con los rankings ocultos devuelve solo la fila propia.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_get_learning_ranking(p_company_id UUID)
RETURNS TABLE (partner_id UUID, guides BIGINT, article_ids TEXT[], last_at TIMESTAMPTZ)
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
    SELECT g.partner_id,
           COUNT(*)::BIGINT,
           array_agg(g.article_id ORDER BY g.article_id),
           MAX(g.created_at)
    FROM public.valle_guide_completion g
    WHERE g.company_id = p_company_id
      AND (v_enabled OR g.partner_id = v_partner)
    GROUP BY g.partner_id
    -- En empate gana quien llegó primero a esa cantidad.
    ORDER BY 2 DESC, 4 ASC, g.partner_id
    LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_get_learning_ranking(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_get_learning_ranking(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. valle_get_progress suma el conteo de lecciones y el tope de aprendizaje
--    (misma función de 20261130120000, con tres claves más)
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
        'guides', (
            SELECT COUNT(*) FROM public.valle_guide_completion g
            WHERE g.company_id = p_company_id AND g.partner_id = v_partner
        ),
        'guide_xp_today', COALESCE(SUM(e.xp) FILTER (WHERE e.source_kind = 'guide' AND e.created_at >= date_trunc('day', now())), 0),
        'guide_daily_cap', public.valle_learning_daily_cap(),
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
