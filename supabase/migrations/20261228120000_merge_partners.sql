-- ============================================================================
-- TRY-123 — Fusionar contactos duplicados
-- ----------------------------------------------------------------------------
-- `merge_partner` pasa todo lo que una empresa tiene ligado a un contacto
-- (origen) a otro (destino) en una sola transacción y retira el origen. No
-- borra nada: `partner_merge` guarda la ficha original y cuánto se movió.
--
-- `partner` puede compartirse entre empresas, así que todo se filtra por
-- `company_id`: la fusión en una empresa no toca los datos de otra.
--
-- Cada llave foránea hacia `partner` debe estar clasificada en
-- `scripts/ci/check-partner-merge.sql`; una nueva sin clasificar rompe la CI.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Registro de fusiones (evento inmutable, como `audit_log`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_merge (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id        UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    source_partner_id UUID REFERENCES public.partner(id) ON DELETE SET NULL,
    target_partner_id UUID REFERENCES public.partner(id) ON DELETE SET NULL,
    -- «Origen → Destino», legible en la bitácora de auditoría.
    description       TEXT NOT NULL,
    -- Registros movidos por tipo: { "orders": 3, "leads": 1, … }
    moved             JSONB NOT NULL DEFAULT '{}'::JSONB,
    -- Ficha del origen antes de fusionar.
    source_snapshot   JSONB NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by        UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.partner_merge IS
    'Fusiones de contactos. Solo la escribe merge_partner(); inmutable.';

CREATE INDEX IF NOT EXISTS idx_partner_merge_company
    ON public.partner_merge (company_id, created_at DESC);

ALTER TABLE public.partner_merge ENABLE ROW LEVEL SECURITY;

CREATE POLICY partner_merge_select_admin ON public.partner_merge
    FOR SELECT TO authenticated
    USING (public.is_company_admin(company_id));

REVOKE ALL ON public.partner_merge FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.partner_merge FROM authenticated;
GRANT SELECT ON public.partner_merge TO authenticated;

CREATE TRIGGER audit_partner_merge_change
    AFTER INSERT ON public.partner_merge
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- ----------------------------------------------------------------------------
-- 2. Funciones internas (sin permisos propios: las llaman los RPC de abajo)
-- ----------------------------------------------------------------------------
-- Motivo por el que no se puede fusionar, o NULL si se puede.
CREATE OR REPLACE FUNCTION public._partner_merge_blocker(
    p_company_id UUID,
    p_source     UUID,
    p_target     UUID
)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = public
AS $$
    SELECT CASE
        WHEN p_source IS NULL OR p_target IS NULL OR p_source = p_target
            THEN 'same_partner'
        WHEN (SELECT count(*) FROM public.rel_partner_company r
              WHERE r.company_id = p_company_id
                AND r.partner_id IN (p_source, p_target)
                AND r.relationship_type = 'partner'
                AND r.is_active IS TRUE) <> 2
            THEN 'not_a_contact'
        -- La identidad de una persona con cuenta no se transfiere.
        WHEN EXISTS (SELECT 1 FROM public.partner p
                     WHERE p.id = p_source AND p.user_id IS NOT NULL)
            THEN 'source_has_account'
        WHEN EXISTS (SELECT 1 FROM public.rel_partner_company r
                     WHERE r.company_id = p_company_id AND r.partner_id = p_source
                       AND r.relationship_type = 'team')
            THEN 'source_in_team'
        -- Asistencias, nómina y saldos cuelgan del empleado, que no cambia de contacto.
        WHEN EXISTS (SELECT 1 FROM public.employee e
                     WHERE e.company_id = p_company_id AND e.partner_id = p_source)
            THEN 'source_is_employee'
    END;
$$;

-- Cuántos registros de la empresa apuntan al contacto, por tipo.
CREATE OR REPLACE FUNCTION public._partner_merge_counts(
    p_company_id UUID,
    p_partner    UUID
)
RETURNS JSONB
LANGUAGE sql STABLE
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'sales', (SELECT count(*) FROM public."order" WHERE company_id = p_company_id AND partner_id = p_partner AND order_type = 'sale'),
        'purchases', (SELECT count(*) FROM public."order" WHERE company_id = p_company_id AND partner_id = p_partner AND order_type <> 'sale'),
        'expenses', (SELECT count(*) FROM public.expense WHERE company_id = p_company_id AND partner_id = p_partner),
        'leads', (SELECT count(*) FROM public.crm_lead WHERE company_id = p_company_id AND partner_id = p_partner),
        'assignments',
            (SELECT count(*) FROM public.crm_lead WHERE company_id = p_company_id AND responsible_partner_id = p_partner)
          + (SELECT count(*) FROM public.crm_activity WHERE company_id = p_company_id AND responsible_partner_id = p_partner)
          + (SELECT count(*) FROM public.project WHERE company_id = p_company_id AND responsible_partner_id = p_partner)
          + (SELECT count(*) FROM public.project_task WHERE company_id = p_company_id AND responsible_partner_id = p_partner),
        'supplied_products', (SELECT count(*) FROM public.product_supplier WHERE company_id = p_company_id AND partner_id = p_partner AND active IS TRUE),
        'child_contacts', (
            SELECT count(*) FROM public.partner c
            WHERE c.parent_id = p_partner
              AND EXISTS (SELECT 1 FROM public.rel_partner_company r WHERE r.partner_id = c.id AND r.company_id = p_company_id)
              AND NOT EXISTS (SELECT 1 FROM public.rel_partner_company r WHERE r.partner_id = c.id AND r.company_id <> p_company_id)
        )
    );
$$;

REVOKE ALL ON FUNCTION public._partner_merge_blocker(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._partner_merge_counts(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Vista previa
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_partner_merge(
    p_company_id UUID,
    p_source     UUID,
    p_target     UUID
)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_blocker TEXT;
BEGIN
    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Only company owners or admins can merge contacts' USING ERRCODE = '42501';
    END IF;

    v_blocker := public._partner_merge_blocker(p_company_id, p_source, p_target);

    RETURN jsonb_build_object(
        'blocker', v_blocker,
        -- Sin conteos de contactos que no son de la empresa.
        'moved', CASE WHEN v_blocker IS DISTINCT FROM 'not_a_contact' AND v_blocker IS DISTINCT FROM 'same_partner'
                      THEN public._partner_merge_counts(p_company_id, p_source)
                      ELSE '{}'::JSONB END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_partner_merge(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_partner_merge(UUID, UUID, UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Fusión
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.merge_partner(
    p_company_id UUID,
    p_source     UUID,
    p_target     UUID
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user             UUID := auth.uid();
    v_source           public.partner;
    v_target           public.partner;
    v_blocker          TEXT;
    v_moved            JSONB;
    v_merge_id         UUID;
    v_source_exclusive BOOLEAN;
    v_target_exclusive BOOLEAN;
    v_supplier         RECORD;
    v_existing         UUID;
BEGIN
    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Only company owners or admins can merge contacts' USING ERRCODE = '42501';
    END IF;

    -- Siempre en el mismo orden, para que dos fusiones cruzadas no se bloqueen
    -- entre sí. El candado también detiene órdenes nuevas sobre estos contactos.
    PERFORM 1 FROM public.partner WHERE id IN (p_source, p_target) ORDER BY id FOR UPDATE;

    v_blocker := public._partner_merge_blocker(p_company_id, p_source, p_target);
    IF v_blocker IS NOT NULL THEN
        RAISE EXCEPTION 'Contacts cannot be merged: %', v_blocker
            USING ERRCODE = '22023', DETAIL = v_blocker;
    END IF;

    SELECT * INTO v_source FROM public.partner WHERE id = p_source;
    SELECT * INTO v_target FROM public.partner WHERE id = p_target;
    v_moved := public._partner_merge_counts(p_company_id, p_source);

    v_source_exclusive := NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company WHERE partner_id = p_source AND company_id <> p_company_id);
    v_target_exclusive := v_target.user_id IS NULL AND NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company WHERE partner_id = p_target AND company_id <> p_company_id);

    -- Órdenes: `order_sync` permite cambiar el contacto de las archivadas, que
    -- son de solo lectura. No se toca ningún otro campo.
    PERFORM set_config('flowbit.order_sync', 'on', true);
    UPDATE public."order" SET partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND partner_id = p_source;
    PERFORM set_config('flowbit.order_sync', 'off', true);

    UPDATE public.expense SET partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND partner_id = p_source;

    UPDATE public.crm_lead
       SET partner_id = CASE WHEN partner_id = p_source THEN p_target ELSE partner_id END,
           responsible_partner_id = CASE WHEN responsible_partner_id = p_source THEN p_target ELSE responsible_partner_id END,
           updated_by = v_user
     WHERE company_id = p_company_id AND p_source IN (partner_id, responsible_partner_id);
    UPDATE public.crm_activity SET responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND responsible_partner_id = p_source;

    UPDATE public.project SET responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND responsible_partner_id = p_source;
    UPDATE public.project_task SET responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND responsible_partner_id = p_source;

    UPDATE public.pos_register SET default_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND default_partner_id = p_source;
    UPDATE public.inventory_settings SET restock_responsible_partner_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND restock_responsible_partner_id = p_source;

    -- Perfil de autor del blog: uno por contacto y empresa.
    UPDATE public.website_author a SET partner_id = p_target, updated_by = v_user
     WHERE a.company_id = p_company_id AND a.partner_id = p_source
       AND NOT EXISTS (SELECT 1 FROM public.website_author t
                       WHERE t.company_id = p_company_id AND t.partner_id = p_target);

    -- Lista de precios: una por contacto. Si el destino ya tiene la suya, manda esa.
    UPDATE public.partner_pricelist pp SET partner_id = p_target, updated_by = v_user
     WHERE pp.company_id = p_company_id AND pp.partner_id = p_source
       AND NOT EXISTS (SELECT 1 FROM public.partner_pricelist t
                       WHERE t.company_id = p_company_id AND t.partner_id = p_target);
    UPDATE public.partner_pricelist SET active = false, updated_by = v_user
     WHERE company_id = p_company_id AND partner_id = p_source AND active IS TRUE;

    -- Proveedor por producto: si el destino ya surte el producto se conservan sus
    -- condiciones, se archiva la fila del origen y se hereda la marca de preferido.
    FOR v_supplier IN
        SELECT id, product_id, is_preferred, active FROM public.product_supplier
        WHERE company_id = p_company_id AND partner_id = p_source
        ORDER BY id
    LOOP
        v_existing := NULL;
        IF v_supplier.active IS TRUE THEN
            SELECT id INTO v_existing FROM public.product_supplier
            WHERE product_id = v_supplier.product_id AND partner_id = p_target AND active IS TRUE;
        END IF;

        IF v_existing IS NULL THEN
            UPDATE public.product_supplier SET partner_id = p_target, updated_by = v_user WHERE id = v_supplier.id;
        ELSE
            UPDATE public.product_supplier SET active = false, updated_by = v_user WHERE id = v_supplier.id;
            IF v_supplier.is_preferred THEN
                UPDATE public.product_supplier SET is_preferred = true, updated_by = v_user WHERE id = v_existing;
            END IF;
        END IF;
    END LOOP;
    UPDATE public.product SET default_supplier_id = p_target, updated_by = v_user
     WHERE company_id = p_company_id AND default_supplier_id = p_source;

    -- Jerarquía: si el destino cuelga del origen, primero sube de nivel, para no
    -- cerrar un ciclo al heredar los demás contactos.
    IF EXISTS (
        WITH RECURSIVE ancestors AS (
            SELECT v_target.parent_id AS id
            UNION
            SELECT p.parent_id FROM public.partner p JOIN ancestors a ON p.id = a.id
        )
        SELECT 1 FROM ancestors WHERE id = p_source
    ) THEN
        UPDATE public.partner SET parent_id = v_source.parent_id, updated_by = v_user WHERE id = p_target;
    END IF;
    UPDATE public.partner c SET parent_id = p_target, updated_by = v_user
     WHERE c.parent_id = p_source AND c.id <> p_target
       AND EXISTS (SELECT 1 FROM public.rel_partner_company r WHERE r.partner_id = c.id AND r.company_id = p_company_id)
       AND NOT EXISTS (SELECT 1 FROM public.rel_partner_company r WHERE r.partner_id = c.id AND r.company_id <> p_company_id);

    -- Datos que el destino no tiene. Si tiene cuenta o lo usa otra empresa, su
    -- ficha no se toca. El límite de crédito nunca se hereda ni se suma.
    IF v_target_exclusive THEN
        INSERT INTO public.partner_category_rel (partner_id, category_id)
        SELECT p_target, category_id FROM public.partner_category_rel WHERE partner_id = p_source
        ON CONFLICT DO NOTHING;

        UPDATE public.partner t SET
            ref       = COALESCE(NULLIF(t.ref, ''), v_source.ref),
            title     = COALESCE(t.title, v_source.title),
            function  = COALESCE(NULLIF(t.function, ''), v_source.function),
            email     = COALESCE(NULLIF(t.email, ''), v_source.email),
            phone     = COALESCE(NULLIF(t.phone, ''), v_source.phone),
            mobile    = COALESCE(NULLIF(t.mobile, ''), v_source.mobile),
            website   = COALESCE(NULLIF(t.website, ''), v_source.website),
            vat       = COALESCE(NULLIF(t.vat, ''), v_source.vat),
            barcode   = COALESCE(NULLIF(t.barcode, ''), v_source.barcode),
            birthdate = COALESCE(t.birthdate, v_source.birthdate),
            avatar_url = COALESCE(NULLIF(t.avatar_url, ''), v_source.avatar_url),
            comment   = NULLIF(concat_ws(E'\n', NULLIF(btrim(t.comment), ''), NULLIF(btrim(v_source.comment), '')), ''),
            updated_by = v_user
         WHERE t.id = p_target;

        -- El domicilio se hereda completo o no se hereda: mezclar dos es peor.
        UPDATE public.partner t SET
            street = v_source.street, street2 = v_source.street2, city = v_source.city,
            state = v_source.state, zip = v_source.zip, country_code = v_source.country_code
         WHERE t.id = p_target
           AND COALESCE(NULLIF(t.street, ''), NULLIF(t.city, ''), NULLIF(t.zip, '')) IS NULL;
    END IF;

    -- El origen deja de ser contacto de esta empresa.
    UPDATE public.rel_partner_company SET is_active = false
     WHERE company_id = p_company_id AND partner_id = p_source AND relationship_type = 'partner';

    -- Si nadie más lo usa, se archiva. Se le quita el correo porque el registro
    -- de cuentas enlaza por correo y revivirían la ficha retirada; queda en el registro.
    IF v_source_exclusive THEN
        UPDATE public.partner SET active = false, email = NULL, updated_by = v_user WHERE id = p_source;
    END IF;

    INSERT INTO public.partner_merge (
        company_id, source_partner_id, target_partner_id, description, moved, source_snapshot, created_by
    ) VALUES (
        p_company_id, p_source, p_target,
        format('%s → %s', COALESCE(NULLIF(v_source.display_name, ''), v_source.name), COALESCE(NULLIF(v_target.display_name, ''), v_target.name)),
        v_moved, to_jsonb(v_source), v_user
    ) RETURNING id INTO v_merge_id;

    RETURN jsonb_build_object('merge_id', v_merge_id, 'target_id', p_target, 'moved', v_moved);
END;
$$;

REVOKE ALL ON FUNCTION public.merge_partner(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.merge_partner(UUID, UUID, UUID) TO authenticated;
