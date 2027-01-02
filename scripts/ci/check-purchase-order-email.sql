-- Prueba del envío de órdenes de compra al proveedor (TRY-145). La corre check-migrations.sh
-- sobre la base ya migrada, con el rol `authenticated` y RLS activo.
-- Todo ocurre en una transacción que se revierte: no deja datos.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

BEGIN;

CREATE FUNCTION pg_temp.login(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN, p_label TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Orden de compra por correo: %', p_label;
    END IF;
END;
$$;

-- HINT del error que lanza la sentencia, o su SQLSTATE si no trae; NULL si no falla.
CREATE FUNCTION pg_temp.failure(p_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
    v_hint TEXT;
BEGIN
    EXECUTE p_sql;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
    RETURN COALESCE(NULLIF(v_hint, ''), SQLSTATE);
END;
$$;

GRANT EXECUTE ON FUNCTION pg_temp.login(UUID), pg_temp.expect(BOOLEAN, TEXT), pg_temp.failure(TEXT) TO authenticated;

\set owner    '00000000-0000-4000-8000-0000000000e1'
\set member   '00000000-0000-4000-8000-0000000000e2'
\set outsider '00000000-0000-4000-8000-0000000000e3'

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (:'owner', 'powner@example.test', now()), (:'member', 'pmember@example.test', now()),
       (:'outsider', 'poutsider@example.test', now());
SELECT r.company_id AS company
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id
WHERE p.user_id = :'owner' \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'pmember@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Proveedor","email":"ventas@proveedor.test"}')).id AS supplier \gset
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null

RESET ROLE;
INSERT INTO public.product (company_id, name, sku) VALUES (:'company', 'Tornillo', 'INT-1') RETURNING id AS product \gset
INSERT INTO public.product_supplier (company_id, product_id, partner_id, supplier_sku) VALUES (:'company', :'product', :'supplier', 'PROV-9');
INSERT INTO public."order" (company_id, partner_id, order_type, notes, terms, delivery_date)
VALUES (:'company', :'supplier', 'purchase', 'NOTA INTERNA', 'Entrega en planta. Ver https://x.test/a', CURRENT_DATE + 3) RETURNING id AS po \gset
INSERT INTO public.order_line (order_id, product_id, description, quantity, unit_price, tax_rate, sequence)
VALUES (:'po', :'product', 'Tornillo 1/4', 10, 5, 16, 10), (:'po', NULL, 'Flete WWW.spam.test/x hoy', 1, 100, 0, 20);
INSERT INTO public."order" (company_id, partner_id, order_type, order_state) VALUES (:'company', :'supplier', 'sale', 'posted') RETURNING id AS so \gset

SELECT format('SELECT public.purchase_order_send_email(%L, %L, %L)', :'po', 'ventas@proveedor.test', 'Hola') AS send \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'order_not_sendable', 'se envió un borrador');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.purchase_order_send_email(%L, %L)', :'so', 'a@b.com')) = 'order_not_sendable', 'se envió una venta');

RESET ROLE;
UPDATE public."order" SET order_state = 'posted' WHERE id = :'po';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(public.purchase_order_email_defaults(:'po') = '{"enabled": false, "recipient": "ventas@proveedor.test"}', 'datos sugeridos incorrectos');
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'notifications_disabled', 'se envió con los correos desactivados');

RESET ROLE;
INSERT INTO public.notification_settings (company_id, enabled, recipient_emails) VALUES (:'company', true, ARRAY['equipo@example.test']);

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(pg_temp.failure(:'send') = '42501', 'un usuario ajeno envió la orden');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.purchase_order_email_defaults(%L)', :'po')) = '42501', 'un usuario ajeno ve el correo del proveedor');

SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.purchase_order_send_email(%L, %L)', :'po', bad)) = 'invalid_recipient', 'aceptó el destinatario ' || bad)
FROM unnest(ARRAY['', 'sin-arroba', 'a@b.com, c@d.com', E'a@b.com\nBcc: c@d.com', 'Nombre <a@b.com>']) AS bad;
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.purchase_order_send_email(%L, %L, %L)', :'po', 'a@b.com', 'Mira HTTPS://x.test')) = 'message_has_links', 'aceptó un mensaje con enlace');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.purchase_order_send_email(%L, %L, %L)', :'po', 'a@b.com', repeat('a', 1001))) = 'message_too_long', 'aceptó un mensaje muy largo');

-- Contenido: líneas de la base, SKU del proveedor, sin notas internas ni enlaces.
SELECT public.purchase_order_send_email(:'po', ' Ventas@Proveedor.test ', 'Hola') AS mail \gset
RESET ROLE;
SELECT pg_temp.expect((SELECT recipients = ARRAY['ventas@proveedor.test'] AND status = 'pending' AND created_by = :'member'
    AND jsonb_array_length(payload #> '{purchase,lines}') = 2
    AND payload #>> '{purchase,lines,0,sku}' = 'PROV-9'
    AND (payload #>> '{purchase,lines,0,subtotal}')::NUMERIC = 50
    AND payload #>> '{purchase,lines,1,description}' = 'Flete [enlace omitido] hoy'
    AND payload #>> '{purchase,terms}' = 'Entrega en planta. Ver [enlace omitido]'
    AND (payload ->> 'amount')::NUMERIC = 158
    AND payload::TEXT NOT LIKE '%NOTA INTERNA%'
    FROM public.notification_outbox WHERE id = :'mail'), 'el correo quedó mal en la cola');

-- El registro aparece solo cuando el correo sale, y reintentar conserva al proveedor.
SELECT public.claim_notification_batch(1, :'mail') \g /dev/null
SELECT public.complete_notification(:'mail', 'failed', 'x') \g /dev/null
SELECT pg_temp.expect(NOT EXISTS (SELECT 1 FROM public.order_supplier_email WHERE order_id = :'po'), 'un envío fallido quedó como enviado');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(public.retry_notification(:'mail'), 'no se pudo reintentar');
RESET ROLE;
SELECT pg_temp.expect((SELECT recipients = ARRAY['ventas@proveedor.test'] FROM public.notification_outbox WHERE id = :'mail'), 'reintentar cambió el destinatario');
SELECT public.claim_notification_batch(1, :'mail') \g /dev/null
SELECT public.complete_notification(:'mail', 'sent') \g /dev/null

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect((SELECT count(*) = 1 AND bool_and(recipient = 'ventas@proveedor.test' AND created_by = :'member')
    FROM public.order_supplier_email WHERE order_id = :'po'), 'el envío no quedó registrado');
SELECT pg_temp.expect(pg_temp.failure(format('INSERT INTO public.order_supplier_email (company_id, order_id, recipient) VALUES (%L, %L, %L)', :'company', :'po', 'x@y.com')) = '42501', 'un miembro escribió el registro');
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(NOT EXISTS (SELECT 1 FROM public.order_supplier_email), 'un usuario ajeno ve los envíos');

-- «Reenviar notificación» de la orden no toma este correo; tope por orden; orden cancelada.
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.resend_record_notification(%L, %L)', 'order', :'po')) = 'no_notification', 'el reenvío interno tomó el correo del proveedor');
SELECT public.purchase_order_send_email(:'po', 'a@b.com') \g /dev/null
SELECT public.purchase_order_send_email(:'po', 'a@b.com') AS last_mail \gset
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'order_email_rate_limited', 'no aplicó el límite por hora');
RESET ROLE;
UPDATE public.notification_outbox SET status = 'failed' WHERE id = :'last_mail';
UPDATE public."order" SET order_state = 'cancel' WHERE id = :'po';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.retry_notification(%L)', :'last_mail')) = 'order_not_sendable', 'se reintentó una orden cancelada');

RESET ROLE;
ROLLBACK;
\echo '✓ orden de compra por correo: permisos, contenido, límites y registro del envío'
