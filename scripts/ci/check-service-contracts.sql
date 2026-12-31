-- Servicios (TRY-168): quién crea, quién controla el ciclo de vida, folio, tarifa y periodos.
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
    IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Servicios: %', p_label; END IF;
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

-- ── 1. Periodos: siempre desde la fecha de inicio ───────────────────────────
SELECT pg_temp.expect(public.service_contract_period_start('2027-01-31', 'monthly', 1, 1) = '2027-02-28', 'el 31 no cortó el último día de febrero');
SELECT pg_temp.expect(public.service_contract_period_start('2027-01-31', 'monthly', 1, 2) = '2027-03-31', 'después de febrero no volvió al 31');
SELECT pg_temp.expect(public.service_contract_period_start('2027-01-15', 'monthly', 3, 2) = '2027-07-15', 'trimestral mal calculado');
SELECT pg_temp.expect(public.service_contract_period_start('2027-01-04', 'weekly', 2, 3) = '2027-02-15', 'quincenal mal calculado');
SELECT pg_temp.expect(public.service_contract_period_start('2028-02-29', 'yearly', 1, 1) = '2029-02-28', 'anual desde un 29 de febrero');
SELECT pg_temp.expect(public.service_contract_period_index_from('2027-01-15', 'monthly', 1, '2027-01-15') = 0, 'el primer periodo no es el 0');
SELECT pg_temp.expect(public.service_contract_period_index_from('2027-01-15', 'monthly', 1, '2027-01-16') = 1, 'un día después no pasó al periodo 1');
SELECT pg_temp.expect(public.service_contract_period_index_from('2027-01-15', 'monthly', 1, '2029-06-15') = 29, 'índice a 29 meses');
SELECT pg_temp.expect(public.service_contract_period_index_from('2027-01-04', 'weekly', 1, '2027-03-01') = 8, 'índice semanal');
SELECT pg_temp.expect(public.service_contract_period_index_from('2027-01-15', 'yearly', 1, '2030-01-16') = 4, 'índice anual');
SELECT pg_temp.expect(public.service_contract_period_index_from('2027-01-15', 'monthly', 1, '2026-01-01') = 0, 'una fecha anterior al inicio');

-- ── 2. Personas y catálogo ──────────────────────────────────────────────────
\set owner    '00000000-0000-4000-8000-0000000000a1'
\set member   '00000000-0000-4000-8000-0000000000a2'
\set outsider '00000000-0000-4000-8000-0000000000b1'

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (:'owner', 'owner@example.test', now()), (:'member', 'member@example.test', now()), (:'outsider', 'outsider@example.test', now());
SELECT r.company_id AS company, r.partner_id AS owner_partner
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'owner' \gset
SELECT r.company_id AS other_company
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'outsider' \gset
SELECT id AS member_partner FROM public.partner WHERE user_id = :'member' \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente"}')).id AS customer \gset
INSERT INTO public.product (company_id, name, is_stockable, is_rate, sale_price, tax_rate)
VALUES (:'company', 'Tarifa mensual', false, true, 1000, 16) RETURNING id AS rate \gset
INSERT INTO public.product (company_id, name, is_stockable, is_rate, sale_price, tax_rate)
VALUES (:'company', 'Tarifa premium', false, true, 1500, 16) RETURNING id AS rate_premium \gset
INSERT INTO public.product (company_id, name, is_stockable, sale_price, tax_rate)
VALUES (:'company', 'Soporte extra', false, 200, 16) RETURNING id AS extra \gset
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.product (company_id, name, is_stockable, is_rate) VALUES (%L, ''Tarifa con inventario'', true, true)', :'company')), 'una tarifa quedó como producto almacenable');
INSERT INTO public.service_type (company_id, name) VALUES (:'company', 'Internet') RETURNING id AS stype \gset

SELECT pg_temp.login(:'outsider');
SELECT (public.create_partner_for_company(:'other_company', '{"name":"Cliente ajeno"}')).id AS other_customer \gset
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date)
VALUES (:'other_company', 'Servicio ajeno', :'other_customer', '2027-01-01', '2027-12-31') RETURNING id AS other_contract, contract_number AS other_number \gset

SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_type (company_id, name) VALUES (%L, ''Otro'')', :'company')), 'un miembro creó un tipo de servicio');

-- ── 3. Un miembro crea el servicio: nace en borrador, con folio y a su nombre ──
INSERT INTO public.service_contract (company_id, name, partner_id, service_type_id, start_date, end_date, status, next_charge_date)
VALUES (:'company', 'Internet oficina', :'customer', :'stype', '2027-01-15', '2027-12-14', 'active', '2027-01-15')
RETURNING id AS contract \gset
SELECT pg_temp.expect((SELECT status = 'draft' AND next_charge_date IS NULL FROM public.service_contract WHERE id = :'contract'), 'un servicio nuevo no nació en borrador');
SELECT pg_temp.expect((SELECT contract_number = 'CT-000001' FROM public.service_contract WHERE id = :'contract'), 'el folio no fue CT-000001');
SELECT pg_temp.expect((SELECT salesperson_partner_id = :'member_partner' FROM public.service_contract WHERE id = :'contract'), 'el vendedor no fue quien lo creó');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.service_contract_event WHERE service_contract_id = :'contract' AND event_type = 'created'), 'no se registró la creación');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract (company_id, name, partner_id, salesperson_partner_id, start_date, end_date) VALUES (%L, ''X'', %L, %L, ''2027-01-01'', ''2027-12-31'')', :'company', :'customer', :'owner_partner')), 'un miembro creó un servicio a nombre de otra persona');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract (company_id, name, partner_id, salesperson_partner_id, start_date, end_date) VALUES (%L, ''X'', %L, %L, ''2027-01-01'', ''2027-12-31'')', :'company', :'customer', :'customer')), 'un cliente quedó como vendedor');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date) VALUES (%L, ''X'', %L, ''2027-01-01'', ''2027-12-31'')', :'company', :'other_customer')), 'se usó un cliente de otra empresa');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date) VALUES (%L, ''X'', %L, ''2027-02-01'', ''2027-01-01'')', :'company', :'customer')), 'la fecha de fin quedó antes que la de inicio');

-- Conceptos en borrador: la tarifa base exige un producto marcado como tarifa.
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, is_base_rate) VALUES (%L, %L, 200, true)', :'contract', :'extra')), 'un producto que no es tarifa quedó como tarifa base');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.activate_service_contract(%L)', :'contract')), 'un miembro activó un servicio');
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, tax_rate, is_base_rate)
VALUES (:'contract', :'rate', 1000, 16, true) RETURNING id AS base_line \gset
SELECT pg_temp.expect((SELECT company_id = :'company' AND description = 'Tarifa mensual' FROM public.service_contract_line WHERE id = :'base_line'), 'la línea no tomó empresa y descripción');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, is_base_rate) VALUES (%L, %L, 1500, true)', :'contract', :'rate_premium')), 'un servicio quedó con dos tarifas base');
UPDATE public.service_contract SET description = 'Fibra 200 Mb' WHERE id = :'contract';
SELECT pg_temp.expect((SELECT description = 'Fibra 200 Mb' FROM public.service_contract WHERE id = :'contract'), 'el miembro no pudo editar su borrador');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public.service_contract SET status = ''active'' WHERE id = %L', :'contract')), 'un miembro cambió el estado escribiendo la tabla');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public.service_contract SET salesperson_partner_id = %L WHERE id = %L', :'owner_partner', :'contract')), 'un miembro cambió el vendedor');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract_charge (company_id, service_contract_id, period_start, period_end) VALUES (%L, %L, ''2027-01-15'', ''2027-02-14'')', :'company', :'contract')), 'se escribió un cargo desde el cliente');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract_event (company_id, service_contract_id, event_type) VALUES (%L, %L, ''activated'')', :'company', :'contract')), 'se escribió el historial desde el cliente');

-- ── 4. Otra empresa no ve ni toca nada ──────────────────────────────────────
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.service_contract WHERE company_id = :'company'), 'otra empresa ve los servicios');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.service_contract_line WHERE company_id = :'company'), 'otra empresa ve los conceptos');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.service_contract_event WHERE company_id = :'company'), 'otra empresa ve el historial');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.service_type WHERE company_id = :'company'), 'otra empresa ve los tipos');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.activate_service_contract(%L)', :'contract')), 'otra empresa activó el servicio');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.cancel_service_contract(%L, ''x'')', :'contract')), 'otra empresa canceló el servicio');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price) VALUES (%L, %L, 1)', :'contract', :'extra')), 'otra empresa agregó un concepto');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date) VALUES (%L, ''X'', %L, ''2027-01-01'', ''2027-12-31'')', :'company', :'customer')), 'otra empresa creó un servicio');

-- ── 5. Owner: activa y controla ─────────────────────────────────────────────
SELECT pg_temp.login(:'owner');
SELECT (public.activate_service_contract(:'contract')).status AS st \gset
SELECT pg_temp.expect(:'st' = 'active', 'el owner no pudo activar');
SELECT pg_temp.expect((SELECT next_charge_date = '2027-01-15' FROM public.service_contract WHERE id = :'contract'), 'el primer cargo no quedó en la fecha de inicio');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.activate_service_contract(%L)', :'contract')), 'se activó dos veces');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public.service_contract SET status = ''cancelled'' WHERE id = %L', :'contract')), 'el owner cambió el estado escribiendo la tabla');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public.service_contract SET start_date = ''2027-02-01'' WHERE id = %L', :'contract')), 'se cambió la vigencia de un servicio activo');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public.service_contract SET active = false WHERE id = %L', :'contract')), 'se archivó un servicio activo');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public.service_contract_line SET unit_price = 1 WHERE id = %L', :'base_line')), 'se cambió la tarifa base escribiendo la tabla');
UPDATE public.service_contract SET internal_notes = 'Contrato firmado', salesperson_partner_id = :'owner_partner' WHERE id = :'contract';
SELECT pg_temp.expect((SELECT salesperson_partner_id = :'owner_partner' FROM public.service_contract WHERE id = :'contract'), 'el owner no pudo reasignar al vendedor');
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, quantity)
VALUES (:'contract', :'extra', 200, 2);
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.service_contract_event WHERE service_contract_id = :'contract' AND event_type = 'line_added'), 'el cargo extra no quedó en el historial');

-- Un miembro ya no edita el servicio activo ni sus conceptos.
SELECT pg_temp.login(:'member');
UPDATE public.service_contract SET description = 'Cambiado' WHERE id = :'contract';
SELECT pg_temp.expect((SELECT description = 'Fibra 200 Mb' FROM public.service_contract WHERE id = :'contract'), 'un miembro editó un servicio activo');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price) VALUES (%L, %L, 1)', :'contract', :'extra')), 'un miembro agregó un concepto a un servicio activo');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.pause_service_contract(%L)', :'contract')), 'un miembro pausó');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.change_service_contract_rate(%L, 1, ''2027-06-15'')', :'contract')), 'un miembro cambió la tarifa');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.renew_service_contract(%L, ''2028-12-14'')', :'contract')), 'un miembro renovó');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.cancel_service_contract(%L, ''x'')', :'contract')), 'un miembro canceló');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.service_contract WHERE id = :'contract'), 'un miembro no ve el servicio de su empresa');

-- ── 6. Cambio de tarifa con vigencia ────────────────────────────────────────
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.change_service_contract_rate(%L, 1200, ''2026-01-01'')', :'contract')), 'vigencia anterior al contrato');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.change_service_contract_rate(%L, 1200, ''2027-06-15'', %L)', :'contract', :'extra')), 'la nueva tarifa no es un producto tarifa');
SELECT public.change_service_contract_rate(:'contract', 1200, '2027-06-15', NULL, 'Ajuste pactado') \g /dev/null
SELECT pg_temp.expect((SELECT valid_to = '2027-06-14' AND unit_price = 1000 FROM public.service_contract_line WHERE id = :'base_line'), 'la tarifa anterior no se cerró el día previo');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.service_contract_line WHERE service_contract_id = :'contract' AND is_base_rate AND valid_to IS NULL AND valid_from = '2027-06-15' AND unit_price = 1200 AND tax_rate = 16), 'no quedó la tarifa nueva con su vigencia');
-- Corregir la misma vigencia no abre otra línea; cambiar de producto toma su nombre.
SELECT public.change_service_contract_rate(:'contract', 1500, '2027-06-15', :'rate_premium') \g /dev/null
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public.service_contract_line WHERE service_contract_id = :'contract' AND is_base_rate), 'corregir la tarifa abrió una línea de más');
SELECT pg_temp.expect((SELECT unit_price = 1500 AND description = 'Tarifa premium' FROM public.service_contract_line WHERE service_contract_id = :'contract' AND is_base_rate AND valid_to IS NULL), 'la corrección no tomó precio y producto');
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public.service_contract_event WHERE service_contract_id = :'contract' AND event_type = 'rate_changed'), 'los cambios de tarifa no quedaron en el historial');

-- ── 7. Pausar, reanudar, renovar y cancelar ─────────────────────────────────
SELECT (public.pause_service_contract(:'contract', 'Cliente de viaje')).status AS st \gset
SELECT pg_temp.expect(:'st' = 'paused', 'no se pausó');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.pause_service_contract(%L)', :'contract')), 'se pausó dos veces');
SELECT (public.resume_service_contract(:'contract')).status AS st \gset
SELECT pg_temp.expect(:'st' = 'active', 'no se reanudó');
SELECT pg_temp.expect((SELECT paused_at IS NULL AND next_charge_date >= '2027-01-15'
                              AND next_charge_date = public.service_contract_period_start(start_date, billing_period, billing_interval,
                                    public.service_contract_period_index_from(start_date, billing_period, billing_interval, next_charge_date))
                       FROM public.service_contract WHERE id = :'contract'), 'al reanudar, el siguiente cargo no cayó en un corte');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.renew_service_contract(%L, ''2027-12-14'')', :'contract')), 'se renovó sin extender la vigencia');
SELECT (public.renew_service_contract(:'contract', '2028-12-14', 'Renovación anual')).end_date::TEXT AS new_end \gset
SELECT pg_temp.expect(:'new_end' = '2028-12-14', 'no se renovó');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.cancel_service_contract(%L, ''  '')', :'contract')), 'se canceló sin motivo');
SELECT (public.cancel_service_contract(:'contract', 'El cliente cerró su oficina')).status AS st \gset
SELECT pg_temp.expect(:'st' = 'cancelled', 'no se canceló');
SELECT pg_temp.expect((SELECT next_charge_date IS NULL AND cancelled_at IS NOT NULL AND cancel_reason = 'El cliente cerró su oficina' FROM public.service_contract WHERE id = :'contract'), 'la cancelación no dejó de cobrar o no guardó el motivo');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.renew_service_contract(%L, ''2029-12-14'')', :'contract')), 'se renovó un servicio cancelado');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price) VALUES (%L, %L, 1)', :'contract', :'extra')), 'se agregó un concepto a un servicio cancelado');
UPDATE public.service_contract SET active = false WHERE id = :'contract';
SELECT pg_temp.expect((SELECT NOT active FROM public.service_contract WHERE id = :'contract'), 'no se pudo archivar un servicio cancelado');
SELECT pg_temp.expect((SELECT array_agg(event_type ORDER BY created_at, event_type) @> ARRAY['activated', 'paused', 'resumed', 'renewed', 'cancelled']
                       FROM public.service_contract_event WHERE service_contract_id = :'contract'), 'el historial no tiene todo el ciclo de vida');

-- ── 8. Folio: consecutivo, editable y único por empresa ─────────────────────
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date)
VALUES (:'company', 'Segundo', :'customer', '2027-01-01', '2027-12-31') RETURNING id AS second, contract_number AS second_number \gset
SELECT pg_temp.expect(:'second_number' = 'CT-000002', 'el segundo folio no fue CT-000002');
INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, contract_number)
VALUES (:'company', 'Con número propio', :'customer', '2027-01-01', '2027-12-31', ' 2027/ABC-9 ') RETURNING contract_number AS own_number \gset
SELECT pg_temp.expect(:'own_number' = '2027/ABC-9', 'no se respetó el número de contrato escrito');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.service_contract (company_id, name, partner_id, start_date, end_date, contract_number) VALUES (%L, ''Repetido'', %L, ''2027-01-01'', ''2027-12-31'', ''CT-000002'')', :'company', :'customer')), 'se repitió un número de contrato');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.activate_service_contract(%L)', :'second')), 'se activó un servicio sin tarifa base');
SELECT pg_temp.expect(:'other_number' = 'CT-000001', 'el folio no es por empresa');

-- ── 9. Órdenes ligadas ──────────────────────────────────────────────────────
SELECT public.create_order(:'company', 'sale', :'customer') AS sale \gset
UPDATE public."order" SET service_contract_id = :'second' WHERE id = :'sale';
SELECT pg_temp.expect((SELECT service_contract_id = :'second' FROM public."order" WHERE id = :'sale'), 'no se pudo ligar una orden al servicio');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET service_contract_id = %L WHERE id = %L', :'other_contract', :'sale')), 'se ligó una orden a un servicio de otra empresa');
SELECT public.create_order(:'company', 'purchase', :'customer') AS purchase \gset
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET service_contract_id = %L WHERE id = %L', :'second', :'purchase')), 'se ligó una compra a un servicio');

-- ── 10. Fusión de contactos: el servicio pasa al contacto que se conserva ───
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente duplicado"}')).id AS duplicate \gset
INSERT INTO public.service_contract_line (service_contract_id, product_id, unit_price, is_base_rate) VALUES (:'second', :'rate', 900, true);
SELECT public.activate_service_contract(:'second') \g /dev/null
SELECT public.merge_partner(:'company', :'customer', :'duplicate') \g /dev/null
SELECT pg_temp.expect((SELECT partner_id = :'duplicate' FROM public.service_contract WHERE id = :'second'), 'la fusión no pasó el servicio activo al contacto destino');

ROLLBACK;
\echo '✓ servicios: borradores del equipo, ciclo de vida solo owner/admin, folio, tarifa y periodos'
