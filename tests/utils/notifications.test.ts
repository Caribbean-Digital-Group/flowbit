import { describe, expect, it } from 'vitest'
import { escapeHtml } from '../../app/utils/html'
import {
  BIT_EMAIL_INTROS,
  buildNotificationEmail,
  buildRecordUrl,
  createEmptyNotificationSettingsForm,
  DEFAULT_ENABLED_EVENTS,
  formToSettingsColumns,
  isValidEmail,
  NOTIFICATION_EVENT_GROUP_LABELS,
  NOTIFICATION_EVENT_KEYS,
  NOTIFICATION_EVENTS,
  parseEmailList,
  parseNotificationPayload,
  settingsRowToForm,
  validateSmtpForm
} from '../../app/utils/notifications'

describe('parseEmailList', () => {
  it('separa por coma, punto y coma y saltos de línea, sin duplicados', () => {
    expect(parseEmailList('A@x.com, b@x.com;\nc@x.com a@x.com')).toEqual({
      emails: ['a@x.com', 'b@x.com', 'c@x.com'],
      invalid: []
    })
  })

  it('reporta los correos no válidos', () => {
    expect(parseEmailList('ok@x.com, malo, @x.com').invalid).toEqual(['malo', '@x.com'])
  })

  it('una lista vacía no tiene errores', () => {
    expect(parseEmailList('   ')).toEqual({ emails: [], invalid: [] })
  })
})

describe('isValidEmail', () => {
  it('acepta correos normales y rechaza encabezados inyectados', () => {
    expect(isValidEmail('avisos@empresa.com.mx')).toBe(true)
    expect(isValidEmail('a@b')).toBe(false)
    expect(isValidEmail('a@b.com\nBcc: x@y.com')).toBe(false)
    expect(isValidEmail('Nombre <a@b.com>')).toBe(false)
  })
})

describe('validateSmtpForm', () => {
  const base = { host: 'smtp.gmail.com', port: 587, security: 'starttls' as const, username: 'a@b.com', fromEmail: 'a@b.com', replyTo: '' }

  it('acepta una configuración completa', () => {
    expect(validateSmtpForm(base)).toEqual([])
  })

  it('exige servidor, puerto de correo y remitente', () => {
    const errors = validateSmtpForm({ ...base, host: '', port: 8080, fromEmail: '' })
    expect(errors).toHaveLength(3)
  })

  it('rechaza servidores con caracteres extraños', () => {
    expect(validateSmtpForm({ ...base, host: 'smtp.x.com/../' })).toHaveLength(1)
  })
})

describe('formulario ↔ columnas', () => {
  it('el formulario vacío arranca con los eventos por defecto y el servidor de Flowbit', () => {
    const form = createEmptyNotificationSettingsForm()
    expect(form.events).toEqual(DEFAULT_ENABLED_EVENTS)
    expect(form.deliveryMode).toBe('platform')
    expect(settingsRowToForm(null)).toEqual(form)
  })

  it('convierte el formulario en columnas y ordena los eventos como el catálogo', () => {
    const form = { ...createEmptyNotificationSettingsForm(), enabled: true, recipientsText: 'A@x.com', events: ['expense_paid' as const, 'payment_received' as const] }
    const { columns, errors } = formToSettingsColumns(form)
    expect(errors).toEqual([])
    expect(columns?.recipient_emails).toEqual(['a@x.com'])
    expect(columns?.enabled_events).toEqual(['payment_received', 'expense_paid'])
  })

  it('no permite activar sin eventos', () => {
    const form = { ...createEmptyNotificationSettingsForm(), enabled: true, events: [] }
    expect(formToSettingsColumns(form).columns).toBeNull()
  })

  it('valida el SMTP solo cuando se elige SMTP propio', () => {
    const form = { ...createEmptyNotificationSettingsForm(), deliveryMode: 'smtp' as const }
    expect(formToSettingsColumns(form).errors.length).toBeGreaterThan(0)
    expect(formToSettingsColumns({ ...form, deliveryMode: 'platform' }).errors).toEqual([])
  })

  it('ignora eventos desconocidos de la base', () => {
    const form = settingsRowToForm({
      enabled: true,
      recipient_emails: [],
      enabled_events: ['payment_received', 'algo_viejo'],
      delivery_mode: 'raro',
      smtp_host: null,
      smtp_port: null,
      smtp_security: 'xyz',
      smtp_username: null,
      smtp_from_email: null,
      smtp_from_name: null,
      reply_to: null
    })
    expect(form.events).toEqual(['payment_received'])
    expect(form.deliveryMode).toBe('platform')
    expect(form.smtpSecurity).toBe('starttls')
  })

  it('el catálogo coincide con el CHECK de la migración', () => {
    expect(NOTIFICATION_EVENT_KEYS).toEqual([
      'payment_received', 'payment_sent', 'approval_submitted', 'approval_decided', 'expense_created', 'expense_paid',
      'quote_accepted', 'quote_rejected', 'quote_expiring',
      'storefront_order_created',
      'service_charge_generated', 'service_contract_expiring'
    ])
  })
})

describe('parseNotificationPayload', () => {
  it('lee el payload de los triggers', () => {
    const payload = parseNotificationPayload({
      headline: 'Cobro recibido de Cliente SA',
      amount: '200.50',
      currency: 'MXN',
      details: [{ label: 'Orden', value: 'SO-1' }, { label: 'x' }, null],
      path: '/admin/orders/1'
    })
    expect(payload).toEqual({
      headline: 'Cobro recibido de Cliente SA',
      amount: 200.5,
      currency: 'MXN',
      details: [{ label: 'Orden', value: 'SO-1' }],
      path: '/admin/orders/1',
      resent: false
    })
  })

  it('lee la marca de reenvío solo si es true', () => {
    expect(parseNotificationPayload({ resent: true }).resent).toBe(true)
    expect(parseNotificationPayload({ resent: 'true' }).resent).toBe(false)
  })

  it('descarta rutas externas y valores raros', () => {
    const payload = parseNotificationPayload({ path: '//evil.com', currency: 'pesos', amount: 'abc' })
    expect(payload.path).toBeNull()
    expect(payload.currency).toBeNull()
    expect(payload.amount).toBeNull()
    expect(payload.headline).toBe('Aviso de Flowbit')
    expect(parseNotificationPayload(null).details).toEqual([])
  })
})

describe('buildRecordUrl', () => {
  it('agrega la empresa para abrir el registro en la empresa correcta', () => {
    expect(buildRecordUrl('https://app.flowbit.mx/', '/admin/orders/1', 'c1'))
      .toBe('https://app.flowbit.mx/admin/orders/1?company=c1')
  })

  it('sin base o sin ruta no hay enlace', () => {
    expect(buildRecordUrl('', '/admin/orders/1', 'c1')).toBeNull()
    expect(buildRecordUrl('https://x.com', null, 'c1')).toBeNull()
  })
})

describe('buildNotificationEmail', () => {
  const input = {
    eventType: 'payment_received' as const,
    payload: parseNotificationPayload({
      headline: 'Cobro recibido de <script>alert(1)</script>',
      amount: 1500,
      currency: 'MXN',
      details: [{ label: 'Orden', value: 'SO-0001' }],
      path: '/admin/orders/abc'
    }),
    companyId: 'c1',
    companyName: 'Acme & Co',
    primaryColor: '#123456',
    baseUrl: 'https://app.flowbit.mx'
  }

  it('arma asunto, monto, detalles y botón al registro', () => {
    const email = buildNotificationEmail(input)
    expect(email.subject).toBe('[Acme & Co] Cobro recibido de <script>alert(1)</script>')
    expect(email.html).toContain('$1,500.00')
    expect(email.html).toContain('SO-0001')
    expect(email.html).toContain('href="https://app.flowbit.mx/admin/orders/abc?company=c1"')
    expect(email.html).toContain('Ver en Flowbit')
    expect(email.text).toContain('Ver en Flowbit: https://app.flowbit.mx/admin/orders/abc?company=c1')
  })

  it('escapa el contenido capturado por usuarios', () => {
    const email = buildNotificationEmail(input)
    expect(email.html).not.toContain('<script>')
    expect(email.html).toContain('&lt;script&gt;')
    expect(email.html).toContain('Acme &amp; Co')
  })

  it('ignora colores no válidos', () => {
    const email = buildNotificationEmail({ ...input, primaryColor: 'red;background:url(x)' })
    expect(email.html).not.toContain('url(x)')
    expect(email.html).toContain('#6366f1')
  })

  it('Bit firma el aviso: avatar, saludo por evento y firma', () => {
    const email = buildNotificationEmail(input)
    expect(email.html).toContain('src="https://app.flowbit.mx/email/bit.png"')
    expect(email.html).toContain('alt="Bit"')
    expect(email.html).toContain(escapeHtml(BIT_EMAIL_INTROS.payment_received('Acme & Co')))
    expect(email.html).toContain('— Bit')
    expect(email.text).toContain(BIT_EMAIL_INTROS.payment_received('Acme & Co'))
    expect(email.text).toContain('— Bit, tu asistente en Flowbit')
  })

  it('tiene un saludo distinto para cada evento y para la prueba', () => {
    const intros = Object.values(BIT_EMAIL_INTROS).map(intro => intro('Acme'))
    expect(new Set(intros).size).toBe(intros.length)
    for (const key of [...NOTIFICATION_EVENT_KEYS, 'test' as const]) {
      expect(BIT_EMAIL_INTROS[key]('Acme')).toContain('Acme')
    }
  })

  it('sin URL pública usa la inicial de Bit en lugar de la imagen', () => {
    const email = buildNotificationEmail({ ...input, baseUrl: '' })
    expect(email.html).not.toContain('<img')
    expect(email.html).not.toContain('Ver en Flowbit</a>')
  })

  it('marca los reenvíos en el asunto, el cuerpo y el texto', () => {
    const email = buildNotificationEmail({ ...input, payload: { ...input.payload, resent: true } })
    expect(email.subject.startsWith('[Reenvío] [Acme & Co]')).toBe(true)
    expect(email.html).toContain('Reenvío</span>')
    expect(email.text).toContain('(reenvío)')
    expect(buildNotificationEmail(input).html).not.toContain('Reenvío</span>')
  })

  it('sin monto ni ruta no muestra monto ni botón', () => {
    const email = buildNotificationEmail({ ...input, payload: { ...input.payload, amount: null, path: null } })
    expect(email.html).not.toContain('Ver en Flowbit</a>')
    expect(email.html).not.toContain('$1,500.00')
  })
})

describe('eventos de cotizaciones (TRY-124)', () => {
  it('agrupa las cotizaciones y el pedido de la tienda en «Ventas»', () => {
    const sales = NOTIFICATION_EVENTS.filter(e => e.group === 'sales').map(e => e.key)
    expect(sales).toEqual(['quote_accepted', 'quote_rejected', 'quote_expiring', 'storefront_order_created'])
    expect(NOTIFICATION_EVENT_GROUP_LABELS.sales).toBe('Ventas')
  })

  it('activa por defecto solo la cotización aceptada (igual que el DEFAULT de la tabla)', () => {
    expect(DEFAULT_ENABLED_EVENTS).toContain('quote_accepted')
    expect(DEFAULT_ENABLED_EVENTS).not.toContain('quote_rejected')
    expect(DEFAULT_ENABLED_EVENTS).not.toContain('quote_expiring')
  })

  it('conserva los eventos de cotizaciones al leer la configuración guardada', () => {
    const form = settingsRowToForm({
      enabled: true,
      recipient_emails: [],
      enabled_events: ['quote_accepted', 'quote_expiring', 'evento_viejo'],
      delivery_mode: 'platform',
      smtp_host: null,
      smtp_port: null,
      smtp_security: 'starttls',
      smtp_username: null,
      smtp_from_email: null,
      smtp_from_name: null,
      reply_to: null
    })
    expect(form.events).toEqual(['quote_accepted', 'quote_expiring'])
  })

  it('Bit firma los avisos de cotizaciones con el nombre de la empresa', () => {
    for (const key of ['quote_accepted', 'quote_rejected', 'quote_expiring'] as const) {
      expect(NOTIFICATION_EVENT_KEYS).toContain(key)
      expect(BIT_EMAIL_INTROS[key]('Acme')).toContain('Acme')
    }
  })
})

describe('pedido de la tienda en línea (TRY-167)', () => {
  it('está en el catálogo y activo por defecto (igual que el DEFAULT de la tabla)', () => {
    const event = NOTIFICATION_EVENTS.find(e => e.key === 'storefront_order_created')
    expect(event?.label).toBe('Pedido de la tienda en línea')
    expect(DEFAULT_ENABLED_EVENTS).toContain('storefront_order_created')
  })

  it('Bit saluda con el nombre de la empresa y el correo abre la orden', () => {
    const email = buildNotificationEmail({
      eventType: 'storefront_order_created',
      payload: {
        headline: 'Pedido nuevo de la tienda en línea: SO-000040',
        amount: 250,
        currency: 'MXN',
        details: [{ label: 'Cliente', value: 'Ana Pérez' }, { label: 'Pago', value: 'Transferencia (por cobrar)' }],
        path: '/admin/orders/abc'
      },
      companyId: 'c1',
      companyName: 'Acme',
      baseUrl: 'https://flowbit.test'
    })
    expect(email.subject).toBe('[Acme] Pedido nuevo de la tienda en línea: SO-000040')
    expect(email.html).toContain('tienda en línea de Acme')
    expect(email.html).toContain('Transferencia (por cobrar)')
    expect(email.html).toContain('https://flowbit.test/admin/orders/abc?company=c1')
  })
})

describe('avisos de servicios (TRY-172)', () => {
  it('tienen su propio grupo y están activos por defecto (igual que el DEFAULT de la tabla)', () => {
    const services = NOTIFICATION_EVENTS.filter(e => e.group === 'services').map(e => e.key)
    expect(services).toEqual(['service_charge_generated', 'service_contract_expiring'])
    expect(NOTIFICATION_EVENT_GROUP_LABELS.services).toBe('Servicios')
    expect(DEFAULT_ENABLED_EVENTS).toEqual(expect.arrayContaining(services))
  })

  it('Bit firma los dos avisos y el del cargo abre la orden', () => {
    for (const key of ['service_charge_generated', 'service_contract_expiring'] as const) {
      expect(BIT_EMAIL_INTROS[key]('Acme')).toContain('Acme')
    }
    const email = buildNotificationEmail({
      eventType: 'service_charge_generated',
      payload: {
        headline: 'Cargo por revisar del servicio CT-000001 · Cliente Uno',
        amount: 1624,
        currency: 'MXN',
        details: [{ label: 'Periodo', value: 'Del 1 ene 2027 al 7 ene 2027' }],
        path: '/admin/orders/o1'
      },
      companyId: 'c1',
      companyName: 'Acme',
      baseUrl: 'https://flowbit.test'
    })
    expect(email.subject).toBe('[Acme] Cargo por revisar del servicio CT-000001 · Cliente Uno')
    expect(email.html).toContain('/admin/orders/o1?company=c1')
    expect(email.html).toContain('$1,624.00')
  })
})
