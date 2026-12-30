# Verificación en dos pasos (TOTP)

> TRY-113. Migración `20261226130000_enforce_two_step_verification.sql`, composable `useMfa`,
> utilidades en `app/utils/mfa.ts`. Usa Supabase Auth, sin otro proveedor ni dependencias nuevas.

Es **opcional por persona**. Quien no la activa entra igual que siempre. Se administra en
`/admin/profile`.

## Cómo funciona

Supabase marca cada sesión con un nivel (`aal`) dentro del JWT:

| Nivel | Qué pasó la persona |
|---|---|
| `aal1` | Solo la contraseña |
| `aal2` | La contraseña y el código de su app |

Con un dispositivo confirmado, una sesión `aal1` no sirve para nada hasta escribir el código.

**En la base (lo que protege de verdad).** Con una contraseña robada se puede llamar a la API sin
abrir Flowbit, así que la regla está en los helpers de los que dependen el RLS y los RPC:
`user_belongs_to_company`, `is_company_member`, `is_company_admin`, `is_company_owner_user`,
`is_active_approver_for_company`, `hr_is_own_employee`, `is_own_partner` y
`current_user_partner_row_id`. Si falta el código, responden como si la persona no perteneciera a nada.

- Los tres primeros llevan la condición en línea, porque el RLS los evalúa por fila y llamar a
  `session_mfa_satisfied()` costaba el doble. Si cambia la regla, cámbiala también ahí.
- Una función nueva que use esos helpers queda cubierta sin hacer nada más.

**En la app.** `authStore.mfaPending` indica que falta el código. Mientras tanto el store está vacío,
`isAuthenticated` es `false` y `FormMfaChallenge` pide el código en tres pantallas: inicio de sesión,
`/reset-password` y la cuenta de la tienda en línea.

## Reglas

- Un registro a medias no cuenta: el dispositivo se activa al confirmar el primer código.
- Al confirmar un dispositivo, Supabase cierra las demás sesiones de la persona.
- Se pueden registrar varios dispositivos. No hay códigos de respaldo: el segundo dispositivo es el respaldo.
- Quitar el último dispositivo desactiva la verificación. Quitar cualquiera exige una sesión `aal2`.

## Cambiar la contraseña con la sesión abierta

`ProfileChangePassword` (TRY-149) usa `changePassword` de `useSupabaseAuth`: comprueba la contraseña
actual, la cambia y cierra las demás sesiones (`signOut({ scope: 'others' })`).

- La comprobación va en un cliente de Supabase aparte y en memoria. Iniciar sesión otra vez en el
  cliente de la app cambiaría una sesión `aal2` por una `aal1` y volvería a pedir el código.
- Un dispositivo cerrado conserva su JWT hasta que vence (una hora por defecto en Supabase).
- El mínimo de 8 caracteres (`PASSWORD_MIN_LENGTH`, `app/utils/password.ts`) es el mismo en registro,
  recuperación, perfil y cuenta de la tienda. Lo revisa el navegador: para que también lo exija el
  servidor, ponlo en Supabase (Authentication → Sign In / Providers → Email → Minimum password length).

## Alguien perdió su dispositivo

Flowbit no tiene un botón para esto, a propósito: sería una forma de saltarse la verificación. Quien
administra el proyecto de Supabase comprueba la identidad de la persona por otro medio y borra sus
dispositivos en el SQL Editor:

```sql
DELETE FROM auth.mfa_factors
WHERE user_id = (SELECT id FROM auth.users WHERE email = 'persona@empresa.com');
```

Después entra solo con su contraseña y puede activarla otra vez.

## Configuración

En Supabase, TOTP debe estar habilitado para registrar y verificar (Authentication → Multi-Factor).
En local lo define `[auth.mfa.totp]` de `supabase/config.toml`. Si está apagado, el perfil avisa que no
está habilitada en ese servidor.

## Qué no cubre todavía

- **Exigirla por empresa** a owner y admin: TRY-147.
- **Funciones que solo miran `auth.uid()`**: ver y responder invitaciones propias, crear una empresa,
  cambiar la predeterminada y ver el historial de pedidos de la tienda. No dan acceso a datos de una
  empresa donde la persona ya trabaja. También van en TRY-147.

## Pruebas

- `scripts/ci/check-tenant-isolation.sql`: qué ve y qué puede hacer una sesión sin código.
- `e2e/mfa.spec.ts`: las pantallas, con un Supabase simulado.
- `tests/utils/mfa.test.ts` y `tests/utils/password.test.ts`: reglas puras.
- `e2e/change-password.spec.ts`: cambio de contraseña, con un Supabase simulado.
