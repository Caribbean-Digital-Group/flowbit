-- ════════════════════════════════════════════════════════════════════════════
-- Notificaciones por correo por empresa (TRY-35)
-- ════════════════════════════════════════════════════════════════════════════
-- Hasta ahora todos los avisos vivían en la campana del panel. Esta migración
-- agrega avisos por correo, opcionales y por empresa:
--
--   1. notification_settings — una fila por empresa (patrón de sales_settings).
--      Activación, eventos elegidos, destinatarios y servidor de correo
--      ('platform' = servidor de Flowbit por variables de entorno; 'smtp' = SMTP
--      propio de la empresa). La leen y escriben solo owner/admin.
--   2. notification_smtp_secret — contraseña SMTP CIFRADA en el servidor
--      (AES-256-GCM, NOTIFICATIONS_ENCRYPTION_KEY). Sin acceso para
--      authenticated: solo la escriben save_notification_smtp_password y la
--      leen los RPC de servicio. Nunca vuelve al navegador.
--   3. notification_outbox — cola e historial de envíos. La llenan triggers;
--      la despacha el servidor (/api/notifications/dispatch) con service_role.
--   4. Triggers sobre order_payment, approval_request y expense. Cada uno
--      traga sus errores: un aviso nunca rompe un cobro, un gasto o una
--      aprobación (mismo criterio que la experiencia de Valle Bit).
--
-- Los correos no llevan datos privados: nada de RR. HH. ni nómina, y las
-- solicitudes de categorías confidenciales o de permisos de RR. HH. solo dicen
-- que hay una solicitud y enlazan al panel.
--
-- Documentación: docs/notifications.md.

-- ────────────────────────────────────────────────────────────────────────────
-- 1. notification_settings
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notification_settings (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id         UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    enabled            BOOLEAN NOT NULL DEFAULT false,
    -- Vacío = correo de la empresa (company.email).
    recipient_emails   TEXT[]  NOT NULL DEFAULT '{}',
    enabled_events     TEXT[]  NOT NULL DEFAULT ARRAY[
                           'payment_received', 'approval_submitted', 'approval_decided', 'expense_created'
                       ]::TEXT[],

    delivery_mode      TEXT    NOT NULL DEFAULT 'platform',
    smtp_host          TEXT,
    smtp_port          INTEGER,
    smtp_security      TEXT    NOT NULL DEFAULT 'starttls',
    smtp_username      TEXT,
    smtp_from_email    TEXT,
    smtp_from_name     TEXT,
    reply_to           TEXT,

    active             BOOLEAN DEFAULT true,
    created_at         TIMESTAMPTZ DEFAULT now(),
    updated_at         TIMESTAMPTZ DEFAULT now(),
    created_by         UUID REFERENCES auth.users(id),
    updated_by         UUID REFERENCES auth.users(id),

    CONSTRAINT notification_settings_company_key UNIQUE (company_id),
    CONSTRAINT notification_settings_mode_chk CHECK (delivery_mode IN ('platform', 'smtp')),
    CONSTRAINT notification_settings_security_chk CHECK (smtp_security IN ('ssl', 'starttls', 'none')),
    CONSTRAINT notification_settings_port_chk CHECK (smtp_port IS NULL OR smtp_port BETWEEN 1 AND 65535),
    CONSTRAINT notification_settings_recipients_chk CHECK (cardinality(recipient_emails) <= 10),
    CONSTRAINT notification_settings_events_chk CHECK (enabled_events <@ ARRAY[
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid'
    ]::TEXT[]),
    -- Con SMTP propio, el servidor y el remitente son obligatorios.
    CONSTRAINT notification_settings_smtp_chk CHECK (
        delivery_mode <> 'smtp'
        OR (NULLIF(btrim(COALESCE(smtp_host, '')), '') IS NOT NULL
            AND smtp_port IS NOT NULL
            AND NULLIF(btrim(COALESCE(smtp_from_email, '')), '') IS NOT NULL)
    )
);

COMMENT ON TABLE public.notification_settings IS
    'Avisos por correo de la empresa (TRY-35). Una fila por empresa; sin fila = avisos apagados.';
COMMENT ON COLUMN public.notification_settings.recipient_emails IS
    'Destinatarios. Vacío = correo de la empresa (company.email).';
COMMENT ON COLUMN public.notification_settings.delivery_mode IS
    'platform = servidor de correo de Flowbit (variables NOTIFICATIONS_SMTP_*); smtp = SMTP propio de la empresa.';

ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_notification_settings_updated_at ON public.notification_settings;
CREATE TRIGGER update_notification_settings_updated_at
    BEFORE UPDATE ON public.notification_settings
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_notification_settings_company ON public.notification_settings(company_id);
CREATE INDEX IF NOT EXISTS idx_notification_settings_active  ON public.notification_settings(active);

-- Solo owner/admin: la fila incluye el servidor y el usuario SMTP de la empresa.
DROP POLICY IF EXISTS notification_settings_admin_select ON public.notification_settings;
CREATE POLICY notification_settings_admin_select ON public.notification_settings
    FOR SELECT TO authenticated
    USING (public.is_company_admin(company_id));

DROP POLICY IF EXISTS notification_settings_admin_insert ON public.notification_settings;
CREATE POLICY notification_settings_admin_insert ON public.notification_settings
    FOR INSERT TO authenticated
    WITH CHECK (public.is_company_admin(company_id));

DROP POLICY IF EXISTS notification_settings_admin_update ON public.notification_settings;
CREATE POLICY notification_settings_admin_update ON public.notification_settings
    FOR UPDATE TO authenticated
    USING (public.is_company_admin(company_id))
    WITH CHECK (public.is_company_admin(company_id));

-- Sin DELETE: para dejar de recibir avisos se apaga `enabled`.
REVOKE ALL ON public.notification_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.notification_settings TO authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 2. notification_smtp_secret (contraseña SMTP cifrada)
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notification_smtp_secret (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id          UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,
    -- Formato v1:<iv>:<tag>:<ciphertext> (base64url). La llave vive solo en el servidor.
    password_ciphertext TEXT NOT NULL,

    active              BOOLEAN DEFAULT true,
    created_at          TIMESTAMPTZ DEFAULT now(),
    updated_at          TIMESTAMPTZ DEFAULT now(),
    created_by          UUID REFERENCES auth.users(id),
    updated_by          UUID REFERENCES auth.users(id),

    CONSTRAINT notification_smtp_secret_company_key UNIQUE (company_id)
);

COMMENT ON TABLE public.notification_smtp_secret IS
    'Contraseña SMTP cifrada por empresa (TRY-35). Sin acceso para authenticated: la leen solo los RPC de servicio.';

ALTER TABLE public.notification_smtp_secret ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_notification_smtp_secret_updated_at ON public.notification_smtp_secret;
CREATE TRIGGER update_notification_smtp_secret_updated_at
    BEFORE UPDATE ON public.notification_smtp_secret
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_notification_smtp_secret_company ON public.notification_smtp_secret(company_id);
CREATE INDEX IF NOT EXISTS idx_notification_smtp_secret_active  ON public.notification_smtp_secret(active);

-- Sin políticas ni privilegios: nadie fuera de las funciones SECURITY DEFINER la toca.
REVOKE ALL ON public.notification_smtp_secret FROM PUBLIC, anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 3. notification_outbox (cola + historial)
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notification_outbox (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id       UUID NOT NULL REFERENCES public.company(id) ON DELETE CASCADE,

    event_type       TEXT NOT NULL,
    entity_type      TEXT,
    entity_id        UUID,
    -- {headline, amount, currency, details:[{label,value}], path}
    payload          JSONB NOT NULL DEFAULT '{}'::jsonb,
    recipients       TEXT[] NOT NULL DEFAULT '{}',

    status           TEXT NOT NULL DEFAULT 'pending',
    attempts         INTEGER NOT NULL DEFAULT 0,
    last_error       TEXT,
    delivery_mode    TEXT,
    next_attempt_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    locked_at        TIMESTAMPTZ,
    sent_at          TIMESTAMPTZ,
    -- Evita duplicados: un aviso por elemento y transición.
    dedupe_key       TEXT,

    active           BOOLEAN DEFAULT true,
    created_at       TIMESTAMPTZ DEFAULT now(),
    updated_at       TIMESTAMPTZ DEFAULT now(),
    created_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,

    CONSTRAINT notification_outbox_status_chk CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped')),
    CONSTRAINT notification_outbox_event_chk CHECK (event_type IN (
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid', 'test'
    )),
    CONSTRAINT notification_outbox_dedupe_key UNIQUE (dedupe_key)
);

COMMENT ON TABLE public.notification_outbox IS
    'Cola e historial de avisos por correo (TRY-35). La llenan triggers; la despacha el servidor con service_role.';

ALTER TABLE public.notification_outbox ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS update_notification_outbox_updated_at ON public.notification_outbox;
CREATE TRIGGER update_notification_outbox_updated_at
    BEFORE UPDATE ON public.notification_outbox
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_notification_outbox_company ON public.notification_outbox(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_active  ON public.notification_outbox(active);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_queue
    ON public.notification_outbox(next_attempt_at)
    WHERE status IN ('pending', 'sending');
CREATE INDEX IF NOT EXISTS idx_notification_outbox_platform_sent
    ON public.notification_outbox(company_id, sent_at)
    WHERE status = 'sent' AND delivery_mode = 'platform';

-- Historial visible para owner/admin; la escritura es solo de funciones del sistema.
DROP POLICY IF EXISTS notification_outbox_admin_select ON public.notification_outbox;
CREATE POLICY notification_outbox_admin_select ON public.notification_outbox
    FOR SELECT TO authenticated
    USING (public.is_company_admin(company_id));

REVOKE ALL ON public.notification_outbox FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notification_outbox TO authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 4. Encolar (interna)
-- ────────────────────────────────────────────────────────────────────────────

/** Destinatarios efectivos: la lista propia o, si está vacía, el correo de la empresa. */
CREATE OR REPLACE FUNCTION public._notification_recipients(p_company_id UUID)
RETURNS TEXT[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(
        (SELECT s.recipient_emails
         FROM public.notification_settings s
         WHERE s.company_id = p_company_id AND cardinality(s.recipient_emails) > 0),
        (SELECT ARRAY[btrim(c.email)]
         FROM public.company c
         WHERE c.id = p_company_id AND NULLIF(btrim(COALESCE(c.email, '')), '') IS NOT NULL),
        '{}'::TEXT[]
    );
$$;

REVOKE ALL ON FUNCTION public._notification_recipients(UUID) FROM PUBLIC, anon, authenticated;

/**
 * Encola un aviso si la empresa lo tiene activo. Devuelve el id o NULL.
 * Nunca lanza: un error aquí solo deja un WARNING en el log.
 */
CREATE OR REPLACE FUNCTION public._enqueue_notification(
    p_company_id  UUID,
    p_event_type  TEXT,
    p_entity_type TEXT,
    p_entity_id   UUID,
    p_payload     JSONB,
    p_dedupe_key  TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_settings   public.notification_settings%ROWTYPE;
    v_recipients TEXT[];
    v_id         UUID;
BEGIN
    SELECT * INTO v_settings
    FROM public.notification_settings s
    WHERE s.company_id = p_company_id AND s.active IS NOT FALSE;

    IF v_settings.id IS NULL OR NOT v_settings.enabled
       OR NOT (p_event_type = ANY (v_settings.enabled_events)) THEN
        RETURN NULL;
    END IF;

    v_recipients := public._notification_recipients(p_company_id);

    INSERT INTO public.notification_outbox (
        company_id, event_type, entity_type, entity_id, payload, recipients,
        status, last_error, dedupe_key, created_by, updated_by
    ) VALUES (
        p_company_id, p_event_type, p_entity_type, p_entity_id, COALESCE(p_payload, '{}'::jsonb), v_recipients,
        CASE WHEN cardinality(v_recipients) = 0 THEN 'skipped' ELSE 'pending' END,
        CASE WHEN cardinality(v_recipients) = 0
             THEN 'Sin destinatarios: agrega un correo a la empresa o a la lista de destinatarios.' END,
        p_dedupe_key, auth.uid(), auth.uid()
    )
    ON CONFLICT (dedupe_key) DO NOTHING
    RETURNING id INTO v_id;

    RETURN v_id;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING '_enqueue_notification: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public._enqueue_notification(UUID, TEXT, TEXT, UUID, JSONB, TEXT) FROM PUBLIC, anon, authenticated;

/** Quita los elementos null de un arreglo JSON (detalles opcionales del correo). */
CREATE OR REPLACE FUNCTION public._jsonb_compact(p_items JSONB)
RETURNS JSONB
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
    SELECT COALESCE(jsonb_agg(e), '[]'::jsonb)
    FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) AS e
    WHERE jsonb_typeof(e) <> 'null';
$$;

REVOKE ALL ON FUNCTION public._jsonb_compact(JSONB) FROM PUBLIC, anon, authenticated;

/** Moneda de la empresa (respaldo cuando el documento no trae moneda). */
CREATE OR REPLACE FUNCTION public._notification_company_currency(p_company_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT COALESCE(NULLIF(btrim(c.currency), ''), 'MXN') FROM public.company c WHERE c.id = p_company_id;
$$;

REVOKE ALL ON FUNCTION public._notification_company_currency(UUID) FROM PUBLIC, anon, authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 5. Triggers de eventos
-- ────────────────────────────────────────────────────────────────────────────

-- 5a. Cobros y pagos (libro order_payment). Fuera: reembolsos (monto negativo),
--     tickets de POS (uno por venta: inundarían el buzón) y el backfill.
CREATE OR REPLACE FUNCTION public.notify_on_order_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order   public."order"%ROWTYPE;
    v_partner TEXT;
    v_method  TEXT;
    v_paid    NUMERIC;
    v_balance NUMERIC;
    v_event   TEXT;
BEGIN
    IF NOT COALESCE(NEW.active, true) OR NEW.amount <= 0 OR NEW.source IN ('pos', 'backfill') THEN
        RETURN NULL;
    END IF;

    SELECT * INTO v_order FROM public."order" WHERE id = NEW.order_id;
    IF v_order.id IS NULL THEN
        RETURN NULL;
    END IF;

    v_event := CASE WHEN v_order.order_type = 'purchase' THEN 'payment_sent' ELSE 'payment_received' END;

    SELECT COALESCE(NULLIF(btrim(p.display_name), ''), p.name) INTO v_partner
    FROM public.partner p WHERE p.id = v_order.partner_id;
    v_partner := COALESCE(v_partner, NULLIF(btrim(v_order.customer_name), ''));

    SELECT pm.name INTO v_method FROM public.payment_method pm WHERE pm.id = NEW.payment_method_id;

    -- El trigger AFTER ve el pago recién insertado.
    SELECT COALESCE(SUM(op.amount), 0) INTO v_paid
    FROM public.order_payment op
    WHERE op.order_id = v_order.id AND op.active;
    v_balance := GREATEST(COALESCE(v_order.amount_total, 0) - COALESCE(v_order.amount_refunded, 0) - v_paid, 0);

    PERFORM public._enqueue_notification(
        NEW.company_id,
        v_event,
        'order',
        v_order.id,
        jsonb_build_object(
            'headline', CASE WHEN v_event = 'payment_sent'
                             THEN 'Pago registrado a ' || COALESCE(v_partner, 'proveedor')
                             ELSE 'Cobro recibido de ' || COALESCE(v_partner, 'cliente') END,
            'amount', NEW.amount,
            'currency', COALESCE(NULLIF(btrim(v_order.currency), ''), public._notification_company_currency(NEW.company_id)),
            'details', public._jsonb_compact(jsonb_build_array(
                jsonb_build_object('label', 'Orden', 'value', v_order.name),
                CASE WHEN v_partner IS NOT NULL THEN jsonb_build_object('label', CASE WHEN v_event = 'payment_sent' THEN 'Proveedor' ELSE 'Cliente' END, 'value', v_partner) END,
                CASE WHEN v_method IS NOT NULL THEN jsonb_build_object('label', 'Método de pago', 'value', v_method) END,
                CASE WHEN NULLIF(btrim(COALESCE(NEW.reference, '')), '') IS NOT NULL THEN jsonb_build_object('label', 'Referencia', 'value', NEW.reference) END,
                jsonb_build_object('label', 'Total de la orden', 'value', to_char(COALESCE(v_order.amount_total, 0), 'FM999,999,999,990.00')),
                jsonb_build_object('label', 'Saldo pendiente', 'value', to_char(v_balance, 'FM999,999,999,990.00'))
            )),
            'path', '/admin/orders/' || v_order.id
        ),
        'order_payment:' || NEW.id
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_on_order_payment: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_order_payment() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_order_payment_email ON public.order_payment;
CREATE TRIGGER notify_order_payment_email
    AFTER INSERT ON public.order_payment
    FOR EACH ROW EXECUTE FUNCTION public.notify_on_order_payment();


-- 5b. Solicitudes de aprobación: enviada (published) y resuelta (approved / rejected).
CREATE OR REPLACE FUNCTION public.notify_on_approval_request()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_status       TEXT := NEW.status::TEXT;
    v_event        TEXT;
    v_category     TEXT;
    v_confidential BOOLEAN;
    v_requester    TEXT;
    v_private      BOOLEAN;
    v_headline     TEXT;
    v_folio        TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status THEN
        RETURN NULL;
    END IF;

    IF v_status = 'published' THEN
        v_event := 'approval_submitted';
    ELSIF v_status IN ('approved', 'rejected') THEN
        v_event := 'approval_decided';
    ELSE
        RETURN NULL;
    END IF;

    SELECT c.name, COALESCE(c.confidential, false) INTO v_category, v_confidential
    FROM public.approval_category c WHERE c.id = NEW.category_id;

    SELECT COALESCE(NULLIF(btrim(p.display_name), ''), p.name) INTO v_requester
    FROM public.partner p WHERE p.id = NEW.requesting_partner_id;

    -- Confidenciales y permisos de RR. HH.: sin título, monto ni descripción.
    v_private := COALESCE(v_confidential, false) OR COALESCE(NEW.source_type, '') = 'hr_leave';
    v_folio := '#' || NEW.request_number::TEXT;

    v_headline := CASE
        WHEN v_event = 'approval_submitted' THEN 'Nueva solicitud de aprobación ' || v_folio
        WHEN v_status = 'approved' THEN 'Solicitud ' || v_folio || ' aprobada'
        ELSE 'Solicitud ' || v_folio || ' rechazada'
    END;

    PERFORM public._enqueue_notification(
        NEW.company_id,
        v_event,
        'approval_request',
        NEW.id,
        jsonb_build_object(
            'headline', v_headline,
            'amount', CASE WHEN v_private THEN NULL ELSE NEW.amount END,
            'currency', NEW.currency,
            'details', public._jsonb_compact(jsonb_build_array(
                jsonb_build_object('label', 'Folio', 'value', v_folio),
                CASE WHEN NOT v_private THEN jsonb_build_object('label', 'Asunto', 'value', NEW.title) END,
                CASE WHEN v_category IS NOT NULL THEN jsonb_build_object('label', 'Categoría', 'value', v_category) END,
                CASE WHEN v_requester IS NOT NULL THEN jsonb_build_object('label', 'Solicitante', 'value', v_requester) END,
                jsonb_build_object('label', 'Estado', 'value', CASE v_status
                    WHEN 'published' THEN 'Pendiente de aprobación'
                    WHEN 'approved' THEN 'Aprobada'
                    ELSE 'Rechazada' END),
                CASE WHEN v_event = 'approval_decided' AND NOT v_private
                          AND NULLIF(btrim(COALESCE(NEW.resolution_note, '')), '') IS NOT NULL
                     THEN jsonb_build_object('label', 'Nota', 'value', left(NEW.resolution_note, 500)) END
            )),
            'path', '/admin/approval-requests/' || NEW.id
        ),
        'approval_request:' || NEW.id || ':' || v_status || ':' || COALESCE(NEW.round, 1)
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_on_approval_request: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_approval_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_approval_request_email ON public.approval_request;
CREATE TRIGGER notify_approval_request_email
    AFTER INSERT OR UPDATE OF status ON public.approval_request
    FOR EACH ROW EXECUTE FUNCTION public.notify_on_approval_request();


-- 5c. Gastos: registrado (alta) y pagado (cambio de estado a paid).
CREATE OR REPLACE FUNCTION public.notify_on_expense()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_event    TEXT;
    v_category TEXT;
    v_partner  TEXT;
BEGIN
    IF NOT COALESCE(NEW.active, true) OR NEW.status = 'cancelled' THEN
        RETURN NULL;
    END IF;

    IF TG_OP = 'INSERT' THEN
        v_event := 'expense_created';
    ELSIF NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
        v_event := 'expense_paid';
    ELSE
        RETURN NULL;
    END IF;

    SELECT ec.name INTO v_category FROM public.expense_category ec WHERE ec.id = NEW.category_id;
    SELECT COALESCE(NULLIF(btrim(p.display_name), ''), p.name) INTO v_partner
    FROM public.partner p WHERE p.id = NEW.partner_id;

    PERFORM public._enqueue_notification(
        NEW.company_id,
        v_event,
        'expense',
        NEW.id,
        jsonb_build_object(
            'headline', CASE WHEN v_event = 'expense_paid' THEN 'Gasto pagado: ' ELSE 'Gasto registrado: ' END
                        || left(NEW.description, 120),
            'amount', COALESCE(NEW.amount, 0) + COALESCE(NEW.tax_amount, 0),
            'currency', COALESCE(NULLIF(btrim(NEW.currency), ''), public._notification_company_currency(NEW.company_id)),
            'details', public._jsonb_compact(jsonb_build_array(
                jsonb_build_object('label', 'Concepto', 'value', left(NEW.description, 200)),
                CASE WHEN v_category IS NOT NULL THEN jsonb_build_object('label', 'Categoría', 'value', v_category) END,
                CASE WHEN v_partner IS NOT NULL THEN jsonb_build_object('label', 'Proveedor', 'value', v_partner) END,
                jsonb_build_object('label', 'Fecha', 'value', to_char(NEW.expense_date, 'DD/MM/YYYY')),
                jsonb_build_object('label', 'Estado', 'value', CASE NEW.status
                    WHEN 'draft' THEN 'Borrador'
                    WHEN 'approved' THEN 'Aprobado'
                    WHEN 'paid' THEN 'Pagado'
                    ELSE NEW.status END),
                CASE WHEN NULLIF(btrim(COALESCE(NEW.reference, '')), '') IS NOT NULL
                     THEN jsonb_build_object('label', 'Referencia', 'value', NEW.reference) END
            )),
            'path', '/admin/expenses/' || NEW.id
        ),
        'expense:' || NEW.id || ':' || v_event
    );
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'notify_on_expense: % (%)', SQLERRM, SQLSTATE;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_expense() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS notify_expense_email ON public.expense;
CREATE TRIGGER notify_expense_email
    AFTER INSERT OR UPDATE OF status ON public.expense
    FOR EACH ROW EXECUTE FUNCTION public.notify_on_expense();


-- ────────────────────────────────────────────────────────────────────────────
-- 6. RPC del panel (owner/admin)
-- ────────────────────────────────────────────────────────────────────────────

/**
 * Guarda la contraseña SMTP ya cifrada por el servidor (/api/notifications/smtp-password).
 * NULL o vacío la borra. Se llama con el JWT de la persona: aquí se valida el rol.
 */
CREATE OR REPLACE FUNCTION public.save_notification_smtp_password(
    p_company_id UUID,
    p_ciphertext TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    IF NULLIF(btrim(COALESCE(p_ciphertext, '')), '') IS NULL THEN
        DELETE FROM public.notification_smtp_secret WHERE company_id = p_company_id;
        RETURN false;
    END IF;

    IF p_ciphertext NOT LIKE 'v1:%' OR length(p_ciphertext) > 4096 THEN
        RAISE EXCEPTION 'Formato de contraseña cifrada no válido' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.notification_smtp_secret (company_id, password_ciphertext, created_by, updated_by)
    VALUES (p_company_id, p_ciphertext, auth.uid(), auth.uid())
    ON CONFLICT (company_id) DO UPDATE
        SET password_ciphertext = EXCLUDED.password_ciphertext,
            updated_by = auth.uid();
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.save_notification_smtp_password(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_notification_smtp_password(UUID, TEXT) TO authenticated;

/** Indica si hay contraseña SMTP guardada (sin devolverla). */
CREATE OR REPLACE FUNCTION public.get_notification_smtp_status(p_company_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_updated TIMESTAMPTZ;
BEGIN
    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    SELECT s.updated_at INTO v_updated
    FROM public.notification_smtp_secret s WHERE s.company_id = p_company_id;

    RETURN jsonb_build_object('password_set', v_updated IS NOT NULL, 'updated_at', v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.get_notification_smtp_status(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_notification_smtp_status(UUID) TO authenticated;

/**
 * Encola un correo de prueba con la configuración guardada (aunque los avisos
 * estén apagados). Máximo 10 pruebas por hora por empresa.
 */
CREATE OR REPLACE FUNCTION public.queue_notification_test(p_company_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_recipients TEXT[];
    v_recent     INTEGER;
    v_id         UUID;
BEGIN
    IF NOT public.is_company_admin(p_company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    SELECT count(*) INTO v_recent
    FROM public.notification_outbox o
    WHERE o.company_id = p_company_id AND o.event_type = 'test'
      AND o.created_at > now() - interval '1 hour';
    IF v_recent >= 10 THEN
        RAISE EXCEPTION 'Demasiadas pruebas: espera unos minutos e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'test_rate_limited';
    END IF;

    v_recipients := public._notification_recipients(p_company_id);
    IF cardinality(v_recipients) = 0 THEN
        RAISE EXCEPTION 'Agrega un correo a la empresa o a la lista de destinatarios.'
            USING ERRCODE = '22023', HINT = 'no_recipients';
    END IF;

    INSERT INTO public.notification_outbox (
        company_id, event_type, entity_type, payload, recipients, created_by, updated_by
    ) VALUES (
        p_company_id, 'test', NULL,
        jsonb_build_object(
            'headline', 'Correo de prueba de Flowbit',
            'details', jsonb_build_array(
                jsonb_build_object('label', 'Resultado', 'value', 'Si lees esto, tus avisos por correo funcionan.')
            ),
            'path', '/admin/notifications'
        ),
        v_recipients, auth.uid(), auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.queue_notification_test(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.queue_notification_test(UUID) TO authenticated;

/** Reintenta un aviso fallido u omitido (vuelve a la cola con los destinatarios actuales). */
CREATE OR REPLACE FUNCTION public.retry_notification(p_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_company UUID;
    v_status  TEXT;
BEGIN
    SELECT o.company_id, o.status INTO v_company, v_status
    FROM public.notification_outbox o WHERE o.id = p_id;

    IF v_company IS NULL OR NOT public.is_company_admin(v_company) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_status NOT IN ('failed', 'skipped') THEN
        RETURN false;
    END IF;

    UPDATE public.notification_outbox
    SET status = CASE WHEN cardinality(public._notification_recipients(v_company)) = 0 THEN 'skipped' ELSE 'pending' END,
        recipients = public._notification_recipients(v_company),
        attempts = 0,
        last_error = CASE WHEN cardinality(public._notification_recipients(v_company)) = 0
                          THEN 'Sin destinatarios: agrega un correo a la empresa o a la lista de destinatarios.' END,
        next_attempt_at = now(),
        locked_at = NULL,
        updated_by = auth.uid()
    WHERE id = p_id;
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_notification(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retry_notification(UUID) TO authenticated;


-- ────────────────────────────────────────────────────────────────────────────
-- 7. RPC de servicio (solo service_role: /api/notifications/dispatch)
-- ────────────────────────────────────────────────────────────────────────────

/**
 * Toma hasta p_limit avisos listos y los marca 'sending'. Recupera los que se
 * quedaron en 'sending' más de 10 minutos (función que murió a medio envío).
 * p_only_id procesa solo ese aviso (el botón «Enviar prueba» del panel).
 *
 * Devuelve por aviso: datos de la empresa, configuración de envío, la
 * contraseña cifrada y cuántos correos lleva hoy en el servidor de Flowbit.
 */
CREATE OR REPLACE FUNCTION public.claim_notification_batch(
    p_limit   INTEGER DEFAULT 20,
    p_only_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ids    UUID[];
    v_result JSONB;
BEGIN
    -- Limpieza: el historial enviado u omitido se conserva 90 días.
    DELETE FROM public.notification_outbox
    WHERE status IN ('sent', 'skipped') AND created_at < now() - interval '90 days';

    WITH picked AS (
        SELECT o.id
        FROM public.notification_outbox o
        WHERE (p_only_id IS NULL OR o.id = p_only_id)
          AND (
                (o.status = 'pending' AND o.next_attempt_at <= now())
             OR (o.status = 'sending' AND o.locked_at < now() - interval '10 minutes')
          )
        ORDER BY o.next_attempt_at
        LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
        FOR UPDATE SKIP LOCKED
    ), claimed AS (
        UPDATE public.notification_outbox o
        SET status = 'sending', locked_at = now(), attempts = o.attempts + 1
        FROM picked
        WHERE o.id = picked.id
        RETURNING o.id
    )
    SELECT array_agg(claimed.id) INTO v_ids FROM claimed;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', o.id,
        'company_id', o.company_id,
        'event_type', o.event_type,
        'payload', o.payload,
        'recipients', to_jsonb(o.recipients),
        'attempts', o.attempts,
        'company', jsonb_build_object(
            'name', COALESCE(NULLIF(btrim(c.display_name), ''), c.name),
            'email', NULLIF(btrim(COALESCE(c.email, '')), ''),
            'logo_url', c.logo_url,
            'primary_color', c.primary_color
        ),
        'settings', jsonb_build_object(
            'delivery_mode', COALESCE(s.delivery_mode, 'platform'),
            'smtp_host', s.smtp_host,
            'smtp_port', s.smtp_port,
            'smtp_security', COALESCE(s.smtp_security, 'starttls'),
            'smtp_username', s.smtp_username,
            'smtp_from_email', s.smtp_from_email,
            'smtp_from_name', s.smtp_from_name,
            'reply_to', s.reply_to,
            'password_ciphertext', sec.password_ciphertext
        ),
        'platform_sent_24h', (
            SELECT count(*) FROM public.notification_outbox x
            WHERE x.company_id = o.company_id AND x.status = 'sent'
              AND x.delivery_mode = 'platform' AND x.sent_at > now() - interval '24 hours'
        )
    )), '[]'::jsonb)
    INTO v_result
    FROM public.notification_outbox o
    JOIN public.company c ON c.id = o.company_id
    LEFT JOIN public.notification_settings s ON s.company_id = o.company_id
    LEFT JOIN public.notification_smtp_secret sec ON sec.company_id = o.company_id
    WHERE o.id = ANY (COALESCE(v_ids, '{}'::UUID[]));

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_notification_batch(INTEGER, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_batch(INTEGER, UUID) TO service_role;

/**
 * Cierra un aviso: sent, skipped o failed. Con p_retry_in_seconds y menos de
 * 5 intentos, un fallo vuelve a la cola más tarde en lugar de quedar 'failed'.
 */
CREATE OR REPLACE FUNCTION public.complete_notification(
    p_id                UUID,
    p_status            TEXT,
    p_error             TEXT DEFAULT NULL,
    p_delivery_mode     TEXT DEFAULT NULL,
    p_retry_in_seconds  INTEGER DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_status NOT IN ('sent', 'skipped', 'failed') THEN
        RAISE EXCEPTION 'Estado no válido: %', p_status USING ERRCODE = '22023';
    END IF;

    UPDATE public.notification_outbox o
    SET status = CASE
            WHEN p_status = 'failed' AND p_retry_in_seconds IS NOT NULL AND o.attempts < 5 THEN 'pending'
            ELSE p_status END,
        next_attempt_at = CASE
            WHEN p_status = 'failed' AND p_retry_in_seconds IS NOT NULL AND o.attempts < 5
            THEN now() + make_interval(secs => GREATEST(p_retry_in_seconds, 30))
            ELSE o.next_attempt_at END,
        last_error = CASE WHEN p_status = 'sent' THEN NULL ELSE left(p_error, 1000) END,
        delivery_mode = COALESCE(p_delivery_mode, o.delivery_mode),
        sent_at = CASE WHEN p_status = 'sent' THEN now() ELSE o.sent_at END,
        locked_at = NULL
    WHERE o.id = p_id AND o.status = 'sending';
END;
$$;

REVOKE ALL ON FUNCTION public.complete_notification(UUID, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_notification(UUID, TEXT, TEXT, TEXT, INTEGER) TO service_role;
