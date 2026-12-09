-- ============================================================================
-- Valle Bit, Fase 2 (TRY-81): misiones propias del juego
--
-- Una misión es un encargo sin proyecto: título, responsable, fecha límite y
-- dificultad. Las crean y asignan owner y admin; la cumple su responsable o,
-- si no tiene, cualquiera del equipo.
--
-- La tabla solo se lee. Alta, edición y cambios de estado van por RPC para que
-- las reglas (quién asigna, quién cumple, qué transición es válida) vivan en un
-- solo lugar y la Fase 3 pueda otorgar experiencia desde la base.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.valle_mission (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id          UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    title               TEXT NOT NULL,
    description         TEXT,
    assignee_partner_id UUID REFERENCES public.partner(id) ON DELETE SET NULL,
    due_date            DATE,
    difficulty          TEXT NOT NULL DEFAULT 'normal',
    status              TEXT NOT NULL DEFAULT 'open',
    completed_at        TIMESTAMPTZ,
    completed_by        UUID REFERENCES public.partner(id) ON DELETE SET NULL,

    active              BOOLEAN NOT NULL DEFAULT true,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by          UUID REFERENCES auth.users(id),
    updated_by          UUID REFERENCES auth.users(id),

    CONSTRAINT valle_mission_title_length CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
    CONSTRAINT valle_mission_description_length CHECK (description IS NULL OR char_length(description) <= 1000),
    CONSTRAINT valle_mission_difficulty CHECK (difficulty IN ('easy', 'normal', 'hard')),
    CONSTRAINT valle_mission_status CHECK (status IN ('open', 'done', 'cancelled')),
    CONSTRAINT valle_mission_done_has_date CHECK ((status = 'done') = (completed_at IS NOT NULL))
);

COMMENT ON TABLE public.valle_mission IS
    'Misiones de Valle Bit (TRY-81). Solo lectura por RLS; se escribe con los RPC valle_*_mission';

ALTER TABLE public.valle_mission ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_valle_mission_updated_at ON public.valle_mission;
CREATE TRIGGER update_valle_mission_updated_at
    BEFORE UPDATE ON public.valle_mission
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_valle_mission_company  ON public.valle_mission(company_id);
CREATE INDEX IF NOT EXISTS idx_valle_mission_active   ON public.valle_mission(active);
CREATE INDEX IF NOT EXISTS idx_valle_mission_assignee ON public.valle_mission(company_id, assignee_partner_id)
    WHERE status = 'open' AND active;

-- Todo el equipo de la empresa ve sus misiones. No hay políticas de escritura:
-- sin ellas RLS rechaza INSERT, UPDATE y DELETE directos.
DROP POLICY IF EXISTS valle_mission_select_team ON public.valle_mission;
CREATE POLICY valle_mission_select_team ON public.valle_mission
    FOR SELECT TO authenticated
    USING (public.is_company_member(company_id));

REVOKE ALL ON public.valle_mission FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.valle_mission TO authenticated;
GRANT ALL ON public.valle_mission TO service_role;

-- ----------------------------------------------------------------------------
-- Interno: ¿la persona pertenece al equipo activo de la empresa?
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_is_team_partner(p_company_id UUID, p_partner_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.rel_partner_company rpc
        WHERE rpc.company_id = p_company_id
          AND rpc.partner_id = p_partner_id
          AND rpc.relationship_type = 'team'
          AND rpc.invitation_status = 'accepted'
          AND rpc.is_active = true
    );
$$;

REVOKE ALL ON FUNCTION public.valle_is_team_partner(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- valle_create_mission: owner o admin crean y, si quieren, asignan
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_create_mission(
    p_company_id          UUID,
    p_title               TEXT,
    p_description         TEXT DEFAULT NULL,
    p_assignee_partner_id UUID DEFAULT NULL,
    p_due_date            DATE DEFAULT NULL,
    p_difficulty          TEXT DEFAULT 'normal'
)
RETURNS public.valle_mission
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_title       TEXT := btrim(COALESCE(p_title, ''));
    v_description TEXT := NULLIF(btrim(COALESCE(p_description, '')), '');
    v_difficulty  TEXT := COALESCE(p_difficulty, 'normal');
    v_row         public.valle_mission;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Inicia sesión para crear una misión' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Solo owner o admin pueden crear misiones' USING ERRCODE = '42501';
    END IF;
    IF char_length(v_title) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION 'El título debe tener entre 1 y 120 caracteres' USING ERRCODE = '22023';
    END IF;
    IF char_length(COALESCE(v_description, '')) > 1000 THEN
        RAISE EXCEPTION 'La descripción admite hasta 1000 caracteres' USING ERRCODE = '22023';
    END IF;
    IF v_difficulty NOT IN ('easy', 'normal', 'hard') THEN
        RAISE EXCEPTION 'Dificultad no válida' USING ERRCODE = '22023';
    END IF;
    IF p_assignee_partner_id IS NOT NULL
       AND NOT public.valle_is_team_partner(p_company_id, p_assignee_partner_id) THEN
        RAISE EXCEPTION 'El responsable debe ser parte del equipo de la empresa' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.valle_mission (
        company_id, title, description, assignee_partner_id, due_date, difficulty, created_by, updated_by
    ) VALUES (
        p_company_id, v_title, v_description, p_assignee_partner_id, p_due_date, v_difficulty, auth.uid(), auth.uid()
    )
    RETURNING * INTO v_row;

    RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_create_mission(UUID, TEXT, TEXT, UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_create_mission(UUID, TEXT, TEXT, UUID, DATE, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- valle_update_mission: owner o admin editan una misión abierta
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_update_mission(
    p_mission_id          UUID,
    p_title               TEXT,
    p_description         TEXT DEFAULT NULL,
    p_assignee_partner_id UUID DEFAULT NULL,
    p_due_date            DATE DEFAULT NULL,
    p_difficulty          TEXT DEFAULT 'normal'
)
RETURNS public.valle_mission
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_title       TEXT := btrim(COALESCE(p_title, ''));
    v_description TEXT := NULLIF(btrim(COALESCE(p_description, '')), '');
    v_difficulty  TEXT := COALESCE(p_difficulty, 'normal');
    v_row         public.valle_mission;
BEGIN
    SELECT * INTO v_row FROM public.valle_mission WHERE id = p_mission_id AND active FOR UPDATE;
    -- Mismo mensaje si no existe o si es de otra empresa: no se revela su existencia.
    IF NOT FOUND OR NOT public.is_company_admin(v_row.company_id) THEN
        RAISE EXCEPTION 'Misión no encontrada o sin permiso para editarla' USING ERRCODE = '42501';
    END IF;
    IF v_row.status <> 'open' THEN
        RAISE EXCEPTION 'Solo se puede editar una misión abierta' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_title) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION 'El título debe tener entre 1 y 120 caracteres' USING ERRCODE = '22023';
    END IF;
    IF char_length(COALESCE(v_description, '')) > 1000 THEN
        RAISE EXCEPTION 'La descripción admite hasta 1000 caracteres' USING ERRCODE = '22023';
    END IF;
    IF v_difficulty NOT IN ('easy', 'normal', 'hard') THEN
        RAISE EXCEPTION 'Dificultad no válida' USING ERRCODE = '22023';
    END IF;
    IF p_assignee_partner_id IS NOT NULL
       AND NOT public.valle_is_team_partner(v_row.company_id, p_assignee_partner_id) THEN
        RAISE EXCEPTION 'El responsable debe ser parte del equipo de la empresa' USING ERRCODE = '22023';
    END IF;

    UPDATE public.valle_mission
    SET title = v_title,
        description = v_description,
        assignee_partner_id = p_assignee_partner_id,
        due_date = p_due_date,
        difficulty = v_difficulty,
        updated_by = auth.uid()
    WHERE id = p_mission_id
    RETURNING * INTO v_row;

    RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_update_mission(UUID, TEXT, TEXT, UUID, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_update_mission(UUID, TEXT, TEXT, UUID, DATE, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- valle_set_mission_status: única vía para cambiar el estado
--
--   open → done        el responsable, cualquiera del equipo si no hay
--                      responsable, u owner/admin
--   open → cancelled   owner/admin
--   done|cancelled → open   owner/admin (reabrir)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.valle_set_mission_status(p_mission_id UUID, p_status TEXT)
RETURNS public.valle_mission
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row      public.valle_mission;
    v_partner  UUID := public.current_user_partner_row_id();
    v_is_admin BOOLEAN;
BEGIN
    SELECT * INTO v_row FROM public.valle_mission WHERE id = p_mission_id AND active FOR UPDATE;
    IF NOT FOUND OR NOT public.is_company_member(v_row.company_id) THEN
        RAISE EXCEPTION 'Misión no encontrada' USING ERRCODE = '42501';
    END IF;
    IF p_status IS NULL OR p_status NOT IN ('open', 'done', 'cancelled') THEN
        RAISE EXCEPTION 'Estado no válido' USING ERRCODE = '22023';
    END IF;
    IF p_status = v_row.status THEN
        RETURN v_row;
    END IF;

    v_is_admin := public.is_company_admin(v_row.company_id);

    IF p_status = 'done' THEN
        IF v_row.status <> 'open' THEN
            RAISE EXCEPTION 'Solo se puede cumplir una misión abierta' USING ERRCODE = '22023';
        END IF;
        IF NOT (v_is_admin
                OR v_row.assignee_partner_id IS NULL
                OR v_row.assignee_partner_id = v_partner) THEN
            RAISE EXCEPTION 'Esta misión es de otra persona' USING ERRCODE = '42501';
        END IF;
    ELSIF NOT v_is_admin THEN
        RAISE EXCEPTION 'Solo owner o admin pueden cancelar o reabrir misiones' USING ERRCODE = '42501';
    ELSIF p_status = 'cancelled' AND v_row.status <> 'open' THEN
        RAISE EXCEPTION 'Solo se puede cancelar una misión abierta' USING ERRCODE = '22023';
    END IF;

    UPDATE public.valle_mission
    SET status = p_status,
        completed_at = CASE WHEN p_status = 'done' THEN now() ELSE NULL END,
        completed_by = CASE WHEN p_status = 'done' THEN v_partner ELSE NULL END,
        updated_by = auth.uid()
    WHERE id = p_mission_id
    RETURNING * INTO v_row;

    RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.valle_set_mission_status(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valle_set_mission_status(UUID, TEXT) TO authenticated;
