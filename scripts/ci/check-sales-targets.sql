-- Metas de venta (TRY-126): quién las ve y edita, y que «vendido» coincida con el reporte de ventas.
-- La corre check-migrations.sh sobre la base ya migrada. Todo se revierte: no deja datos.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

BEGIN;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;

CREATE FUNCTION pg_temp.login(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN, p_label TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Metas de venta: %', p_label; END IF;
END;
$$;
CREATE FUNCTION pg_temp.fails(p_sql TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN false;
EXCEPTION WHEN insufficient_privilege OR raise_exception OR check_violation THEN
    RETURN true;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(UUID), pg_temp.expect(BOOLEAN, TEXT), pg_temp.fails(TEXT) TO authenticated;

\set owner    '00000000-0000-4000-8000-0000000000a1'
\set member   '00000000-0000-4000-8000-0000000000a2'
\set outsider '00000000-0000-4000-8000-0000000000b1'

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (:'owner', 'owner@example.test', now()), (:'member', 'member@example.test', now()), (:'outsider', 'outsider@example.test', now());
SELECT r.company_id AS company, r.partner_id AS owner_partner
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'owner' \gset
SELECT id AS member_partner FROM public.partner WHERE user_id = :'member' \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cliente"}')).id AS customer \gset
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null

-- Ventas: owner 1000 (reembolsa 200), miembro 500, tienda en línea 300. Fuera: una compra, otro mes y una archivada.
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
SET LOCAL session_replication_role = replica;
CREATE TEMP TABLE sale (seller UUID, kind public.order_type, amount NUMERIC, paid_at TIMESTAMPTZ, active BOOLEAN, id UUID DEFAULT gen_random_uuid());
INSERT INTO sale (seller, kind, amount, paid_at, active) VALUES
    (:'owner_partner', 'sale', 1000, '2026-11-01 00:00+00', true),
    (:'owner_partner', 'sale', -200, '2026-11-20 12:00+00', true),
    (:'member_partner', 'sale', 500, '2026-11-30 23:59+00', true),
    (NULL, 'sale', 300, '2026-11-15 12:00+00', true),
    (:'owner_partner', 'purchase', 9000, '2026-11-15 12:00+00', true),
    (:'member_partner', 'sale', 7000, '2026-12-01 00:00+00', true),
    (:'member_partner', 'sale', 8000, '2026-11-15 12:00+00', false);
INSERT INTO public."order" (id, company_id, name, order_type, partner_id, created_by_partner_id, salesperson_partner_id, order_state, currency, amount_untaxed, amount_total, active)
SELECT id, :'company', 'T-' || row_number() OVER (), kind, :'customer', :'owner_partner', seller, 'posted', (SELECT currency FROM public.company WHERE id = :'company'), 100, 116, active FROM sale;
INSERT INTO public.order_payment (company_id, order_id, amount, paid_at) SELECT :'company', id, amount, paid_at FROM sale;
SET LOCAL session_replication_role = origin;
SET LOCAL ROLE authenticated;

-- Owner: captura metas; una por persona y mes, también la de la empresa.
SELECT pg_temp.login(:'owner');
INSERT INTO public.sales_target (company_id, partner_id, year, month, amount) VALUES
    (:'company', NULL, 2026, 11, 2000), (:'company', :'owner_partner', 2026, 11, 1000), (:'company', :'member_partner', 2026, 11, 400);
INSERT INTO public.sales_target (company_id, partner_id, year, month, amount) VALUES (:'company', NULL, 2026, 11, 2500)
ON CONFLICT (company_id, partner_id, year, month) DO UPDATE SET amount = EXCLUDED.amount;
SELECT pg_temp.expect((SELECT count(*) = 3 AND max(amount) = 2500 FROM public.sales_target), 'guardar dos veces duplicó la meta de la empresa');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.sales_target (company_id, partner_id, year, month, amount) VALUES (%L, %L, 2026, 11, 1)', :'company', :'customer')), 'un cliente recibió una meta');

CREATE TEMP VIEW progress AS SELECT * FROM public.get_sales_target_progress(current_setting('t.company')::uuid, 2026, 11);
SELECT set_config('t.company', :'company', true) \g /dev/null
SELECT pg_temp.expect((SELECT target = 2500 AND sold = 1600 FROM progress WHERE partner_id IS NULL), 'el avance de la empresa no es el esperado');
SELECT pg_temp.expect((SELECT target = 1000 AND sold = 800 FROM progress WHERE partner_id = :'owner_partner'), 'el avance del owner no es el esperado');
SELECT pg_temp.expect((SELECT target = 400 AND sold = 500 FROM progress WHERE partner_id = :'member_partner'), 'el avance del miembro no es el esperado');
SELECT pg_temp.expect((SELECT count(*) = 3 FROM progress), 'el owner no ve a todo el equipo');
SELECT pg_temp.expect((SELECT sold FROM progress WHERE partner_id IS NULL)
    = (public.get_sales_kpis(:'company', '2026-11-01', '2026-11-30') -> 'totals' ->> 'net_collected')::numeric, 'lo vendido no coincide con el reporte de ventas');
SELECT pg_temp.expect((SELECT count(*) = 3 AND sum(target) = 0 FROM public.get_sales_target_progress(:'company', 2026, 10)), 'un mes sin metas no devuelve al equipo');

-- Miembro: la empresa y lo suyo, sin editar.
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect((SELECT count(*) = 2 AND count(*) FILTER (WHERE partner_id = :'member_partner') = 1 FROM progress), 'el miembro ve el avance de otra persona');
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public.sales_target), 'el miembro ve la meta de otra persona');
SELECT pg_temp.expect(pg_temp.fails(format('INSERT INTO public.sales_target (company_id, year, month, amount) VALUES (%L, 2026, 12, 1)', :'company')), 'el miembro creó una meta');
UPDATE public.sales_target SET amount = 1;
SELECT pg_temp.expect((SELECT min(amount) = 400 FROM public.sales_target), 'el miembro cambió una meta');

-- Alguien de fuera: nada.
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.sales_target), 'un usuario ajeno ve metas');
SELECT pg_temp.expect(pg_temp.fails('SELECT * FROM progress'), 'un usuario ajeno consulta el avance');

RESET ROLE;
ROLLBACK;
\echo '✓ metas de venta: permisos, una por mes y mismo vendido que el reporte'
