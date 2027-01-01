-- Ventas por vendedor (TRY-162): cuadra con el reporte de ventas y las metas, y cada quien ve lo que le toca.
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
    IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Ventas por vendedor: %', p_label; END IF;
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
GRANT EXECUTE ON FUNCTION pg_temp.login(UUID), pg_temp.expect(BOOLEAN, TEXT), pg_temp.fails(TEXT) TO authenticated;

\set owner  '00000000-0000-4000-8000-0000000000a1'
\set member '00000000-0000-4000-8000-0000000000a2'
\set outsider '00000000-0000-4000-8000-0000000000a3'

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (:'owner', 'owner@example.test', now()), (:'member', 'member@example.test', now()),
       (:'outsider', 'outsider@example.test', now());
SELECT r.company_id AS company, r.partner_id AS owner_partner
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'owner' \gset
SELECT id AS member_partner FROM public.partner WHERE user_id = :'member' \gset


SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente"}')).id AS customer \gset
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null
SELECT public.create_order(:'company', 'sale', :'customer') AS sale_member \gset
SELECT pg_temp.login(:'owner');
SELECT public.create_order(:'company', 'sale', :'customer') AS sale_owner \gset
SELECT public.create_order(:'company', 'purchase', :'customer') AS purchase \gset

-- Cobros: 116 y un reembolso de 16 del miembro; 50 del owner; 30 de la tienda; una compra y cobros fuera del mes.
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
INSERT INTO public."order" (company_id, order_type, partner_id, origin) VALUES (:'company', 'sale', :'customer', 'storefront') RETURNING id AS web \gset
SET LOCAL session_replication_role = replica;
UPDATE public."order" SET order_state = 'posted', amount_untaxed = 100, amount_total = 116,
    currency = (SELECT currency FROM public.company WHERE id = :'company')
WHERE id IN (:'sale_member', :'sale_owner', :'web', :'purchase');
INSERT INTO public.order_payment (company_id, order_id, amount, paid_at) VALUES
    (:'company', :'sale_member', 116, '2026-11-01 00:00+00'),
    (:'company', :'sale_member', -16, '2026-11-20 12:00+00'),
    (:'company', :'sale_owner',   50, '2026-11-30 23:59+00'),
    (:'company', :'web',          30, '2026-11-15 12:00+00'),
    (:'company', :'purchase',     70, '2026-11-15 12:00+00'),
    (:'company', :'sale_owner',   40, '2026-12-01 00:00+00'),
    (:'company', :'sale_owner',   40, '2026-10-31 23:59+00');
SET LOCAL session_replication_role = origin;

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect((SELECT net_collected = 100 AND net_revenue = ROUND(116 * 100.0 / 116, 2) - ROUND(16 * 100.0 / 116, 2) AND orders = 1 AND partner_name IS NOT NULL
    FROM public.get_sales_by_seller(:'company', '2026-11-01', '2026-11-30') WHERE partner_id = :'member_partner'), 'lo cobrado al miembro no descuenta su reembolso');
SELECT pg_temp.expect((SELECT net_collected = 50 AND orders = 1
    FROM public.get_sales_by_seller(:'company', '2026-11-01', '2026-11-30') WHERE partner_id = :'owner_partner'), 'entraron cobros de otro mes');
SELECT pg_temp.expect((SELECT net_collected = 30 AND partner_name IS NULL
    FROM public.get_sales_by_seller(:'company', '2026-11-01', '2026-11-30') WHERE partner_id IS NULL), 'la tienda en línea no quedó sin vendedor');
SELECT pg_temp.expect((SELECT sum(net_collected) = (public.get_sales_kpis(:'company', '2026-11-01', '2026-11-30') #>> '{totals,net_collected}')::NUMERIC
    FROM public.get_sales_by_seller(:'company', '2026-11-01', '2026-11-30')), 'la suma no coincide con «Cobrado neto» del reporte');
SELECT pg_temp.expect((SELECT bool_and(s.net_collected = t.sold) AND count(*) = 2
    FROM public.get_sales_by_seller(:'company', '2026-11-01', '2026-11-30') s
    JOIN public.get_sales_target_progress(:'company', 2026, 11) t ON t.partner_id = s.partner_id), 'no coincide con las metas del mes');
SELECT pg_temp.expect((SELECT sum(amount) = 100 FROM public.v_revenue_ledger
    WHERE company_id = :'company' AND salesperson_partner_id = :'member_partner'), 'el libro no lleva al vendedor');

-- Un miembro: solo lo suyo, ni lo de otra persona ni lo de la tienda.
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect((SELECT count(*) = 1 AND bool_and(partner_id = :'member_partner')
    FROM public.get_sales_by_seller(:'company', '2026-11-01', '2026-11-30')), 'un miembro vio las ventas de otra persona');

-- Otra empresa: nada.
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT * FROM public.get_sales_by_seller(%L, ''2026-11-01'', ''2026-11-30'')', :'company')), 'alguien ajeno leyó las ventas');

RESET ROLE;
ROLLBACK;
\echo '✓ ventas por vendedor: cuadran con el reporte y las metas, y respetan permisos'
