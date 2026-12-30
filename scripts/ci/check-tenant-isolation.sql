-- Prueba de aislamiento entre empresas (TRY-138) y de identidad por correo (TRY-139). La corre check-migrations.sh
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

INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (:'owner', 'owner@example.test', now()), (:'member', 'member@example.test', now());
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
INSERT INTO auth.users (id, email, email_confirmed_at)
VALUES (:'outsider', 'outsider@example.test', now()), (:'contact', 'contact@example.test', now());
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

-- Tablas grandes que resuelven la empresa una vez por consulta (TRY-148).
INSERT INTO public.product (company_id, name) VALUES (:'company', 'Producto');
INSERT INTO public.order (company_id, partner_id, order_type) VALUES (:'company', :'contact_partner', 'sale') RETURNING id AS draft_order \gset
INSERT INTO public.order_line (order_id, description, quantity, unit_price) VALUES (:'draft_order', 'Línea', 1, 10);
-- Filas visibles de cada una; sin permisos debe dar cero en todas.
CREATE FUNCTION pg_temp.visible(p_company UUID, p_order UUID) RETURNS INT[] LANGUAGE sql AS $$
    SELECT ARRAY[
        (SELECT count(*) FROM public.order WHERE id = p_order),
        (SELECT count(*) FROM public.order_line WHERE order_id = p_order),
        (SELECT count(*) FROM public.product WHERE company_id = p_company),
        (SELECT count(*) FROM public.project_task WHERE company_id = p_company),
        (SELECT least(count(*), 1) FROM public.audit_log WHERE company_id = p_company)
    ]::INT[];
$$;
GRANT EXECUTE ON FUNCTION pg_temp.visible(UUID, UUID) TO authenticated;
SELECT pg_temp.expect(pg_temp.visible(:'company', :'draft_order') = '{1,1,1,1,1}', 'el owner no ve sus tablas');

SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(public.user_belongs_to_company(:'company') AND public.is_company_member(:'company')
    AND NOT public.is_company_admin(:'company'), 'el rol member no tiene el acceso esperado');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.project WHERE company_id = :'company'), 'el miembro no ve los proyectos');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner WHERE id = :'contact_partner'), 'el miembro no ve los contactos');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner WHERE id = :'owner_partner'), 'el miembro no ve a su equipo');
-- Contactos y relaciones resuelven la empresa una vez por consulta (TRY-150).
SELECT pg_temp.expect((SELECT count(*) = 3 FROM public.rel_partner_company WHERE company_id = :'company'), 'el miembro no ve las relaciones de su empresa');
SELECT pg_temp.expect(pg_temp.denied(format('INSERT INTO public.rel_partner_company (partner_id, company_id, role) VALUES (%L, %L, ''admin'')', :'contact_partner', :'company')), 'un miembro crea relaciones');
SELECT pg_temp.expect(pg_temp.visible(:'company', :'draft_order') = '{1,1,1,1,0}', 'el miembro no ve las tablas del equipo, o ve la bitácora');
SELECT pg_temp.expect((SELECT array_agg(id) FROM public.my_company_ids() id WHERE id = :'company') = ARRAY[:'company'::uuid]
    AND NOT EXISTS (SELECT 1 FROM public.my_admin_company_ids() id WHERE id = :'company'), 'my_company_ids no coincide con el rol');
SELECT pg_temp.expect(public.set_project_task_status(:'task', 'in_progress'), 'el miembro no puede cambiar el estado de la tarea');

-- Alguien de fuera no ve ni cambia nada.
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(NOT public.user_belongs_to_company(:'company'), 'un usuario ajeno cuenta como miembro');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.project WHERE company_id = :'company'), 'un usuario ajeno ve proyectos');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner), 'un usuario ajeno ve contactos que no son suyos');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.rel_partner_company WHERE company_id = :'company'), 'un usuario ajeno ve relaciones de la empresa');
SELECT pg_temp.expect(pg_temp.denied(format('INSERT INTO public.rel_partner_company (partner_id, company_id, role) VALUES (%L, %L, ''admin'')', :'contact_partner', :'company')), 'un usuario ajeno crea relaciones');
SELECT pg_temp.expect(pg_temp.visible(:'company', :'draft_order') = '{0,0,0,0,0}', 'un usuario ajeno ve tablas de la empresa');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.set_project_status(%L, ''paused'')', :'project')), 'un usuario ajeno cambia proyectos');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.set_project_task_status(%L, ''completed'')', :'task')), 'un usuario ajeno cambia tareas');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.recompute_project_order_amounts(%L)', :'project')), 'el recálculo interno está expuesto');

-- Un contacto con cuenta propia tampoco: solo ve su propio registro.
SELECT pg_temp.login(:'contact');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner WHERE id = :'contact_partner' AND user_id = :'contact'), 'el contacto no ve su propio registro');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner), 'el contacto ve otros contactos');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.rel_partner_company WHERE company_id = :'company'), 'el contacto no ve solo su propia relación');
SELECT pg_temp.expect(pg_temp.visible(:'company', :'draft_order') = '{0,0,0,0,0}', 'un contacto ve tablas de la empresa');
SELECT pg_temp.expect(NOT public.user_belongs_to_company(:'company') AND NOT public.is_company_member(:'company')
    AND NOT public.is_company_admin(:'company') AND NOT public.is_company_owner_user(:'company'), 'un contacto cuenta como miembro');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.project WHERE company_id = :'company'), 'un contacto ve proyectos');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.set_project_status(%L, ''paused'')', :'project')), 'un contacto cambia proyectos');

-- ── RPC de RR. HH. por id (TRY-140) ────────────────────────────────────────
-- El contacto es empleado con un recibo, pero no del equipo: conserva lo suyo. Alguien de fuera no obtiene nada.
RESET ROLE;
INSERT INTO public.employee (company_id, partner_id) VALUES (:'company', :'contact_partner') RETURNING id AS employee \gset
INSERT INTO public.payroll_period (company_id, name, start_date, end_date, fiscal_year, status)
VALUES (:'company', 'Quincena', '2026-12-01', '2026-12-15', 2026, 'draft') RETURNING id AS period \gset
INSERT INTO public.payroll_slip (company_id, period_id, employee_id) VALUES (:'company', :'period', :'employee');
SET LOCAL ROLE authenticated;

SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(public.payroll_period_status(:'period') = 'draft', 'el equipo no obtiene el estado del periodo');
SELECT pg_temp.expect(public.hr_count_leave_days(:'employee', '2026-12-07', '2026-12-11') = 5, 'el equipo no puede contar días de permiso');
SELECT pg_temp.login(:'contact');
SELECT pg_temp.expect(public.payroll_period_status(:'period') = 'draft', 'el empleado no obtiene el estado de su propio periodo');
SELECT pg_temp.expect(public.hr_count_leave_days(:'employee', '2026-12-07', '2026-12-11') = 5, 'el empleado no puede contar sus días de permiso');
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(public.payroll_period_status(:'period') IS NULL, 'un usuario ajeno ve el estado de un periodo de nómina');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.hr_count_leave_days(%L, ''2026-12-07'', ''2026-12-11'')', :'employee')), 'un usuario ajeno consulta el calendario de un empleado');

-- ── Identidad por correo verificado (TRY-139) ───────────────────────────────
\set pending  '00000000-0000-4000-8000-0000000000d1'
\set newcomer '00000000-0000-4000-8000-0000000000d2'

-- Un correo sin confirmar no toma el contacto; al confirmarlo, sí.
SELECT pg_temp.login(:'owner');
SELECT (public.create_partner_for_company(:'company', '{"name":"Por confirmar","email":"pending@example.test"}')).id AS pending_partner \gset
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
INSERT INTO auth.users (id, email) VALUES (:'pending', 'Pending@example.test');
SELECT pg_temp.expect((SELECT user_id IS NULL FROM public.partner WHERE id = :'pending_partner'), 'un correo sin confirmar tomó un contacto existente');

-- La invitación enviada antes de confirmar espera a la persona.
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'pending@example.test', 'member') AS pending_invitation \gset
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
UPDATE auth.users SET email_confirmed_at = now() WHERE id = :'pending';
SELECT pg_temp.expect((SELECT user_id = :'pending' FROM public.partner WHERE id = :'pending_partner'), 'al confirmar el correo no se enlazó el contacto');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.rel_partner_company r JOIN public.company c ON c.id = r.company_id
    WHERE r.partner_id = :'pending_partner' AND r.role = 'owner' AND r.relationship_type = 'team' AND c.is_personal), 'al confirmar no se creó la empresa personal');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'pending');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.get_my_invitations() WHERE relationship_id = :'pending_invitation'), 'la persona no ve la invitación previa a confirmar');

-- Repetir la confirmación no duplica nada.
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
UPDATE auth.users SET email_confirmed_at = NULL WHERE id = :'pending';
UPDATE auth.users SET email_confirmed_at = now() WHERE id = :'pending';
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.company WHERE created_by = :'pending'), 'confirmar dos veces duplicó la empresa personal');

-- Registro sin contacto previo: contacto y empresa personal, como siempre.
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (:'newcomer', 'newcomer@example.test', now());
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner p JOIN public.rel_partner_company r ON r.partner_id = p.id
    WHERE p.user_id = :'newcomer' AND r.role = 'owner' AND r.is_default), 'el registro normal no creó contacto y empresa');

-- Escribir el correo de otra persona en el propio perfil no da su identidad.
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'outsider');
UPDATE public.partner SET email = 'victim@example.test' WHERE user_id = :'outsider';
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'victim@example.test', 'admin') AS victim_invitation \gset
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.get_my_invitations()), 'un correo sin verificar recibió la invitación de otra persona');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.respond_to_invitation(%L, true)', :'victim_invitation')), 'un usuario aceptó la invitación de otra persona');

-- Quien ya tiene cuenta recibe la invitación por su correo de acceso, aunque edite el de su perfil.
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'outsider@example.test', 'member') AS outsider_invitation \gset
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.get_my_invitations() WHERE relationship_id = :'outsider_invitation'), 'la invitación no llegó al correo verificado');

-- Una invitación no usa el contacto de otra empresa.
SELECT pg_temp.login(:'newcomer');
SELECT r.company_id AS other_company FROM public.rel_partner_company r JOIN public.partner p ON p.id = r.partner_id
WHERE p.user_id = :'newcomer' \gset
SELECT (public.create_partner_for_company(:'other_company', '{"name":"Ajeno","email":"shared@example.test"}')).id AS other_contact \gset
SELECT pg_temp.login(:'owner');
SELECT public.invite_partner_by_email(:'company', 'shared@example.test', 'member') AS shared_invitation \gset
RESET ROLE;
SELECT pg_temp.expect((SELECT partner_id <> :'other_contact' FROM public.rel_partner_company WHERE id = :'shared_invitation'), 'la invitación quedó en el contacto de otra empresa');

-- Al registrarse, se enlaza un solo contacto y conserva las invitaciones de los demás.
\set shared '00000000-0000-4000-8000-0000000000d3'
SELECT set_config('request.jwt.claims', '{}', true) \g /dev/null
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES (:'shared', 'shared@example.test', now());
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'shared');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.get_my_invitations() WHERE relationship_id = :'shared_invitation'), 'se perdió una invitación al registrarse');

-- El historial de la tienda también usa el correo verificado.
RESET ROLE;
UPDATE public.company SET slug = 'tienda-prueba' WHERE id = :'company';
INSERT INTO public.storefront_settings (company_id, is_active) VALUES (:'company', true)
ON CONFLICT (company_id) DO UPDATE SET is_active = true;
INSERT INTO public.order (company_id, partner_id, order_type, origin, customer_email)
VALUES (:'company', :'contact_partner', 'sale', 'storefront', 'victim@example.test'),
       (:'company', :'contact_partner', 'sale', 'storefront', 'member@example.test');
SET LOCAL ROLE authenticated;
SELECT pg_temp.login(:'outsider');
SELECT pg_temp.expect(jsonb_array_length(public.get_storefront_my_orders('tienda-prueba') -> 'orders') = 0, 'un usuario ve los pedidos de otra persona');
SELECT pg_temp.login(:'member');
SELECT pg_temp.expect(jsonb_array_length(public.get_storefront_my_orders('tienda-prueba') -> 'orders') = 1, 'el cliente no ve sus propios pedidos');

-- ── Verificación en dos pasos (TRY-113) ─────────────────────────────────────
CREATE FUNCTION pg_temp.login_aal(p_user UUID, p_aal TEXT) RETURNS VOID LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;
RESET ROLE;
GRANT EXECUTE ON FUNCTION pg_temp.login_aal(UUID, TEXT) TO authenticated;

-- Un registro a medias (sin confirmar el código) no cambia nada.
INSERT INTO auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
VALUES (gen_random_uuid(), :'owner', 'totp', 'unverified', now(), now());
SET LOCAL ROLE authenticated;
SELECT pg_temp.login_aal(:'owner', 'aal1');
SELECT pg_temp.expect(public.is_company_admin(:'company'), 'un dispositivo sin confirmar bloqueó al owner');

-- Con el dispositivo confirmado, la contraseña sola no da acceso a nada.
RESET ROLE;
UPDATE auth.mfa_factors SET status = 'verified' WHERE user_id = :'owner';
SET LOCAL ROLE authenticated;
SELECT pg_temp.login_aal(:'owner', 'aal1');
SELECT pg_temp.expect(NOT public.user_belongs_to_company(:'company') AND NOT public.is_company_member(:'company')
    AND NOT public.is_company_admin(:'company') AND NOT public.is_company_owner_user(:'company'), 'sin el código, la sesión conserva la membresía');
SELECT pg_temp.expect(public.current_user_partner_row_id() IS NULL, 'sin el código, la sesión conserva su identidad');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.partner), 'sin el código se leen contactos');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.rel_partner_company), 'sin el código se leen relaciones');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.project), 'sin el código se leen proyectos');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.order), 'sin el código se leen órdenes');
SELECT pg_temp.expect((SELECT count(*) = 0 FROM public.company WHERE id = :'company'), 'sin el código se lee la empresa');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.set_project_status(%L, ''paused'')', :'project')), 'sin el código se cambian proyectos');
SELECT pg_temp.expect(pg_temp.denied(format('SELECT public.leave_company(%L)', :'company')), 'sin el código se puede salir de la empresa');
SELECT pg_temp.expect(pg_temp.denied('SELECT public.session_mfa_satisfied()'), 'la función interna está expuesta');

-- Un token sin `aal` tampoco pasa; con el código, todo vuelve.
SELECT pg_temp.login(:'owner');
SELECT pg_temp.expect(NOT public.is_company_admin(:'company'), 'un token sin nivel conserva el acceso');
SELECT pg_temp.login_aal(:'owner', 'aal2');
SELECT pg_temp.expect(public.is_company_owner_user(:'company') AND public.user_belongs_to_company(:'company'), 'con el código, el owner no recupera el acceso');
SELECT pg_temp.expect((SELECT count(*) = 1 FROM public.partner WHERE user_id = :'owner'), 'con el código no se lee el propio perfil');

-- El dispositivo de una persona no afecta a los demás.
SELECT pg_temp.login_aal(:'member', 'aal1');
SELECT pg_temp.expect(public.is_company_member(:'company'), 'la verificación del owner bloqueó a otro miembro');

RESET ROLE;
ROLLBACK;
\echo '✓ aislamiento entre empresas: equipo, contactos y usuarios ajenos'
