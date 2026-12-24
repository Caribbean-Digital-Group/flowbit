-- =============================================================================
-- Listas de precios por cliente y por volumen — fase 1 (TRY-41)
-- =============================================================================
-- Las tablas product_pricelist y product_pricelist_item existen desde
-- 20260126220118_create_product_table.sql, pero ninguna pantalla las usaba.
-- Esta migración las deja listas para el panel:
--
--   * Auditoría (created_by / updated_by) en las dos tablas.
--   * Una partida solo puede apuntar a un producto de la misma empresa que su lista.
--   * Escritura solo para owner/admin: el precio de un cliente es una decisión
--     comercial. Todo el equipo puede leerlas (las usa al capturar órdenes).
--   * Nueva tabla partner_pricelist: qué lista usa cada contacto en cada empresa.
--     El contacto es global (no tiene company_id), por eso la asignación va aparte.
--
-- La resolución del precio (lista del cliente → lista predeterminada → precio
-- base, escalón por cantidad mínima y vigencia) vive en app/utils/pricelist.ts.
-- Documentación: docs/pricelists.md.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Auditoría en las tablas existentes
-- ---------------------------------------------------------------------------
ALTER TABLE public.product_pricelist
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id),
    ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id);

ALTER TABLE public.product_pricelist_item
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id),
    ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES auth.users(id);

CREATE INDEX IF NOT EXISTS idx_pricelist_item_pricelist_product
    ON public.product_pricelist_item(pricelist_id, product_id);

-- ---------------------------------------------------------------------------
-- 2. Integridad: el producto de la partida es de la empresa de la lista
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.product_pricelist_item_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.price < 0 THEN
        RAISE EXCEPTION 'El precio no puede ser negativo';
    END IF;

    IF COALESCE(NEW.min_quantity, 1) <= 0 THEN
        RAISE EXCEPTION 'La cantidad mínima debe ser mayor que cero';
    END IF;

    IF COALESCE(NEW.discount_percent, 0) < 0 OR COALESCE(NEW.discount_percent, 0) > 100 THEN
        RAISE EXCEPTION 'El descuento debe estar entre 0 y 100';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.product_pricelist pl
        JOIN public.product p ON p.company_id = pl.company_id
        WHERE pl.id = NEW.pricelist_id
          AND p.id = NEW.product_id
    ) THEN
        RAISE EXCEPTION 'El producto no pertenece a la empresa de la lista de precios';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_pricelist_item_before_write ON public.product_pricelist_item;
CREATE TRIGGER trg_product_pricelist_item_before_write
    BEFORE INSERT OR UPDATE ON public.product_pricelist_item
    FOR EACH ROW EXECUTE FUNCTION public.product_pricelist_item_before_write();

REVOKE ALL ON FUNCTION public.product_pricelist_item_before_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.product_pricelist_item_before_write() FROM anon;

-- Una lista no cambia de empresa
CREATE OR REPLACE FUNCTION public.product_pricelist_before_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.company_id IS DISTINCT FROM OLD.company_id THEN
        RAISE EXCEPTION 'No se puede cambiar la empresa de una lista de precios';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_pricelist_before_update ON public.product_pricelist;
CREATE TRIGGER trg_product_pricelist_before_update
    BEFORE UPDATE ON public.product_pricelist
    FOR EACH ROW EXECUTE FUNCTION public.product_pricelist_before_update();

REVOKE ALL ON FUNCTION public.product_pricelist_before_update() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.product_pricelist_before_update() FROM anon;

-- ---------------------------------------------------------------------------
-- 3. Políticas: lectura para el equipo, escritura para owner/admin
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can manage company pricelists" ON public.product_pricelist;
DROP POLICY IF EXISTS "Users can manage pricelist items" ON public.product_pricelist_item;

DROP POLICY IF EXISTS product_pricelist_insert_admin ON public.product_pricelist;
CREATE POLICY product_pricelist_insert_admin ON public.product_pricelist
    FOR INSERT TO authenticated
    WITH CHECK (public.is_company_admin(company_id));

DROP POLICY IF EXISTS product_pricelist_update_admin ON public.product_pricelist;
CREATE POLICY product_pricelist_update_admin ON public.product_pricelist
    FOR UPDATE TO authenticated
    USING (public.is_company_admin(company_id))
    WITH CHECK (public.is_company_admin(company_id));

DROP POLICY IF EXISTS product_pricelist_item_insert_admin ON public.product_pricelist_item;
CREATE POLICY product_pricelist_item_insert_admin ON public.product_pricelist_item
    FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.product_pricelist pl
        WHERE pl.id = pricelist_id AND public.is_company_admin(pl.company_id)
    ));

DROP POLICY IF EXISTS product_pricelist_item_update_admin ON public.product_pricelist_item;
CREATE POLICY product_pricelist_item_update_admin ON public.product_pricelist_item
    FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.product_pricelist pl
        WHERE pl.id = pricelist_id AND public.is_company_admin(pl.company_id)
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.product_pricelist pl
        WHERE pl.id = pricelist_id AND public.is_company_admin(pl.company_id)
    ));

-- Las partidas son renglones de detalle sin estado propio (como order_line):
-- quitar un escalón lo borra. La lista completa se archiva con is_active = false.
DROP POLICY IF EXISTS product_pricelist_item_delete_admin ON public.product_pricelist_item;
CREATE POLICY product_pricelist_item_delete_admin ON public.product_pricelist_item
    FOR DELETE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.product_pricelist pl
        WHERE pl.id = pricelist_id AND public.is_company_admin(pl.company_id)
    ));

-- ---------------------------------------------------------------------------
-- 4. Asignación de lista por contacto y empresa
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.partner_pricelist (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id   UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    partner_id   UUID NOT NULL REFERENCES public.partner(id) ON DELETE CASCADE,
    pricelist_id UUID NOT NULL REFERENCES public.product_pricelist(id) ON DELETE CASCADE,

    active       BOOLEAN DEFAULT true,
    created_at   TIMESTAMPTZ DEFAULT now(),
    updated_at   TIMESTAMPTZ DEFAULT now(),
    created_by   UUID REFERENCES auth.users(id),
    updated_by   UUID REFERENCES auth.users(id),

    -- Una lista por contacto y empresa: el panel guarda con upsert sobre esta llave.
    CONSTRAINT uq_partner_pricelist_company_partner UNIQUE (company_id, partner_id)
);

COMMENT ON TABLE public.partner_pricelist IS
    'Lista de precios que usa un contacto en una empresa. active = false equivale a «sin lista» (usa la predeterminada).';

ALTER TABLE public.partner_pricelist ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_partner_pricelist_updated_at ON public.partner_pricelist;
CREATE TRIGGER update_partner_pricelist_updated_at
    BEFORE UPDATE ON public.partner_pricelist
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_partner_pricelist_company   ON public.partner_pricelist(company_id);
CREATE INDEX IF NOT EXISTS idx_partner_pricelist_active    ON public.partner_pricelist(active);
CREATE INDEX IF NOT EXISTS idx_partner_pricelist_partner   ON public.partner_pricelist(partner_id);
CREATE INDEX IF NOT EXISTS idx_partner_pricelist_pricelist ON public.partner_pricelist(pricelist_id);

CREATE OR REPLACE FUNCTION public.partner_pricelist_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.company_id IS DISTINCT FROM OLD.company_id THEN
        RAISE EXCEPTION 'No se puede cambiar la empresa de una asignación de lista';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.product_pricelist pl
        WHERE pl.id = NEW.pricelist_id AND pl.company_id = NEW.company_id
    ) THEN
        RAISE EXCEPTION 'La lista de precios no pertenece a la empresa';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company r
        WHERE r.partner_id = NEW.partner_id AND r.company_id = NEW.company_id
    ) THEN
        RAISE EXCEPTION 'El contacto no pertenece a la empresa';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_partner_pricelist_before_write ON public.partner_pricelist;
CREATE TRIGGER trg_partner_pricelist_before_write
    BEFORE INSERT OR UPDATE ON public.partner_pricelist
    FOR EACH ROW EXECUTE FUNCTION public.partner_pricelist_before_write();

REVOKE ALL ON FUNCTION public.partner_pricelist_before_write() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.partner_pricelist_before_write() FROM anon;

DROP POLICY IF EXISTS partner_pricelist_select_company ON public.partner_pricelist;
CREATE POLICY partner_pricelist_select_company ON public.partner_pricelist
    FOR SELECT TO authenticated
    USING (public.user_belongs_to_company(company_id));

DROP POLICY IF EXISTS partner_pricelist_insert_admin ON public.partner_pricelist;
CREATE POLICY partner_pricelist_insert_admin ON public.partner_pricelist
    FOR INSERT TO authenticated
    WITH CHECK (public.is_company_admin(company_id));

DROP POLICY IF EXISTS partner_pricelist_update_admin ON public.partner_pricelist;
CREATE POLICY partner_pricelist_update_admin ON public.partner_pricelist
    FOR UPDATE TO authenticated
    USING (public.is_company_admin(company_id))
    WITH CHECK (public.is_company_admin(company_id));
