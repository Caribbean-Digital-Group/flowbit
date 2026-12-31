-- TRY-165 · El vendedor de la orden no se fija escribiendo la orden directamente.
--
-- La regla de TRY-158 es «solo owner/admin reasignan el vendedor», pero el trigger solo la revisaba cuando
-- el vendedor era distinto de order.created_by_partner_id, y ese campo lo escribe cualquier miembro. Con la
-- API bastaba con: crear la venta con created_by_partner_id de otra persona, o pasar una orden a compra y
-- de vuelta a venta con otro created_by_partner_id.
--
-- Ahora:
--   · Con sesión, al crear una venta solo la propia persona queda como vendedor sin más permiso. Cualquier
--     otro vendedor, venga de salesperson_partner_id o de created_by_partner_id, exige owner/admin y equipo.
--   · created_by_partner_id no cambia después de crear la orden.
--   · order_type solo cambia en borrador.
-- Las rutas del sistema no cambian: create_order y register_pos_sale ponen a quien tiene la sesión,
-- create_quotation_from_lead usa la bandera flowbit.order_salesperson, y la tienda no lleva vendedor.
-- Documentación: docs/sales-targets.md

CREATE OR REPLACE FUNCTION public.order_salesperson_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    -- Servidor o migración (sin sesión), o una función del sistema que ya resolvió al vendedor.
    v_trusted  BOOLEAN := auth.uid() IS NULL
                          OR current_setting('flowbit.order_salesperson', true) IS NOT DISTINCT FROM 'on';
    v_assigned BOOLEAN;
BEGIN
    IF TG_OP = 'UPDATE' AND NOT v_trusted THEN
        -- Quién capturó la orden no se edita. pg_trigger_depth() > 1: ON DELETE SET NULL al borrar un contacto.
        IF NEW.created_by_partner_id IS DISTINCT FROM OLD.created_by_partner_id
           AND NOT (NEW.created_by_partner_id IS NULL AND pg_trigger_depth() > 1) THEN
            NEW.created_by_partner_id := OLD.created_by_partner_id;
        END IF;

        -- Una orden confirmada no cambia de venta a compra: así se quitaba y se volvía a poner el vendedor.
        IF NEW.order_type IS DISTINCT FROM OLD.order_type AND OLD.order_state <> 'draft' THEN
            RAISE EXCEPTION 'El tipo de una orden solo se puede cambiar mientras está en borrador';
        END IF;
    END IF;

    IF NEW.order_type <> 'sale' THEN
        NEW.salesperson_partner_id := NULL;
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.salesperson_partner_id IS NULL THEN
            NEW.salesperson_partner_id := NEW.created_by_partner_id;
        END IF;

        IF v_trusted THEN
            v_assigned := NEW.salesperson_partner_id IS DISTINCT FROM NEW.created_by_partner_id;
        ELSE
            -- Con sesión no basta que coincida con created_by_partner_id, que también viene del cliente:
            -- tiene que ser el contacto de quien guarda.
            v_assigned := NEW.salesperson_partner_id IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM public.partner p
                WHERE p.id = NEW.salesperson_partner_id AND p.user_id = auth.uid()
            );
        END IF;
    ELSE
        -- Una compra en borrador que pasa a venta toma a quien la creó (que ya no se puede cambiar).
        IF OLD.order_type <> 'sale' AND NEW.salesperson_partner_id IS NULL THEN
            NEW.salesperson_partner_id := NEW.created_by_partner_id;
            RETURN NEW;
        END IF;
        v_assigned := NEW.salesperson_partner_id IS DISTINCT FROM OLD.salesperson_partner_id;
    END IF;

    -- pg_trigger_depth() > 1: ON DELETE SET NULL al borrar un contacto, no es una reasignación.
    IF NOT v_assigned OR (NEW.salesperson_partner_id IS NULL AND pg_trigger_depth() > 1) THEN
        RETURN NEW;
    END IF;

    IF NOT v_trusted AND NOT public.is_company_admin(NEW.company_id) THEN
        RAISE EXCEPTION 'Solo el owner o un administrador puede cambiar el vendedor de una orden'
            USING ERRCODE = '42501';
    END IF;

    IF NEW.salesperson_partner_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.rel_partner_company r
        WHERE r.partner_id = NEW.salesperson_partner_id
          AND r.company_id = NEW.company_id
          AND r.relationship_type = 'team'
          AND r.invitation_status = 'accepted'
          AND r.is_active
    ) THEN
        RAISE EXCEPTION 'El vendedor debe ser del equipo de la empresa';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.order_salesperson_before_write() FROM PUBLIC, anon, authenticated;
