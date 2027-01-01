-- Servicios (TRY-170): generación de cargos recurrentes. Una orden en borrador por periodo, sin duplicar,
-- con el vendedor y la tarifa vigente; «Generar ahora» y regenerar solo owner/admin; el proceso
-- programado recupera atrasos, aísla fallos y termina los servicios vencidos.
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
    IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Cargos de servicios: %', p_label; END IF;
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

-- ── 1. Personas, catálogo y «hoy» de la empresa ─────────────────────────────
\set owner    '00000000-0000-4000-8000-0000000000c1'
\set member   '00000000-0000-4000-8000-0000000000c2'
\set outsider '00000000-0000-4000-8000-0000000000d1'

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (:'owner', 'owner-charges@example.test', now()), (:'member', 'member-charges@example.test', now()),
    (:'outsider', 'outsider-charges@example.test', now());
SELECT r.company_id AS company, r.partner_id AS owner_partner
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'owner' \gset
SELECT id AS member_partner FROM public.partner WHERE user_id = :'member' \gset
SELECT public.service_contract_today(:'company')::TEXT AS today \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member-charges@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente"}')).id AS customer \gset
INSERT INTO public.product (company_id, name, is_stockable, is_rate, sale_price, tax_rate)
VALUES (:'company', 'Tarifa semanal', false, true, 1000, 16) RETURNING id AS rate \gset
INSERT INTO public.product (company_id, name, is_stockable, sale_price, tax_rate)
VALUES (:'company', 'Soporte extra', false, 200, 16) RETURNING id AS extra \gset

-- ── 2. Un miembro crea el servicio; empezó hace dos semanas y se cobra cada semana ──
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period, payment_term_days)
VALUES (:'company', 'Soporte semanal', :'customer', :'today'::DATE - 14, :'today'::DATE + 60, 'weekly', 10)
RETURNING id AS contract, contract_number AS number \gset
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, tax_rate, is_base_rate)
VALUES (:'contract', :'rate', 1000, 16, true);
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, tax_rate, quantity)
VALUES (:'contract', :'extra', 200, 16, 2);

SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.generate_service_contract_charge(%L)', :'contract')), 'un servicio en borrador generó cargos');
SELECT public.activate_service_contract(:'contract') \g /dev/null
-- La tarifa sube a partir del segundo periodo.
SELECT public.change_service_contract_rate(:'contract', 1200, :'today'::DATE - 7) \g /dev/null

-- ── 3. Solo owner/admin generan; nadie llama a las funciones internas ───────
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.generate_service_contract_charge(%L)', :'contract')), 'un miembro generó cargos');
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.generate_service_contract_charge(%L)', :'contract')), 'otra empresa generó cargos');
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(pg_temp.fails('SELECT public.generate_service_charges()'), 'el proceso programado se puede llamar desde el cliente');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public._service_contract_generate_due(%L)', :'contract')), 'la generación interna se puede llamar desde el cliente');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public._service_contract_create_order(%L, %L::DATE, %L::DATE)', :'contract', :'today', :'today')), 'la creación interna de órdenes se puede llamar desde el cliente');

-- ── 4. «Generar ahora»: los tres periodos que ya iniciaron, uno por orden ───
SELECT (public.generate_service_contract_charge(:'contract')->>'generated')::INTEGER AS generated \gset
SELECT pg_temp.expect(:'generated'::INTEGER = 3, 'no se generaron los tres periodos atrasados');
SELECT pg_temp.expect((SELECT count(*) = 3 AND count(order_id) = 3 AND bool_and(status = 'generated')
                       FROM public.service_contract_charge WHERE service_contract_id = :'contract'), 'no quedaron tres cargos con su orden');
SELECT pg_temp.expect((SELECT array_agg(period_start ORDER BY period_start) = ARRAY[:'today'::DATE - 14, :'today'::DATE - 7, :'today'::DATE]
                          AND array_agg(period_end ORDER BY period_start) = ARRAY[:'today'::DATE - 8, :'today'::DATE - 1, :'today'::DATE + 6]
                       FROM public.service_contract_charge WHERE service_contract_id = :'contract'), 'los periodos no son los esperados');
SELECT pg_temp.expect((SELECT next_charge_date = :'today'::DATE + 7 FROM public.service_contract WHERE id = :'contract'), 'el próximo corte no avanzó al siguiente periodo');

SELECT pg_temp.expect((SELECT count(*) = 3
                          AND bool_and(o.order_type = 'sale' AND o.order_state = 'draft' AND o.partner_id = :'customer'
                                       AND o.salesperson_partner_id = :'member_partner' AND o.reference = :'number'
                                       AND o.origin = 'dashboard' AND o.currency = 'MXN' AND o.name LIKE 'SO-%'
                                       AND o.order_date::DATE = ch.period_start
                                       AND o.payment_due_date = ch.period_start + 10
                                       AND o.notes LIKE 'Servicio ' || :'number' || ' · Soporte semanal · periodo del %')
                       FROM public.service_contract_charge ch JOIN public."order" o ON o.id = ch.order_id
                       WHERE ch.service_contract_id = :'contract'), 'las órdenes no salieron en borrador con cliente, vendedor, fechas y referencia');
SELECT pg_temp.expect((SELECT bool_and((SELECT count(*) FROM public.order_line ol WHERE ol.order_id = ch.order_id) = 2)
                       FROM public.service_contract_charge ch WHERE ch.service_contract_id = :'contract'), 'cada orden no tiene sus dos conceptos');
-- Tarifa vigente el día que inicia cada periodo: 1,000 el primero y 1,200 los siguientes, más 2 × 200 de extra.
SELECT pg_temp.expect((SELECT array_agg(ch.amount_untaxed ORDER BY ch.period_start) = ARRAY[1400, 1600, 1600]::NUMERIC[]
                          AND array_agg(o.amount_untaxed ORDER BY ch.period_start) = ARRAY[1400, 1600, 1600]::NUMERIC[]
                          AND array_agg(o.amount_total ORDER BY ch.period_start) = ARRAY[1624, 1856, 1856]::NUMERIC[]
                       FROM public.service_contract_charge ch JOIN public."order" o ON o.id = ch.order_id
                       WHERE ch.service_contract_id = :'contract'), 'los importes no siguen la tarifa vigente de cada periodo');
SELECT pg_temp.expect((SELECT count(*) = 3 FROM public.service_contract_event WHERE service_contract_id = :'contract' AND event_type = 'charge_generated'), 'los cargos no quedaron en el historial');

-- Idempotente: volver a generar no duplica.
SELECT (public.generate_service_contract_charge(:'contract')->>'generated')::INTEGER AS generated \gset
SELECT pg_temp.expect(:'generated'::INTEGER = 0, 'la segunda corrida generó cargos');
SELECT pg_temp.expect((SELECT count(*) = 3 FROM public."order" WHERE service_contract_id = :'contract'), 'la segunda corrida duplicó órdenes');

-- ── 5. La orden de un cargo no se desliga; cancelarla o borrarla cancela el cargo ──
SELECT ch.id AS first_charge, ch.order_id AS first_order FROM public.service_contract_charge ch
WHERE ch.service_contract_id = :'contract' AND ch.period_start = :'today'::DATE - 14 \gset
SELECT ch.id AS second_charge, ch.order_id AS second_order FROM public.service_contract_charge ch
WHERE ch.service_contract_id = :'contract' AND ch.period_start = :'today'::DATE - 7 \gset
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET service_contract_id = NULL WHERE id = %L', :'first_order')), 'se desligó la orden de un cargo recurrente');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.regenerate_service_contract_charge(%L)', :'first_charge')), 'se regeneró un cargo que tiene su orden');

SELECT public.cancel_order(:'first_order') \g /dev/null
SELECT pg_temp.expect((SELECT status = 'cancelled' FROM public.service_contract_charge WHERE id = :'first_charge'), 'cancelar la orden no canceló el cargo');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.service_contract_event WHERE service_contract_id = :'contract' AND event_type = 'charge_cancelled'), 'el cargo cancelado no quedó en el historial');
SELECT (public.generate_service_contract_charge(:'contract')->>'generated')::INTEGER AS generated \gset
SELECT pg_temp.expect(:'generated'::INTEGER = 0, 'un cargo cancelado se volvió a generar solo');

SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.regenerate_service_contract_charge(%L)', :'first_charge')), 'un miembro regeneró un cargo');
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.regenerate_service_contract_charge(%L)', :'first_charge')), 'otra empresa regeneró un cargo');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.service_contract_charge WHERE service_contract_id = :'contract'), 'otra empresa ve los cargos');

SELECT pg_temp.login(:'owner');
SELECT (public.regenerate_service_contract_charge(:'first_charge')->>'order_id')::UUID AS new_order \gset
SELECT pg_temp.expect((SELECT status = 'generated' AND order_id = :'new_order' AND order_id <> :'first_order' AND amount_untaxed = 1400
                       FROM public.service_contract_charge WHERE id = :'first_charge'), 'el cargo regenerado no tomó su orden nueva con la tarifa de su periodo');
SELECT pg_temp.expect((SELECT order_state = 'draft' AND order_date::DATE = :'today'::DATE - 14 AND salesperson_partner_id = :'member_partner'
                       FROM public."order" WHERE id = :'new_order'), 'la orden regenerada no es del periodo original');

DELETE FROM public."order" WHERE id = :'second_order';
SELECT pg_temp.expect((SELECT status = 'cancelled' AND order_id IS NULL FROM public.service_contract_charge WHERE id = :'second_charge'), 'borrar la orden no canceló el cargo');

-- ── 6. Más servicios para el proceso programado ─────────────────────────────
-- Uno al corriente, uno que va a fallar, uno vencido, uno pausado y uno sin vendedor en el equipo.
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period)
VALUES (:'company', 'Al corriente', :'customer', :'today'::DATE - 7, :'today'::DATE + 30, 'weekly') RETURNING id AS current_c \gset
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period)
VALUES (:'company', 'Con fallo', :'customer', :'today'::DATE - 7, :'today'::DATE + 30, 'weekly') RETURNING id AS broken_c \gset
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period)
VALUES (:'company', 'Vencido', :'customer', :'today'::DATE - 21, :'today'::DATE - 8, 'weekly') RETURNING id AS expired_c \gset
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period)
VALUES (:'company', 'Pausado', :'customer', :'today'::DATE - 7, :'today'::DATE + 30, 'weekly') RETURNING id AS paused_c \gset
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, billing_period)
VALUES (:'company', 'Futuro', :'customer', :'today'::DATE + 3, :'today'::DATE + 60, 'weekly') RETURNING id AS future_c \gset
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, tax_rate, is_base_rate)
SELECT c.id, :'rate', 500, 16, true FROM public.service_contract c
WHERE c.id IN (:'current_c', :'broken_c', :'expired_c', :'paused_c', :'future_c');
SELECT public.activate_service_contract(:'current_c') \g /dev/null
SELECT public.activate_service_contract(:'broken_c') \g /dev/null
SELECT public.activate_service_contract(:'expired_c') \g /dev/null
SELECT public.activate_service_contract(:'paused_c') \g /dev/null
SELECT public.activate_service_contract(:'future_c') \g /dev/null
SELECT public.pause_service_contract(:'paused_c') \g /dev/null
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.generate_service_contract_charge(%L)', :'paused_c')), 'un servicio pausado generó cargos');

-- ── 7. Proceso programado: sin sesión, como lo corre pg_cron ────────────────
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
-- El servicio «Con fallo» se queda sin conceptos vigentes.
UPDATE public.service_contract_line SET valid_from = :'today'::DATE + 300 WHERE service_contract_id = :'broken_c';

SELECT public.generate_service_charges()::TEXT AS run \gset
SELECT pg_temp.expect((:'run'::JSONB->>'failed')::INTEGER = 1, 'el servicio con fallo no se contó como fallido');
SELECT pg_temp.expect((:'run'::JSONB->>'ended')::INTEGER = 1, 'el servicio vencido no terminó');
SELECT pg_temp.expect((:'run'::JSONB->>'charges')::INTEGER = 4, 'el proceso no generó los cuatro cargos esperados');

-- Al corriente: sus dos periodos, con el vendedor del servicio y sin usuario que la capture.
SELECT pg_temp.expect((SELECT count(*) = 2 AND bool_and(o.created_by IS NULL AND o.created_by_partner_id IS NULL
                                                         AND o.salesperson_partner_id = :'owner_partner' AND o.order_state = 'draft'
                                                         AND o.amount_untaxed = 500)
                       FROM public.service_contract_charge ch JOIN public."order" o ON o.id = ch.order_id
                       WHERE ch.service_contract_id = :'current_c'), 'el proceso no generó las órdenes del servicio al corriente');
-- Con fallo: no deja cargo a medias, lo registra y no detuvo a los demás.
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.service_contract_charge WHERE service_contract_id = :'broken_c'), 'un servicio que falló dejó un cargo a medias');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public."order" WHERE service_contract_id = :'broken_c'), 'un servicio que falló dejó una orden');
SELECT pg_temp.expect((SELECT count(*) = 1 AND bool_and(details->>'error' LIKE 'El servicio no tiene conceptos vigentes%')
                       FROM public.service_contract_event WHERE service_contract_id = :'broken_c' AND event_type = 'charge_failed'), 'el fallo no quedó en el historial');
-- Vencido: cobra los periodos dentro de su vigencia y termina.
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public.service_contract_charge WHERE service_contract_id = :'expired_c'), 'el servicio vencido no cobró sus dos periodos');
SELECT pg_temp.expect((SELECT status = 'ended' AND next_charge_date IS NULL FROM public.service_contract WHERE id = :'expired_c'), 'el servicio vencido no quedó terminado');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.service_contract_event WHERE service_contract_id = :'expired_c' AND event_type = 'ended'), 'el fin del contrato no quedó en el historial');
-- Pausado y futuro: nada.
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.service_contract_charge WHERE service_contract_id IN (:'paused_c', :'future_c')), 'se cobró un servicio pausado o que aún no inicia');
SELECT pg_temp.expect((SELECT next_charge_date = :'today'::DATE + 3 FROM public.service_contract WHERE id = :'future_c'), 'el servicio futuro perdió su primer corte');

-- Segunda corrida: no duplica y no repite el aviso del fallo.
SELECT public.generate_service_charges()::TEXT AS run \gset
SELECT pg_temp.expect((:'run'::JSONB->>'charges')::INTEGER = 0 AND (:'run'::JSONB->>'ended')::INTEGER = 0, 'la segunda corrida del proceso generó o terminó algo');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.service_contract_event WHERE service_contract_id = :'broken_c' AND event_type = 'charge_failed'), 'el mismo fallo se registró dos veces el mismo día');
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public."order" WHERE service_contract_id = :'current_c'), 'la segunda corrida del proceso duplicó órdenes');

-- Corregido el servicio, la siguiente corrida lo cobra.
UPDATE public.service_contract_line SET valid_from = NULL WHERE service_contract_id = :'broken_c';
SELECT public.generate_service_charges()::TEXT AS run \gset
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public.service_contract_charge WHERE service_contract_id = :'broken_c'), 'el servicio corregido no recuperó sus periodos');

-- Tope por corrida: un servicio con muchos periodos atrasados avanza por tandas y no pierde ninguno.
UPDATE public.service_contract SET start_date = :'today'::DATE - 140, next_charge_date = :'today'::DATE - 140 WHERE id = :'future_c';
SELECT public.generate_service_charges()::TEXT AS run \gset
SELECT pg_temp.expect((SELECT count(*) = 12 FROM public.service_contract_charge WHERE service_contract_id = :'future_c'), 'el tope por corrida no fue de 12 periodos');
SELECT public.generate_service_charges()::TEXT AS run \gset
SELECT pg_temp.expect((SELECT count(*) = 21 FROM public.service_contract_charge WHERE service_contract_id = :'future_c'), 'la siguiente corrida no completó los periodos atrasados');
SELECT pg_temp.expect((SELECT next_charge_date = :'today'::DATE + 7 FROM public.service_contract WHERE id = :'future_c'), 'tras recuperar atrasos el próximo corte no quedó en el siguiente periodo');

-- ── 8. Renovar un servicio terminado y cancelar uno activo ──────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT (public.renew_service_contract(:'expired_c', :'today'::DATE + 30)).status AS st \gset
SELECT pg_temp.expect(:'st' = 'active', 'un servicio terminado no volvió a activo al renovarlo');
SELECT (public.generate_service_contract_charge(:'expired_c')->>'generated')::INTEGER AS generated \gset
SELECT pg_temp.expect(:'generated'::INTEGER = 2, 'al renovar no se cobraron los periodos entre el fin anterior y hoy');

SELECT public.cancel_service_contract(:'current_c', 'Fin de la relación') \g /dev/null
SELECT pg_temp.expect((SELECT count(*) = 2 AND bool_and(order_state = 'draft') FROM public."order" WHERE service_contract_id = :'current_c'), 'cancelar el servicio tocó sus órdenes');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.generate_service_contract_charge(%L)', :'current_c')), 'un servicio cancelado generó cargos');
SELECT ch.id AS cancelled_contract_charge, ch.order_id AS cancelled_contract_order FROM public.service_contract_charge ch
WHERE ch.service_contract_id = :'current_c' ORDER BY ch.period_start LIMIT 1 \gset
SELECT public.cancel_order(:'cancelled_contract_order') \g /dev/null
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.regenerate_service_contract_charge(%L)', :'cancelled_contract_charge')), 'se regeneró un cargo de un servicio cancelado');

ROLLBACK;
\echo '✓ cargos de servicios: una orden por periodo sin duplicar, tarifa vigente, permisos, fallos aislados y fin de contrato'
