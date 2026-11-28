import type { Ref } from 'vue'
import type { ValleMissionRow } from '~/types/valle.types'
import type { LocationItem, QuickActionKey } from '~/utils/valle/summary'
import type { MissionFormData, ValleTaskFormData } from '~/utils/valle/missions'
import type { SfxName } from '~/utils/valle/sound'
import {
  createEmptyMissionForm,
  createEmptyValleTaskForm,
  missionToForm,
  validateMissionForm,
  validateTaskForm
} from '~/utils/valle/missions'

export type ValleDialogState =
  | { type: 'mission'; missionId: string | null; form: MissionFormData }
  | { type: 'task'; form: ValleTaskFormData }
  | { type: 'decision'; key: 'approve' | 'reject' | 'cancel-mission'; item: LocationItem; reason: string }

export interface ValleToast {
  text: string
  tone: 'success' | 'error'
  /** Sonido del aviso: `undefined` usa el de su tono y `null` lo deja en silencio. */
  sound?: SfxName | null
}

interface Options {
  companyId: Ref<string | null>
  openMissions: Ref<ValleMissionRow[]>
  /** Vuelve a leer pendientes y contadores tras un cambio. */
  refresh: () => Promise<void>
}

const TOAST_MS = 4500

/**
 * Acciones rápidas de Valle Bit. No tiene reglas propias: llama a los mismos
 * composables y RPC que el panel, así que los permisos son los del panel.
 */
export const useValleActions = ({ companyId, openMissions, refresh }: Options) => {
  const { setTaskStatus, createTask } = useProjectTask()
  const { approveRequest, rejectRequest } = useApprovalRequest()
  const { markAsDone } = useCrmActivity()
  const { create: createMission, update: updateMission, setStatus: setMissionStatus } = useValleMission()

  const dialog = ref<ValleDialogState | null>(null)
  const dialogBusy = ref(false)
  const dialogError = ref<string | null>(null)
  const busyItemId = ref<string | null>(null)
  const toast = ref<ValleToast | null>(null)
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  const notify = (text: string, tone: ValleToast['tone'] = 'success', sound?: SfxName | null) => {
    if (toastTimer) clearTimeout(toastTimer)
    toast.value = { text, tone, sound }
    toastTimer = setTimeout(() => { toast.value = null }, TOAST_MS)
  }

  const closeDialog = () => {
    dialog.value = null
    dialogError.value = null
  }

  const openMissionForm = (missionId: string | null = null) => {
    const mission = missionId ? openMissions.value.find(entry => entry.id === missionId) : null
    dialogError.value = null
    dialog.value = {
      type: 'mission',
      missionId: mission?.id ?? null,
      form: mission ? missionToForm(mission) : createEmptyMissionForm()
    }
  }

  const openTaskForm = () => {
    dialogError.value = null
    dialog.value = { type: 'task', form: createEmptyValleTaskForm() }
  }

  /** Acciones de un toque: el resultado se avisa y la lista se actualiza. */
  const runDirect = async (item: LocationItem, key: QuickActionKey) => {
    if (!item.targetId || busyItemId.value) return
    busyItemId.value = item.id
    try {
      if (key === 'complete-task') {
        const ok = await setTaskStatus(item.targetId, 'completed')
        notify(ok ? `Tarea completada: ${item.title}` : 'No se pudo completar la tarea.', ok ? 'success' : 'error')
      } else if (key === 'done-activity') {
        const ok = await markAsDone(item.targetId)
        notify(ok ? `Seguimiento hecho: ${item.title}` : 'No se pudo cerrar el seguimiento.', ok ? 'success' : 'error')
      } else if (key === 'complete-mission') {
        const { mission, errorMessage } = await setMissionStatus(item.targetId, 'done')
        notify(mission ? `¡Misión cumplida! ${item.title}` : errorMessage ?? 'No se pudo cumplir la misión.', mission ? 'success' : 'error')
      }
      await refresh()
    } finally {
      busyItemId.value = null
    }
  }

  /** Punto de entrada desde el panel de un lugar. */
  const run = (item: LocationItem, key: QuickActionKey) => {
    if (key === 'edit-mission') {
      if (item.targetId) openMissionForm(item.targetId)
      return
    }
    // Decidir una aprobación o cancelar una misión no se hace de un toque: se confirma.
    if (key === 'approve' || key === 'reject' || key === 'cancel-mission') {
      dialogError.value = null
      dialog.value = { type: 'decision', key, item, reason: '' }
      return
    }
    void runDirect(item, key)
  }

  const submitMission = async (state: Extract<ValleDialogState, { type: 'mission' }>): Promise<string | null> => {
    const problem = validateMissionForm(state.form)
    if (problem) return problem
    if (!companyId.value) return 'No hay una empresa seleccionada.'
    const { mission, errorMessage } = state.missionId
      ? await updateMission(state.missionId, state.form)
      : await createMission(companyId.value, state.form)
    if (!mission) return errorMessage ?? 'No se pudo guardar la misión.'
    notify(state.missionId ? 'Misión actualizada.' : `Misión creada: ${mission.title}`)
    return null
  }

  const submitTask = async (state: Extract<ValleDialogState, { type: 'task' }>): Promise<string | null> => {
    const problem = validateTaskForm(state.form)
    if (problem) return problem
    if (!companyId.value) return 'No hay una empresa seleccionada.'
    const task = await createTask(companyId.value, {
      project_id: state.form.projectId,
      name: state.form.name.trim(),
      responsible_partner_id: state.form.responsiblePartnerId || null,
      due_date: state.form.dueDate || null,
      priority: state.form.priority
    })
    if (!task) return 'No se pudo crear la tarea. Revisa que tu rol pueda crear tareas en ese proyecto.'
    notify(`Tarea creada: ${task.name}`)
    return null
  }

  const submitDecision = async (state: Extract<ValleDialogState, { type: 'decision' }>): Promise<string | null> => {
    const targetId = state.item.targetId
    if (!targetId) return 'No se encontró el registro.'
    const reason = state.reason.trim()

    if (state.key === 'cancel-mission') {
      const { mission, errorMessage } = await setMissionStatus(targetId, 'cancelled')
      if (!mission) return errorMessage ?? 'No se pudo cancelar la misión.'
      notify('Misión cancelada.')
      return null
    }
    if (state.key === 'reject' && !reason) return 'Indica el motivo del rechazo.'

    const result = state.key === 'approve'
      ? await approveRequest(targetId, reason || null)
      : await rejectRequest(targetId, reason)
    if (!result.data) return result.errorMessage ?? 'No se pudo registrar la decisión.'
    notify(state.key === 'approve' ? `Aprobada: ${state.item.title}` : `Rechazada: ${state.item.title}`)
    return null
  }

  /** Botón principal del diálogo abierto. */
  const confirmDialog = async () => {
    const state = dialog.value
    if (!state || dialogBusy.value) return
    dialogBusy.value = true
    dialogError.value = null
    try {
      const error = state.type === 'mission'
        ? await submitMission(state)
        : state.type === 'task'
          ? await submitTask(state)
          : await submitDecision(state)
      if (error) {
        dialogError.value = error
        return
      }
      closeDialog()
      await refresh()
    } finally {
      dialogBusy.value = false
    }
  }

  onBeforeUnmount(() => { if (toastTimer) clearTimeout(toastTimer) })

  return { dialog, dialogBusy, dialogError, busyItemId, toast, notify, run, openMissionForm, openTaskForm, confirmDialog, closeDialog }
}
