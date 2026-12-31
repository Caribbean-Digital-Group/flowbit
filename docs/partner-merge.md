# Fusionar contactos duplicados (TRY-123)

Un mismo cliente puede quedar registrado varias veces: a mano, por CSV, desde el POS, al comprar en la tienda o
con un lead. Mientras está repetido, su saldo, su antigüedad y sus métricas salen partidos.

| Pieza | Dónde |
|---|---|
| Tabla, RPC y reglas | `supabase/migrations/20261228120000_merge_partners.sql` |
| Detección y textos (puro) | `app/utils/partnerDuplicates.ts` (`tests/utils/partnerDuplicates.test.ts`) |
| Acceso a los RPC | `app/composables/usePartnerMerge.ts` |
| Pantalla | `/admin/partners/duplicates` |
| Desde la ficha | menú → «Fusionar en otro contacto» (`components/Partner/MergeModal.vue`) |
| Prueba en la CI | `scripts/ci/check-partner-merge.sql` |

## Detección

Corre en el navegador sobre los contactos activos de la empresa. Dos contactos se proponen juntos si comparten:

- **correo** (sin distinguir mayúsculas);
- **RFC**, salvo los genéricos del SAT (`XAXX010101000`, `XEXX010101000`);
- **teléfono o celular**, por sus últimos 10 dígitos;
- **nombre**, sin acentos, signos ni forma legal («SA de CV», «S de RL»…).

RFC y teléfono solo cuentan entre contactos del mismo tipo: una persona suele llevar los de la empresa donde trabaja.
La detección solo propone; nunca fusiona sola.

## Aviso al capturar (TRY-153)

El mismo criterio avisa «Ya existe un contacto parecido» antes de crear el duplicado. Nunca impide guardar.

| Dónde | Qué ofrece |
|---|---|
| `/admin/partners/create` | Enlace a la ficha existente, en otra pestaña para no perder lo capturado |
| Alta rápida del POS | «Usar este»: asocia el cliente existente al ticket |
| Alta y edición de un lead | «Usar este»: vincula el contacto existente. El contacto nuevo hereda el correo y el teléfono del lead (`useCrmLeadContact`, TRY-156) |
| Importación CSV | Marca las filas y permite omitirlas todas en un paso (`docs/csv-import.md`) |

`buildMatchIndex` arma un índice por listado y `findSimilarPartners` consulta en él, así que escribir no recorre todos
los contactos. Si no se conoce el tipo, RFC y teléfono se comparan contra personas y empresas. Los archivados también
se muestran, salvo en el POS, que solo carga activos: a veces conviene restaurar en lugar de crear.

## Qué hace `merge_partner(p_company_id, p_source, p_target)`

Todo ocurre en una transacción y solo para owner/admin. `preview_partner_merge` devuelve los conteos y el motivo si no se puede.

1. **Mueve** al destino: órdenes de venta y compra (también las archivadas), gastos, leads, actividades, proyectos y
   tareas a su cargo, cliente predeterminado de cajas, responsable de reabastecimiento, autor del blog y contactos hijos.
   Los pagos siguen a su orden.
2. **Resuelve choques:** si el destino ya tiene lista de precios, conserva la suya. Si ya surte el mismo producto,
   conserva sus condiciones y hereda la marca de preferido.
3. **Completa** los datos vacíos del destino. Las notas se juntan. El domicilio se hereda completo o no se hereda.
   El límite de crédito nunca cambia.
4. **Retira** el origen: deja de ser contacto de la empresa y, si ninguna otra lo usa, se archiva sin correo.
5. **Registra** la fusión en `partner_merge`, con la ficha original, y en la bitácora de auditoría.

### Cuándo no se puede

| Motivo | Por qué |
|---|---|
| `same_partner` | Es el mismo contacto |
| `not_a_contact` | Alguno no es contacto activo de la empresa |
| `source_has_account` | El origen tiene cuenta: su identidad no se transfiere |
| `source_in_team` | El origen es o fue parte del equipo |
| `source_is_employee` | Asistencias y nómina cuelgan del empleado, que no cambia de contacto |

En los tres últimos casos basta con hacerlo al revés: conservar ese contacto.

## Decisiones

- **Contactos compartidos.** `partner` no tiene `company_id`, así que la fusión se limita a los registros de la empresa. Si otra
  empresa usa el origen, ahí no cambia nada. Si otra usa el destino, o este tiene cuenta, su ficha no se completa.
- **El origen pierde su correo.** El registro de cuentas enlaza por correo (`handle_new_user`) y podría revivir la ficha
  retirada. El correo queda en `partner_merge.source_snapshot`. Si el cliente vuelve a comprar en la tienda con ese correo
  y el destino tiene otro, se crea un contacto nuevo.
- **Lo que se queda en el origen.** Aprobaciones y «creada por» conservan a la persona original: son historial de quién hizo qué.
- **No hay «deshacer».** `partner_merge` permite saber qué se unió, pero separar las órdenes sería una decisión manual.

## Al agregar una tabla que apunte a `partner`

`check-partner-merge.sql` recorre las llaves foráneas y falla si alguna no está clasificada. Agrégala como `moved` (y súmala a
`merge_partner` en una migración nueva) o como `kept`.
