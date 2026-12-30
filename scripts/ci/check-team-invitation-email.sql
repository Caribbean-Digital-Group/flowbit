-- Prueba de las invitaciones al equipo por correo (TRY-141). La corre check-migrations.sh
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
        RAISE EXCEPTION 'Invitación por correo: %', p_label;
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

\set owner    '00000000-0000-4000-8000-0000000000f1'
\set member   '00000000-0000-4000-8000-0000000000f2'
\set outsider '00000000-0000-4000-8000-0000000000f3'

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (:'owner', 'iowner@example.test', now()), (:'member', 'imember@example.test', now()),
       (:'outsider', 'ioutsider@example.test', now());
SELECT r.company_id AS company
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id
WHERE p.user_id = :'owner' \gset
-- La ficha se puede editar: el correo debe ir al verificado de la cuenta, no a este.
UPDATE public.partner SET email = 'otro@example.test' WHERE user_id = :'member';

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'imember@example.test', 'admin') AS with_account \gset
SELECT public.invite_partner_by_email(:'company', 'Nueva@Example.test', 'member') AS without_account \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente","email":"cliente@example.test"}')).id AS customer \gset

-- Sale sin tener configurados los avisos, al correo verificado y sin datos del navegador.
SELECT public.queue_team_invitation_email(:'with_account') AS mail \gset
SELECT public.queue_team_invitation_email(:'without_account') AS mail_new \gset
RESET ROLE;
SELECT pg_temp.expect((SELECT recipients = ARRAY['imember@example.test'] AND status = 'pending' AND created_by = :'owner'
    AND company_id = :'company' AND payload -> 'invitation' ->> 'role' = 'admin'
    AND (payload -> 'invitation' ->> 'has_account')::boolean
    FROM public.notification_outbox WHERE id = :'mail'), 'quedó mal en la cola para alguien con cuenta');
SELECT pg_temp.expect((SELECT recipients = ARRAY['nueva@example.test'] AND NOT (payload -> 'invitation' ->> 'has_account')::boolean
    FROM public.notification_outbox WHERE id = :'mail_new'), 'quedó mal en la cola para alguien sin cuenta');
SELECT pg_temp.expect(public.claim_notification_batch(1, :'mail') #>> '{0,event_type}' = 'team_invitation', 'el despacho no la tomó sin configuración');
SELECT public.complete_notification(:'mail', 'failed', 'x') \g /dev/null

-- Permisos: ni un usuario ajeno, ni un miembro, ni la persona invitada.
SELECT id AS contact FROM public.rel_partner_company WHERE partner_id = :'customer' \gset
SELECT format('SELECT public.queue_team_invitation_email(%L)', :'with_account') AS send \gset
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(pg_temp.failure(:'send') = '42501', 'un usuario ajeno envió la invitación');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.queue_team_invitation_email(%L)', gen_random_uuid())) = '42501', 'distingue una invitación inexistente');
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.failure(:'send') = '42501', 'la persona invitada pudo enviarla');
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.queue_team_invitation_email(%L)', :'contact')) = 'invitation_not_pending', 'se invitó a un contacto que no es del equipo');

-- Reintentar conserva a la persona invitada.
SELECT pg_temp.expect(public.retry_notification(:'mail'), 'no se pudo reintentar');
RESET ROLE;
SELECT pg_temp.expect((SELECT recipients = ARRAY['imember@example.test'] FROM public.notification_outbox WHERE id = :'mail'), 'reintentar cambió el destinatario');
UPDATE public.notification_outbox SET status = 'failed' WHERE id = :'mail';

-- Tope por invitación (3 por hora).
SET LOCAL ROLE authenticated;
SELECT public.queue_team_invitation_email(:'with_account') \g /dev/null
SELECT public.queue_team_invitation_email(:'with_account') \g /dev/null
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'invitation_rate_limited', 'no aplicó el límite por invitación');

-- Tope por destinatario, aunque lo inviten otras empresas.
RESET ROLE;
INSERT INTO public.notification_outbox (company_id, event_type, recipients)
SELECT r.company_id, 'team_invitation', ARRAY['nueva@example.test']
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id, generate_series(1, 4)
WHERE p.user_id = :'outsider';
SELECT format('SELECT public.queue_team_invitation_email(%L)', :'without_account') AS send_new \gset
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(pg_temp.failure(:'send_new') = 'recipient_rate_limited', 'no aplicó el límite por destinatario');

-- Tope por empresa.
RESET ROLE;
INSERT INTO public.notification_outbox (company_id, event_type, recipients)
SELECT :'company', 'team_invitation', ARRAY['x' || n || '@example.test'] FROM generate_series(1, 20) n;
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(pg_temp.failure(:'send_new') = 'sender_rate_limited', 'no aplicó el límite por empresa');

-- Aceptada: ya no se envía ni se reintenta, y un miembro no puede invitar.
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'with_account', true) \g /dev/null
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(pg_temp.failure(:'send') = 'invitation_not_pending', 'se envió una invitación aceptada');
SELECT pg_temp.expect(pg_temp.failure(format('SELECT public.retry_notification(%L)', :'mail')) = 'invitation_not_pending', 'se reintentó una invitación aceptada');
SELECT public.update_member_role(:'with_account', 'member') \g /dev/null
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.failure(:'send_new') = '42501', 'un miembro envió una invitación');

RESET ROLE;
ROLLBACK;
\echo '✓ invitación por correo: permisos, destinatario, límites y reintento'
