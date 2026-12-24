-- ═══════════════════════════════════════════════════════════════════
-- Bitácora de auditoría transversal (TRY-24)
--
-- Hasta ahora solo se guardaba `created_by` / `updated_by`: se sabía quién
-- tocó un registro por última vez, pero no qué cambió. Esta migración agrega:
--
--   1. `audit_log`: un renglón por alta, cambio o borrado, con solo los campos
--      que cambiaron (antes → después). Es de solo lectura para owner/admin.
--   2. `audit_row_change()`: trigger genérico y reutilizable. Se aplica a las
--      tablas sensibles con dos argumentos opcionales:
--        TG_ARGV[0] = columnas protegidas (CURP, NSS, CLABE…): se registra que
--                     cambiaron, nunca su valor.
--        TG_ARGV[1] = columnas derivadas que no aportan (existencias,
--                     costo promedio…): no generan renglón.
--   3. `v_audit_log`: la bitácora con el nombre de quien hizo el cambio.
--
-- Reglas:
--   * La bitácora nunca rompe la operación del ERP: si el registro falla, se
--     emite un WARNING y la transacción sigue (igual que `valle_xp_event`).
--   * Nadie la escribe desde el cliente: no hay políticas INSERT/UPDATE/DELETE.
--   * Es una tabla de eventos inmutable: no lleva `active` ni `updated_*`.
--
-- Documentación: docs/audit-log.md
-- ═══════════════════════════════════════════════════════════════════

-- ═══════════════════════════════════════════════════════════════════
-- 1. Tabla
-- ═══════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.audit_log (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id   UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    -- Tabla y registro afectados
    table_name   TEXT NOT NULL,
    record_id    UUID NOT NULL,
    -- Nombre legible del registro al momento del cambio (folio, nombre…)
    record_label TEXT,

    -- insert | update | delete
    action       TEXT NOT NULL,
    -- update: { campo: { old, new } }; campo protegido: { campo: { redacted: true } }
    -- delete: { campo: { old } } con los valores que tenía; insert: NULL
    changes      JSONB,

    -- NULL = cambio del sistema (webhook, tarea programada, service_role)
    actor_id     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT audit_log_action CHECK (action IN ('insert', 'update', 'delete'))
);

COMMENT ON TABLE public.audit_log IS
  'Bitácora de auditoría (TRY-24): quién cambió qué y cuándo. La escribe solo el trigger audit_row_change(); la leen owner/admin.';

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_audit_log_company_created
    ON public.audit_log (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_record
    ON public.audit_log (table_name, record_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_actor
    ON public.audit_log (actor_id);

-- ═══════════════════════════════════════════════════════════════════
-- 2. RLS — solo owner/admin leen. Sin políticas de escritura.
-- ═══════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS audit_log_select_admin ON public.audit_log;
CREATE POLICY audit_log_select_admin ON public.audit_log
    FOR SELECT TO authenticated
    USING (public.is_company_admin(company_id));

REVOKE ALL ON public.audit_log FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.audit_log FROM authenticated;
GRANT SELECT ON public.audit_log TO authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 3. Trigger genérico
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.audit_row_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_redacted TEXT[] := '{}';
    v_ignored  TEXT[] := ARRAY['created_at', 'created_by', 'updated_at', 'updated_by'];
    v_old      JSONB;
    v_new      JSONB;
    v_row      JSONB;
    v_changes  JSONB;
    v_key      TEXT;
    v_company  UUID;
    v_record   UUID;
BEGIN
    BEGIN
        IF TG_NARGS > 0 AND TG_ARGV[0] <> '' THEN
            v_redacted := string_to_array(TG_ARGV[0], ',');
        END IF;
        IF TG_NARGS > 1 AND TG_ARGV[1] <> '' THEN
            v_ignored := v_ignored || string_to_array(TG_ARGV[1], ',');
        END IF;

        IF TG_OP IN ('UPDATE', 'DELETE') THEN v_old := to_jsonb(OLD); END IF;
        IF TG_OP IN ('INSERT', 'UPDATE') THEN v_new := to_jsonb(NEW); END IF;
        v_row := COALESCE(v_new, v_old);

        v_company := NULLIF(v_row ->> 'company_id', '')::UUID;
        v_record  := NULLIF(v_row ->> 'id', '')::UUID;
        IF v_company IS NULL OR v_record IS NULL THEN
            RETURN NULL;
        END IF;

        IF TG_OP = 'UPDATE' THEN
            v_changes := '{}'::JSONB;
            FOR v_key IN SELECT jsonb_object_keys(v_new) LOOP
                CONTINUE WHEN v_key = ANY (v_ignored);
                CONTINUE WHEN (v_new -> v_key) IS NOT DISTINCT FROM (v_old -> v_key);
                IF v_key = ANY (v_redacted) THEN
                    v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('redacted', true));
                ELSE
                    v_changes := v_changes || jsonb_build_object(
                        v_key, jsonb_build_object('old', v_old -> v_key, 'new', v_new -> v_key));
                END IF;
            END LOOP;
            -- Solo cambiaron columnas ignoradas: no hay nada que contar.
            IF v_changes = '{}'::JSONB THEN
                RETURN NULL;
            END IF;
        ELSIF TG_OP = 'DELETE' THEN
            SELECT jsonb_object_agg(
                       e.key,
                       CASE WHEN e.key = ANY (v_redacted)
                            THEN jsonb_build_object('redacted', true)
                            ELSE jsonb_build_object('old', e.value) END)
              INTO v_changes
              FROM jsonb_each(v_old) AS e
             WHERE NOT (e.key = ANY (v_ignored))
               AND e.value <> 'null'::JSONB;
        END IF;

        INSERT INTO public.audit_log (company_id, table_name, record_id, record_label, action, changes, actor_id)
        VALUES (
            v_company,
            TG_TABLE_NAME,
            v_record,
            left(COALESCE(v_row ->> 'name', v_row ->> 'reference', v_row ->> 'description'), 200),
            lower(TG_OP),
            v_changes,
            auth.uid()
        );
    EXCEPTION WHEN OTHERS THEN
        -- La bitácora nunca debe impedir guardar una orden, un pago o una nómina.
        RAISE WARNING 'audit_row_change(%): %', TG_TABLE_NAME, SQLERRM;
    END;
    RETURN NULL;
END;
$$;

COMMENT ON FUNCTION public.audit_row_change() IS
  'Trigger AFTER genérico de la bitácora (TRY-24). ARGV[0]: columnas protegidas; ARGV[1]: columnas ignoradas. Ambas separadas por coma.';

-- Función interna: solo la ejecutan los triggers.
REVOKE ALL ON FUNCTION public.audit_row_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.audit_row_change() FROM anon, authenticated;

-- ═══════════════════════════════════════════════════════════════════
-- 4. Tablas auditadas (primera ola)
-- ═══════════════════════════════════════════════════════════════════

-- Órdenes: lecturas del cliente sobre la cotización no son cambios de negocio.
DROP TRIGGER IF EXISTS audit_order_change ON public."order";
CREATE TRIGGER audit_order_change
    AFTER INSERT OR UPDATE OR DELETE ON public."order"
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('', 'quote_viewed_at,quote_response_seen_at');

DROP TRIGGER IF EXISTS audit_order_payment_change ON public.order_payment;
CREATE TRIGGER audit_order_payment_change
    AFTER INSERT OR UPDATE OR DELETE ON public.order_payment
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- Productos: existencias y costo promedio los deriva el libro de inventario,
-- que ya es su propia bitácora (stock_move).
DROP TRIGGER IF EXISTS audit_product_change ON public.product;
CREATE TRIGGER audit_product_change
    AFTER INSERT OR UPDATE OR DELETE ON public.product
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change('', 'stock_quantity,avg_cost');

DROP TRIGGER IF EXISTS audit_expense_change ON public.expense;
CREATE TRIGGER audit_expense_change
    AFTER INSERT OR UPDATE OR DELETE ON public.expense
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- Datos privados del empleado: identificadores y cuentas se registran sin valor.
DROP TRIGGER IF EXISTS audit_employee_private_change ON public.employee_private;
CREATE TRIGGER audit_employee_private_change
    AFTER INSERT OR UPDATE OR DELETE ON public.employee_private
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change(
        'curp,nss,birth_date,bank_clabe,bank_account,emergency_contact_phone,hr_notes,cfdi_tax_zip', '');

DROP TRIGGER IF EXISTS audit_hr_salary_change ON public.hr_salary;
CREATE TRIGGER audit_hr_salary_change
    AFTER INSERT OR UPDATE OR DELETE ON public.hr_salary
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

DROP TRIGGER IF EXISTS audit_payroll_period_change ON public.payroll_period;
CREATE TRIGGER audit_payroll_period_change
    AFTER INSERT OR UPDATE OR DELETE ON public.payroll_period
    FOR EACH ROW EXECUTE FUNCTION public.audit_row_change();

-- ═══════════════════════════════════════════════════════════════════
-- 5. Vista con el nombre de quien hizo el cambio
--    security_invoker: respeta el RLS de audit_log (solo owner/admin).
-- ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE VIEW public.v_audit_log
WITH (security_invoker = true)
AS
SELECT
    al.id,
    al.company_id,
    al.table_name,
    al.record_id,
    al.record_label,
    al.action,
    al.changes,
    al.actor_id,
    al.created_at,
    (SELECT COALESCE(NULLIF(trim(ap.name), ''), ap.email)
       FROM public.partner ap
      WHERE al.actor_id IS NOT NULL AND ap.user_id = al.actor_id
      ORDER BY ap.created_at
      LIMIT 1) AS actor_name
FROM public.audit_log al;

COMMENT ON VIEW public.v_audit_log IS
  'audit_log con el nombre de quien hizo el cambio (TRY-24). Hereda el RLS: solo owner/admin.';

GRANT SELECT ON public.v_audit_log TO authenticated;
