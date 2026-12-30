# Funciones SECURITY DEFINER y la clave pública (`anon`)

> TRY-65. Migración `20261203120000_lock_down_anon_security_definer.sql`,
> check `scripts/ci/check-anon-functions.sh`, lista blanca `scripts/ci/anon-functions-allowlist.txt`.
> TRY-140 agrega `scripts/ci/check-definer-guards.sh` para las que ejecuta `authenticated`.

## El problema

La clave publicable de Supabase (`SUPABASE_PUBLISHABLE_KEY`) viaja en el navegador. Con ella
cualquiera actúa con el rol `anon` y puede llamar por PostgREST a toda función del esquema
`public` para la que `anon` tenga `EXECUTE`.

PostgreSQL concede `EXECUTE` a `PUBLIC` en cada función nueva, y Supabase además se lo concede
a `anon`. Una función `SECURITY DEFINER` corre con los permisos de su dueño y no aplica RLS.
Si además no valida la empresa, cualquiera puede leer o escribir datos de otras empresas.
Así nacieron TRY-63 (órdenes en otra empresa) y TRY-64 (escalada a owner).

## La regla

1. **Cerrado por defecto.** Desde esta migración, las funciones nuevas nacen sin `EXECUTE`
   para `PUBLIC` ni `anon`. `authenticated` y `service_role` sí lo reciben en `public`.
2. **Validar la empresa por dentro.** Toda función `SECURITY DEFINER` del panel llama a
   `user_belongs_to_company` (o a `is_company_admin` si requiere owner/admin). Si recibe el id
   de una fila (orden, proyecto…), toma el `company_id` de la fila, no de un parámetro.
3. **`SET search_path = public`** para que nadie pueda inyectar objetos con otro esquema.
4. **`REVOKE`/`GRANT` explícitos** en la misma migración, aunque el valor por defecto ya cierre.
5. **Las funciones internas** (las que solo llaman otras funciones) no se conceden a
   `authenticated`: así no se pueden invocar sueltas desde el navegador.

## Quién pertenece a una empresa

`rel_partner_company` guarda dos tipos de relación en `relationship_type`:

| Valor | Quién es | ¿Entra al panel? |
|---|---|---|
| `team` | Owner, admin o miembro del equipo | Sí |
| `partner` | Contacto de negocio: cliente o proveedor | No, aunque tenga cuenta en Flowbit |

Desde TRY-138 (`20261209190000_enforce_tenant_isolation.sql`), los helpers
`user_belongs_to_company`, `is_company_member`, `is_company_admin`, `is_company_owner_user` y los
de aprobaciones solo cuentan relaciones `team`.

- En RLS y RPC usa siempre esos helpers. Si consultas `rel_partner_company` directamente para
  decidir permisos, filtra `relationship_type = 'team'`.
- En `partner`, cada quien ve su propio registro y los contactos de sus empresas.
- Desde TRY-113 los helpers también exigen el código a quien activó la verificación en dos pasos
  ([`security-mfa.md`](security-mfa.md)).
- `scripts/ci/check-tenant-isolation.sql` lo prueba con cuatro personas (owner, miembro, contacto
  con cuenta y usuario ajeno). Corre al final de `npm run db:check`. Si agregas una regla de acceso
  delicada, suma ahí su caso.

## Políticas RLS: la empresa una vez por consulta

`user_belongs_to_company(company_id)` depende de la fila: PostgreSQL la ejecuta en cada una y el
costo crece con la tabla. Desde TRY-148 (`20261227120000_rls_company_once_per_query.sql`) las
políticas que filtran filas comparan contra la lista de empresas de la persona, que se calcula una
sola vez:

```sql
-- Equipo
USING (company_id = ANY (ARRAY(SELECT public.my_company_ids())))
-- Solo owner/admin
USING (company_id = ANY (ARRAY(SELECT public.my_admin_company_ids())))
```

- **Escríbelo con `= ANY (ARRAY(SELECT …))`, no con `IN (SELECT …)`.** Dentro de un `EXISTS` (tablas
  hijas como `order_line`), `IN` vuelve a llamar la función por cada fila.
- **`WITH CHECK` y los RPC** siguen con `user_belongs_to_company` e `is_company_admin`: revisan una
  fila, no un listado.
- Las dos funciones le preguntan a esos helpers por cada empresa. La regla de pertenencia vive en un
  solo lugar: no la copies en ellas.

Ya usan este patrón: órdenes (líneas, pagos y devoluciones), productos, kardex, existencias,
pickings, proyectos, tareas, leads, actividades, gastos, asistencias y bitácora. Las demás tablas
conservan el helper por fila, con el mismo acceso.

**Contactos (TRY-150).** `partner` no tiene `company_id`: su política busca la relación en
`rel_partner_company`, que filtra por empresa con el mismo patrón
(`20261230120000_rls_partner_once_per_query.sql`).

**Las que faltan** están en `scripts/ci/rls-per-row-pending.txt`. `scripts/ci/check-rls-per-row.sh`
corre en `npm run db:check` y falla si una política nueva llama a un helper de empresa en su `USING`, o
si conviertes una y no quitas su línea. La lista solo se acorta.

Medición en PostgreSQL 16 local, como owner de una empresa con 20 000 filas por tabla (30 000 en
total). Mediana de 3; en Supabase Cloud los tiempos serán otros:

| Consulta | Antes | Después |
|---|---|---|
| Contar órdenes | 189 ms | 2 ms |
| Contar movimientos del kardex | 193 ms | 2 ms |
| Contar asistencias | 203 ms | 4 ms |
| `v_orders`, 1000 filas | 1255 ms | 21 ms |
| `v_order_lines`, contar | 1072 ms | 82 ms |
| `v_revenue_ledger`, sumar | 447 ms | 29 ms |
| `v_project_tasks`, contar | 814 ms | 32 ms |
| Órdenes, página de 1000 | 15 ms | 6 ms |
| Una orden por id | 0.9 ms | 1.3 ms |

Contactos, como owner de una empresa con 5 000 contactos (7 500 en total):

| Consulta | Antes | Después |
|---|---|---|
| Contar contactos | 194 ms | 21 ms |
| Contactos, página de 1000 por nombre | 26 ms | 4 ms |
| Contar relaciones de la empresa | 150 ms | 2 ms |
| Relaciones con su contacto, 1000 por nombre | 52 ms | 6 ms |
| Un contacto por id | 1.0 ms | 1.1 ms |

## Quién es la persona: el correo verificado

La identidad sale de `auth.users.email` con `email_confirmed_at`, nunca de `partner.email`. Ese
campo es un dato de contacto que cada quien puede editar en su perfil, y los admins en sus contactos.

Desde TRY-139 (`20261209200000_verified_email_identity.sql`):

- **Alta de la cuenta** (`handle_new_user`): el contacto y la empresa personal se crean al confirmar
  el correo, no al registrarse. Si ya había un contacto con ese correo y sin cuenta, se enlaza.
  Si Supabase tiene apagado «Confirm email», todo correo nace confirmado y la regla no protege:
  mantenlo encendido en producción (Authentication → Sign In / Providers → Email).
- **Invitaciones** (`invite_partner_by_email`): van a la cuenta con ese correo verificado. Si no
  existe, esperan en un contacto propio de la empresa que invita y pasan a la persona cuando
  confirma ese correo.
- **Pedidos en la tienda** (`get_storefront_my_orders`): se buscan con el correo verificado.

En una función nueva, si necesitas saber quién es alguien por su correo, compara con `auth.users`.
Usa `partner.email` solo para buscar contactos dentro de una empresa.

## Funciones públicas a propósito

Están en `scripts/ci/anon-functions-allowlist.txt`, agrupadas:

| Grupo | Por qué son públicas |
|---|---|
| Tienda en línea (`get_storefront*`, `place_storefront_order`, `ingest_storefront_events`…) | Resuelven la empresa por `slug` y solo exponen lo publicado |
| Sitio web (`get_website*`, `search_website`, `submit_website_*`…) | Igual, por `slug`; los envíos tienen honeypot y límites |
| Cotizaciones (`get_public_quote`, `respond_public_quote`) | Token aleatorio por cotización |
| Kiosco (`kiosk_info`, `kiosk_punch`) | Token del kiosco + NIP del empleado |
| Proyecto compartido (`get_public_project_view`) | Responde solo si `project.is_public` |
| Helpers de RLS (`user_belongs_to_company`, `is_company_member`…) | Solo responden sobre `auth.uid()`; para `anon` devuelven `false`. Se dejan abiertos para que una política evaluada como `anon` no falle |

## Qué cerró la migración

- **Funciones del panel** (POS, equipo, invitaciones, contactos, estado de proyectos y tareas,
  `preview_order_stock_shortages`…): sin `anon`; `authenticated` las conserva.
- **Funciones internas** (`seed_product_uoms`, `ensure_restock_task`, `close_restock_task`,
  `get_or_create_restock_project`, `resolve_picking_origin`, `approver_can_act_on_category`,
  `audit_row_change` (trigger de la bitácora, TRY-24),
  `assert_*`): solo `service_role` y las funciones que las llaman.
- **`preview_order_stock_shortages`** ahora valida que la orden sea de una empresa del usuario.

## Agregar una RPC pública

```sql
CREATE OR REPLACE FUNCTION public.get_public_thing(p_token TEXT) ... SECURITY DEFINER SET search_path = public ...;

REVOKE ALL ON FUNCTION public.get_public_thing(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_thing(TEXT) TO anon, authenticated;
```

Luego agrega `get_public_thing(p_token text)` a la lista blanca, con un comentario de qué la
protege. La firma va como la imprime `pg_get_function_identity_arguments`. Si el check falla,
su salida muestra la línea exacta que falta.

> Si borras y recreas una función (`DROP FUNCTION` + `CREATE`), pierde sus permisos.
> Vuelve a escribir el `GRANT` en la misma migración.

## El check de validación de empresa

Una RPC del panel no la alcanza `anon`, pero sí cualquier usuario con sesión, también el de otra
empresa. `scripts/ci/check-definer-guards.sh` (TRY-140) falla cuando una función `SECURITY DEFINER`:

- no fija su `search_path` (incluye las de triggers), o
- la puede ejecutar `authenticated` y no llama a ningún helper: `user_belongs_to_company`,
  `is_company_admin`, `is_company_member`, `is_company_owner_user`, `is_own_partner`,
  `hr_is_own_employee`, `valle_is_team_partner`, `approval_can_view` o `approval_assert_owner_or_admin`.

Qué hacer si falla con tu función:

| Caso | Solución |
|---|---|
| RPC del panel | Valida con un helper usando el `company_id` de la fila |
| Solo la llaman otras funciones `SECURITY DEFINER` | `REVOKE ALL … FROM PUBLIC, anon, authenticated` |
| No necesita empresa (solo mira `auth.uid()`, delega en otra que valida…) | Agrega `firma \| motivo` a `scripts/ci/definer-guards-allowlist.txt` |

Las públicas de `anon-functions-allowlist.txt` no se piden otra vez. Una entrada sin motivo o que ya
no hace falta también falla, para que la lista no envejezca. Si creas un helper nuevo, súmalo a
`GUARDS` en el script.

El check confirma que el helper se llama, no que se use bien: si la regla es delicada, agrega su caso
a `check-tenant-isolation.sql`.

## Verificar en local

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/flowbit_check npm run db:check
```

Aplica toda la cadena de migraciones y al final imprime
`✓ anon solo ejecuta las N funciones SECURITY DEFINER de la lista blanca`,
`✓ N funciones SECURITY DEFINER con search_path fijo; …`,
`✓ ninguna política RLS nueva pregunta por la empresa en cada fila; …` y
`✓ aislamiento entre empresas: equipo, contactos y usuarios ajenos`.
