# Guía de contribución

¡Gracias por ayudar a mejorar Flowbit!

## Flujo de ramas

1. Crea tu rama desde `develop`: `feat/{nombre}`, `fix/{nombre}` o `refactor/{nombre}`.
2. Abre el Pull Request hacia `develop`. `main` es producción y solo se actualiza desde `develop`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/) en inglés: `feat(crm): add lead timeline`.
Tipos: `feat`, `fix`, `refactor`, `docs`, `style`, `chore`, `test`, `perf`.

## Convenciones

- Código en inglés; textos de interfaz en español (`es-MX`).
- TypeScript estricto, sin `any`; `<script setup lang="ts">`.
- Toda tabla de negocio: `company_id`, RLS, auditoría, `active` (soft delete). Nunca edites migraciones pasadas.
- No edites `types/database.types.ts` a mano (`npm run db:types`).
- Detalle completo en [CLAUDE.md](CLAUDE.md).

## Pruebas

- **Unitarias** (`npm test`, Vitest): funciones puras en `tests/`.
- **Nombres únicos en los auto-imports** (dentro de `npm test`, `tests/utils/autoImports.test.ts`):
  Nuxt importa solo lo que exportan `app/utils`, `app/composables` y `app/stores`. Si dos archivos
  exportan el mismo nombre, usa uno y descarta el otro, y una página puede ejecutar la función
  equivocada. La prueba falla e indica los archivos: renombra uno de los dos, o quita el `export`
  si solo se usa en su archivo.
- **E2E de humo** (`npm run test:e2e`, Playwright): recorren el build de producción en
  Chromium sin base de datos. Cubren la landing, `/funcionalidades`, el manual, `/health`,
  las redirecciones del panel sin sesión (`/admin` → `/?redirect=…`) y la página 404.
  Viven en `e2e/` y la configuración en `playwright.config.ts`.

Para correr las E2E en local:

```bash
npx playwright install chromium   # solo la primera vez
SUPABASE_URL=https://example.supabase.co \
SUPABASE_PUBLISHABLE_KEY=ci-placeholder \
NUXT_PUBLIC_SITE_URL=http://localhost:3000 \
npm run build
npm run test:e2e
```

- Playwright levanta `node .output/server/index.mjs` en el puerto 3000 con credenciales
  ficticias; si ya tienes un servidor en ese puerto, lo reutiliza.
- Las pruebas no deben depender de datos: con la URL ficticia las llamadas a Supabase
  fallan (y `/health` responde 503), y eso es lo esperado.
- Si ya tienes un Chromium instalado cuya versión no coincide con `@playwright/test`,
  apúntalo con `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/ruta/a/chrome`.
- Para depurar un fallo: `npx playwright test --trace on` y `npx playwright show-report`.
- En la CI corren en el job `e2e` de `.github/workflows/ci.yml`; si fallan, el reporte
  queda como artefacto `playwright-report`.

### Migraciones SQL

El job `migrations` de la CI aplica **toda** la cadena `supabase/migrations/*.sql`, en orden,
sobre un PostgreSQL 16 limpio. Si una migración falla, el PR queda en rojo con el archivo,
la línea y el error. Antes de aplicar las migraciones, el job también revisa que el PR:

- no modifique, borre ni renombre migraciones que ya están en la rama base, y
- use un timestamp posterior a la última migración de la base. `supabase db push` rechaza
  las migraciones con fecha anterior. Si otro PR con migración se fusiona antes que el tuyo,
  renombra tu archivo con una fecha más reciente.

Para correrlo en local necesitas una base **vacía** de PostgreSQL 15 o superior:

```bash
createdb flowbit_check
DATABASE_URL=postgres://postgres:postgres@localhost:5432/flowbit_check npm run db:check
# Con Docker:
#   docker run --rm -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:16
#   DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run db:check
```

Una base limpia no trae lo que Supabase Cloud ya incluye. `scripts/ci/supabase-stubs.sql`
crea lo mínimo: los roles `anon`, `authenticated` y `service_role`, `auth.users`, `auth.uid()`,
`auth.role()`, `auth.jwt()`, `storage.buckets`, `storage.objects` y `storage.foldername()`.
Si tu migración usa otra pieza de Supabase, agrégala ahí con su firma real.
`pg_cron` no existe en la imagen y las migraciones que lo usan ya lo detectan y lo omiten.
La validación detecta errores de SQL, referencias rotas y dependencias en mal orden.
Los permisos de RLS solo se prueban en lo esencial: `scripts/ci/check-tenant-isolation.sql` verifica
que un contacto o un usuario ajeno no vea ni cambie datos de la empresa, y
`scripts/ci/check-quote-email.sql` prueba el envío de cotizaciones por correo. El resto sigue requiriendo
un proyecto de Supabase.

Al final, `db:check` corre `scripts/ci/check-anon-functions.sh`: falla si `anon` (la clave
pública) puede ejecutar una función `SECURITY DEFINER` que no esté en
`scripts/ci/anon-functions-allowlist.txt`. Las funciones nuevas ya nacen cerradas para `anon`.
Si tu RPC debe ser pública, concede el permiso en la migración y agrégala a la lista con un
comentario de por qué.

También corre `scripts/ci/check-definer-guards.sh`: falla si una función `SECURITY DEFINER` no fija su
`search_path`, o si la puede ejecutar cualquier usuario con sesión y no valida la empresa. Si no
necesita validarla, agrégala con su motivo a `scripts/ci/definer-guards-allowlist.txt`.
`scripts/ci/check-rls-per-row.sh` falla si una política RLS nueva pregunta por la empresa en cada fila.
Patrón completo en [`docs/security-definer.md`](docs/security-definer.md).

## Dependencias

Dependabot (`.github/dependabot.yml`) abre cada lunes PRs hacia `develop`, agrupados para que
no lleguen decenas sueltos: `nuxt-vue`, `supabase`, `tiptap`, `tailwind`, `dev` y `actions`.
Los saltos de versión mayor no se proponen solos: se evalúan a mano en una tarea propia.

Para revisar un PR de Dependabot:

1. Espera a que la CI termine en verde (pruebas, build, typecheck, E2E y auditoría).
2. Lee las notas de la versión de los paquetes del grupo, sobre todo si es Nuxt, Supabase o Tiptap.
3. Si la CI falla por un cambio de API, corrige el código en la misma rama del PR
   (`@dependabot` no la reescribe mientras tenga commits ajenos) o ciérralo y abre una tarea.
4. Fusiona con «Squash and merge».

El job `audit` de la CI corre `npm audit --omit=dev --audit-level=high`: falla si una
dependencia **de producción** tiene una vulnerabilidad alta o crítica conocida. Si falla:

- Prueba `npm audit fix`, que respeta los rangos de `package.json`, y confirma que pasen `npm test`, `npm run typecheck` y `npm run build`.
- Si el arreglo exige subir de versión mayor, abre una tarea y, mientras tanto, documenta en el PR por qué el riesgo no aplica.
- Si la dependencia es transitiva y su paquete padre aún no publica el arreglo, fija la versión corregida en `overrides`
  de `package.json` y pruébala con `npm run build`. Hoy hay uno: `tar` 8 dentro de `@mapbox/node-pre-gyp`
  (llega por `nuxt → nitropack → @vercel/nft`, solo se usa al compilar). Quítalo cuando `node-pre-gyp` pida `tar` 8 por su cuenta.
- `unplugin` está en `devDependencies` aunque el código no lo importe. Fija la versión 3 en la raíz de `node_modules`:
  sin ella, el lockfile que escribe npm 11 (el que usa Dependabot) falla en `npm ci` con npm 10 (Node 22, el de la CI)
  con `Missing: unplugin@… from lock file`. Quítala cuando la CI use npm 11 o cuando ningún paquete pida `unplugin` 2.
- Las vulnerabilidades de desarrollo (`vitest`, `playwright`…) no bloquean el PR: no viajan al servidor.

## Checklist de PR

- [ ] Descripción clara y enlace a la tarea relacionada.
- [ ] Compila (`npm run build`).
- [ ] Sin errores de tipos (`npm run typecheck`); no se usa `any` ni `@ts-ignore` para silenciarlos.
- [ ] Migraciones nuevas (si aplica) con RLS y tipos regenerados; el job `migrations` en verde.
- [ ] Funciones `SECURITY DEFINER` nuevas con validación de empresa, `SET search_path` y `REVOKE`/`GRANT` explícitos.
- [ ] Documentación actualizada en `docs/` y, si aplica, artículo en `app/utils/manual/`.
- [ ] Sin secretos ni `.env` en el commit.
