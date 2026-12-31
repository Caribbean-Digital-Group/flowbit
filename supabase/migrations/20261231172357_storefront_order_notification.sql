-- ════════════════════════════════════════════════════════════════════════════
-- Aviso por correo: pedido nuevo de la tienda en línea (TRY-167)
-- ════════════════════════════════════════════════════════════════════════════
-- Un pedido de la tienda solo avisaba por correo al cobrarse (payment_received).
-- Con transferencia o pago contra entrega nadie se enteraba hasta abrir
-- «Por surtir». Esta migración suma el evento `storefront_order_created` a los
-- avisos por correo (TRY-35):
--
--   1. El evento entra en los CHECK de notification_settings y
--      notification_outbox, y en los eventos por defecto de las empresas que
--      configuren sus avisos a partir de ahora. Las que ya tienen fila lo
--      activan en /admin/notifications.
--   2. Trigger sobre "order": cuando una orden de la tienda pasa a `posted`
--      (place_storefront_order la confirma al final, con los totales ya
--      calculados) encola el aviso. Traga sus errores: un aviso nunca rompe
--      el pedido del cliente.
--
-- No hay tablas ni columnas nuevas: los tipos generados no cambian.
-- Documentación: docs/notifications.md.

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Catálogo de eventos
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.notification_settings
    DROP CONSTRAINT IF EXISTS notification_settings_events_chk;
ALTER TABLE public.notification_settings
    ADD CONSTRAINT notification_settings_events_chk CHECK (enabled_events <@ ARRAY[
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring',
        'storefront_order_created'
    ]::TEXT[]);

ALTER TABLE public.notification_settings
    ALTER COLUMN enabled_events SET DEFAULT ARRAY[
        'payment_received', 'approval_submitted', 'approval_decided', 'expense_created',
        'quote_accepted', 'storefront_order_created'
    ]::TEXT[];

ALTER TABLE public.notification_outbox
    DROP CONSTRAINT IF EXISTS notification_outbox_event_chk;
ALTER TABLE public.notification_outbox
    ADD CONSTRAINT notification_outbox_event_chk CHECK (event_type IN (
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring',
        'storefront_order_created',
        'quote_sent_to_customer', 'team_invitation', 'test'
    ));


-- ────────────────────────────────────────────────────────────────────────────
-- 2. Pedido confirmado de la tienda (trigger sobre la orden)
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.notify_on_storefront_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_name     TEXT;
    v_customer TEXT;
    v_contact  TEXT;
    v_method   TEXT;
    v_payment  TEXT;
    v_items    NUMERIC;
    v_address  TEXT;
BEGIN
    v_name     := COALESCE(NULLIF(btrim(NEW.name), ''), 'Pedido');
    v_customer := COALESCE(NULLIF(btrim(NEW.customer_name), ''), public._notification_order_customer(NEW));
    v_contact  := NULLIF(concat_ws(' · ', NULLIF(btrim(NEW.customer_email), ''), NULLIF(btrim(NEW.customer_phone), '')), '');

    IF NEW.payment_provider = 'stripe' THEN
        v_payment := CASE WHEN NEW.payment_status = 'paid'
                          THEN 'Tarjeta (pagado)'
                          ELSE 'Tarjeta, en espera de la confirmación del cobro' END;
    ELSE
        SELECT pm.name INTO v_method FROM public.payment_method pm WHERE pm.id = NEW.payment_method_id;
        v_payment := CASE WHEN v_method IS NOT NULL THEN v_method || ' (por cobrar)' ELSE 'Por cobrar' END;
    END IF;

    -- Solo productos: el cupón y el envío también son líneas, sin product_id.
    SELECT COALESCE(sum(l.quantity), 0) INTO v_items
    FROM public.order_line l
    WHERE l.order_id = NEW.id AND l.product_id IS NOT NULL;

    v_address := NULLIF(concat_ws(', ',
        NULLIF(btrim(NEW.shipping_city), ''), NULLIF(btrim(NEW.shipping_state), '')), '');

    PERFORM public._enqueue_notification(
        NEW.company_id,
        'storefront_order_created',
        'order',
        NEW.id,
        jsonb_build_object(
            'headline', 'Pedido nuevo de la tienda en línea: ' || v_name,
            'amount', COALESCE(NEW.amount_total, 0),
            'currency', COALESCE(NULLIF(btrim(NEW.currency), ''), public._notification_company_currency(NEW.company_id)),
            'details', public._jsonb_compact(jsonb_build_array(
                jsonb_build_object('label', 'Orden', 'value', v_name),
                CASE WHEN v_customer IS NOT NULL THEN jsonb_build_object('label', 'Cliente', 'value', v_customer) END,
                CASE WHEN v_contact IS NOT NULL THEN jsonb_build_object('label', 'Contacto', 'value', v_contact) END,
                CASE WHEN v_items > 0
                     THEN jsonb_build_object('label', 'Artículos', 'value', trim(trailing '.' FROM trim(trailing '0' FROM v_items::TEXT))) END,
                jsonb_build_object('label', 'Pago', 'value', v_payment),
                CASE WHEN NULLIF(btrim(COALESCE(NEW.shipping_method_name, '')), '') IS NOT NULL
                     THEN jsonb_build_object('label', 'Envío', 'value',
                              concat_ws(' — ', NEW.shipping_method_name, v_address)) END,
                CASE WHEN NULLIF(btrim(COALESCE(NEW.coupon_code, '')), '') IS NOT NULL
                     THEN jsonb_build_object('label', 'Cupón', 'value', NEW.coupon_code) END,
                CASE WHEN NULLIF(btrim(COALESCE(NEW.notes, '')), '') IS NOT NULL
                     THEN jsonb_build_object('label', 'Nota del cliente', 'value', left(NEW.notes, 500)) END,
                jsonb_build_object('label', 'Siguiente paso', 'value', 'Está en «Por surtir»: prepara la entrega.')
            )),
            'path', '/admin/orders/' || NEW.id
        ),
        -- Una vez por orden, aunque se reabra y se vuelva a confirmar.
        'storefront_order:' || NEW.id
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_on_storefront_order: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_storefront_order() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_storefront_order_email ON public."order";
CREATE TRIGGER notify_storefront_order_email
    AFTER UPDATE OF order_state ON public."order"
    FOR EACH ROW
    WHEN (
        NEW.origin = 'storefront'
        AND NEW.order_type = 'sale'
        AND NEW.order_state = 'posted'
        AND OLD.order_state IS DISTINCT FROM 'posted'
    )
    EXECUTE FUNCTION public.notify_on_storefront_order();
