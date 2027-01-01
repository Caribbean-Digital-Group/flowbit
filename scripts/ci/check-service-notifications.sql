-- Servicios (TRY-172): aviso de cargo generado (una vez por cargo), aviso de contrato por vencer
-- (una vez por servicio y fecha de fin) y resumen con el ingreso recurrente mensual.
-- La corre check-migrations.sh sobre la base ya migrada. Todo se revierte: no deja datos.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;

CREATE FUNCTION pg_temp.login(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN, p_label TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Avisos de servicios: %', p_label; END IF;
END;
$$;
CREATE FUNCTION pg_temp.fails(p_sql TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN false;
EXCEPTION WHEN OTHERS THEN
    RETURN true;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(UUID), pg_temp.expect(BOOLEAN, TEXT), pg_temp.fails(TEXT) TO authenticated;

-- ── 1. Normalización a un mes ───────────────────────────────────────────────
SELECT pg_temp.expect(public.service_contract_monthly_amount(1000, 'monthly', 1) = 1000, 'mensual no quedó igual');
SELECT pg_temp.expect(public.service_contract_monthly_amount(3000, 'monthly', 3) = 1000, 'trimestral no se dividió entre 3');
SELECT pg_temp.expect(public.service_contract_monthly_amount(12000, 'yearly', 1) = 1000, 'anual no se dividió entre 12');
SELECT pg_temp.expect(round(public.service_contract_monthly_amount(1200, 'weekly', 1), 2) = 5200, 'semanal no usó 52 semanas al año');
SELECT pg_temp.expect(round(public.service_contract_monthly_amount(1200, 'weekly', 2), 2) = 2600, 'quincenal mal normalizado');

-- ── 2. Personas, avisos y catálogo ──────────────────────────────────────────
\set owner    '00000000-0000-4000-8000-0000000000e1'
\set member   '00000000-0000-4000-8000-0000000000e2'
\set outsider '00000000-0000-4000-8000-0000000000f1'

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (:'owner', 'owner-notices@example.test', now()), (:'member', 'member-notices@example.test', now()),
    (:'outsider', 'outsider-notices@example.test', now());
SELECT r.company_id AS company, r.partner_id AS owner_partner
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'owner' \gset
SELECT id AS member_partner FROM public.partner WHERE user_id = :'member' \gset
SELECT public.service_contract_today(:'company')::TEXT AS today \gset

-- Una configuración nueva trae los dos eventos de servicios.
INSERT INTO public.notification_settings (company_id, enabled, recipient_emails)
VALUES (:'company', true, ARRAY['equipo@example.test']);
SELECT pg_temp.expect((SELECT enabled_events @> ARRAY['service_charge_generated', 'service_contract_expiring']
                       FROM public.notification_settings WHERE company_id = :'company'), 'los eventos de servicios no están en los eventos por defecto');

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member-notices@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente Uno"}')).id AS customer \gset
INSERT INTO public.product (company_id, name, is_stockable, is_rate, sale_price, tax_rate)
VALUES (:'company', 'Tarifa', false, true, 1000, 16) RETURNING id AS rate \gset
INSERT INTO public.product (company_id, name, is_stockable, sale_price, tax_rate)
VALUES (:'company', 'Soporte extra', false, 200, 16) RETURNING id AS extra \gset

-- Servicio A (del miembro): semanal, empezó hace dos semanas y termina en 10 días → por vencer.
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period)
VALUES (:'company', 'Soporte semanal', :'customer', :'today'::DATE - 14, :'today'::DATE + 10, 'weekly')
RETURNING id AS weekly \gset
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, tax_rate, is_base_rate)
VALUES (:'weekly', :'rate', 1000, 16, true);
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, tax_rate, quantity)
VALUES (:'weekly', :'extra', 200, 16, 2);

-- Servicio B (del owner): anual, empieza hoy y termina en 300 días → no está por vencer.
SELECT pg_temp.login(:'owner');
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period)
VALUES (:'company', 'Hosting anual', :'customer', :'today'::DATE, :'today'::DATE + 300, 'yearly')
RETURNING id AS yearly \gset
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, tax_rate, is_base_rate)
VALUES (:'yearly', :'rate', 12000, 16, true);
-- Servicio C: se queda en borrador, no cuenta para nada.
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date)
VALUES (:'company', 'Borrador', :'customer', :'today'::DATE, :'today'::DATE + 5) RETURNING id AS draft \gset
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, is_base_rate)
VALUES (:'draft', :'rate', 5000, true);

SELECT public.activate_service_contract(:'weekly') \g /dev/null
SELECT public.activate_service_contract(:'yearly') \g /dev/null

-- ── 3. Cargo generado: un aviso por cargo, hacia la orden ───────────────────
SELECT (public.generate_service_contract_charge(:'weekly')->>'generated')::INTEGER AS generated \gset
SELECT pg_temp.expect(:'generated'::INTEGER = 3, 'no se generaron los tres periodos del servicio semanal');
SELECT public.generate_service_contract_charge(:'yearly') \g /dev/null

SELECT pg_temp.expect((SELECT count(*) = 4 AND count(DISTINCT dedupe_key) = 4 AND bool_and(entity_type = 'order' AND status = 'pending')
                       FROM public.notification_outbox WHERE company_id = :'company' AND event_type = 'service_charge_generated'),
    'no hay un aviso por cada cargo generado');
SELECT pg_temp.expect((SELECT bool_and(
                                  n.payload->>'path' = '/admin/orders/' || n.entity_id
                                  AND (n.payload->>'amount')::NUMERIC = o.amount_total
                                  AND o.order_state = 'draft' AND o.service_contract_id IS NOT NULL
                                  AND n.payload->>'headline' LIKE 'Cargo por revisar del servicio CT-%Cliente Uno')
                       FROM public.notification_outbox n JOIN public."order" o ON o.id = n.entity_id
                       WHERE n.company_id = :'company' AND n.event_type = 'service_charge_generated'),
    'el aviso del cargo no lleva a su orden con su total');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.notification_outbox n
                       WHERE n.company_id = :'company' AND n.event_type = 'service_charge_generated'
                         AND (n.payload->>'amount')::NUMERIC = 13920),
    'el aviso del servicio anual no trae el total con impuestos');
-- Repetir no genera ni avisa de nuevo.
SELECT public.generate_service_contract_charge(:'weekly') \g /dev/null
SELECT pg_temp.expect((SELECT count(*) = 4 FROM public.notification_outbox WHERE company_id = :'company' AND event_type = 'service_charge_generated'),
    'repetir la generación duplicó avisos');
SELECT pg_temp.expect(pg_temp.fails('SELECT public.notify_on_service_charge_generated()'), 'el trigger del aviso se puede llamar desde el cliente');

-- ── 4. Resumen: ingreso recurrente, por vencer y cargos por revisar ─────────
-- Semanal: (1000 + 2 × 200) × 52 / 12 = 6066.67. Anual: 12000 / 12 = 1000. El borrador no cuenta.
SELECT public.service_contract_summary(:'company', :'today'::DATE)::TEXT AS summary \gset
SELECT pg_temp.expect((:'summary'::JSONB->>'active_count')::INTEGER = 2, 'el resumen no cuenta dos servicios activos');
SELECT pg_temp.expect(jsonb_array_length(:'summary'::JSONB->'recurring') = 1
                      AND (:'summary'::JSONB->'recurring'->0->>'amount')::NUMERIC = 7066.67
                      AND :'summary'::JSONB->'recurring'->0->>'currency' = 'MXN'
                      AND (:'summary'::JSONB->'recurring'->0->>'contracts')::INTEGER = 2,
    'el ingreso recurrente mensual no es 7,066.67');
SELECT pg_temp.expect((:'summary'::JSONB->>'expiring_count')::INTEGER = 1
                      AND :'summary'::JSONB->'expiring'->0->>'id' = :'weekly'
                      AND :'summary'::JSONB->'expiring'->0->>'partner_name' = 'Cliente Uno',
    'el servicio que termina en 10 días no aparece por vencer');
SELECT pg_temp.expect((:'summary'::JSONB->>'pending_count')::INTEGER = 4
                      AND jsonb_array_length(:'summary'::JSONB->'pending') = 4
                      AND :'summary'::JSONB->'pending'->0->>'contract_id' = :'weekly',
    'los cuatro cargos en borrador no aparecen por revisar');

-- La campana de un miembro: solo sus servicios; el ingreso recurrente es el de la empresa.
SELECT pg_temp.login(:'member');
SELECT public.service_contract_summary(:'company', :'today'::DATE, :'member_partner')::TEXT AS mine \gset
SELECT pg_temp.expect((:'mine'::JSONB->>'pending_count')::INTEGER = 3 AND (:'mine'::JSONB->>'expiring_count')::INTEGER = 1,
    'el resumen del vendedor no se limitó a sus servicios');
SELECT pg_temp.login(:'owner');
SELECT public.service_contract_summary(:'company', :'today'::DATE, :'owner_partner')::TEXT AS mine \gset
SELECT pg_temp.expect((:'mine'::JSONB->>'pending_count')::INTEGER = 1 AND (:'mine'::JSONB->>'expiring_count')::INTEGER = 0
                      AND (:'mine'::JSONB->'recurring'->0->>'amount')::NUMERIC = 7066.67,
    'el resumen del owner como vendedor no es el esperado');

-- Otra empresa no ve nada.
SELECT pg_temp.login(:'outsider');
SELECT public.service_contract_summary(:'company', :'today'::DATE)::TEXT AS foreign_summary \gset
SELECT pg_temp.expect((:'foreign_summary'::JSONB->>'active_count')::INTEGER = 0
                      AND (:'foreign_summary'::JSONB->>'pending_count')::INTEGER = 0
                      AND (:'foreign_summary'::JSONB->>'expiring_count')::INTEGER = 0
                      AND jsonb_array_length(:'foreign_summary'::JSONB->'recurring') = 0,
    'otra empresa ve el resumen de servicios');

-- Cancelar la orden de un cargo lo saca de «por revisar».
SELECT pg_temp.login(:'owner');
SELECT order_id AS first_order FROM public.service_contract_charge
WHERE service_contract_id = :'weekly' ORDER BY period_start LIMIT 1 \gset
SELECT public.cancel_order(:'first_order') \g /dev/null
SELECT pg_temp.expect(((public.service_contract_summary(:'company', :'today'::DATE))->>'pending_count')::INTEGER = 3,
    'un cargo con la orden cancelada sigue por revisar');
-- Pausar saca al servicio del ingreso recurrente, pero sigue por vencer.
SELECT public.pause_service_contract(:'weekly') \g /dev/null
SELECT public.service_contract_summary(:'company', :'today'::DATE)::TEXT AS summary \gset
SELECT pg_temp.expect((:'summary'::JSONB->'recurring'->0->>'amount')::NUMERIC = 1000
                      AND (:'summary'::JSONB->>'active_count')::INTEGER = 1
                      AND (:'summary'::JSONB->>'expiring_count')::INTEGER = 1,
    'un servicio pausado cuenta en el ingreso recurrente o dejó de estar por vencer');

-- ── 5. Contrato por vencer: una vez por servicio y fecha de fin ─────────────
SELECT pg_temp.expect(pg_temp.fails('SELECT public.enqueue_expiring_service_contract_notifications()'), 'el aviso de vencimiento se puede llamar desde el cliente');

RESET ROLE;
SELECT public.enqueue_expiring_service_contract_notifications() AS queued \gset
SELECT pg_temp.expect(:'queued'::INTEGER = 1, 'no se encoló el aviso del único servicio por vencer');
SELECT pg_temp.expect((SELECT entity_type = 'service_contract' AND entity_id = :'weekly'
                              AND payload->>'path' = '/admin/services/' || :'weekly'
                              AND payload->>'headline' LIKE 'El servicio CT-% de Cliente Uno vence en 10 días'
                              AND (payload->>'amount')::NUMERIC = 1400
                       FROM public.notification_outbox WHERE company_id = :'company' AND event_type = 'service_contract_expiring'),
    'el aviso de vencimiento no trae servicio, plazo e importe');
SELECT public.enqueue_expiring_service_contract_notifications() AS queued \gset
SELECT pg_temp.expect(:'queued'::INTEGER = 0, 'el aviso de vencimiento se repitió');

-- Renovar cambia la fecha de fin: si vuelve a entrar en la ventana, avisa otra vez.
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.resume_service_contract(:'weekly') \g /dev/null
SELECT public.renew_service_contract(:'weekly', :'today'::DATE + 20) \g /dev/null
RESET ROLE;
SELECT public.enqueue_expiring_service_contract_notifications() AS queued \gset
SELECT pg_temp.expect(:'queued'::INTEGER = 1, 'un servicio renovado que vuelve a estar por vencer no avisó');

-- Con el evento apagado no se encola nada, y el cargo se genera igual.
UPDATE public.notification_settings SET enabled_events = ARRAY['payment_received'] WHERE company_id = :'company';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.renew_service_contract(:'weekly', :'today'::DATE + 25) \g /dev/null
SELECT id AS cancelled_charge FROM public.service_contract_charge WHERE order_id = :'first_order' \gset
SELECT public.regenerate_service_contract_charge(:'cancelled_charge') \g /dev/null
SELECT pg_temp.expect((SELECT status = 'generated' FROM public.service_contract_charge WHERE id = :'cancelled_charge'), 'con el aviso apagado no se regeneró el cargo');
RESET ROLE;
SELECT public.enqueue_expiring_service_contract_notifications() AS queued \gset
SELECT pg_temp.expect(:'queued'::INTEGER = 0, 'se encoló un vencimiento con el evento apagado');
SELECT pg_temp.expect((SELECT count(*) = 4 FROM public.notification_outbox WHERE company_id = :'company' AND event_type = 'service_charge_generated'),
    'se encoló un cargo con el evento apagado');
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public.notification_outbox WHERE company_id = :'company' AND event_type = 'service_contract_expiring'),
    'el historial de avisos de vencimiento no tiene dos');

ROLLBACK;
\echo '✓ servicios: aviso por cargo generado, aviso de vencimiento sin repetir y resumen con ingreso recurrente'
