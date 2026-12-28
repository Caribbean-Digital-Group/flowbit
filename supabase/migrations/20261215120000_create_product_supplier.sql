-- =============================================================================
-- Varios proveedores por producto — fase 1 (TRY-118)
-- =============================================================================
-- Hasta ahora un producto tenía un solo proveedor (product.default_supplier_id,
-- supplier_sku, lead_time). Esta tabla guarda cada proveedor con su costo, SKU,
-- tiempo de entrega y cantidad mínima, y marca uno como preferido.
--
--   * Un proveedor aparece una sola vez por producto (entre los activos).
--   * Un solo preferido activo por producto: marcar uno desmarca a los demás.
--   * El preferido se copia a product.default_supplier_id / supplier_sku /
--     lead_time, así las pantallas que ya leen esos campos siguen igual.
--   * «Por reabastecer» sugiere el preferido o, si no hay, el de menor costo
--     (cálculo puro en app/utils/restock.ts).
--
-- Documentación: docs/inventory.md («Proveedores por producto»).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.product_supplier (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id      UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    product_id      UUID NOT NULL REFERENCES public.product(id) ON DELETE CASCADE,
    partner_id      UUID NOT NULL REFERENCES public.partner(id) ON DELETE CASCADE,

    unit_cost       NUMERIC(14, 4),
    currency        VARCHAR(3) NOT NULL DEFAULT 'MXN',
    supplier_sku    VARCHAR(100),
    lead_time_days  INT NOT NULL DEFAULT 0,
    min_quantity    NUMERIC(14, 3) NOT NULL DEFAULT 0,
    is_preferred    BOOLEAN NOT NULL DEFAULT false,
    notes           TEXT,

    active          BOOLEAN DEFAULT true,
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now(),
    created_by      UUID REFERENCES auth.users(id),
    updated_by      UUID REFERENCES auth.users(id),

    CONSTRAINT product_supplier_unit_cost_check CHECK (unit_cost IS NULL OR unit_cost >= 0),
    CONSTRAINT product_supplier_lead_time_check CHECK (lead_time_days >= 0),
    CONSTRAINT product_supplier_min_quantity_check CHECK (min_quantity >= 0)
);

COMMENT ON TABLE public.product_supplier IS 'Proveedores de un producto con costo, SKU, tiempo de entrega y cantidad mínima (TRY-118)';
COMMENT ON COLUMN public.product_supplier.is_preferred IS 'Proveedor sugerido al reabastecer; se copia a product.default_supplier_id';

ALTER TABLE public.product_supplier ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_product_supplier_company ON public.product_supplier(company_id);
CREATE INDEX IF NOT EXISTS idx_product_supplier_product ON public.product_supplier(product_id);
CREATE INDEX IF NOT EXISTS idx_product_supplier_partner ON public.product_supplier(partner_id);
CREATE INDEX IF NOT EXISTS idx_product_supplier_active ON public.product_supplier(active);

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_supplier_active_pair
    ON public.product_supplier(product_id, partner_id)
    WHERE active IS TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_supplier_one_preferred
    ON public.product_supplier(product_id)
    WHERE active IS TRUE AND is_preferred IS TRUE;

DROP TRIGGER IF EXISTS update_product_supplier_updated_at ON public.product_supplier;
CREATE TRIGGER update_product_supplier_updated_at
    BEFORE UPDATE ON public.product_supplier
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ---------------------------------------------------------------------------
-- Integridad y un solo preferido
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.product_supplier_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND (
        NEW.company_id IS DISTINCT FROM OLD.company_id
        OR NEW.product_id IS DISTINCT FROM OLD.product_id
    ) THEN
        RAISE EXCEPTION 'No se puede mover un proveedor a otro producto o empresa';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.product p
        WHERE p.id = NEW.product_id AND p.company_id = NEW.company_id
    ) THEN
        RAISE EXCEPTION 'El producto no pertenece a la empresa';
    END IF;

    -- Un archivado deja de ser preferido
    IF NEW.active IS NOT TRUE THEN
        NEW.is_preferred := false;
    END IF;

    -- Marcar uno como preferido desmarca a los demás del mismo producto
    IF NEW.is_preferred AND NEW.active IS TRUE THEN
        UPDATE public.product_supplier
           SET is_preferred = false
         WHERE product_id = NEW.product_id
           AND id <> NEW.id
           AND is_preferred IS TRUE;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_supplier_before_write ON public.product_supplier;
CREATE TRIGGER trg_product_supplier_before_write
    BEFORE INSERT OR UPDATE ON public.product_supplier
    FOR EACH ROW EXECUTE FUNCTION public.product_supplier_before_write();

REVOKE ALL ON FUNCTION public.product_supplier_before_write() FROM PUBLIC, anon;

-- El preferido se refleja en el producto (proveedor habitual, SKU y entrega)
CREATE OR REPLACE FUNCTION public.product_supplier_sync_product()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.is_preferred AND NEW.active IS TRUE THEN
        UPDATE public.product
           SET default_supplier_id = NEW.partner_id,
               supplier_sku = NEW.supplier_sku,
               lead_time = NEW.lead_time_days
         WHERE id = NEW.product_id
           AND (default_supplier_id IS DISTINCT FROM NEW.partner_id
                OR supplier_sku IS DISTINCT FROM NEW.supplier_sku
                OR lead_time IS DISTINCT FROM NEW.lead_time_days);
    ELSIF TG_OP = 'UPDATE' AND OLD.is_preferred AND OLD.active IS TRUE THEN
        -- Dejó de ser el preferido sin que otro tomara su lugar
        UPDATE public.product p
           SET default_supplier_id = NULL
         WHERE p.id = NEW.product_id
           AND p.default_supplier_id = NEW.partner_id
           AND NOT EXISTS (
               SELECT 1 FROM public.product_supplier ps
               WHERE ps.product_id = NEW.product_id
                 AND ps.active IS TRUE AND ps.is_preferred IS TRUE
           );
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_product_supplier_sync_product ON public.product_supplier;
CREATE TRIGGER trg_product_supplier_sync_product
    AFTER INSERT OR UPDATE ON public.product_supplier
    FOR EACH ROW EXECUTE FUNCTION public.product_supplier_sync_product();

REVOKE ALL ON FUNCTION public.product_supplier_sync_product() FROM PUBLIC, anon;

-- ---------------------------------------------------------------------------
-- Políticas: el equipo de la empresa, igual que los productos (sin DELETE)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS product_supplier_select ON public.product_supplier;
CREATE POLICY product_supplier_select ON public.product_supplier
    FOR SELECT TO authenticated
    USING (public.user_belongs_to_company(company_id));

DROP POLICY IF EXISTS product_supplier_insert ON public.product_supplier;
CREATE POLICY product_supplier_insert ON public.product_supplier
    FOR INSERT TO authenticated
    WITH CHECK (public.user_belongs_to_company(company_id));

DROP POLICY IF EXISTS product_supplier_update ON public.product_supplier;
CREATE POLICY product_supplier_update ON public.product_supplier
    FOR UPDATE TO authenticated
    USING (public.user_belongs_to_company(company_id))
    WITH CHECK (public.user_belongs_to_company(company_id));


-- ---------------------------------------------------------------------------
-- Datos actuales: el proveedor habitual pasa a ser el preferido
-- ---------------------------------------------------------------------------
INSERT INTO public.product_supplier (
    company_id, product_id, partner_id, unit_cost, supplier_sku, lead_time_days, is_preferred
)
SELECT p.company_id, p.id, p.default_supplier_id, p.cost_price, p.supplier_sku,
       GREATEST(COALESCE(p.lead_time, 0), 0), true
FROM public.product p
WHERE p.default_supplier_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM public.product_supplier ps
      WHERE ps.product_id = p.id AND ps.partner_id = p.default_supplier_id AND ps.active IS TRUE
  );
