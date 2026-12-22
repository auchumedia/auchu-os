'use client'

import { useState } from 'react'
import { Plus, Calendar, Trash2, Loader2, FolderKanban, ArrowLeftRight } from 'lucide-react'
import { Client, ProjectStatus, ProjectPriority } from '@/types'
import { cn, formatDate } from '@/lib/utils'
import PageHeader from '@/components/ui/PageHeader'
import BentoCard from '@/components/ui/BentoCard'
import EmptyState from '@/components/ui/EmptyState'
import { PrimaryButton, SecondaryButton } from '@/components/ui/Button'
import CloseButton from '@/components/ui/CloseButton'
import ModalShell from '@/components/ui/ModalShell'

// ─── Types ────────────────────────────────────────────────────────────────────

interface ClientSummary {
  id: string
  name: string
  company: string | null
}

interface ProjectRow {
  id: string
  title: string
  description: string | null
  status: ProjectStatus
  priority: ProjectPriority
  deadline: string | null
  tags: string[]
  client_id: string | null
  client?: ClientSummary | null
  created_at: string
}

interface KanbanBoardProps {
  initialProjects: ProjectRow[]
  clients: Pick<Client, 'id' | 'name' | 'company'>[]
}

// ─── Config ───────────────────────────────────────────────────────────────────

const COLUMNS: {
  id: ProjectStatus
  label: string
  headerColor: string
  dotColor: string
  ringColor: string
  emptyText: string
}[] = [
  {
    id: 'todo',
    label: 'À faire',
    headerColor: 'text-[#0B0B0F]',
    dotColor: 'bg-gray-400',
    ringColor: 'ring-gray-300',
    emptyText: 'Glisse un projet ici',
  },
  {
    id: 'en_cours',
    label: 'En cours',
    headerColor: 'text-[#0B0B0F]',
    dotColor: 'bg-blue-500',
    ringColor: 'ring-blue-300',
    emptyText: 'Glisse un projet ici',
  },
  {
    id: 'review',
    label: 'Révision',
    headerColor: 'text-[#0B0B0F]',
    dotColor: 'bg-amber-500',
    ringColor: 'ring-amber-300',
    emptyText: 'Glisse un projet ici',
  },
  {
    id: 'termine',
    label: 'Terminé',
    headerColor: 'text-[#0B0B0F]',
    dotColor: 'bg-green-500',
    ringColor: 'ring-green-300',
    emptyText: 'Glisse un projet ici',
  },
]

const PRIORITIES: { value: ProjectPriority; label: string; chipClass: string }[] = [
  { value: 'basse',   label: 'Basse',   chipClass: 'badge-gray'  },
  { value: 'normale', label: 'Normale', chipClass: 'badge-blue'  },
  { value: 'haute',   label: 'Haute',   chipClass: 'badge-amber' },
  { value: 'urgente', label: 'Urgente', chipClass: 'badge-red'   },
]

// ─── Main Component ───────────────────────────────────────────────────────────

export default function KanbanBoard({ initialProjects, clients }: KanbanBoardProps) {
  const [projects, setProjects] = useState<ProjectRow[]>(initialProjects)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverColumn, setDragOverColumn] = useState<ProjectStatus | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState<{
    title: string
    description: string
    client_id: string
    priority: ProjectPriority
    status: ProjectStatus
    deadline: string
    tags: string
  }>({
    title: '',
    description: '',
    client_id: '',
    priority: 'normale',
    status: 'todo',
    deadline: '',
    tags: '',
  })

  const openModal = (defaultStatus: ProjectStatus = 'todo') => {
    setForm({
      title: '',
      description: '',
      client_id: '',
      priority: 'normale',
      status: defaultStatus,
      deadline: '',
      tags: '',
    })
    setIsModalOpen(true)
  }

  // ─── Drag & Drop ───────────────────────────────────────────────────────────

  const handleDragStart = (e: React.DragEvent, projectId: string) => {
    e.dataTransfer.setData('projectId', projectId)
    e.dataTransfer.effectAllowed = 'move'
    setDraggingId(projectId)
  }

  const handleDragEnd = () => {
    setDraggingId(null)
    setDragOverColumn(null)
  }

  const handleDragOver = (e: React.DragEvent, columnId: ProjectStatus) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDragOverColumn(columnId)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    if (!(e.currentTarget as Element).contains(e.relatedTarget as Node)) {
      setDragOverColumn(null)
    }
  }

  // Partagée par le glisser-déposer (desktop, handleDrop) et le sélecteur
  // tactile "Déplacer vers…" du ProjectCard (mobile — l'API HTML5 Drag and
  // Drop n'a aucun équivalent au doigt).
  const updateProjectStatus = async (projectId: string, newStatus: ProjectStatus) => {
    const project = projects.find(p => p.id === projectId)
    if (!project || project.status === newStatus) return

    // Optimistic update
    setProjects(prev =>
      prev.map(p => p.id === projectId ? { ...p, status: newStatus } : p)
    )

    const res = await fetch(`/api/projets/${projectId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })

    if (!res.ok) {
      // Revert on error
      setProjects(prev =>
        prev.map(p => p.id === projectId ? { ...p, status: project.status } : p)
      )
    }
  }

  const handleDrop = async (e: React.DragEvent, newStatus: ProjectStatus) => {
    e.preventDefault()
    const projectId = e.dataTransfer.getData('projectId')
    setDraggingId(null)
    setDragOverColumn(null)
    await updateProjectStatus(projectId, newStatus)
  }

  // ─── Create ────────────────────────────────────────────────────────────────

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) return
    setSaving(true)

    const tags = form.tags
      .split(',')
      .map(t => t.trim())
      .filter(Boolean)

    const res = await fetch('/api/projets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: form.title.trim(),
        description: form.description.trim() || null,
        client_id: form.client_id || null,
        priority: form.priority,
        status: form.status,
        deadline: form.deadline || null,
        tags,
      }),
    })

    const json = await res.json()
    setSaving(false)

    if (res.ok && json.data) {
      setProjects(prev => [json.data, ...prev])
      setIsModalOpen(false)
    }
  }

  // ─── Delete ────────────────────────────────────────────────────────────────

  const handleDelete = async (projectId: string) => {
    setDeletingId(projectId)
    const res = await fetch(`/api/projets/${projectId}`, { method: 'DELETE' })
    if (res.ok) {
      setProjects(prev => prev.filter(p => p.id !== projectId))
    }
    setDeletingId(null)
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  const totalActive = projects.filter(p => p.status !== 'termine').length

  return (
    <>
      <PageHeader
        title={<><b>Projets</b></>}
        subtitle={projects.length === 0
          ? 'Aucun projet pour l\'instant'
          : `${totalActive} actif${totalActive !== 1 ? 's' : ''} · ${projects.length} au total`}
        actions={
          <PrimaryButton onClick={() => openModal('todo')}>
            <Plus className="w-4 h-4" />
            Nouveau projet
          </PrimaryButton>
        }
      />

      {/* Kanban grid */}
      {projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="Aucun projet encore"
          description="Crée ton premier projet pour commencer"
          action={
            <PrimaryButton onClick={() => openModal('todo')}>
              <Plus className="w-4 h-4" />
              Créer un projet
            </PrimaryButton>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style={{ minHeight: 540 }}>
          {COLUMNS.map(col => {
            const colProjects = projects.filter(p => p.status === col.id)
            const isOver = dragOverColumn === col.id

            return (
              <BentoCard
                key={col.id}
                className={cn('flex flex-col p-0 overflow-hidden transition-all duration-150', isOver && `ring-2 ${col.ringColor} ring-offset-1`)}
                onDragOver={e => handleDragOver(e, col.id)}
                onDragLeave={handleDragLeave}
                onDrop={e => handleDrop(e, col.id)}
              >
                {/* Column header */}
                <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#ECEEF1]">
                  <div className="flex items-center gap-2">
                    <span className={cn('w-2 h-2 rounded-full flex-shrink-0', col.dotColor)} />
                    <span className={cn('text-xs font-bold tracking-wide', col.headerColor)}>
                      {col.label}
                    </span>
                    <span className="text-xs text-gray-400 bg-[#F0F1F3] rounded-full px-1.5 leading-5 font-medium">
                      {colProjects.length}
                    </span>
                  </div>
                  <button
                    onClick={() => openModal(col.id)}
                    className="w-10 h-10 -m-2 md:w-6 md:h-6 md:m-0 flex items-center justify-center rounded-full text-gray-400 hover:text-[#0B0B0F] hover:bg-[#F0F1F3] transition-colors"
                    title={`Ajouter dans ${col.label}`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Cards */}
                <div className="flex-1 p-2 space-y-2 overflow-y-auto">
                  {colProjects.length === 0 ? (
                    <div className="py-10 text-center">
                      <p className="text-xs text-gray-300 select-none">{col.emptyText}</p>
                    </div>
                  ) : (
                    colProjects.map(project => (
                      <ProjectCard
                        key={project.id}
                        project={project}
                        isDragging={draggingId === project.id}
                        isDeleting={deletingId === project.id}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                        onDelete={handleDelete}
                        onMoveTo={updateProjectStatus}
                      />
                    ))
                  )}
                </div>
              </BentoCard>
            )
          })}
        </div>
      )}

      {/* New project modal */}
      {isModalOpen && (
        <ModalShell onClose={() => setIsModalOpen(false)} panelClassName="md:max-w-lg">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#ECEEF1]">
              <h2 className="text-base font-extrabold text-[#0B0B0F]">Nouveau projet</h2>
              <CloseButton
                onClick={() => setIsModalOpen(false)}
                className="md:p-1 md:-m-1 md:text-gray-400 md:hover:bg-[#F0F1F3] md:hover:text-gray-700"
                iconClassName="w-5 h-5"
              />
            </div>

            {/* Form */}
            <form onSubmit={handleCreate} className="p-6 space-y-4">
              {/* Title */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Titre <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="Nom du projet..."
                  className="input"
                  required
                  autoFocus
                />
              </div>

              {/* Client + Status */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Contact</label>
                  <select
                    value={form.client_id}
                    onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}
                    className="select"
                  >
                    <option value="">Aucun contact</option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Colonne</label>
                  <select
                    value={form.status}
                    onChange={e => setForm(f => ({ ...f, status: e.target.value as ProjectStatus }))}
                    className="select"
                  >
                    {COLUMNS.map(col => (
                      <option key={col.id} value={col.id}>{col.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Priority + Deadline */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Priorité</label>
                  <select
                    value={form.priority}
                    onChange={e => setForm(f => ({ ...f, priority: e.target.value as ProjectPriority }))}
                    className="select"
                  >
                    {PRIORITIES.map(p => (
                      <option key={p.value} value={p.value}>{p.label}</option>
                    ))}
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

              {/* Description */}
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

              {/* Tags */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">
                  Tags{' '}
                  <span className="text-gray-400 font-normal text-xs">(séparés par virgule)</span>
                </label>
                <input
                  type="text"
                  value={form.tags}
                  onChange={e => setForm(f => ({ ...f, tags: e.target.value }))}
                  placeholder="design, contenu, réseaux..."
                  className="input"
                />
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-2 pt-1">
                <SecondaryButton type="button" onClick={() => setIsModalOpen(false)}>
                  Annuler
                </SecondaryButton>
                <PrimaryButton type="submit" disabled={saving || !form.title.trim()}>
                  {saving
                    ? <Loader2 className="w-4 h-4 animate-spin" />
                    : <Plus className="w-4 h-4" />}
                  Créer le projet
                </PrimaryButton>
              </div>
            </form>
        </ModalShell>
      )}
    </>
  )
}

// ─── Project Card ─────────────────────────────────────────────────────────────

function ProjectCard({
  project,
  isDragging,
  isDeleting,
  onDragStart,
  onDragEnd,
  onDelete,
  onMoveTo,
}: {
  project: ProjectRow
  isDragging: boolean
  isDeleting: boolean
  onDragStart: (e: React.DragEvent, id: string) => void
  onDragEnd: () => void
  onDelete: (id: string) => void
  onMoveTo: (id: string, status: ProjectStatus) => void
}) {
  const priority = PRIORITIES.find(p => p.value === project.priority)
  const isOverdue =
    project.deadline &&
    new Date(project.deadline) < new Date() &&
    project.status !== 'termine'

  return (
    <div
      draggable
      onDragStart={e => onDragStart(e, project.id)}
      onDragEnd={onDragEnd}
      className={cn(
        'group relative bg-white rounded-2xl border border-[#ECEEF1] p-3',
        'shadow-sm hover:shadow-md cursor-grab active:cursor-grabbing select-none',
        'transition-all duration-150',
        isDragging && 'opacity-40 rotate-1 scale-[1.03] shadow-lg',
        isDeleting && 'opacity-40 pointer-events-none'
      )}
    >
      {/* Actions */}
      <div className="absolute top-2 right-2 flex items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all">
        {/* Équivalent tactile du glisser-déposer (inutilisable au doigt,
            API HTML5 Drag and Drop) — appelle exactement la même fonction
            (updateProjectStatus) que le drop sur une colonne. */}
        <div className="relative" onClick={e => e.stopPropagation()}>
          <select
            aria-label="Déplacer vers une autre colonne"
            value={project.status}
            onChange={e => onMoveTo(project.id, e.target.value as ProjectStatus)}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          >
            {COLUMNS.map(col => (
              <option key={col.id} value={col.id}>{col.label}</option>
            ))}
          </select>
          <span className="flex items-center justify-center p-1 rounded-full text-gray-300 pointer-events-none">
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </span>
        </div>
        <button
          onClick={e => { e.stopPropagation(); onDelete(project.id) }}
          className="p-1 rounded-full text-gray-300 hover:text-red-400 hover:bg-red-50 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Title */}
      <p className="text-sm font-semibold text-[#0B0B0F] leading-snug pr-14 md:pr-6">{project.title}</p>

      {/* Client */}
      {project.client && (
        <p className="text-xs text-gray-400 mt-0.5 truncate">{project.client.name}</p>
      )}

      {/* Meta row */}
      <div className="flex items-center gap-1.5 mt-2.5 flex-wrap">
        {priority && project.priority !== 'normale' && (
          <span className={cn('badge text-[11px]', priority.chipClass)}>
            {priority.label}
          </span>
        )}
        {project.deadline && (
          <span className={cn(
            'flex items-center gap-1 text-xs',
            isOverdue ? 'text-red-500 font-medium' : 'text-gray-400'
          )}>
            <Calendar className="w-3 h-3 flex-shrink-0" />
            {formatDate(project.deadline)}
          </span>
        )}
      </div>

      {/* Tags */}
      {project.tags && project.tags.length > 0 && (
        <div className="flex gap-1 mt-2 flex-wrap">
          {project.tags.slice(0, 3).map(tag => (
            <span key={tag} className="text-xs text-gray-500 bg-[#F0F1F3] rounded-full px-1.5 py-0.5">
              {tag}
            </span>
          ))}
          {project.tags.length > 3 && (
            <span className="text-xs text-gray-400 py-0.5">+{project.tags.length - 3}</span>
          )}
        </div>
      )}
    </div>
  )
}
