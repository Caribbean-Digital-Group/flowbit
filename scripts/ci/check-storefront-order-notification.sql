-- Prueba del aviso «Pedido de la tienda en línea» (TRY-167). La corre check-migrations.sh
-- sobre la base ya migrada. Todo ocurre en una transacción que se revierte: no deja datos.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

BEGIN;

CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN, p_label TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Aviso de pedido de la tienda: %', p_label;
    END IF;
END;
$$;

\set owner '00000000-0000-4000-8000-0000000000f1'

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (:'owner', 'sowner@example.test', now());
SELECT r.company_id AS company, p.id AS customer
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id
WHERE p.user_id = :'owner' \gset

INSERT INTO public.product (company_id, name, sale_price) VALUES (:'company', 'Taza', 100) RETURNING id AS product \gset

-- Los eventos por defecto de una configuración nueva incluyen el pedido de la tienda.
INSERT INTO public.notification_settings (company_id, enabled, recipient_emails)
VALUES (:'company', true, ARRAY['equipo@example.test']);
SELECT pg_temp.expect((SELECT 'storefront_order_created' = ANY (enabled_events) FROM public.notification_settings WHERE company_id = :'company'),
    'el evento no está en los eventos por defecto');

-- El cliente es cualquier contacto; aquí, el del owner.
-- Pedido de la tienda: nace en borrador, recibe sus líneas y se confirma (como place_storefront_order).
INSERT INTO public."order" (company_id, partner_id, order_type, order_state, origin, customer_name, customer_email, shipping_method_name, shipping_city, notes)
VALUES (:'company', :'customer', 'sale', 'draft', 'storefront', 'Ana Pérez', 'ana@example.test', 'Paquetería', 'Mérida', 'Tocar el timbre')
RETURNING id AS web \gset
INSERT INTO public.order_line (order_id, product_id, description, quantity, unit_price) VALUES (:'web', :'product', 'Taza', 2, 100);
INSERT INTO public.order_line (order_id, description, quantity, unit_price) VALUES (:'web', 'Envío — Paquetería', 1, 50);

SELECT pg_temp.expect(NOT EXISTS (SELECT 1 FROM public.notification_outbox WHERE entity_id = :'web'), 'avisó antes de confirmar el pedido');

UPDATE public."order" SET order_state = 'posted' WHERE id = :'web';

SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.notification_outbox WHERE entity_id = :'web' AND event_type = 'storefront_order_created'),
    'no se encoló el aviso al confirmar el pedido');
SELECT pg_temp.expect((SELECT status = 'pending' AND entity_type = 'order' AND recipients = ARRAY['equipo@example.test']
        AND (payload ->> 'amount')::NUMERIC = 250
        AND payload ->> 'path' = '/admin/orders/' || :'web'
        AND payload ->> 'headline' LIKE 'Pedido nuevo de la tienda en línea: %'
        AND payload -> 'details' @> '[{"label": "Cliente", "value": "Ana Pérez"}]'
        AND payload -> 'details' @> '[{"label": "Artículos", "value": "2"}]'
        AND payload -> 'details' @> '[{"label": "Pago", "value": "Por cobrar"}]'
        AND payload -> 'details' @> '[{"label": "Envío", "value": "Paquetería — Mérida"}]'
        AND payload -> 'details' @> '[{"label": "Nota del cliente", "value": "Tocar el timbre"}]'
    FROM public.notification_outbox WHERE entity_id = :'web'), 'el aviso quedó con datos incorrectos');

-- Reabrir y volver a confirmar no avisa dos veces.
UPDATE public."order" SET order_state = 'draft' WHERE id = :'web';
UPDATE public."order" SET order_state = 'posted' WHERE id = :'web';
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.notification_outbox WHERE entity_id = :'web' AND event_type = 'storefront_order_created'),
    'avisó dos veces del mismo pedido');

-- Una venta del panel no avisa.
INSERT INTO public."order" (company_id, partner_id, order_type, order_state, customer_name) VALUES (:'company', :'customer', 'sale', 'draft', 'Mostrador')
RETURNING id AS panel \gset
INSERT INTO public.order_line (order_id, product_id, description, quantity, unit_price) VALUES (:'panel', :'product', 'Taza', 1, 100);
UPDATE public."order" SET order_state = 'posted' WHERE id = :'panel';
SELECT pg_temp.expect(NOT EXISTS (SELECT 1 FROM public.notification_outbox WHERE entity_id = :'panel' AND event_type = 'storefront_order_created'),
    'avisó por una venta del panel');

-- Con el evento desactivado no avisa.
UPDATE public.notification_settings SET enabled_events = ARRAY['payment_received'] WHERE company_id = :'company';
INSERT INTO public."order" (company_id, partner_id, order_type, order_state, origin, customer_name) VALUES (:'company', :'customer', 'sale', 'draft', 'storefront', 'Luis')
RETURNING id AS quiet \gset
INSERT INTO public.order_line (order_id, product_id, description, quantity, unit_price) VALUES (:'quiet', :'product', 'Taza', 1, 100);
UPDATE public."order" SET order_state = 'posted' WHERE id = :'quiet';
SELECT pg_temp.expect(NOT EXISTS (SELECT 1 FROM public.notification_outbox WHERE entity_id = :'quiet'), 'avisó con el evento desactivado');
SELECT pg_temp.expect((SELECT order_state = 'posted' FROM public."order" WHERE id = :'quiet'), 'el pedido no quedó confirmado');

ROLLBACK;
\echo '✓ aviso de pedido de la tienda: se encola una vez, con sus datos, y respeta la configuración'
