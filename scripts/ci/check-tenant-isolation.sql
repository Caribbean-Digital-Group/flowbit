-- Prueba de aislamiento entre empresas (TRY-138). La corre check-migrations.sh
-- sobre la base ya migrada, con el rol `authenticated` y RLS activo.
-- Todo ocurre en una transacción que se revierte: no deja datos.
\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\pset format unaligned

BEGIN;

-- Supabase Cloud concede estos permisos por defecto; el acceso real lo decide RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO authenticated;

CREATE FUNCTION pg_temp.login(p_user UUID) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

CREATE FUNCTION pg_temp.expect(p_ok BOOLEAN, p_label TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_ok IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Aislamiento entre empresas: %', p_label;
    END IF;
END;
$$;

-- Verdadero solo si la sentencia falla por permisos (42501).
CREATE FUNCTION pg_temp.denied(p_sql TEXT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE p_sql;
    RETURN false;
EXCEPTION WHEN insufficient_privilege THEN
    RETURN true;
END;
$$;

-- Las funciones nuevas nacen sin EXECUTE para PUBLIC (TRY-65), también las temporales.
GRANT EXECUTE ON FUNCTION pg_temp.login(UUID), pg_temp.expect(BOOLEAN, TEXT), pg_temp.denied(TEXT) TO authenticated;

\set owner    '00000000-0000-4000-8000-0000000000a1'
\set member   '00000000-0000-4000-8000-0000000000a2'
\set outsider '00000000-0000-4000-8000-0000000000b1'
\set contact  '00000000-0000-4000-8000-0000000000c1'

INSERT INTO auth.users (id, email) VALUES (:'owner', 'owner@example.test'), (:'member', 'member@example.test');
SELECT r.company_id AS company, r.partner_id AS owner_partner
FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id
WHERE p.user_id = :'owner' \gset

SET LOCAL ROLE authenticated;

-- El owner invita a un miembro, da de alta un contacto y crea un proyecto con una tarea.
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'member@example.test', 'member') AS invitation \gset
SELECT (public.create_partner_for_company(:'company', '{"name":"Contacto","email":"contact@example.test"}')).id AS contact_partner \gset
INSERT INTO public.project (company_id, name, responsible_partner_id)
VALUES (:'company', 'Proyecto', :'owner_partner') RETURNING id AS project \gset
INSERT INTO public.project_task (company_id, project_id, name)
VALUES (:'company', :'project', 'Tarea') RETURNING id AS task \gset

SELECT pg_temp.login(:'member');
SELECT public.respond_to_invitation(:'invitation', true) \g /dev/null

RESET ROLE;
INSERT INTO auth.users (id, email) VALUES (:'outsider', 'outsider@example.test'), (:'contact', 'contact@example.test');
SET LOCAL ROLE authenticated;

-- El equipo conserva su acceso.
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(public.user_belongs_to_company(:'company') AND public.is_company_admin(:'company')
    AND public.is_company_owner_user(:'company'), 'el owner perdió el acceso a su empresa');
SELECT pg_temp.expect(public.set_project_status(:'project', 'in_progress'), 'el owner no puede cambiar el estado del proyecto');
-- El trigger de órdenes sigue recalculando los montos del proyecto.
INSERT INTO public.order (company_id, partner_id, order_type, project_id, order_state, amount_total)
VALUES (:'company', :'contact_partner', 'sale', :'project', 'posted', 100);
SELECT pg_temp.expect((SELECT income_amount = 100 FROM public.project WHERE id = :'project'), 'la orden no actualiza los montos del proyecto');

SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(public.user_belongs_to_company(:'company') AND public.is_company_member(:'company')
    AND NOT public.is_company_admin(:'company'), 'el rol member no tiene el acceso esperado');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.project WHERE company_id = :'company'), 'el miembro no ve los proyectos');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner WHERE id = :'contact_partner'), 'el miembro no ve los contactos');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner WHERE id = :'owner_partner'), 'el miembro no ve a su equipo');
SELECT pg_temp.expect(public.set_project_task_status(:'task', 'in_progress'), 'el miembro no puede cambiar el estado de la tarea');

-- Alguien de fuera no ve ni cambia nada.
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(NOT public.user_belongs_to_company(:'company'), 'un usuario ajeno cuenta como miembro');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.project WHERE company_id = :'company'), 'un usuario ajeno ve proyectos');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner), 'un usuario ajeno ve contactos que no son suyos');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.set_project_status(%L, ''paused'')', :'project')), 'un usuario ajeno cambia proyectos');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.set_project_task_status(%L, ''completed'')', :'task')), 'un usuario ajeno cambia tareas');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.recompute_project_order_amounts(%L)', :'project')), 'el recálculo interno está expuesto');

-- Un contacto con cuenta propia tampoco: solo ve su propio registro.
SELECT pg_temp.login(:'contact');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner WHERE id = :'contact_partner' AND user_id = :'contact'), 'el contacto no ve su propio registro');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner), 'el contacto ve otros contactos');
SELECT pg_temp.expect(NOT public.user_belongs_to_company(:'company') AND NOT public.is_company_member(:'company')
    AND NOT public.is_company_admin(:'company') AND NOT public.is_company_owner_user(:'company'), 'un contacto cuenta como miembro');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.project WHERE company_id = :'company'), 'un contacto ve proyectos');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.set_project_status(%L, ''paused'')', :'project')), 'un contacto cambia proyectos');

ROLLBACK;
\echo '✓ aislamiento entre empresas: equipo, contactos y usuarios ajenos'
