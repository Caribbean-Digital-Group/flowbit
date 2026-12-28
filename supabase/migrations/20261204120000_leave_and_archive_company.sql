-- ============================================================================
-- Multiempresa fase 2 (TRY-78): salir de una empresa y archivar empresas propias
--
-- TRY-76 permitió crear hasta max_owned_companies() empresas, pero no había
-- forma de deshacerlo. Esta migración agrega:
--   * leave_company: la persona deja una empresa a la que pertenece. No puede
--     salir si es la última owner ni si es su única empresa activa.
--   * archive_company / restore_company: solo una owner. Archivar marca
--     company.status = 'inactive' (valor existente del enum). Nada se borra.
--   * get_archived_companies: las empresas archivadas de las que soy owner,
--     para restaurarlas desde «Mis empresas».
--
-- Además:
--   * get_partner_companies ya no devuelve empresas archivadas (desaparecen del
--     selector para todo el equipo).
--   * create_company no cuenta las archivadas para el límite.
--   * El estado de una empresa solo cambia por estos RPC: un trigger rechaza el
--     UPDATE directo de company.status desde el panel (la política de UPDATE
--     permite a los admins editar la empresa, pero archivar es solo de owners).
--   * Si la empresa que sale de la lista era la predeterminada de alguien, la
--     marca pasa a su empresa activa más antigua.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Guardia: company.status solo cambia por RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_company_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status
       AND auth.uid() IS NOT NULL
       AND COALESCE(current_setting('flowbit.company_status_rpc', true), '') <> 'on' THEN
        RAISE EXCEPTION 'El estado de la empresa solo cambia al archivarla o restaurarla'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_guard_company_status_change ON public.company;
CREATE TRIGGER trigger_guard_company_status_change
    BEFORE UPDATE OF status ON public.company
    FOR EACH ROW EXECUTE FUNCTION public.guard_company_status_change();

-- ----------------------------------------------------------------------------
-- 2. Reasignar la predeterminada cuando una empresa sale de la lista
-- ----------------------------------------------------------------------------
-- Interna: la llaman leave_company y archive_company (SECURITY DEFINER).
CREATE OR REPLACE FUNCTION public.reassign_default_company(p_partner_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rel_id UUID;
BEGIN
    -- Si ya tiene una predeterminada válida, no hay nada que hacer
    IF EXISTS (
        SELECT 1
        FROM public.rel_partner_company rpc
        JOIN public.company c ON c.id = rpc.company_id
        WHERE rpc.partner_id = p_partner_id
          AND rpc.relationship_type = 'team'
          AND rpc.invitation_status = 'accepted'
          AND rpc.is_active = true
          AND rpc.is_default = true
          AND c.status IS DISTINCT FROM 'inactive'
    ) THEN
        RETURN;
    END IF;

    SELECT rpc.id INTO v_rel_id
    FROM public.rel_partner_company rpc
    JOIN public.company c ON c.id = rpc.company_id
    WHERE rpc.partner_id = p_partner_id
      AND rpc.relationship_type = 'team'
      AND rpc.invitation_status = 'accepted'
      AND rpc.is_active = true
      AND c.status IS DISTINCT FROM 'inactive'
    ORDER BY rpc.created_at ASC, rpc.id ASC
    LIMIT 1;

    IF v_rel_id IS NOT NULL THEN
        -- trigger_single_default_company quita la marca de las demás
        UPDATE public.rel_partner_company SET is_default = true WHERE id = v_rel_id;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.reassign_default_company(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reassign_default_company(UUID) TO service_role;

-- Empresas activas (no archivadas) de una persona en su equipo
CREATE OR REPLACE FUNCTION public.count_active_team_companies(p_partner_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT count(*)::INTEGER
    FROM public.rel_partner_company rpc
    JOIN public.company c ON c.id = rpc.company_id
    WHERE rpc.partner_id = p_partner_id
      AND rpc.relationship_type = 'team'
      AND rpc.invitation_status = 'accepted'
      AND rpc.is_active = true
      AND c.status IS DISTINCT FROM 'inactive';
$$;

REVOKE ALL ON FUNCTION public.count_active_team_companies(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_active_team_companies(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. leave_company: dejar una empresa
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.leave_company(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_partner_id UUID := public.current_user_partner_row_id();
    v_rel        public.rel_partner_company%ROWTYPE;
    v_owners     INTEGER;
BEGIN
    IF auth.uid() IS NULL OR v_partner_id IS NULL THEN
        RAISE EXCEPTION 'Inicia sesión para salir de una empresa' USING ERRCODE = '42501';
    END IF;

    -- Serializa las salidas de una misma empresa: dos owners no pueden salir a
    -- la vez y dejarla sin owner.
    PERFORM pg_advisory_xact_lock(hashtextextended('company_members:' || p_company_id::text, 0));

    SELECT * INTO v_rel
    FROM public.rel_partner_company
    WHERE partner_id = v_partner_id
      AND company_id = p_company_id
      AND relationship_type = 'team'
      AND invitation_status = 'accepted'
      AND is_active = true
    LIMIT 1;

    IF v_rel.id IS NULL THEN
        RAISE EXCEPTION 'No perteneces a esa empresa' USING ERRCODE = '42501';
    END IF;

    IF v_rel.role = 'owner' THEN
        SELECT count(*) INTO v_owners
        FROM public.rel_partner_company
        WHERE company_id = p_company_id
          AND relationship_type = 'team'
          AND invitation_status = 'accepted'
          AND is_active = true
          AND role = 'owner'
          AND id <> v_rel.id;

        IF v_owners = 0 THEN
            RAISE EXCEPTION 'Eres la única persona propietaria de esta empresa'
                USING ERRCODE = 'P0001', HINT = 'last_owner';
        END IF;
    END IF;

    IF public.count_active_team_companies(v_partner_id) <= 1 THEN
        RAISE EXCEPTION 'Es tu única empresa activa'
            USING ERRCODE = 'P0001', HINT = 'last_company';
    END IF;

    UPDATE public.rel_partner_company
    SET is_active = false,
        is_default = false
    WHERE id = v_rel.id;

    PERFORM public.reassign_default_company(v_partner_id);

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.leave_company(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_company(UUID) TO authenticated;

COMMENT ON FUNCTION public.leave_company IS
    'La persona con sesión deja una empresa. No aplica a la última owner ni a su única empresa activa (TRY-78)';

-- ----------------------------------------------------------------------------
-- 4. archive_company / restore_company: solo owners
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_company(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_partner_id UUID := public.current_user_partner_row_id();
    v_status     public.company_status;
    r            RECORD;
BEGIN
    IF auth.uid() IS NULL OR v_partner_id IS NULL THEN
        RAISE EXCEPTION 'Inicia sesión para archivar una empresa' USING ERRCODE = '42501';
    END IF;

    IF NOT public.is_company_owner_user(p_company_id) THEN
        RAISE EXCEPTION 'Solo una persona propietaria puede archivar la empresa' USING ERRCODE = '42501';
    END IF;

    SELECT status INTO v_status FROM public.company WHERE id = p_company_id FOR UPDATE;

    IF v_status = 'inactive' THEN
        RAISE EXCEPTION 'La empresa ya está archivada' USING ERRCODE = 'P0001', HINT = 'already_archived';
    END IF;

    IF public.count_active_team_companies(v_partner_id) <= 1 THEN
        RAISE EXCEPTION 'Es tu única empresa activa'
            USING ERRCODE = 'P0001', HINT = 'last_company';
    END IF;

    PERFORM set_config('flowbit.company_status_rpc', 'on', true);
    UPDATE public.company
    SET status = 'inactive',
        updated_by = auth.uid()
    WHERE id = p_company_id;
    PERFORM set_config('flowbit.company_status_rpc', '', true);

    -- Quien la tenía como predeterminada pasa a otra de sus empresas activas
    FOR r IN
        SELECT partner_id
        FROM public.rel_partner_company
        WHERE company_id = p_company_id
          AND relationship_type = 'team'
          AND is_default = true
    LOOP
        UPDATE public.rel_partner_company
        SET is_default = false
        WHERE company_id = p_company_id
          AND partner_id = r.partner_id;
        PERFORM public.reassign_default_company(r.partner_id);
    END LOOP;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_company(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_company(UUID) TO authenticated;

COMMENT ON FUNCTION public.archive_company IS
    'Archiva una empresa (status = inactive) sin borrar datos. Solo owners (TRY-78)';

CREATE OR REPLACE FUNCTION public.restore_company(p_company_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_partner_id UUID := public.current_user_partner_row_id();
    v_status     public.company_status;
    v_owned      INTEGER;
BEGIN
    IF auth.uid() IS NULL OR v_partner_id IS NULL THEN
        RAISE EXCEPTION 'Inicia sesión para restaurar una empresa' USING ERRCODE = '42501';
    END IF;

    IF NOT public.is_company_owner_user(p_company_id) THEN
        RAISE EXCEPTION 'Solo una persona propietaria puede restaurar la empresa' USING ERRCODE = '42501';
    END IF;

    SELECT status INTO v_status FROM public.company WHERE id = p_company_id FOR UPDATE;

    IF v_status IS DISTINCT FROM 'inactive' THEN
        RAISE EXCEPTION 'La empresa no está archivada' USING ERRCODE = 'P0001', HINT = 'not_archived';
    END IF;

    -- Mismo candado que create_company: el límite se revisa sin carreras
    PERFORM pg_advisory_xact_lock(hashtextextended('create_company:' || v_partner_id::text, 0));

    SELECT count(*) INTO v_owned
    FROM public.rel_partner_company rpc
    JOIN public.company c ON c.id = rpc.company_id
    WHERE rpc.partner_id = v_partner_id
      AND rpc.relationship_type = 'team'
      AND rpc.role = 'owner'
      AND rpc.invitation_status = 'accepted'
      AND rpc.is_active = true
      AND c.status IS DISTINCT FROM 'inactive';

    IF v_owned >= public.max_owned_companies() THEN
        RAISE EXCEPTION 'Llegaste al límite de % empresas propias', public.max_owned_companies()
            USING ERRCODE = 'P0001', HINT = 'company_limit_reached';
    END IF;

    PERFORM set_config('flowbit.company_status_rpc', 'on', true);
    UPDATE public.company
    SET status = 'active',
        updated_by = auth.uid()
    WHERE id = p_company_id;
    PERFORM set_config('flowbit.company_status_rpc', '', true);

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_company(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_company(UUID) TO authenticated;

COMMENT ON FUNCTION public.restore_company IS
    'Restaura una empresa archivada. Solo owners; respeta max_owned_companies() (TRY-78)';

-- ----------------------------------------------------------------------------
-- 5. get_archived_companies: las archivadas de las que soy owner
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_archived_companies()
RETURNS TABLE(company_id UUID, name TEXT, archived_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT c.id, c.name::TEXT, c.updated_at
    FROM public.company c
    JOIN public.rel_partner_company rpc ON rpc.company_id = c.id
    WHERE rpc.partner_id = public.current_user_partner_row_id()
      AND rpc.relationship_type = 'team'
      AND rpc.role = 'owner'
      AND rpc.invitation_status = 'accepted'
      AND rpc.is_active = true
      AND c.status = 'inactive'
    ORDER BY c.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_archived_companies() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_archived_companies() TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. get_partner_companies: sin empresas archivadas
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_partner_companies(p_partner_id UUID)
RETURNS TABLE(company_id UUID, role TEXT, is_default BOOLEAN, invitation_status TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_own_partner(p_partner_id) THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        rpc.company_id,
        rpc.role::TEXT,
        rpc.is_default,
        rpc.invitation_status::TEXT
    FROM public.rel_partner_company rpc
    JOIN public.company c ON c.id = rpc.company_id
    WHERE rpc.partner_id = p_partner_id
      AND rpc.invitation_status = 'accepted'
      AND rpc.is_active = true
      AND rpc.relationship_type = 'team'
      AND c.status IS DISTINCT FROM 'inactive';
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_companies(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_partner_companies(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. create_company: las archivadas no cuentan para el límite
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_company(
    p_name         TEXT,
    p_currency     TEXT DEFAULT 'MXN',
    p_country_code TEXT DEFAULT 'MX'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id    UUID := auth.uid();
    v_partner    public.partner%ROWTYPE;
    v_name       TEXT := btrim(COALESCE(p_name, ''));
    v_currency   TEXT := upper(btrim(COALESCE(p_currency, 'MXN')));
    v_country    TEXT := upper(btrim(COALESCE(p_country_code, 'MX')));
    v_owned      INTEGER;
    v_company_id UUID;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Inicia sesión para crear una empresa' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_partner
    FROM public.partner
    WHERE user_id = v_user_id
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_partner.id IS NULL THEN
        RAISE EXCEPTION 'Tu usuario no tiene un perfil de persona asociado' USING ERRCODE = '42501';
    END IF;

    IF char_length(v_name) < 2 OR char_length(v_name) > 120 THEN
        RAISE EXCEPTION 'El nombre de la empresa debe tener entre 2 y 120 caracteres'
            USING ERRCODE = '22023';
    END IF;

    IF v_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'La moneda debe ser un código de 3 letras (por ejemplo, MXN)'
            USING ERRCODE = '22023';
    END IF;

    IF v_country !~ '^[A-Z]{2}$' THEN
        RAISE EXCEPTION 'El país debe ser un código de 2 letras (por ejemplo, MX)'
            USING ERRCODE = '22023';
    END IF;

    -- Serializa las altas de una misma persona: dos peticiones simultáneas no
    -- pueden pasar ambas la verificación del límite.
    PERFORM pg_advisory_xact_lock(hashtextextended('create_company:' || v_partner.id::text, 0));

    -- Las empresas archivadas no cuentan para el límite (TRY-78)
    SELECT count(*) INTO v_owned
    FROM public.rel_partner_company rpc
    JOIN public.company c ON c.id = rpc.company_id
    WHERE rpc.partner_id = v_partner.id
      AND rpc.relationship_type = 'team'
      AND rpc.role = 'owner'
      AND rpc.invitation_status = 'accepted'
      AND rpc.is_active = true
      AND c.status IS DISTINCT FROM 'inactive';

    IF v_owned >= public.max_owned_companies() THEN
        RAISE EXCEPTION 'Llegaste al límite de % empresas propias', public.max_owned_companies()
            USING ERRCODE = 'P0001', HINT = 'company_limit_reached';
    END IF;

    INSERT INTO public.company (
        name, display_name, email, currency, country_code,
        is_personal, status, created_by, updated_by
    ) VALUES (
        v_name, v_name, v_partner.email, v_currency, v_country,
        false, 'active', v_user_id, v_user_id
    )
    RETURNING id INTO v_company_id;

    INSERT INTO public.rel_partner_company (
        partner_id, company_id, role, invitation_status,
        accepted_at, is_default, is_active, relationship_type
    ) VALUES (
        v_partner.id, v_company_id, 'owner', 'accepted',
        now(), false, true, 'team'
    );

    RETURN v_company_id;
END;
$$;
