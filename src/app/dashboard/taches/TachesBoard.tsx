'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus, Calendar, Trash2, Loader2, ListTodo, ArrowRight, ArrowLeftRight, Pencil, CheckCheck,
  Play, Pause, Square, Clock, History,
} from 'lucide-react'
import type { Task, TaskPriority, TaskStatus, TimeEntry } from '@/types'
import { cn, formatDate, formatDuration, formatDurationWithSeconds, PRIORITY_LABELS, TASK_STATUS_LABELS } from '@/lib/utils'
import { useTimer } from '@/lib/timer/TimerContext'
import PageHeader from '@/components/ui/PageHeader'
import BentoCard from '@/components/ui/BentoCard'
import EmptyState from '@/components/ui/EmptyState'
import PillTabs from '@/components/ui/PillTabs'
import { PrimaryButton, SecondaryButton } from '@/components/ui/Button'
import CloseButton from '@/components/ui/CloseButton'
import ModalShell from '@/components/ui/ModalShell'

// ─── Types ────────────────────────────────────────────────────────────────────

interface MemberOption { id: string; name: string }
interface ClientOption { id: string; name: string }
export interface WorkspaceOption { id: string; name: string; kind: string; logo_url: string | null }

type HistoryEntry = Pick<TimeEntry, 'id' | 'task_id' | 'user_id' | 'started_at' | 'ended_at' | 'duration_seconds' | 'entry_type' | 'note'>

const EMPTY_ADD_TIME_FORM = { date: new Date().toISOString().split('T')[0], hours: '', minutes: '', note: '' }

interface TachesBoardProps {
  view: 'org' | 'perso'
  currentUserId: string
  canCreate: boolean
  initialTasks: Task[]
  members: MemberOption[]
  clients: ClientOption[]
  initialTimeTotals: Record<string, number>
  // ── Optionnel, utilisé uniquement par /dashboard/mes-taches (cross-espaces)
  // — jamais passé par /dashboard/taches, qui garde donc exactement son
  // comportement actuel (titre "Tâches"/"Mes tâches" et regroupement par
  // membre dérivés de `view` comme avant).
  pageTitle?: string
  groupByMember?: boolean
  // Présent = affiche une pastille d'espace par carte + un sélecteur
  // d'espace (défaut = celui dont l'id est `defaultWorkspaceId`) dans la
  // modale de création, dont la valeur est envoyée en `workspace_id` au POST.
  workspaces?: WorkspaceOption[]
  defaultWorkspaceId?: string
}

// ─── Config ───────────────────────────────────────────────────────────────────

const COLUMNS: { id: TaskStatus; dotColor: string; ringColor: string }[] = [
  { id: 'a_faire',  dotColor: 'bg-gray-400',  ringColor: 'ring-gray-300'  },
  { id: 'en_cours', dotColor: 'bg-blue-500',  ringColor: 'ring-blue-300'  },
  { id: 'termine',  dotColor: 'bg-green-500', ringColor: 'ring-green-300' },
]

const PRIORITIES: { value: TaskPriority; chipClass: string }[] = [
  { value: 'basse',   chipClass: 'badge-gray'  },
  { value: 'normale', chipClass: 'badge-blue'  },
  { value: 'haute',   chipClass: 'badge-amber' },
  { value: 'urgente', chipClass: 'badge-red'   },
]

// 'approuve' n'avance jamais via ce bouton générique — c'est une action
// dédiée ("Approuver"), pas une étape du cycle a_faire → en_cours → termine.
const NEXT_STATUS: Record<TaskStatus, TaskStatus | null> = {
  a_faire: 'en_cours',
  en_cours: 'termine',
  termine: null,
  approuve: null,
}
const NEXT_STATUS_LABEL: Record<TaskStatus, string> = {
  a_faire: 'Démarrer',
  en_cours: 'Terminer',
  termine: '',
  approuve: '',
}

type FormState = {
  title: string
  description: string
  assigned_to: string
  client_id: string
  priority: TaskPriority
  status: TaskStatus
  deadline: string
  workspace_id: string
}

const EMPTY_FORM: FormState = {
  title: '', description: '', assigned_to: '', client_id: '',
  priority: 'normale', status: 'a_faire', deadline: '', workspace_id: '',
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function TachesBoard({
  view, currentUserId, canCreate, initialTasks, members, clients, initialTimeTotals,
  pageTitle, groupByMember: groupByMemberProp, workspaces, defaultWorkspaceId,
}: TachesBoardProps) {
  const [tasks, setTasks]       = useState<Task[]>(initialTasks)
  const [draggingId, setDraggingId]         = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null)
  const [deletingId, setDeletingId]         = useState<string | null>(null)

  // ─── Time tracking ───────────────────────────────────────────────────────────
  // Le chrono actif (running/pausé) est géré globalement par TimerContext —
  // monté dans le layout, partagé avec la bannière persistante visible sur
  // toutes les pages. Ici on ne garde localement que ce qui est propre à
  // cette page : le total accumulé par tâche, et l'historique/ajout manuel.
  const timer = useTimer()
  const [timeTotals, setTimeTotals] = useState<Record<string, number>>(initialTimeTotals)

  // Historique par tâche (chargé à la demande, à l'ouverture du panneau)
  const [entriesByTask, setEntriesByTask] = useState<Record<string, HistoryEntry[]>>({})
  const [historyTaskId, setHistoryTaskId] = useState<string | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)

  // Ajout manuel de temps
  const [addTimeTaskId, setAddTimeTaskId] = useState<string | null>(null)
  const [addTimeForm, setAddTimeForm]     = useState(EMPTY_ADD_TIME_FORM)
  const [addTimeSaving, setAddTimeSaving] = useState(false)
  const [addTimeError, setAddTimeError]   = useState<string | null>(null)

  // Source de vérité unique pour le total d'une tâche : on va chercher toutes
  // ses sessions en DB (timer + manuel) et on ressomme, plutôt que de faire
  // confiance à de l'arithmétique locale qui peut dériver (double appel,
  // réponse partielle, etc.). Rafraîchit aussi l'historique si déjà ouvert/
  // chargé pour cette tâche, pour qu'il reste cohérent avec le total affiché.
  const refreshTaskTotal = async (taskId: string) => {
    const res = await fetch(`/api/time-entries?task_id=${taskId}`)
    if (!res.ok) return
    const { data } = await res.json()
    const entries: HistoryEntry[] = data ?? []
    const total = entries.reduce((sum, e) => sum + (e.duration_seconds ?? 0), 0)
    setTimeTotals(prev => ({ ...prev, [taskId]: total }))
    setEntriesByTask(prev => (taskId in prev ? { ...prev, [taskId]: entries } : prev))
  }

  // Dès que l'entrée active du contexte global change d'identité (démarrage
  // d'une autre tâche qui finalise celle-ci, ou arrêt — déclenché depuis
  // CETTE page ou depuis la bannière ailleurs), on rafraîchit le total de la
  // tâche qui vient de perdre son chrono. Couvre tous les cas en un seul
  // endroit plutôt que de dupliquer la logique dans chaque bouton.
  const prevActiveRef = useRef<{ id: string; task_id: string } | null>(null)
  useEffect(() => {
    const prev = prevActiveRef.current
    const current = timer.activeEntry ? { id: timer.activeEntry.id, task_id: timer.activeEntry.task_id } : null
    if (prev && prev.id !== current?.id) {
      refreshTaskTotal(prev.task_id)
    }
    prevActiveRef.current = current
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.activeEntry?.id])

  // ─── Historique des sessions ─────────────────────────────────────────────────

  const openHistory = async (taskId: string) => {
    setHistoryTaskId(taskId)
    if (entriesByTask[taskId]) return
    setHistoryLoading(true)
    const res = await fetch(`/api/time-entries?task_id=${taskId}`)
    if (res.ok) {
      const { data } = await res.json()
      setEntriesByTask(prev => ({ ...prev, [taskId]: data }))
    }
    setHistoryLoading(false)
  }

  const deleteHistoryEntry = async (entryId: string, taskId: string) => {
    const res = await fetch(`/api/time-entries/${entryId}`, { method: 'DELETE' })
    if (res.ok) await refreshTaskTotal(taskId)
  }

  // ─── Ajout manuel de temps ───────────────────────────────────────────────────

  const openAddTime = (taskId: string) => {
    setAddTimeTaskId(taskId)
    setAddTimeForm(EMPTY_ADD_TIME_FORM)
    setAddTimeError(null)
  }

  const submitAddTime = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!addTimeTaskId) return
    setAddTimeSaving(true)
    setAddTimeError(null)

    const res = await fetch('/api/time-entries/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task_id: addTimeTaskId, ...addTimeForm }),
    })
    const json = await res.json()
    setAddTimeSaving(false)

    if (!res.ok) {
      setAddTimeError(json.error || 'Une erreur est survenue')
      return
    }

    await refreshTaskTotal(addTimeTaskId)
    setAddTimeTaskId(null)
  }

  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all')
  const [memberFilter, setMemberFilter]     = useState<'all' | string>('all')

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)

  const memberName = useMemo(() => new Map(members.map(m => [m.id, m.name])), [members])
  // Pastille d'espace (mes-taches uniquement) — workspace_id NULL = AuchuMedia
  // par convention (tâches créées avant les espaces), cf. workspaceOrFilter().
  const workspaceById = useMemo(
    () => workspaces ? new Map(workspaces.map(w => [w.id, w])) : null,
    [workspaces]
  )
  const agencyWorkspace = useMemo(() => workspaces?.find(w => w.kind === 'agency'), [workspaces])

  const openCreateModal = (defaultStatus: TaskStatus = 'a_faire') => {
    setEditingTask(null)
    setForm({ ...EMPTY_FORM, status: defaultStatus, workspace_id: defaultWorkspaceId ?? '' })
    setFormError(null)
    setIsModalOpen(true)
  }

  const openEditModal = (task: Task) => {
    setEditingTask(task)
    setForm({
      title: task.title,
      description: task.description ?? '',
      assigned_to: task.assigned_to ?? '',
      client_id: task.client_id ?? '',
      priority: task.priority,
      status: task.status,
      deadline: task.deadline ?? '',
      workspace_id: task.workspace_id ?? '',
    })
    setFormError(null)
    setIsModalOpen(true)
  }

  // ─── Filtrage + regroupement ─────────────────────────────────────────────

  const filteredTasks = tasks.filter(t => {
    if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false
    if (memberFilter !== 'all' && t.assigned_to !== memberFilter) return false
    return true
  })

  // ─── Drag & Drop ───────────────────────────────────────────────────────────

  const handleDragStart = (e: React.DragEvent, taskId: string) => {
    e.dataTransfer.setData('taskId', taskId)
    e.dataTransfer.effectAllowed = 'move'
    setDraggingId(taskId)
  }
  const handleDragEnd = () => { setDraggingId(null); setDragOverColumn(null) }
  const handleDragOver = (e: React.DragEvent, columnId: TaskStatus) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverColumn(columnId)
  }
  const handleDragLeave = (e: React.DragEvent) => {
    if (!(e.currentTarget as Element).contains(e.relatedTarget as Node)) setDragOverColumn(null)
  }

  async function updateStatus(taskId: string, newStatus: TaskStatus) {
    const task = tasks.find(t => t.id === taskId)
    if (!task || task.status === newStatus) return

    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status: newStatus } : t))

    const res = await fetch(`/api/taches/${taskId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })

    if (!res.ok) {
      setTasks(prev => prev.map(t => t.id === taskId ? { ...t, status: task.status } : t))
    }
  }

  const handleDrop = async (e: React.DragEvent, newStatus: TaskStatus) => {
    e.preventDefault()
    const taskId = e.dataTransfer.getData('taskId')
    setDraggingId(null)
    setDragOverColumn(null)
    await updateStatus(taskId, newStatus)
  }

  // ─── Create / Update ───────────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) return
    setSaving(true)
    setFormError(null)

    const payload = {
      title: form.title.trim(),
      description: form.description.trim() || null,
      assigned_to: form.assigned_to || null,
      client_id: form.client_id || null,
      priority: form.priority,
      status: form.status,
      deadline: form.deadline || null,
      // Choix d'espace (mes-taches uniquement) — jamais envoyé en édition,
      // une tâche ne change pas d'espace depuis ce formulaire.
      ...(!editingTask && workspaces ? { workspace_id: form.workspace_id || null } : {}),
    }

    const res = editingTask
      ? await fetch(`/api/taches/${editingTask.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        })
      : await fetch('/api/taches', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
        })

    const json = await res.json()
    setSaving(false)

    if (!res.ok) {
      setFormError(json.error || 'Une erreur est survenue')
      return
    }

    if (editingTask) {
      setTasks(prev => prev.map(t => t.id === editingTask.id ? json.data : t))
    } else {
      setTasks(prev => [json.data, ...prev])
    }
    setIsModalOpen(false)
  }

  // ─── Delete ────────────────────────────────────────────────────────────────

  const handleDelete = async (taskId: string) => {
    setDeletingId(taskId)
    const res = await fetch(`/api/taches/${taskId}`, { method: 'DELETE' })
    if (res.ok) setTasks(prev => prev.filter(t => t.id !== taskId))
    setDeletingId(null)
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  const totalActive = tasks.filter(t => t.status !== 'termine' && t.status !== 'approuve').length
  const showMemberFilter = view !== 'perso' && members.length > 0
  const groupByMember = groupByMemberProp ?? (view === 'org')

  // Édition complète (titre/description/priorité/deadline/assigné à) :
  // réservée au créateur (assigned_by) ou owner/director (cf. migration 035).
  // Changer le statut : créateur, owner/director, OU la personne assignée.
  // Supprimer : édition complète OU (tâche approuvée ET on est l'assigné —
  // migration 036). Approuver : owner/director (toute tâche) OU le créateur —
  // mais jamais en auto-approbation, même pour owner/director (migration 037).
  const isOwnerOrDirector = view === 'org'
  const canEditTask         = (task: Task) => isOwnerOrDirector || task.assigned_by === currentUserId
  const canChangeStatusTask = (task: Task) => canEditTask(task) || task.assigned_to === currentUserId
  const canDeleteTask       = (task: Task) => canEditTask(task) || (task.status === 'approuve' && task.assigned_to === currentUserId)
  const canApproveTask      = (task: Task) => {
    if (task.status !== 'termine') return false
    const isSelfAssigned = task.assigned_by === currentUserId && task.assigned_to === currentUserId
    if (isSelfAssigned) return false
    return isOwnerOrDirector || task.assigned_by === currentUserId
  }

  const title = pageTitle ?? (view === 'org' ? 'Tâches' : 'Mes tâches')

  return (
    <>
      {/* Bannière chrono actif : globale, rendue par le layout (ActiveTimerBanner) */}

      <PageHeader
        title={view === 'org' ? <><b>Tâches</b></> : <>Mes <b>tâches</b></>}
        subtitle={tasks.length === 0
          ? 'Aucune tâche pour l\'instant'
          : `${totalActive} active${totalActive !== 1 ? 's' : ''} · ${tasks.length} au total`}
        actions={canCreate && (
          <PrimaryButton onClick={() => openCreateModal('a_faire')}>
            <Plus className="w-4 h-4" />
            Nouvelle tâche
          </PrimaryButton>
        )}
      />

      {/* Filtres */}
      {(tasks.length > 0) && (
        <div className="flex items-center gap-2 flex-wrap">
          <PillTabs
            aria-label="Filtrer par priorité"
            active={priorityFilter}
            onChange={key => setPriorityFilter(key as any)}
            items={[
              { key: 'all', label: 'Toutes priorités' },
              ...PRIORITIES.map(p => ({ key: p.value, label: PRIORITY_LABELS[p.value] })),
            ]}
          />
          {showMemberFilter && (
            <select value={memberFilter} onChange={e => setMemberFilter(e.target.value)} className="select w-auto text-sm">
              <option value="all">Tous les membres</option>
              {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
        </div>
      )}

      {/* Kanban */}
      {tasks.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="Aucune tâche encore"
          description={canCreate ? 'Crée la première tâche pour commencer' : 'Aucune tâche ne t\'est assignée pour l\'instant'}
          action={canCreate && (
            <PrimaryButton onClick={() => openCreateModal('a_faire')}>
              <Plus className="w-4 h-4" />
              Créer une tâche
            </PrimaryButton>
          )}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4" style={{ minHeight: 540 }}>
          {COLUMNS.map(col => {
            // Une tâche 'approuve' reste dans la colonne "Terminé" — pas de
            // 4e colonne (cf. migration 036).
            const colTasks = filteredTasks.filter(t =>
              t.status === col.id || (col.id === 'termine' && t.status === 'approuve')
            )
            const isOver = dragOverColumn === col.id

            const grouped = groupByMember
              ? groupTasksByMember(colTasks, memberName)
              : [{ key: '__all__', label: null, tasks: colTasks }]

            return (
              <BentoCard
                key={col.id}
                className={cn('flex flex-col p-0 overflow-hidden transition-all duration-150', isOver && `ring-2 ${col.ringColor} ring-offset-1`)}
                onDragOver={e => handleDragOver(e, col.id)}
                onDragLeave={handleDragLeave}
                onDrop={e => handleDrop(e, col.id)}
              >
                <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#ECEEF1]">
                  <div className="flex items-center gap-2">
                    <span className={cn('w-2 h-2 rounded-full flex-shrink-0', col.dotColor)} />
                    <span className="text-xs font-bold tracking-wide text-[#0B0B0F]">{TASK_STATUS_LABELS[col.id]}</span>
                    <span className="text-xs text-gray-400 bg-[#F0F1F3] rounded-full px-1.5 leading-5 font-medium">
                      {colTasks.length}
                    </span>
                  </div>
                  {canCreate && (
                    <button
                      onClick={() => openCreateModal(col.id)}
                      className="w-10 h-10 -m-2 md:w-6 md:h-6 md:m-0 flex items-center justify-center rounded-full text-gray-400 hover:text-[#0B0B0F] hover:bg-[#F0F1F3] transition-colors"
                      title={`Ajouter dans ${TASK_STATUS_LABELS[col.id]}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex-1 p-2 space-y-3 overflow-y-auto">
                  {colTasks.length === 0 ? (
                    <div className="py-10 text-center">
                      <p className="text-xs text-gray-300 select-none">Glisse une tâche ici</p>
                    </div>
                  ) : (
                    grouped.map(group => (
                      <div key={group.key} className="space-y-2">
                        {group.label && (
                          <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wide px-1">
                            {group.label}
                          </p>
                        )}
                        <div className="space-y-2">
                          {group.tasks.map(task => {
                            const isActive = timer.activeEntry?.task_id === task.id
                            const isPaused = isActive && !timer.activeEntry?.segment_started_at
                            const totalSeconds = (timeTotals[task.id] ?? 0) + (isActive ? timer.elapsedSeconds : 0)
                            return (
                              <TaskCard
                                key={task.id}
                                task={task}
                                assigneeName={task.assigned_to ? memberName.get(task.assigned_to) : undefined}
                                workspace={workspaceById ? (workspaceById.get(task.workspace_id ?? '') ?? agencyWorkspace) : undefined}
                                canEdit={canEditTask(task)}
                                canDelete={canDeleteTask(task)}
                                canChangeStatus={canChangeStatusTask(task)}
                                canApprove={canApproveTask(task)}
                                isDragging={draggingId === task.id}
                                isDeleting={deletingId === task.id}
                                isTimerActive={isActive}
                                isTimerPaused={isPaused}
                                totalSeconds={totalSeconds}
                                timerBusy={timer.busy}
                                onDragStart={handleDragStart}
                                onDragEnd={handleDragEnd}
                                onDelete={handleDelete}
                                onEdit={openEditModal}
                                onAdvance={updateStatus}
                                onApprove={() => updateStatus(task.id, 'approuve')}
                                onStartTimer={() => timer.start(task.id)}
                                onPauseTimer={timer.pause}
                                onResumeTimer={timer.resume}
                                onStopTimer={timer.stop}
                                onOpenHistory={() => openHistory(task.id)}
                                onOpenAddTime={() => openAddTime(task.id)}
                              />
                            )
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </BentoCard>
            )
          })}
        </div>
      )}

      {/* Modal */}
      {isModalOpen && (
        <ModalShell onClose={() => setIsModalOpen(false)} panelClassName="md:max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECEEF1]">
              <h2 className="text-base font-extrabold text-[#0B0B0F]">
                {editingTask ? 'Modifier la tâche' : 'Nouvelle tâche'}
              </h2>
              <CloseButton
                onClick={() => setIsModalOpen(false)}
                className="md:p-1 md:-m-1 md:text-gray-400 md:hover:bg-[#F0F1F3] md:hover:text-gray-700"
                iconClassName="w-5 h-5"
              />
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Titre <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="Nom de la tâche..."
                  className="input"
                  required
                  autoFocus
                />
              </div>

              {workspaces && !editingTask && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Espace</label>
                  <select
                    value={form.workspace_id}
                    onChange={e => setForm(f => ({ ...f, workspace_id: e.target.value }))}
                    className="select"
                  >
                    {workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Assigné à</label>
                  <select
                    value={form.assigned_to}
                    onChange={e => setForm(f => ({ ...f, assigned_to: e.target.value }))}
                    className="select"
                  >
                    <option value="">Non assigné</option>
                    {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Contact lié</label>
                  <select
                    value={form.client_id}
                    onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}
                    className="select"
                  >
                    <option value="">Aucun contact</option>
                    {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Priorité</label>
                  <select
                    value={form.priority}
                    onChange={e => setForm(f => ({ ...f, priority: e.target.value as TaskPriority }))}
                    className="select"
                  >
                    {PRIORITIES.map(p => <option key={p.value} value={p.value}>{PRIORITY_LABELS[p.value]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Colonne</label>
                  <select
                    value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value as TaskStatus }))}
                    className="select"
                  >
                    {COLUMNS.map(col => <option key={col.id} value={col.id}>{TASK_STATUS_LABELS[col.id]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Deadline</label>
                  <input
                    type="date"
                    value={form.deadline}
                    onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))}
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Description</label>
                <textarea
                  value={form.description}
                  onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="Description optionnelle..."
                  rows={2}
                  className="input resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <SecondaryButton type="button" onClick={() => setIsModalOpen(false)}>
                  Annuler
                </SecondaryButton>
                <PrimaryButton type="submit" disabled={saving || !form.title.trim()}>
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  {editingTask ? 'Sauvegarder' : 'Créer la tâche'}
                </PrimaryButton>
              </div>
            </form>
        </ModalShell>
      )}

      {/* Panneau historique des sessions */}
      {historyTaskId && (
        <ModalShell onClose={() => setHistoryTaskId(null)} panelClassName="flex flex-col md:max-w-md md:max-h-[80vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEEF1] flex-shrink-0">
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-[#0B0B0F]">Historique</h2>
                <p className="text-xs text-gray-400 truncate">{tasks.find(t => t.id === historyTaskId)?.title}</p>
              </div>
              <CloseButton
                onClick={() => setHistoryTaskId(null)}
                className="md:p-1 md:-m-1 md:text-gray-400 md:hover:bg-[#F0F1F3] md:hover:text-gray-700"
                iconClassName="w-5 h-5"
              />
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {historyLoading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-gray-300" />
                </div>
              ) : (entriesByTask[historyTaskId]?.length ?? 0) === 0 ? (
                <p className="text-sm text-gray-400 text-center py-10">Aucune session enregistrée</p>
              ) : (
                entriesByTask[historyTaskId]!.map(entry => (
                  <div key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2.5 rounded-xl border border-[#ECEEF1]">
                    <div className="flex items-start gap-2 min-w-0">
                      {entry.entry_type === 'manual'
                        ? <Pencil className="w-3.5 h-3.5 text-gray-400 mt-0.5 flex-shrink-0" />
                        : <Clock className="w-3.5 h-3.5 text-gray-400 mt-0.5 flex-shrink-0" />}
                      <div className="min-w-0">
                        <p className="text-sm text-gray-900">
                          {formatDate(entry.started_at)} · <span className="font-medium">{formatDuration(entry.duration_seconds ?? 0)}</span>
                        </p>
                        {entry.note && <p className="text-xs text-gray-400 truncate">{entry.note}</p>}
                      </div>
                    </div>
                    {entry.user_id === currentUserId && (
                      <button
                        onClick={() => deleteHistoryEntry(entry.id, historyTaskId)}
                        className="text-gray-300 hover:text-red-400 transition-colors flex-shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
        </ModalShell>
      )}

      {/* Modal ajout manuel de temps */}
      {addTimeTaskId && (
        <ModalShell onClose={() => setAddTimeTaskId(null)} panelClassName="md:max-w-sm">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEEF1]">
              <h2 className="text-base font-extrabold text-[#0B0B0F]">Ajouter du temps</h2>
              <CloseButton
                onClick={() => setAddTimeTaskId(null)}
                className="md:p-1 md:-m-1 md:text-gray-400 md:hover:bg-[#F0F1F3] md:hover:text-gray-700"
                iconClassName="w-5 h-5"
              />
            </div>

            <form onSubmit={submitAddTime} className="p-5 space-y-3">
              {addTimeError && (
                <div className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg px-3 py-2">
                  {addTimeError}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Date</label>
                <input
                  type="date"
                  value={addTimeForm.date}
                  onChange={e => setAddTimeForm(f => ({ ...f, date: e.target.value }))}
                  className="input"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">Heures</label>
                  <input
                    type="number" min="0" step="1"
                    value={addTimeForm.hours}
                    onChange={e => setAddTimeForm(f => ({ ...f, hours: e.target.value }))}
                    placeholder="0"
                    className="input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">Minutes</label>
                  <input
                    type="number" min="0" max="59" step="1"
                    value={addTimeForm.minutes}
                    onChange={e => setAddTimeForm(f => ({ ...f, minutes: e.target.value }))}
                    placeholder="0"
                    className="input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">Note (optionnel)</label>
                <input
                  type="text"
                  value={addTimeForm.note}
                  onChange={e => setAddTimeForm(f => ({ ...f, note: e.target.value }))}
                  placeholder="Ex : Tournage Cardinal Asphalte"
                  className="input"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <SecondaryButton type="button" onClick={() => setAddTimeTaskId(null)}>
                  Annuler
                </SecondaryButton>
                <PrimaryButton type="submit" disabled={addTimeSaving || (!addTimeForm.hours && !addTimeForm.minutes)}>
                  {addTimeSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Ajouter
                </PrimaryButton>
              </div>
            </form>
        </ModalShell>
      )}
    </>
  )
}

// ─── Regroupement par membre ────────────────────────────────────────────────

function groupTasksByMember(tasks: Task[], memberName: Map<string, string>) {
  const groups = new Map<string, Task[]>()
  for (const t of tasks) {
    const key = t.assigned_to ?? '__unassigned__'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(t)
  }
  const entries = Array.from(groups.entries()).map(([key, list]) => ({
    key,
    label: key === '__unassigned__' ? 'Non assigné' : (memberName.get(key) ?? 'Membre'),
    tasks: list,
  }))
  entries.sort((a, b) => {
    if (a.key === '__unassigned__') return 1
    if (b.key === '__unassigned__') return -1
    return a.label.localeCompare(b.label)
  })
  return entries
}

// ─── Task Card ────────────────────────────────────────────────────────────────

function TaskCard({
  task, assigneeName, workspace, canEdit, canDelete, canChangeStatus, canApprove, isDragging, isDeleting,
  isTimerActive, isTimerPaused, totalSeconds, timerBusy,
  onDragStart, onDragEnd, onDelete, onEdit, onAdvance, onApprove,
  onStartTimer, onPauseTimer, onResumeTimer, onStopTimer, onOpenHistory, onOpenAddTime,
}: {
  task: Task
  assigneeName?: string
  workspace?: WorkspaceOption
  canEdit: boolean
  canDelete: boolean
  canChangeStatus: boolean
  canApprove: boolean
  isDragging: boolean
  isDeleting: boolean
  isTimerActive: boolean
  isTimerPaused: boolean
  totalSeconds: number
  timerBusy: boolean
  onDragStart: (e: React.DragEvent, id: string) => void
  onDragEnd: () => void
  onDelete: (id: string) => void
  onEdit: (task: Task) => void
  onAdvance: (id: string, status: TaskStatus) => void
  onApprove: () => void
  onStartTimer: () => void
  onPauseTimer: () => void
  onResumeTimer: () => void
  onStopTimer: () => void
  onOpenHistory: () => void
  onOpenAddTime: () => void
}) {
  const priority = PRIORITIES.find(p => p.value === task.priority)
  const isDone = task.status === 'termine' || task.status === 'approuve'
  const isOverdue = task.deadline && new Date(task.deadline) < new Date(new Date().toDateString()) && !isDone
  const next = NEXT_STATUS[task.status]

  return (
    <div
      draggable={canChangeStatus}
      onDragStart={e => onDragStart(e, task.id)}
      onDragEnd={onDragEnd}
      className={cn(
        'group relative bg-white rounded-2xl border border-[#ECEEF1] p-3',
        'shadow-sm hover:shadow-md select-none',
        canChangeStatus ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
        'transition-all duration-150',
        isDragging && 'opacity-40 rotate-1 scale-[1.03] shadow-lg',
        isDeleting && 'opacity-40 pointer-events-none'
      )}
    >
      {(canEdit || canDelete || canChangeStatus) && (
        <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all">
          {canChangeStatus && (
            // Équivalent tactile du glisser-déposer (inutilisable au doigt,
            // API HTML5 Drag and Drop) — appelle exactement la même fonction
            // `onAdvance` (→ updateStatus) que le drop sur une colonne.
            <div className="relative" onClick={e => e.stopPropagation()}>
              <select
                aria-label="Déplacer vers une autre colonne"
                value={task.status}
                onChange={e => onAdvance(task.id, e.target.value as TaskStatus)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              >
                {COLUMNS.map(col => (
                  <option key={col.id} value={col.id}>{TASK_STATUS_LABELS[col.id]}</option>
                ))}
              </select>
              <span className="flex items-center justify-center p-1 rounded-full text-gray-300 pointer-events-none">
                <ArrowLeftRight className="w-3.5 h-3.5" />
              </span>
            </div>
          )}
          {canEdit && (
            <button onClick={e => { e.stopPropagation(); onEdit(task) }} className="p-1 rounded-full text-gray-300 hover:text-gray-600 hover:bg-[#F0F1F3]">
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && (
            <button onClick={e => { e.stopPropagation(); onDelete(task.id) }} className="p-1 rounded-full text-gray-300 hover:text-red-400 hover:bg-red-50">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <p className="text-sm font-semibold text-[#0B0B0F] leading-snug pr-16 md:pr-10">{task.title}</p>

      {(task.client?.name || assigneeName) && (
        <p className="text-xs text-gray-400 mt-0.5 truncate">
          {task.client?.name}{task.client?.name && assigneeName ? ' · ' : ''}{assigneeName}
        </p>
      )}

      <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
        {workspace && (
          <span className="badge text-[11px] badge-gray">{workspace.name}</span>
        )}
        {priority && task.priority !== 'normale' && (
          <span className={cn('badge text-[11px]', priority.chipClass)}>
            {PRIORITY_LABELS[task.priority]}
          </span>
        )}
        {task.deadline && (
          <span className={cn('flex items-center gap-1 text-xs', isOverdue ? 'text-red-500 font-medium' : 'text-gray-400')}>
            <Calendar className="w-3 h-3 flex-shrink-0" />
            {formatDate(task.deadline)}
          </span>
        )}
        {task.status === 'termine' && (
          <span className="badge text-[11px] badge-amber">
            En attente d'approbation
          </span>
        )}
        {task.status === 'approuve' && (
          <span className="badge text-[11px] badge-green flex items-center gap-1">
            <CheckCheck className="w-3 h-3" />
            Approuvé
          </span>
        )}
      </div>

      {canChangeStatus && (
        <div className="mt-2.5 space-y-1.5">
          {isTimerActive ? (
            <div className="flex items-center gap-1.5">
              <span className={cn(
                'flex-1 flex items-center justify-center gap-1.5 text-xs font-medium rounded-full py-1.5 tabular-nums',
                isTimerPaused ? 'text-amber-600 bg-amber-50' : 'text-red-600 bg-red-50'
              )}>
                {isTimerPaused ? (
                  <Pause className="w-3 h-3" />
                ) : (
                  <span className="relative flex w-1.5 h-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400" />
                    <span className="relative inline-flex rounded-full w-1.5 h-1.5 bg-red-500" />
                  </span>
                )}
                {formatDurationWithSeconds(totalSeconds)}
              </span>
              {isTimerPaused ? (
                <button
                  onClick={e => { e.stopPropagation(); onResumeTimer() }}
                  disabled={timerBusy}
                  title="Reprendre"
                  className="p-1.5 rounded-full text-gray-500 bg-[#F0F1F3] hover:bg-gray-200 transition-colors disabled:opacity-60"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  onClick={e => { e.stopPropagation(); onPauseTimer() }}
                  disabled={timerBusy}
                  title="Pause"
                  className="p-1.5 rounded-full text-gray-500 bg-[#F0F1F3] hover:bg-gray-200 transition-colors disabled:opacity-60"
                >
                  <Pause className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={e => { e.stopPropagation(); onStopTimer() }}
                disabled={timerBusy}
                title="Arrêter"
                className="p-1.5 rounded-full text-red-500 bg-red-50 hover:bg-red-100 transition-colors disabled:opacity-60"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>
          ) : (
            <button
              onClick={e => { e.stopPropagation(); onStartTimer() }}
              disabled={timerBusy}
              className="w-full flex items-center justify-center gap-1.5 text-xs font-medium text-gray-600 bg-[#F0F1F3] hover:bg-gray-200 rounded-full py-1.5 transition-colors disabled:opacity-60"
            >
              <Play className="w-3 h-3 fill-current" />
              Start
            </button>
          )}

          <div className="flex items-center justify-between gap-2">
            <button
              onClick={e => { e.stopPropagation(); onOpenHistory() }}
              className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-[#0B0B0F] transition-colors"
            >
              <History className="w-3 h-3" />
              Total : {formatDuration(totalSeconds)}
            </button>
            <button
              onClick={e => { e.stopPropagation(); onOpenAddTime() }}
              className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-[#0B0B0F] transition-colors"
            >
              <Plus className="w-3 h-3" />
              Ajouter du temps
            </button>
          </div>
        </div>
      )}

      {next && canChangeStatus && (
        <button
          onClick={e => { e.stopPropagation(); onAdvance(task.id, next) }}
          className="mt-2.5 w-full flex items-center justify-center gap-1 text-xs font-bold text-white bg-[#0B0B0F] hover:bg-[#1A1A20] rounded-full py-1.5 transition-colors"
        >
          {NEXT_STATUS_LABEL[task.status]}
          <ArrowRight className="w-3 h-3" />
        </button>
      )}

      {canApprove && (
        <button
          onClick={e => { e.stopPropagation(); onApprove() }}
          className="mt-2.5 w-full flex items-center justify-center gap-1 text-xs font-medium text-green-700 bg-green-50 hover:bg-green-100 rounded-full py-1.5 transition-colors"
        >
          <CheckCheck className="w-3 h-3" />
          Approuver
        </button>
      )}
    </div>
  )
}
