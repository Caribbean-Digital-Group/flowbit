Prueba Flowbit con la sesión iniciada, usando las cuentas de prueba de `.env.test.local`.

Qué probar (si está vacío, pregunta qué flujo revisar; no inventes un recorrido): $ARGUMENTS

Sirve para comprobar lo que las pruebas E2E del repo no cubren: esas corren contra un Supabase simulado; esta entra al sitio real con una cuenta real.

---

## Dónde corre y con qué cuentas

`.env.test.local` (ignorado por git) define:

| Variable | Qué es |
|---|---|
| `E2E_BASE_URL` | Sitio contra el que se prueba. Hoy es **producción** |
| `E2E_OWNER_EMAIL` / `E2E_OWNER_PASSWORD` | Cuenta owner de la empresa de pruebas |
| `E2E_MEMBER_EMAIL` / `E2E_MEMBER_PASSWORD` | Cuenta con rol `member` en esa misma empresa |
| `E2E_COMPANY_ID` (opcional) | Fija la empresa de pruebas si las cuentas llegan a compartir más de una |

La **empresa de pruebas** es la única donde la primera cuenta es owner y la segunda es member. Cada cuenta tiene además su empresa personal: ahí no se prueba nada.

Si falta el archivo o una variable, detente y dilo. No pidas las credenciales por el chat.

## Reglas que no se negocian

1. **Las credenciales no salen del archivo.** No leas `.env.test.local` con Read, `cat` ni `grep` de valores; cárgalo solo con `node --env-file=.env.test.local`. No imprimas `process.env.E2E_*`, ni correos ni contraseñas, en la salida, capturas, commits, PR, Linear o servicios externos. Si un correo aparece en una captura o en un texto de la página, no lo copies al informe.
2. **Solo la empresa de pruebas.** Usa `openTestSessions()`, que la deja en uso y falla si no puede. No cambies de empresa con el selector del encabezado.
3. **Los datos son reales.** Lo que crees queda en la base de producción. Nombra todo con el prefijo `PRUEBA-AGENTE` y la fecha, crea lo mínimo y, al terminar, archívalo o cancélalo desde la propia interfaz. Lista en el informe lo que no pudiste retirar.
4. **Nada que salga de Flowbit sin permiso expreso del usuario en esta conversación:** enviar una cotización por correo, invitar a alguien al equipo, reenviar notificaciones, pagar con tarjeta en la tienda, publicar el sitio web o la tienda. Si el flujo pedido lo requiere, pregunta antes y usa un destinatario que el usuario indique.
5. **Tampoco sin permiso expreso:** cambiar contraseñas, correo o la verificación en dos pasos de las cuentas de prueba, cambiar roles o quitar miembros, archivar la empresa, importar CSV masivos, aprobar o pagar una nómina.
6. **No prepares datos por fuera de la interfaz** (SQL, clave de servicio, llamadas directas a la API) salvo que el usuario lo pida. La prueba vale porque recorre lo que hace una persona.
7. Si la pantalla pide un código de verificación en dos pasos, detente y avisa: esa cuenta no sirve para pruebas automáticas mientras lo tenga activo.

## Cómo se hace

El helper `scripts/session-test/session.mjs` inicia sesión y elige la empresa. Exporta:

- `openTestSessions()` → `{ browser, owner, member, companyId }`; `owner` y `member` son `{ context, page, errors, memberships }`, cada uno en su propio contexto de navegador y ya dentro de la empresa de pruebas. `errors` acumula los errores de JavaScript de la página.
- `signIn(browser, 'owner' | 'member')`, `useCompany(page, companyId)`, `findTestCompanyId(...)` y `BASE_URL`, por si solo hace falta una cuenta.

Escribe el script de la prueba **en el scratchpad de la sesión**, no en el repo, e impórtalo por ruta absoluta:

```js
import { openTestSessions, BASE_URL } from '/ruta/absoluta/al/repo/scripts/session-test/session.mjs'

const { browser, owner, member } = await openTestSessions()
try {
  await owner.page.goto(BASE_URL + '/admin/orders', { waitUntil: 'networkidle' })
  // …pasos y comprobaciones del flujo pedido…
  await owner.page.screenshot({ path: '/ruta/del/scratchpad/ordenes.png' })
} finally {
  await browser.close()
}
```

Ejecútalo desde la raíz del repo:

```bash
node --env-file=.env.test.local /ruta/del/scratchpad/mi-prueba.mjs
```

Si Playwright avisa que falta el navegador: `npx playwright install chromium`.

Para escribir los pasos:

- Lee antes la página y los componentes del flujo (`app/pages/admin/...`) para usar selectores reales: `id` de los campos, `getByRole` y `getByLabel` con el texto en español. No adivines selectores.
- Espera resultados visibles (un texto, una URL, una fila en la tabla), no tiempos fijos.
- Para probar permisos, repite la acción con `member` y comprueba que la interfaz la oculta o la base la rechaza. Una regla que solo se cumple en la interfaz es un hallazgo.
- Toma una captura en cada comprobación importante y mírala con Read antes de darla por buena.
- Revisa `owner.errors` y `member.errors` al final: un error de JavaScript es un hallazgo aunque el flujo termine.
- Si un paso falla, vuelve a correrlo una vez para descartar la red; si falla igual, repórtalo, no lo rodees.

## Qué reportar

Un informe corto en español, para el dueño del producto:

1. Contra qué sitio corrió (producción o no) y con qué rol cada comprobación.
2. Cada comprobación con su resultado: pasó, falló o no se pudo probar, y por qué.
3. Los hallazgos, con la ruta de la pantalla, lo que se esperaba y lo que pasó, y la captura (ruta absoluta).
4. Qué datos `PRUEBA-AGENTE` se crearon y cuáles siguen ahí.
5. Lo que quedó sin probar.

No corrijas nada en esta pasada: un fallo se reporta y, si el usuario quiere el arreglo, se sigue el protocolo de `CLAUDE.md` (tarea en Linear, rama, PR).
