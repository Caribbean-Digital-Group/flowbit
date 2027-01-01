# Destino después de confirmar el correo

Quien se registra desde un enlace con destino, como una invitación al equipo, llega a él al confirmar su correo.
Tarea: TRY-155.

1. El registro (`FormLogin`) pasa `?redirect=` a `signUp`, que lo manda a Supabase en `emailRedirectTo`:
   `https://<sitio>/confirm?redirect=<ruta>`.
2. El correo de confirmación vuelve a esa dirección con la sesión en el hash.
3. `/confirm` espera la sesión y abre el destino. Si el enlace venció o ya se usó, ofrece iniciar sesión y conserva el destino.

- El destino va en el enlace, no en el navegador: funciona aunque el correo se abra en otro dispositivo.
- `sanitizeRedirect` lo revisa al enviarlo y al abrirlo. Solo admite rutas de `/admin` y `/valle-bit`.
- El correo no apunta directo a `/admin/...`: así el token se consume en `/confirm` y no queda en la dirección del panel.

## Reenviar el correo

Quien no recibió el correo, o lo abrió cuando ya había vencido, pide otro con «Reenviar correo» (`FormResendConfirmation`, TRY-163):

| Dónde | Cuándo |
|---|---|
| Registro | Después de crear la cuenta. La espera empieza desde ese primer correo |
| Inicio de sesión | La contraseña es correcta, pero la cuenta no está confirmada |
| `/confirm` | El enlace venció o ya se usó. Pide el correo, porque el enlace no lo trae |

- Usa `supabase.auth.resend` y conserva el destino, igual que el registro.
- Hay 60 segundos de espera entre envíos (`RESEND_COOLDOWN_SECONDS`), lo que Supabase aplica por correo de forma predeterminada.
- El aviso es el mismo exista o no la cuenta. El límite de envíos por correo tampoco se muestra, porque solo ocurre con cuentas registradas; los demás errores sí (`resendErrorMessage`).

## Configuración en Supabase

En **Authentication → URL Configuration**:

| Campo | Valor |
|---|---|
| Site URL | La dirección pública del sitio, por ejemplo `https://tryflowbit.netlify.app` |
| Redirect URLs | `https://tryflowbit.netlify.app/**`, y una entrada por cada dominio extra (previews, `http://localhost:3000/**`) |

Los dos asteriscos importan: el destino lleva diagonales. Si la dirección no está permitida, Supabase manda a la Site URL:
la cuenta se confirma igual, pero se pierde el destino.

## Pruebas

`tests/utils/authRedirect.test.ts`, `tests/utils/confirmationResend.test.ts` y `e2e/signup-redirect.spec.ts`, con un Supabase simulado.
