-- Prueba del envío de cotizaciones por correo (TRY-127). La corre check-migrations.sh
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
        RAISE EXCEPTION 'Cotización por correo: %', p_label;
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
VALUES (:'owner', 'qowner@example.test', now()), (:'member', 'qmember@example.test', now()),
       (:'outsider', 'qoutsider@example.test', now());
SELECT r.company_id AS company
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id
WHERE p.user_id = :'owner' \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'qmember@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente","email":"cliente@example.test"}')).id AS customer \gset
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null

RESET ROLE;
INSERT INTO public."order" (company_id, partner_id, order_type) VALUES (:'company', :'customer', 'sale') RETURNING id AS quote \gset
INSERT INTO public.order_line (order_id, description, quantity, unit_price)
VALUES (:'quote', 'Servicio', 1, 100);

SELECT format('SELECT public.order_quote_send_email(%L, %L, %L)', :'quote', 'cliente@example.test', 'Hola') AS send \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'quote_not_active', 'se envió una cotización sin compartir');
SELECT public.order_quote_share(:'quote', CURRENT_DATE + 5) \g /dev/null
SELECT pg_temp.expect(public.order_quote_email_defaults(:'quote') = '{"enabled": false, "recipient": "cliente@example.test"}', 'datos sugeridos incorrectos');
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'notifications_disabled', 'se envió con los correos desactivados');

RESET ROLE;
INSERT INTO public.notification_settings (company_id, enabled, recipient_emails) VALUES (:'company', true, ARRAY['equipo@example.test']);

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(pg_temp.failure(:'send') = '42501', 'un usuario ajeno envió la cotización');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.order_quote_email_defaults(%L)', :'quote')) = '42501', 'un usuario ajeno ve el correo del cliente');

SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.order_quote_send_email(%L, %L)', :'quote', bad)) = 'invalid_recipient', 'aceptó el destinatario ' || bad)
FROM unnest(ARRAY['', 'sin-arroba', 'a@b', 'a@b.com, c@d.com', E'a@b.com\nBcc: c@d.com', 'Nombre <a@b.com>']) AS bad;
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.order_quote_send_email(%L, %L, %L)', :'quote', 'a@b.com', 'Mira HTTPS://x.test')) = 'message_has_links', 'aceptó un mensaje con enlace');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.order_quote_send_email(%L, %L, %L)', :'quote', 'a@b.com', repeat('a', 1001))) = 'message_too_long', 'aceptó un mensaje muy largo');

-- Un miembro la envía; el historial la registra solo cuando el correo sale.
SELECT public.order_quote_send_email(:'quote', ' Cliente@Example.test ', 'Hola') AS mail \gset
RESET ROLE;
SELECT pg_temp.expect((SELECT recipients = ARRAY['cliente@example.test'] AND status = 'pending' AND created_by = :'member'
    AND payload #>> '{quote,token}' = (SELECT quote_token FROM public."order" WHERE id = :'quote')
    FROM public.notification_outbox WHERE id = :'mail'), 'el correo quedó mal en la cola');
SELECT public.claim_notification_batch(1, :'mail') \g /dev/null
SELECT public.complete_notification(:'mail', 'failed', 'x') \g /dev/null
SELECT pg_temp.expect(NOT EXISTS (SELECT 1 FROM public.order_quote_event WHERE order_id = :'quote' AND event_type = 'emailed'), 'un envío fallido quedó como enviado');

-- Reintentar conserva al cliente como destinatario.
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(public.retry_notification(:'mail'), 'no se pudo reintentar');
RESET ROLE;
SELECT pg_temp.expect((SELECT recipients = ARRAY['cliente@example.test'] FROM public.notification_outbox WHERE id = :'mail'), 'reintentar cambió el destinatario');
SELECT public.claim_notification_batch(1, :'mail') \g /dev/null
SELECT public.complete_notification(:'mail', 'sent') \g /dev/null
SELECT pg_temp.expect((SELECT count(*) = 1 AND bool_and(note = 'cliente@example.test' AND created_by = :'member')
    FROM public.order_quote_event WHERE order_id = :'quote' AND event_type = 'emailed'), 'el envío no quedó en el historial');

-- Los avisos internos siguen tomando los destinatarios actuales de la empresa.
INSERT INTO public.notification_outbox (company_id, event_type, recipients, status)
VALUES (:'company', 'quote_accepted', ARRAY['viejo@example.test'], 'failed') RETURNING id AS internal \gset
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(public.retry_notification(:'internal'), 'no se pudo reintentar un aviso interno');
RESET ROLE;
SELECT pg_temp.expect((SELECT recipients = ARRAY['equipo@example.test'] FROM public.notification_outbox WHERE id = :'internal'), 'el aviso interno no actualizó destinatarios');

-- «Reenviar notificación» de la orden no reenvía el correo del cliente.
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.resend_record_notification(%L, %L)', 'order', :'quote')) = 'no_notification', 'el reenvío interno tomó el correo del cliente');

-- Límite por cotización, y enlace revocado.
SELECT pg_temp.login(:'member');
SELECT public.order_quote_send_email(:'quote', 'a@b.com') \g /dev/null
SELECT public.order_quote_send_email(:'quote', 'a@b.com') AS last_mail \gset
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'quote_email_rate_limited', 'no aplicó el límite por hora');
SELECT public.order_quote_revoke(:'quote') \g /dev/null
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'quote_not_active', 'se envió una cotización revocada');
RESET ROLE;
UPDATE public.notification_outbox SET status = 'failed' WHERE id = :'last_mail';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.retry_notification(%L)', :'last_mail')) = 'quote_not_active', 'se reintentó un enlace revocado');

RESET ROLE;
ROLLBACK;
\echo '✓ cotización por correo: permisos, validación, límites e historial'
