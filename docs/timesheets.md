# Registro de horas (timesheets)

> TRY-46, fase 1. Migración `20261211120000_create_project_timesheet.sql`, composable
> `useProjectTimesheet`, cálculo puro en `app/utils/timesheet.ts` (probado en
> `tests/utils/timesheet.test.ts`). Guía del manual: `project-timesheets`.

## Qué resuelve

`project_task` ya tenía `estimated_hours` y `actual_hours`, pero las horas reales se escribían a mano.
Ahora cada persona registra el tiempo que dedica a una tarea (quién, qué día, cuántas horas, si es
facturable) y la base suma esos registros en `actual_hours`.

## Modelo

`project_timesheet` (estructura estándar: `company_id`, `active`, auditoría, trigger `updated_at`).

| Columna | Notas |
|---|---|
| `task_id` | FK a `project_task`, `ON DELETE CASCADE` |
| `project_id` | FK a `project`. Lo copia el trigger desde la tarea; el valor del cliente se ignora |
| `partner_id` | Quién trabajó (FK a `partner`). Si no se envía, es quien registra (`current_user_partner_row_id()`). Debe ser del equipo de la empresa (`rel_partner_company` tipo `team`, aceptada y activa) |
| `work_date` | Fecha de calendario. En el cliente siempre con `localDateKey()` |
| `hours` | `NUMERIC(6,2)`, `> 0` y `<= 24` |
| `description` | Opcional |
| `billable` | `true` por defecto |

Sin `DELETE`: un registro se archiva (`active = false`) y deja de sumar. Los archivados siguen
en la exportación de datos (`proyectos/registro_horas.csv`).

## Triggers

| Trigger | Qué hace |
|---|---|
| `project_timesheet_before_write` (BEFORE INSERT/UPDATE) | Toma `company_id` y `project_id` de la tarea. Rechaza una tarea de otra empresa y mover un registro entre empresas. Llena `partner_id` y valida que sea del equipo |
| `project_timesheet_after_write` (AFTER INSERT/UPDATE de `task_id`, `hours`, `active`) | Recalcula `actual_hours` de la tarea (y de la tarea anterior si cambió) |
| `project_task_keep_logged_hours` (BEFORE UPDATE OF `actual_hours` en `project_task`) | Si la tarea tiene registros, ignora el valor que llegue y deja la suma |

Regla de `actual_hours`: **solo se recalcula si la tarea tiene al menos un registro** (activo o
archivado). Las tareas sin registros conservan el valor capturado a mano. Con registros, es la
suma de los activos (0 si todos se archivaron).

Todas las funciones son `SECURITY DEFINER` internas (`SET search_path = public`, sin `EXECUTE`
para `PUBLIC`, `anon` ni `authenticated`), como indica `docs/security-definer.md`. El trigger de
`project_task` solo actúa sobre `actual_hours`, así que no interfiere con la experiencia de
Valle Bit (`valle_xp_task_completed`, que escucha `status`) ni con `recompute_project_metrics`.

## Permisos (RLS)

| Acción | Member | Owner / admin |
|---|---|---|
| Ver | Sus registros | Todos los de la empresa |
| Registrar | Solo a su nombre | A nombre de cualquier persona del equipo |
| Editar / archivar | Sus registros | Cualquiera de la empresa |
| Borrar | No | No |

Las políticas usan `user_belongs_to_company`, `is_own_partner` e `is_company_admin`.
Como un member solo ve sus registros, las vistas que muestran totales del proyecto usan
`project_task.actual_hours` (visible para todo el equipo), no la suma de registros.

## Pantallas

- **Detalle de tarea** (`/admin/tasks/[id]`): sección «Horas registradas» con la barra horas
  registradas vs. estimadas, el formulario rápido «Registrar horas» (fecha, horas, descripción,
  facturable) y la lista de registros. Con registros, «Horas reales» queda de solo lectura.
- **Detalle de proyecto** (`/admin/projects/[id]`): barra de horas del proyecto (suma de las
  tareas) y columna «Horas» por tarea. Owner/admin ven además horas facturables y personas.
- **Mis horas** (`/admin/timesheets`): cuadrícula semanal lunes–domingo (tarea × día) con totales,
  navegación entre semanas, registro rápido (al tocar una celda se llenan tarea y día), edición y
  archivo de registros. Owner/admin pueden cambiar de persona.

La barra de horas usa `hoursProgress`: verde por debajo del 80 % de lo estimado, ámbar desde el
80 % y rojo al pasarse. El campo «Horas» acepta `1.5`, `1,5` o `1:30` (`parseHoursInput`).

## Tipos

`types/database.types.ts` se actualizó a mano solo con la tabla `project_timesheet`, en el mismo
formato que genera Supabase. Al correr `npm run db:types` tras aplicar la migración, el archivo
se regenera y debe quedar igual.

## Fuera de alcance (fases siguientes)

- Costo por hora y costo real de la tarea a partir de las horas.
- «Facturar horas»: convertir horas facturables en una orden de venta.
