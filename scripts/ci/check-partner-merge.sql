-- Prueba de la fusión de contactos (TRY-123). La corre check-migrations.sh sobre la
-- base ya migrada. Todo ocurre en una transacción que se revierte: no deja datos.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

BEGIN;

-- ── 1. Toda llave foránea hacia `partner` está clasificada ──────────────────
-- moved: merge_partner la pasa al destino.
-- kept:  se queda en el origen a propósito (historial de quién hizo qué, o datos
--        de personas con cuenta o empleados, que no se pueden fusionar).
-- Al agregar una tabla que apunte a `partner`, decide cuál es: si es `moved`,
-- súmala también a merge_partner en una migración nueva.
CREATE TEMP TABLE partner_ref (ref TEXT PRIMARY KEY, kind TEXT NOT NULL) ON COMMIT DROP;
INSERT INTO partner_ref VALUES
    ('order.partner_id', 'moved'),
    ('service_contract.partner_id', 'moved'),
    ('expense.partner_id', 'moved'),
    ('crm_lead.partner_id', 'moved'),
    ('crm_lead.responsible_partner_id', 'moved'),
    ('crm_activity.responsible_partner_id', 'moved'),
    ('project.responsible_partner_id', 'moved'),
    ('project_task.responsible_partner_id', 'moved'),
    ('pos_register.default_partner_id', 'moved'),
    ('inventory_settings.restock_responsible_partner_id', 'moved'),
    ('website_author.partner_id', 'moved'),
    ('partner_pricelist.partner_id', 'moved'),
    ('product_supplier.partner_id', 'moved'),
    ('product.default_supplier_id', 'moved'),
    ('partner.parent_id', 'moved'),
    ('partner_category_rel.partner_id', 'moved'),
    ('rel_partner_company.partner_id', 'kept'),
    ('rel_partner_company.invited_by', 'kept'),
    ('partner_merge.source_partner_id', 'kept'),
    ('partner_merge.target_partner_id', 'kept'),
    ('order.created_by_partner_id', 'kept'),
    ('order.salesperson_partner_id', 'kept'),
    ('service_contract.salesperson_partner_id', 'kept'),
    ('service_contract_event.actor_partner_id', 'kept'),
    ('employee.partner_id', 'kept'),
    ('project_timesheet.partner_id', 'kept'),
    ('sales_target.partner_id', 'kept'),
    ('approval_manager.partner_id', 'kept'),
    ('approval_request.requesting_partner_id', 'kept'),
    ('approval_request.captured_by_partner_id', 'kept'),
    ('approval_request.resolved_by_partner_id', 'kept'),
    ('approval_request_step.added_by_partner_id', 'kept'),
    ('approval_request_approver.partner_id', 'kept'),
    ('approval_request_approver.delegated_from_partner_id', 'kept'),
    ('approval_request_event.actor_partner_id', 'kept'),
    ('approval_request_comment.author_partner_id', 'kept'),
    ('approval_request_attachment.uploaded_by_partner_id', 'kept'),
    ('approval_request_template.owner_partner_id', 'kept'),
    ('approval_delegation.from_partner_id', 'kept'),
    ('approval_delegation.to_partner_id', 'kept'),
    ('approval_activity.partner_id', 'kept'),
    ('valle_mission.assignee_partner_id', 'kept'),
    ('valle_mission.completed_by', 'kept'),
    ('valle_xp_event.partner_id', 'kept'),
    ('valle_guide_completion.partner_id', 'kept');

DO $$
DECLARE
    v_missing TEXT;
BEGIN
    SELECT string_agg(ref, ', ') INTO v_missing FROM (
        SELECT cl.relname || '.' || a.attname AS ref
        FROM pg_constraint c
        JOIN pg_class cl ON cl.oid = c.conrelid
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey) AND a.attname <> 'company_id'
        WHERE c.contype = 'f' AND c.confrelid = 'public.partner'::regclass
        EXCEPT SELECT ref FROM partner_ref
    ) s;
    IF v_missing IS NOT NULL THEN
        RAISE EXCEPTION 'Fusión de contactos: sin clasificar en check-partner-merge.sql: %', v_missing;
    END IF;
END;
$$;

-- ── 2. Comportamiento, con el rol `authenticated` y RLS activo ──────────────
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.partner_merge FROM authenticated;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;

CREATE FUNCTION pg_temp.login(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN, p_label TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'Fusión de contactos: %', p_label; END IF;
END;
$$;
CREATE FUNCTION pg_temp.fails(p_sql TEXT, p_state TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN false;
EXCEPTION WHEN OTHERS THEN
    RETURN SQLSTATE = p_state;
END;
$$;
GRANT EXECUTE ON FUNCTION pg_temp.login(UUID), pg_temp.expect(BOOLEAN, TEXT), pg_temp.fails(TEXT, TEXT) TO authenticated;

\set owner    '00000000-0000-4000-8000-0000000000a1'
\set member   '00000000-0000-4000-8000-0000000000a2'
\set outsider '00000000-0000-4000-8000-0000000000b1'

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (:'owner', 'owner@example.test', now()), (:'member', 'member@example.test', now()), (:'outsider', 'outsider@example.test', now());
SELECT r.company_id AS company, r.partner_id AS owner_partner FROM public.rel_partner_company r
JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'owner' \gset
SELECT r.company_id AS other_company FROM public.rel_partner_company r
JOIN public.partner p ON p.id = r.partner_id WHERE p.user_id = :'outsider' \gset

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Cafe Centro","email":"dup@example.test","phone":"5512345678","city":"CDMX","comment":"nota origen","credit_limit":"900"}')).id AS source \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Café del Centro","comment":"nota destino","credit_limit":"100"}')).id AS target \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Sucursal"}')).id AS child \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Persona empleada"}')).id AS worker \gset
SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null

RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
-- El destino cuelga de la sucursal y la sucursal del origen: fusionar sin cuidado cerraría un ciclo.
UPDATE public.partner SET parent_id = :'source' WHERE id = :'child';
UPDATE public.partner SET parent_id = :'child' WHERE id = :'target';
INSERT INTO public.employee (company_id, partner_id) VALUES (:'company', :'worker');
INSERT INTO public.order (company_id, partner_id, order_type, order_state, amount_total) VALUES
    (:'company', :'source', 'sale', 'posted', 100), (:'company', :'source', 'purchase', 'draft', 50), (:'company', :'target', 'sale', 'posted', 25);
SELECT set_config('flowbit.order_archive', 'on', true) \g /dev/null
INSERT INTO public.order (company_id, partner_id, order_type, order_state, amount_total, active, archived_at)
VALUES (:'company', :'source', 'sale', 'cancel', 10, false, now()) RETURNING id AS archived_order \gset
SELECT set_config('flowbit.order_archive', 'off', true) \g /dev/null
INSERT INTO public.expense (company_id, partner_id, description, amount) VALUES (:'company', :'source', 'Renta', 10);
INSERT INTO public.project (company_id, name, responsible_partner_id) VALUES (:'company', 'Obra', :'source') RETURNING id AS project \gset
INSERT INTO public.project_task (company_id, project_id, name, responsible_partner_id) VALUES (:'company', :'project', 'Tarea', :'source');
INSERT INTO public.product (company_id, name) VALUES (:'company', 'Compartido') RETURNING id AS both_product \gset
INSERT INTO public.product (company_id, name) VALUES (:'company', 'Solo origen') RETURNING id AS only_product \gset
INSERT INTO public.product_supplier (company_id, product_id, partner_id, unit_cost, is_preferred) VALUES
    (:'company', :'both_product', :'target', 8, false), (:'company', :'both_product', :'source', 9, true), (:'company', :'only_product', :'source', 7, true);
INSERT INTO public.product_pricelist (company_id, name) VALUES (:'company', 'Mayoreo') RETURNING id AS pricelist \gset
INSERT INTO public.partner_pricelist (company_id, partner_id, pricelist_id) VALUES (:'company', :'source', :'pricelist');
-- El mismo contacto también lo usa otra empresa, con una orden propia.
INSERT INTO public.partner (name, email) VALUES ('Compartido', 'shared@example.test') RETURNING id AS shared \gset
INSERT INTO public.rel_partner_company (partner_id, company_id, role, invitation_status, relationship_type) VALUES
    (:'shared', :'company', 'guest', 'accepted', 'partner'), (:'shared', :'other_company', 'guest', 'accepted', 'partner');
INSERT INTO public.order (company_id, partner_id, order_type) VALUES (:'company', :'shared', 'sale'), (:'other_company', :'shared', 'sale');

SET LOCAL ROLE authenticated;
SELECT format('SELECT public.merge_partner(%L, %L, %L)', :'company', :'source', :'target') AS merge_sql,
       format('SELECT public.preview_partner_merge(%L, %L, %L)', :'company', :'source', :'target') AS preview_sql \gset

-- Permisos: ni un member ni alguien de fuera.
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(pg_temp.fails(:'merge_sql', '42501') AND pg_temp.fails(:'preview_sql', '42501'), 'un member puede fusionar');
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(pg_temp.fails(:'merge_sql', '42501') AND pg_temp.fails(:'preview_sql', '42501'), 'un usuario ajeno puede fusionar');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.merge_partner(%L, %L, %L)', :'other_company', :'source', :'target'), '22023'),
    'se fusionan contactos de otra empresa');

-- Lo que no se puede fusionar.
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(public.preview_partner_merge(:'company', :'source', :'source') ->> 'blocker' = 'same_partner', 'consigo mismo');
SELECT pg_temp.expect(public.preview_partner_merge(:'company', :'worker', :'target') ->> 'blocker' = 'source_is_employee', 'un empleado como origen');
SELECT pg_temp.expect(pg_temp.fails(format('SELECT public.merge_partner(%L, %L, %L)', :'company', :'worker', :'target'), '22023'), 'el RPC fusiona a un empleado');
SELECT pg_temp.expect(public.preview_partner_merge(:'company', :'owner_partner', :'target') ->> 'blocker' = 'not_a_contact', 'alguien del equipo como origen');
SELECT pg_temp.expect(public.preview_partner_merge(:'company', :'source', :'target') = jsonb_build_object('blocker', null, 'moved', jsonb_build_object(
    'sales', 2, 'purchases', 1, 'expenses', 1, 'leads', 0, 'assignments', 2, 'supplied_products', 2, 'child_contacts', 1)), 'la vista previa no cuadra');

SELECT public.merge_partner(:'company', :'source', :'target') AS result \gset

SELECT pg_temp.expect((SELECT count(*) = 4 FROM public.order WHERE company_id = :'company' AND partner_id = :'target'), 'no se movieron las órdenes');
SELECT pg_temp.expect((SELECT partner_id = :'target' AND active = false AND amount_total = 10 FROM public.order WHERE id = :'archived_order'), 'la orden archivada cambió de más');
SELECT pg_temp.expect((SELECT partner_id = :'target' FROM public.expense WHERE company_id = :'company'), 'no se movió el gasto');
SELECT pg_temp.expect((SELECT p.responsible_partner_id = :'target' AND t.responsible_partner_id = :'target'
    FROM public.project p JOIN public.project_task t ON t.project_id = p.id WHERE p.id = :'project'), 'no se movieron los responsables');
SELECT pg_temp.expect((SELECT count(*) = 1 AND bool_and(is_preferred AND unit_cost = 8) FROM public.product_supplier
    WHERE product_id = :'both_product' AND partner_id = :'target' AND active), 'el proveedor repetido no conservó sus condiciones');
SELECT pg_temp.expect((SELECT count(*) = 2 FROM public.product WHERE id IN (:'both_product', :'only_product') AND default_supplier_id = :'target'), 'el proveedor preferido no se actualizó');
SELECT pg_temp.expect((SELECT pricelist_id = :'pricelist' AND active FROM public.partner_pricelist WHERE partner_id = :'target'), 'no se heredó la lista de precios');
SELECT pg_temp.expect((SELECT parent_id = :'target' FROM public.partner WHERE id = :'child'), 'no se movió el contacto hijo');
SELECT pg_temp.expect((SELECT parent_id IS NULL AND email = 'dup@example.test' AND phone = '5512345678' AND city = 'CDMX'
    AND comment = E'nota destino\nnota origen' AND credit_limit = 100 FROM public.partner WHERE id = :'target'), 'los datos del destino no quedaron bien');

RESET ROLE;
SELECT pg_temp.expect((SELECT active = false AND email IS NULL FROM public.partner WHERE id = :'source')
    AND NOT EXISTS (SELECT 1 FROM public.rel_partner_company WHERE partner_id = :'source' AND is_active), 'el origen no quedó retirado');
SELECT pg_temp.expect((SELECT source_snapshot ->> 'email' = 'dup@example.test' AND description = 'Cafe Centro → Café del Centro'
    AND created_by = :'owner' FROM public.partner_merge WHERE source_partner_id = :'source'), 'falta el registro de la fusión');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.audit_log WHERE table_name = 'partner_merge' AND company_id = :'company'), 'la fusión no llegó a la bitácora');

SET LOCAL ROLE authenticated;
SELECT pg_temp.expect(pg_temp.fails(:'merge_sql', '22023'), 'se puede fusionar dos veces');
SELECT pg_temp.expect(pg_temp.fails('DELETE FROM public.partner_merge', '42501'), 'el cliente puede borrar el registro');

-- Un contacto compartido: solo cambia lo de esta empresa.
SELECT public.merge_partner(:'company', :'shared', :'target') \g /dev/null
RESET ROLE;
SELECT pg_temp.expect((SELECT partner_id = :'shared' FROM public.order WHERE company_id = :'other_company'), 'se movió la orden de otra empresa');
SELECT pg_temp.expect((SELECT active AND email = 'shared@example.test' FROM public.partner WHERE id = :'shared')
    AND (SELECT is_active FROM public.rel_partner_company WHERE partner_id = :'shared' AND company_id = :'other_company'), 'la otra empresa perdió su contacto');

SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.partner_merge), 'un member ve el registro de fusiones');

RESET ROLE;
ROLLBACK;
\echo '✓ fusión de contactos: referencias clasificadas, permisos y movimiento de datos'
