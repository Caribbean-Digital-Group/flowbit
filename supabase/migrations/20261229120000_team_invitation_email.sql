-- ════════════════════════════════════════════════════════════════════════════
-- Invitaciones al equipo por correo (TRY-141)
-- ════════════════════════════════════════════════════════════════════════════
-- La invitación solo aparecía dentro de Flowbit: quien no tenía cuenta no se
-- enteraba. Ahora también sale por correo, con la cola de avisos (TRY-35).
--
--   1. Evento de la cola `team_invitation`. No está en el catálogo de avisos que
--      se encienden (notification_settings): lo dispara quien invita.
--   2. queue_team_invitation_email(): valida y encola. El destinatario lo decide
--      la base, nunca el navegador.
--   3. retry_notification(): conserva el destinatario y exige que la invitación
--      siga pendiente.
--
-- Invitar no depende del correo: invite_partner_by_email no cambia y el panel
-- encola después. El correo no da acceso; la invitación la acepta la cuenta con
-- ese correo verificado (TRY-139).
--
-- No hay tablas ni columnas nuevas; hay un RPC nuevo.
-- Documentación: docs/notifications.md («Invitación al equipo»).

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Evento
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.notification_outbox
    DROP CONSTRAINT IF EXISTS notification_outbox_event_chk;
ALTER TABLE public.notification_outbox
    ADD CONSTRAINT notification_outbox_event_chk CHECK (event_type IN (
        'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided',
        'expense_created', 'expense_paid',
        'quote_accepted', 'quote_rejected', 'quote_expiring',
        'quote_sent_to_customer', 'team_invitation', 'test'
    ));


-- ────────────────────────────────────────────────────────────────────────────
-- 2. Encolar el correo de una invitación pendiente
-- ────────────────────────────────────────────────────────────────────────────
/**
 * Encola el correo de una invitación pendiente del equipo (la primera vez o al
 * reenviarla). Solo owner/admin de la empresa. Devuelve el id del aviso.
 *
 * No exige tener encendidos los avisos por correo: esos son mensajes automáticos
 * y este lo pide una persona que ya puede administrar el equipo. Una empresa
 * nueva invita antes de configurar nada.
 *
 * Sale hacia terceros y, por defecto, con el servidor compartido de Flowbit. Por
 * eso el texto es fijo y hay topes: 3 por hora por invitación, 20 por hora por
 * empresa, 40 por día por persona que invita y 5 por día por destinatario.
 */
CREATE OR REPLACE FUNCTION public.queue_team_invitation_email(p_relationship_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rel       public.rel_partner_company%ROWTYPE;
    v_partner   public.partner%ROWTYPE;
    v_recipient TEXT;
    v_id        UUID;
BEGIN
    SELECT * INTO v_rel
    FROM public.rel_partner_company r
    WHERE r.id = p_relationship_id
    FOR UPDATE;

    -- Mismo error para «no existe» y «no es tuya»: no revela invitaciones ajenas.
    IF v_rel.id IS NULL OR NOT public.is_company_admin(v_rel.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_rel.relationship_type <> 'team' OR v_rel.invitation_status <> 'pending'
       OR NOT COALESCE(v_rel.is_active, false) THEN
        RAISE EXCEPTION 'Esta invitación ya no está pendiente.'
            USING ERRCODE = '22023', HINT = 'invitation_not_pending';
    END IF;

    SELECT * INTO v_partner FROM public.partner p WHERE p.id = v_rel.partner_id;

    -- Con cuenta manda su correo verificado; el de la ficha lo puede editar cualquiera con permiso.
    IF v_partner.user_id IS NOT NULL THEN
        SELECT lower(btrim(u.email)) INTO v_recipient
        FROM auth.users u
        WHERE u.id = v_partner.user_id AND u.email_confirmed_at IS NOT NULL;
    ELSE
        v_recipient := lower(btrim(v_partner.email));
    END IF;

    IF v_recipient IS NULL OR length(v_recipient) > 254
       OR v_recipient !~ '^[^[:space:]@<>(),;:"\[\]]+@[^[:space:]@<>(),;:"\[\]]+\.[^[:space:]@<>(),;:"\[\]]{2,}$' THEN
        RAISE EXCEPTION 'La persona invitada no tiene un correo válido.'
            USING ERRCODE = '22023', HINT = 'invalid_recipient';
    END IF;

    IF (SELECT count(*) FROM public.notification_outbox o
        WHERE o.entity_type = 'team_invitation' AND o.entity_id = v_rel.id
          AND o.created_at > now() - interval '1 hour') >= 3 THEN
        RAISE EXCEPTION 'Ya enviaste esta invitación varias veces en la última hora. Espera un poco e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'invitation_rate_limited';
    END IF;
    IF (SELECT count(*) FROM public.notification_outbox o
        WHERE o.company_id = v_rel.company_id AND o.event_type = 'team_invitation'
          AND o.created_at > now() - interval '1 hour') >= 20
       OR (SELECT count(*) FROM public.notification_outbox o
        WHERE o.created_by = auth.uid() AND o.event_type = 'team_invitation'
          AND o.created_at > now() - interval '1 day') >= 40 THEN
        RAISE EXCEPTION 'Enviaste muchas invitaciones en poco tiempo. Espera un poco e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'sender_rate_limited';
    END IF;
    IF (SELECT count(*) FROM public.notification_outbox o
        WHERE o.event_type = 'team_invitation' AND o.recipients = ARRAY[v_recipient]
          AND o.created_at > now() - interval '1 day') >= 5 THEN
        RAISE EXCEPTION 'Este correo ya recibió varias invitaciones hoy. Inténtalo mañana.'
            USING ERRCODE = '54000', HINT = 'recipient_rate_limited';
    END IF;

    INSERT INTO public.notification_outbox (
        company_id, event_type, entity_type, entity_id, payload, recipients,
        status, created_by, updated_by
    ) VALUES (
        v_rel.company_id, 'team_invitation', 'team_invitation', v_rel.id,
        jsonb_build_object(
            -- Para el historial de /admin/notifications.
            'headline', 'Invitación al equipo para ' || v_recipient,
            'path', '/admin/team',
            'invitation', jsonb_build_object(
                'role', v_rel.role,
                'inviter', public._quote_actor_name(),
                'has_account', v_partner.user_id IS NOT NULL
            )
        ),
        ARRAY[v_recipient], 'pending', auth.uid(), auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.queue_team_invitation_email(UUID) IS
    'Encola el correo de una invitación pendiente al equipo (owner/admin, máx. 3 por hora por invitación). TRY-141.';

REVOKE ALL ON FUNCTION public.queue_team_invitation_email(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.queue_team_invitation_email(UUID) TO authenticated;

-- Los topes cuentan por destinatario y por persona en toda la tabla.
CREATE INDEX IF NOT EXISTS idx_notification_outbox_team_invitation
    ON public.notification_outbox(created_at)
    WHERE event_type = 'team_invitation';


-- ────────────────────────────────────────────────────────────────────────────
-- 3. Reintentar sin cambiar a la persona invitada
-- ────────────────────────────────────────────────────────────────────────────
-- Igual que en 20261225120000 más la rama de `team_invitation`.
CREATE OR REPLACE FUNCTION public.retry_notification(p_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_row        public.notification_outbox%ROWTYPE;
    v_recipients TEXT[];
BEGIN
    SELECT * INTO v_row FROM public.notification_outbox o WHERE o.id = p_id;

    IF v_row.id IS NULL OR NOT public.is_company_admin(v_row.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF v_row.status NOT IN ('failed', 'skipped') THEN
        RETURN false;
    END IF;

    IF v_row.event_type = 'quote_sent_to_customer' THEN
        -- El enlace guardado debe seguir abriendo una cotización que se pueda responder.
        IF NOT EXISTS (
            SELECT 1 FROM public."order" o
            WHERE o.id = v_row.entity_id
              AND o.quote_token = v_row.payload #>> '{quote,token}'
              AND public._quote_effective_status(o.quote_status, o.order_state, o.quote_valid_until) = 'shared'
        ) THEN
            RAISE EXCEPTION 'La cotización ya no está vigente. Envíala de nuevo desde la orden.'
                USING ERRCODE = '22023', HINT = 'quote_not_active';
        END IF;
        v_recipients := v_row.recipients;
    ELSIF v_row.event_type = 'team_invitation' THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.rel_partner_company r
            WHERE r.id = v_row.entity_id AND r.company_id = v_row.company_id
              AND r.relationship_type = 'team' AND r.invitation_status = 'pending' AND r.is_active
        ) THEN
            RAISE EXCEPTION 'Esta invitación ya no está pendiente.'
                USING ERRCODE = '22023', HINT = 'invitation_not_pending';
        END IF;
        v_recipients := v_row.recipients;
    ELSE
        v_recipients := public._notification_recipients(v_row.company_id);
    END IF;

    UPDATE public.notification_outbox
    SET status = CASE WHEN cardinality(v_recipients) = 0 THEN 'skipped' ELSE 'pending' END,
        recipients = v_recipients,
        attempts = 0,
        last_error = CASE WHEN cardinality(v_recipients) = 0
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
