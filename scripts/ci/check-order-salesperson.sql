-- Vendedor en la orden (TRY-158): quién queda al crear, quién puede reasignar y a quién suma la meta.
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
    IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Vendedor en la orden: %', p_label; END IF;
END;
$$;
CREATE FUNCTION pg_temp.fails(p_sql TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN false;
EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    RETURN true;
END;
$$;
CREATE FUNCTION pg_temp.seller(p_order UUID) RETURNS UUID LANGUAGE sql AS $$
    SELECT salesperson_partner_id FROM public."order" WHERE id = p_order;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(UUID), pg_temp.expect(BOOLEAN, TEXT), pg_temp.fails(TEXT), pg_temp.seller(UUID) TO authenticated;

\set owner  '00000000-0000-4000-8000-0000000000a1'
\set member '00000000-0000-4000-8000-0000000000a2'

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (:'owner', 'owner@example.test', now()), (:'member', 'member@example.test', now());
SELECT r.company_id AS company, r.partner_id AS owner_partner
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'owner' \gset
SELECT id AS member_partner FROM public.partner WHERE user_id = :'member' \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente"}')).id AS customer \gset
SELECT public.create_order(:'company', 'sale', :'customer') AS early_order \gset
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET salesperson_partner_id = %L WHERE id = %L', :'member_partner', :'early_order')), 'se asignó a alguien con la invitación pendiente');
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null

-- Al crear: quien captura. Una compra no lleva vendedor.
SELECT public.create_order(:'company', 'sale', :'customer') AS sale \gset
SELECT public.create_order(:'company', 'purchase', :'customer') AS purchase \gset
SELECT pg_temp.expect(pg_temp.seller(:'sale') = :'member_partner', 'la venta no quedó a nombre de quien la creó');
SELECT pg_temp.expect(pg_temp.seller(:'purchase') IS NULL, 'una compra quedó con vendedor');

-- Un miembro edita su orden, pero no cambia el vendedor ni crea ventas a nombre de otra persona.
UPDATE public."order" SET reference = 'OC-1' WHERE id = :'sale';
SELECT pg_temp.expect((SELECT reference = 'OC-1' FROM public."order" WHERE id = :'sale'), 'el miembro no pudo editar su orden');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET salesperson_partner_id = %L WHERE id = %L', :'owner_partner', :'sale')), 'un miembro cambió el vendedor');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public."order" (company_id, order_type, partner_id, salesperson_partner_id) VALUES (%L, ''sale'', %L, %L)', :'company', :'customer', :'owner_partner')), 'un miembro creó una venta a nombre de otra persona');

-- created_by_partner_id también viene del cliente: no sirve para poner a otra persona de vendedor (TRY-165).
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public."order" (company_id, order_type, partner_id, created_by_partner_id, salesperson_partner_id) VALUES (%L, ''sale'', %L, %L, %L)', :'company', :'customer', :'owner_partner', :'owner_partner')), 'un miembro creó una venta con otra persona como creadora y vendedora');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public."order" (company_id, order_type, partner_id, created_by_partner_id) VALUES (%L, ''sale'', %L, %L)', :'company', :'customer', :'owner_partner')), 'un miembro creó una venta a nombre de otra persona con created_by_partner_id');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public."order" (company_id, order_type, partner_id, created_by_partner_id) VALUES (%L, ''sale'', %L, %L)', :'company', :'customer', :'customer')), 'un miembro dejó a un cliente como vendedor al crear');
-- A su propio nombre sí, también sin pasar por create_order.
INSERT INTO public."order" (company_id, order_type, partner_id, created_by_partner_id) VALUES (:'company', 'sale', :'customer', :'member_partner') RETURNING id AS own \gset
SELECT pg_temp.expect(pg_temp.seller(:'own') = :'member_partner', 'un miembro no pudo crear una venta a su nombre');
-- Quién capturó la orden no cambia, ni al pasar un borrador a compra y de vuelta a venta.
UPDATE public."order" SET created_by_partner_id = :'owner_partner' WHERE id = :'own';
SELECT pg_temp.expect((SELECT created_by_partner_id = :'member_partner' FROM public."order" WHERE id = :'own'), 'un miembro cambió quién creó la orden');
UPDATE public."order" SET order_type = 'purchase' WHERE id = :'own';
SELECT pg_temp.expect(pg_temp.seller(:'own') IS NULL, 'una venta pasada a compra conservó vendedor');
UPDATE public."order" SET order_type = 'sale', created_by_partner_id = :'owner_partner' WHERE id = :'own';
SELECT pg_temp.expect((SELECT salesperson_partner_id = :'member_partner' AND created_by_partner_id = :'member_partner' FROM public."order" WHERE id = :'own'),
    'compra y de vuelta a venta dejó a otra persona como vendedor');

-- Desde un lead: su responsable, aunque la cree otra persona.
SELECT pg_temp.login(:'owner');
INSERT INTO public.crm_lead_stage (company_id, name) VALUES (:'company', 'Etapa de prueba') RETURNING id AS stage \gset
INSERT INTO public.crm_lead (company_id, name, stage_id, partner_id, responsible_partner_id)
VALUES (:'company', 'Lead', :'stage', :'customer', :'owner_partner') RETURNING id AS lead \gset
SELECT pg_temp.login(:'member');
SELECT public.create_quotation_from_lead(:'lead') ->> 'order_id' AS quotation \gset
SELECT pg_temp.expect((SELECT salesperson_partner_id = :'owner_partner' AND created_by_partner_id = :'member_partner'
    FROM public."order" WHERE id = :'quotation'), 'la cotización del lead no quedó a nombre de su responsable');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET salesperson_partner_id = %L WHERE id = %L', :'member_partner', :'quotation')), 'la bandera del lead dejó abierto el cambio de vendedor');

-- Owner: reasigna una orden confirmada; queda en la bitácora y la meta sigue al vendedor.
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
SET LOCAL session_replication_role = replica;
UPDATE public."order" SET order_state = 'posted', amount_total = 100,
    currency = (SELECT currency FROM public.company WHERE id = :'company') WHERE id = :'sale';
INSERT INTO public.order_payment (company_id, order_id, amount, paid_at) VALUES (:'company', :'sale', 100, '2026-11-10 12:00+00');
SET LOCAL session_replication_role = origin;
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect((SELECT sold = 100 FROM public.get_sales_target_progress(:'company', 2026, 11) WHERE partner_id = :'member_partner'), 'la venta no sumó a su vendedor');
UPDATE public."order" SET salesperson_partner_id = :'owner_partner' WHERE id = :'sale';
SELECT pg_temp.expect((SELECT salesperson_partner_id = :'owner_partner' AND created_by_partner_id = :'member_partner' AND salesperson_name IS NOT NULL
    FROM public.v_orders WHERE id = :'sale'), 'el owner no pudo reasignar la orden confirmada');
SELECT pg_temp.expect((SELECT sum(sold) FILTER (WHERE partner_id = :'owner_partner') = 100 AND sum(sold) FILTER (WHERE partner_id = :'member_partner') = 0
    FROM public.get_sales_target_progress(:'company', 2026, 11)), 'la meta no siguió al vendedor nuevo');
SELECT pg_temp.expect(EXISTS (SELECT 1 FROM public.audit_log WHERE record_id = :'sale' AND changes ? 'salesperson_partner_id'), 'la reasignación no quedó en la bitácora');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET salesperson_partner_id = %L WHERE id = %L', :'customer', :'sale')), 'un cliente quedó como vendedor');

-- Una orden confirmada no cambia de tipo: así se quitaba el vendedor que puso el owner (TRY-165).
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.fails(format('UPDATE public."order" SET order_type = ''purchase'' WHERE id = %L', :'sale')), 'un miembro pasó a compra una venta confirmada');
SELECT pg_temp.expect(pg_temp.seller(:'sale') = :'owner_partner', 'la venta confirmada perdió el vendedor que asignó el owner');

-- Tienda en línea (sin quien la cree): sin vendedor.
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
INSERT INTO public."order" (company_id, order_type, partner_id, origin) VALUES (:'company', 'sale', :'customer', 'storefront') RETURNING id AS web \gset
SELECT pg_temp.expect(pg_temp.seller(:'web') IS NULL, 'un pedido de la tienda quedó con vendedor');

ROLLBACK;
\echo '✓ vendedor en la orden: asignación, permisos, bitácora y metas'
