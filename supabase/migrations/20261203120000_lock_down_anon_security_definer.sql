-- =============================================================================
-- TRY-65 — Funciones SECURITY DEFINER cerradas por defecto para `anon`
-- =============================================================================
-- Postgres concede EXECUTE a PUBLIC en cada función nueva, y Supabase además se
-- lo concede a `anon` (la clave pública). Así, cualquier función SECURITY
-- DEFINER del esquema public quedaba al alcance de cualquiera con la URL del
-- proyecto. TRY-63 y TRY-64 salieron de ese patrón.
--
-- Esta migración:
--   1. Valida la empresa en preview_order_stock_shortages (revelaba productos y
--      existencias de órdenes ajenas).
--   2. Quita EXECUTE a PUBLIC y anon en toda función SECURITY DEFINER de public
--      que no esté en la lista blanca de funciones públicas (tienda, sitio,
--      cotizaciones, kiosco, proyecto compartido y helpers de RLS). Se mantiene
--      para authenticated y service_role.
--   3. Quita EXECUTE también a authenticated en las funciones internas: solo las
--      llaman otras funciones SECURITY DEFINER y varias no validan la empresa
--      (seed_product_uoms, close_restock_task…).
--   4. Cambia los privilegios por defecto: las funciones nuevas nacen sin
--      EXECUTE para PUBLIC ni anon. Una RPC pública nueva debe declarar
--      `GRANT EXECUTE ... TO anon` y agregarse a
--      scripts/ci/anon-functions-allowlist.txt; la CI lo verifica.
--
-- Las funciones de trigger no se tocan: su EXECUTE solo se revisa al crear el
-- trigger.
-- =============================================================================

-- 1. preview_order_stock_shortages: solo órdenes de una empresa del usuario ----
CREATE OR REPLACE FUNCTION public.preview_order_stock_shortages(p_order_id UUID)
RETURNS TABLE(product_id UUID, product_name TEXT, requested NUMERIC, available NUMERIC)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
BEGIN
    SELECT * INTO v_order FROM public.order WHERE id = p_order_id;

    IF v_order.id IS NULL OR v_order.order_type != 'sale' OR v_order.order_state != 'draft' THEN
        RETURN;
    END IF;

    -- Sin acceso a la empresa de la orden no se revela nada
    IF NOT public.user_belongs_to_company(v_order.company_id) THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT
        p.id,
        COALESCE(NULLIF(btrim(p.display_name), ''), p.name)::TEXT,
        SUM(ol.quantity)::NUMERIC,
        COALESCE(p.stock_quantity, 0)::NUMERIC
    FROM public.order_line ol
    INNER JOIN public.product p ON p.id = ol.product_id AND p.company_id = v_order.company_id
    WHERE ol.order_id = p_order_id
      AND ol.product_id IS NOT NULL
      AND COALESCE(p.is_stockable, TRUE)
    GROUP BY p.id, p.name, p.display_name, p.stock_quantity, p.is_stockable
    HAVING COALESCE(p.stock_quantity, 0) < SUM(ol.quantity);
END;
$$;

-- 2 y 3. Privilegios de las funciones existentes ------------------------------
DO $$
DECLARE
    -- Públicas a propósito: validan token, slug o is_public, o solo responden
    -- sobre auth.uid(). Debe coincidir con scripts/ci/anon-functions-allowlist.txt.
    v_public TEXT[] := ARRAY[
        'get_public_project_view',
        'get_public_quote', 'respond_public_quote',
        'kiosk_info', 'kiosk_punch',
        'get_storefront', 'get_storefront_checkout_info', 'get_storefront_order',
        'get_storefront_product', 'get_storefront_products', 'ingest_storefront_events',
        'place_storefront_order', 'validate_storefront_coupon',
        'get_active_websites', 'get_website', 'get_website_galleries', 'get_website_gallery',
        'get_website_page', 'get_website_post', 'get_website_posts', 'get_website_sitemap',
        'get_website_taxonomy', 'react_website_post', 'register_website_post_view',
        'search_website', 'submit_website_comment', 'submit_website_contact',
        'current_user_partner_row_id', 'is_active_approver_for_company', 'is_company_admin',
        'is_company_member', 'is_invited_to_company', 'is_own_partner', 'user_belongs_to_company'
    ];
    -- Internas: solo las llaman otras funciones SECURITY DEFINER (o nadie).
    v_internal TEXT[] := ARRAY[
        'approver_can_act_on_category',
        'assert_category_available_for_request',
        'assert_manager_assignable_for_request',
        'assert_user_is_assigned_approver',
        'close_restock_task',
        'ensure_restock_task',
        'get_or_create_restock_project',
        'resolve_picking_origin',
        'seed_product_uoms'
    ];
    r RECORD;
BEGIN
    FOR r IN
        SELECT p.oid::regprocedure AS sig,
               p.proname,
               has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_can
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.prokind = 'f'
          AND p.prosecdef
          AND p.prorettype <> 'trigger'::regtype
    LOOP
        IF r.proname = ANY (v_public) THEN
            -- Explícito: no depende de que PUBLIC conserve el permiso
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated, service_role', r.sig);
        ELSIF r.proname = ANY (v_internal) THEN
            EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
        ELSE
            EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
            -- authenticated conserva el permiso solo si ya lo tenía (directo o vía PUBLIC).
            -- Las que se cerraron a propósito (apply_picking_inventory…) siguen cerradas.
            IF r.auth_can THEN
                EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', r.sig);
            END IF;
            EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
        END IF;
    END LOOP;
END;
$$;

-- 4. Funciones nuevas: cerradas por defecto -----------------------------------
-- El EXECUTE a PUBLIC es un privilegio por defecto global (no por esquema), así
-- que se revoca sin IN SCHEMA. authenticated y service_role lo reciben en public
-- (Supabase ya lo hace; aquí queda explícito para PostgreSQL limpio y la CI).
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;
