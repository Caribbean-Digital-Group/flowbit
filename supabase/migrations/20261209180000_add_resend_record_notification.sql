-- ============================================================================
-- TRY-106: «Reenviar notificación» desde el registro (orden, solicitud, gasto).
--
-- Copia en la cola el último aviso del registro con los destinatarios actuales
-- y lo marca como reenvío (`payload.resent = true`, que muestra la plantilla de
-- Bit). No toca tablas ni triggers: solo agrega el RPC.
-- ============================================================================

-- Búsqueda del último aviso de un registro (y conteo de reenvíos recientes).
CREATE INDEX IF NOT EXISTS idx_notification_outbox_entity
    ON public.notification_outbox(entity_type, entity_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.resend_record_notification(
    p_entity_type TEXT,
    p_entity_id   UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_last       public.notification_outbox%ROWTYPE;
    v_settings   public.notification_settings%ROWTYPE;
    v_recipients TEXT[];
    v_recent     INTEGER;
    v_id         UUID;
BEGIN
    IF p_entity_type NOT IN ('order', 'approval_request', 'expense') OR p_entity_id IS NULL THEN
        RAISE EXCEPTION 'Este registro no genera avisos por correo.'
            USING ERRCODE = '22023', HINT = 'unsupported_entity';
    END IF;

    -- El company_id sale de la fila, no de un parámetro. Solo avisos originales
    -- (dedupe_key no nulo), para no reenviar un reenvío con su payload marcado.
    SELECT o.* INTO v_last
    FROM public.notification_outbox o
    WHERE o.entity_type = p_entity_type
      AND o.entity_id = p_entity_id
      AND o.dedupe_key IS NOT NULL
    ORDER BY o.created_at DESC
    LIMIT 1;

    IF v_last.id IS NULL THEN
        -- Sin filtrar por empresa no podemos validar el rol: el mismo mensaje
        -- para «no existe» y «no es tuyo» evita revelar registros ajenos.
        RAISE EXCEPTION 'Este registro aún no tiene avisos por correo para reenviar.'
            USING ERRCODE = 'P0002', HINT = 'no_notification';
    END IF;

    IF NOT public.is_company_admin(v_last.company_id) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_settings
    FROM public.notification_settings s
    WHERE s.company_id = v_last.company_id AND s.active IS NOT FALSE;
    IF v_settings.id IS NULL OR NOT v_settings.enabled THEN
        RAISE EXCEPTION 'Los avisos por correo están desactivados. Actívalos en Notificaciones.'
            USING ERRCODE = '22023', HINT = 'notifications_disabled';
    END IF;

    SELECT count(*) INTO v_recent
    FROM public.notification_outbox o
    WHERE o.company_id = v_last.company_id
      AND o.entity_type = p_entity_type
      AND o.entity_id = p_entity_id
      AND o.dedupe_key IS NULL
      AND o.created_at > now() - interval '1 hour';
    IF v_recent >= 3 THEN
        RAISE EXCEPTION 'Ya reenviaste este aviso varias veces en la última hora. Espera un poco e inténtalo de nuevo.'
            USING ERRCODE = '54000', HINT = 'resend_rate_limited';
    END IF;

    v_recipients := public._notification_recipients(v_last.company_id);
    IF cardinality(v_recipients) = 0 THEN
        RAISE EXCEPTION 'Agrega un correo a la empresa o a la lista de destinatarios.'
            USING ERRCODE = '22023', HINT = 'no_recipients';
    END IF;

    -- dedupe_key NULL: los reenvíos no chocan con el UNIQUE del aviso original.
    INSERT INTO public.notification_outbox (
        company_id, event_type, entity_type, entity_id, payload, recipients,
        status, created_by, updated_by
    ) VALUES (
        v_last.company_id, v_last.event_type, v_last.entity_type, v_last.entity_id,
        v_last.payload || jsonb_build_object('resent', true),
        v_recipients, 'pending', auth.uid(), auth.uid()
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.resend_record_notification(TEXT, UUID) IS
    'Reenvía el último aviso por correo de una orden, solicitud de aprobación o gasto (owner/admin, máx. 3 por hora por registro). TRY-106.';

REVOKE ALL ON FUNCTION public.resend_record_notification(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resend_record_notification(TEXT, UUID) TO authenticated;
