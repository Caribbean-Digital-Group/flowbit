-- TRY-113 · Verificación en dos pasos (TOTP): la base la exige a quien la tiene activa.
--
-- Supabase Auth marca cada sesión con `aal` en el JWT: `aal1` (solo contraseña) o `aal2` (contraseña y código).
-- Con una contraseña robada se puede llamar a la API sin pasar por el login de Flowbit, así que la regla vive aquí:
-- los helpers de pertenencia responden que no mientras la sesión no llegue a `aal2`.
-- Quien no tiene un dispositivo verificado conserva exactamente el mismo acceso.
-- Ver docs/security-mfa.md.

-- Si este rol no pudiera leer los factores, todos los helpers fallarían. Se comprueba antes de cambiar nada:
-- un error aquí cancela la migración completa.
DO $$
BEGIN
    PERFORM 1 FROM auth.mfa_factors LIMIT 1;
END
$$;

-- ¿La sesión cumple con la verificación en dos pasos de su dueño? Interna: solo la llaman los helpers.
CREATE OR REPLACE FUNCTION public.session_mfa_satisfied()
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.jwt() ->> 'aal' = 'aal2' THEN
        RETURN true;
    END IF;
    RETURN NOT EXISTS (
        SELECT 1 FROM auth.mfa_factors f
        WHERE f.user_id = auth.uid() AND f.status = 'verified'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.session_mfa_satisfied() FROM PUBLIC, anon, authenticated;

-- ─── Helpers de pertenencia: misma lógica, más la condición de la sesión ────
-- CREATE OR REPLACE conserva los permisos que ya tenía cada uno.
-- El RLS evalúa los tres primeros por fila: llevan la condición en línea porque llamar a session_mfa_satisfied()
-- cuesta el doble. Si cambia la regla, cámbiala en los cuatro sitios.
CREATE OR REPLACE FUNCTION public.user_belongs_to_company(p_company_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER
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
          AND (
              auth.jwt() ->> 'aal' = 'aal2'
              OR NOT EXISTS (
                  SELECT 1 FROM auth.mfa_factors f
                  WHERE f.user_id = p.user_id AND f.status = 'verified'
              )
          )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_company_member(p_company_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER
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
          AND (
              auth.jwt() ->> 'aal' = 'aal2'
              OR NOT EXISTS (
                  SELECT 1 FROM auth.mfa_factors f
                  WHERE f.user_id = p.user_id AND f.status = 'verified'
              )
          )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_company_admin(p_company_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER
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
          AND (
              auth.jwt() ->> 'aal' = 'aal2'
              OR NOT EXISTS (
                  SELECT 1 FROM auth.mfa_factors f
                  WHERE f.user_id = p.user_id AND f.status = 'verified'
              )
          )
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_company_owner_user(p_company_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER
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
    ) AND public.session_mfa_satisfied();
$$;

CREATE OR REPLACE FUNCTION public.is_active_approver_for_company(p_company_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.approval_manager m
        JOIN public.partner p ON p.id = m.partner_id
        WHERE m.company_id = p_company_id
          AND m.active = true
          AND p.user_id IS NOT NULL
          AND p.user_id = auth.uid()
    ) AND public.session_mfa_satisfied();
END;
$$;

CREATE OR REPLACE FUNCTION public.hr_is_own_employee(p_employee_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.employee e
        JOIN public.partner p ON p.id = e.partner_id
        WHERE e.id = p_employee_id
          AND e.active IS TRUE
          AND auth.uid() IS NOT NULL
          AND p.user_id = auth.uid()
    ) AND public.session_mfa_satisfied();
$$;

-- «¿Quién soy?»: sin el código, nadie. Cubre lo que actúa sobre lo propio (aprobaciones, salir de una empresa…).
CREATE OR REPLACE FUNCTION public.current_user_partner_row_id()
RETURNS UUID LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_id UUID;
BEGIN
    SELECT p.id INTO v_id
    FROM public.partner p
    WHERE p.user_id = auth.uid()
    LIMIT 1;

    IF v_id IS NOT NULL AND NOT public.session_mfa_satisfied() THEN
        RETURN NULL;
    END IF;
    RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_own_partner(p_partner_id UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.partner p
        WHERE p.id = p_partner_id
          AND p.user_id = auth.uid()
    ) AND public.session_mfa_satisfied();
END;
$$;

-- ─── Perfil propio: sus políticas no pasaban por un helper ──────────────────
ALTER POLICY "Users can view own partner" ON public.partner
    USING (auth.uid() = user_id AND public.is_own_partner(id));
ALTER POLICY "Users can update own partner" ON public.partner
    USING (auth.uid() = user_id AND public.is_own_partner(id))
    WITH CHECK (auth.uid() = user_id);
