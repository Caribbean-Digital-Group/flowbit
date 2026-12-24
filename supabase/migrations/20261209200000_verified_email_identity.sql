-- ============================================================================
-- TRY-139 — La identidad sale del correo verificado
-- ----------------------------------------------------------------------------
-- El correo de una persona es el de `auth.users` con `email_confirmed_at`.
-- `partner.email` es un dato de contacto editable: no decide de quién es una
-- cuenta, a quién va una invitación ni qué pedidos puede ver alguien.
--
--   1. El contacto y la empresa personal se crean al confirmar el correo.
--   2. Las invitaciones se resuelven con el correo verificado.
--   3. El historial de la tienda usa el correo verificado.
--
-- No modifica filas existentes.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Alta de la cuenta al confirmar el correo
-- ----------------------------------------------------------------------------
-- Idempotente: quien ya tiene contacto solo recoge sus invitaciones pendientes.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email      TEXT := lower(trim(NEW.email));
    v_full_name  TEXT := NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), '');
    v_workspace  TEXT := COALESCE(v_full_name, split_part(NEW.email, '@', 1)) || '''s Workspace';
    v_partner_id UUID;
    v_company_id UUID;
BEGIN
    -- Sin correo confirmado todavía no hay cuenta que dar de alta.
    IF NEW.email_confirmed_at IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT id INTO v_partner_id FROM public.partner WHERE user_id = NEW.id;

    IF v_partner_id IS NULL THEN
        -- Contacto previo con ese correo y sin cuenta: se enlaza en lugar de duplicarlo.
        UPDATE public.partner
        SET user_id = NEW.id,
            name = COALESCE(NULLIF(name, ''), v_full_name, NEW.email),
            updated_by = NEW.id
        WHERE id = (
            SELECT id FROM public.partner
            WHERE lower(email) = v_email AND user_id IS NULL
            ORDER BY created_at ASC
            LIMIT 1
            FOR UPDATE
        )
        RETURNING id INTO v_partner_id;

        IF v_partner_id IS NULL THEN
            INSERT INTO public.partner (user_id, name, email, company_type, created_by)
            VALUES (NEW.id, COALESCE(v_full_name, NEW.email), NEW.email, 'person', NEW.id)
            RETURNING id INTO v_partner_id;
        END IF;

        INSERT INTO public.company (name, display_name, email, is_personal, status, created_by)
        VALUES (v_workspace, v_workspace, NEW.email, true, 'active', NEW.id)
        RETURNING id INTO v_company_id;

        INSERT INTO public.rel_partner_company (
            partner_id, company_id, role, invitation_status, accepted_at,
            is_default, is_active, relationship_type
        ) VALUES (
            v_partner_id, v_company_id, 'owner', 'accepted', now(), true, true, 'team'
        );
    END IF;

    -- Cada empresa invita sobre su propio contacto: las invitaciones de las demás
    -- pasan a la persona que acaba de probar que el correo es suyo.
    UPDATE public.rel_partner_company r
    SET partner_id = v_partner_id
    FROM public.partner p
    WHERE p.id = r.partner_id
      AND p.user_id IS NULL
      AND lower(p.email) = v_email
      AND r.relationship_type = 'team'
      AND r.invitation_status = 'pending'
      AND r.is_active = true
      AND NOT EXISTS (
          SELECT 1 FROM public.rel_partner_company t
          WHERE t.partner_id = v_partner_id
            AND t.company_id = r.company_id
            AND t.relationship_type = 'team'
      );

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.handle_new_user IS
    'Al confirmar el correo: enlaza o crea el contacto, crea la empresa personal y recoge las invitaciones pendientes (TRY-139).';

-- `on_auth_user_created` (AFTER INSERT) sigue igual: con el correo ya confirmado da de
-- alta la cuenta en ese momento. Este trigger cubre la confirmación posterior y el
-- cambio del correo de acceso, que Supabase aplica ya verificado.
CREATE TRIGGER on_auth_user_email_verified
    AFTER UPDATE OF email, email_confirmed_at ON auth.users
    FOR EACH ROW
    WHEN (
        NEW.email_confirmed_at IS NOT NULL
        AND (OLD.email_confirmed_at IS NULL OR OLD.email IS DISTINCT FROM NEW.email)
    )
    EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Invitaciones al equipo
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invite_partner_by_email(
    p_company_id UUID,
    p_email TEXT,
    p_role partner_company_role DEFAULT 'member'
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_inviter_partner_id UUID;
    v_invitee_partner_id UUID;
    v_existing_rel public.rel_partner_company;
    v_new_rel_id UUID;
    v_normalized_email TEXT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required'
            USING ERRCODE = '42501';
    END IF;

    IF p_company_id IS NULL THEN
        RAISE EXCEPTION 'Company id is required'
            USING ERRCODE = '22023';
    END IF;

    v_normalized_email := lower(trim(coalesce(p_email, '')));
    IF v_normalized_email = '' OR v_normalized_email NOT LIKE '%@%.%' THEN
        RAISE EXCEPTION 'A valid email is required'
            USING ERRCODE = '22023';
    END IF;

    IF p_role IS NULL THEN
        p_role := 'member';
    END IF;

    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Only company owners or admins can invite members'
            USING ERRCODE = '42501';
    END IF;

    IF p_role = 'owner' AND NOT public.is_company_owner_user(p_company_id) THEN
        RAISE EXCEPTION 'Only owners can invite another owner'
            USING ERRCODE = '42501';
    END IF;

    SELECT p.id INTO v_inviter_partner_id
    FROM public.partner p
    WHERE p.user_id = v_user_id
    LIMIT 1;

    -- 1) Alguien con cuenta: manda el correo verificado de su acceso, no el que
    --    aparece en su contacto (que cada quien puede editar).
    SELECT p.id INTO v_invitee_partner_id
    FROM auth.users u
    JOIN public.partner p ON p.user_id = u.id
    WHERE lower(u.email) = v_normalized_email
      AND u.email_confirmed_at IS NOT NULL
    ORDER BY u.created_at ASC
    LIMIT 1;

    -- 2) Sin cuenta: un contacto que solo use esta empresa. Los contactos no se
    --    comparten entre empresas.
    IF v_invitee_partner_id IS NULL THEN
        SELECT p.id INTO v_invitee_partner_id
        FROM public.partner p
        WHERE lower(p.email) = v_normalized_email
          AND p.user_id IS NULL
          AND EXISTS (
              SELECT 1 FROM public.rel_partner_company r
              WHERE r.partner_id = p.id AND r.company_id = p_company_id
          )
          AND NOT EXISTS (
              SELECT 1 FROM public.rel_partner_company r
              WHERE r.partner_id = p.id AND r.company_id <> p_company_id
          )
        ORDER BY p.created_at ASC
        LIMIT 1;
    END IF;

    -- 3) Nadie: contacto provisional; se enlaza cuando confirme ese correo.
    IF v_invitee_partner_id IS NULL THEN
        INSERT INTO public.partner (
            name,
            email,
            company_type,
            active,
            created_by,
            updated_by
        ) VALUES (
            split_part(v_normalized_email, '@', 1),
            v_normalized_email,
            'person',
            true,
            v_user_id,
            v_user_id
        )
        RETURNING id INTO v_invitee_partner_id;
    END IF;

    IF v_invitee_partner_id = v_inviter_partner_id THEN
        RAISE EXCEPTION 'You cannot invite yourself'
            USING ERRCODE = '22023';
    END IF;

    -- Solo relaciones de equipo: la de cliente o proveedor vive en su propia fila.
    SELECT * INTO v_existing_rel
    FROM public.rel_partner_company rpc
    WHERE rpc.partner_id = v_invitee_partner_id
      AND rpc.company_id = p_company_id
      AND rpc.relationship_type = 'team'
    LIMIT 1;

    IF v_existing_rel.id IS NOT NULL THEN
        IF v_existing_rel.invitation_status = 'accepted' AND v_existing_rel.is_active THEN
            RAISE EXCEPTION 'User is already a member of this company'
                USING ERRCODE = '23505';
        ELSIF v_existing_rel.invitation_status = 'pending' AND v_existing_rel.is_active THEN
            RAISE EXCEPTION 'There is already a pending invitation for this user'
                USING ERRCODE = '23505';
        ELSE
            UPDATE public.rel_partner_company
            SET role = p_role,
                invitation_status = 'pending',
                invited_by = v_inviter_partner_id,
                invited_at = now(),
                accepted_at = NULL,
                is_active = true
            WHERE id = v_existing_rel.id;

            RETURN v_existing_rel.id;
        END IF;
    END IF;

    INSERT INTO public.rel_partner_company (
        partner_id,
        company_id,
        role,
        invitation_status,
        invited_by,
        invited_at,
        is_default,
        is_active,
        relationship_type
    ) VALUES (
        v_invitee_partner_id,
        p_company_id,
        p_role,
        'pending',
        v_inviter_partner_id,
        now(),
        false,
        true,
        'team'
    )
    RETURNING id INTO v_new_rel_id;

    RETURN v_new_rel_id;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_partner_by_email(UUID, TEXT, partner_company_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_partner_by_email(UUID, TEXT, partner_company_role) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Historial de pedidos del cliente en la tienda
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_storefront_my_orders(p_slug TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_company_id UUID;
    v_email TEXT;
    v_orders JSONB;
BEGIN
    v_company_id := public.resolve_storefront_company(p_slug);
    IF v_company_id IS NULL THEN
        RETURN jsonb_build_object('status', 'not_found');
    END IF;

    IF auth.uid() IS NULL THEN
        RETURN jsonb_build_object('status', 'unauthenticated');
    END IF;

    SELECT lower(u.email) INTO v_email
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL;

    IF v_email IS NULL THEN
        RETURN jsonb_build_object('status', 'ok', 'orders', '[]'::jsonb);
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'order_ref', o.name,
            'order_date', o.order_date,
            'order_state', o.order_state,
            'payment_status', o.payment_status,
            'is_delivered', o.is_delivered,
            'amount_total', o.amount_total,
            'currency', o.currency,
            'line_count', (SELECT COUNT(*) FROM public.order_line ol WHERE ol.order_id = o.id)
        ) ORDER BY o.created_at DESC
    ), '[]'::jsonb)
    INTO v_orders
    FROM public."order" o
    WHERE o.company_id = v_company_id
      AND o.origin = 'storefront'
      AND lower(o.customer_email) = v_email;

    RETURN jsonb_build_object('status', 'ok', 'email', v_email, 'orders', v_orders);
END;
$$;

REVOKE ALL ON FUNCTION public.get_storefront_my_orders(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_storefront_my_orders(TEXT) TO authenticated;
