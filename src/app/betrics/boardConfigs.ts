import type { BetricsResource } from '@/lib/betricsResources'

// Configuration des tableaux Betrics (côté navigateur). Chaque page serveur
// passe seulement la clé — les fonctions ne traversent pas la frontière
// serveur → client.

export type Option = { value: string; label: string; color?: string }

export type FieldDef =
  | { key: string; label: string; type: 'text' | 'textarea' | 'date' | 'number'; placeholder?: string }
  | { key: string; label: string; type: 'select'; options: Option[] }
  | { key: string; label: string; type: 'person' | 'phase' | 'checkbox' }

export interface BoardConfig {
  resource: Exclude<BetricsResource, 'metrics'>
  title: string
  subtitle: string
  newLabel: string
  emptyLabel: string
  fields: FieldDef[]
  // Colonnes (ex. statut). Absent = simple liste.
  groupBy?: { key: string; options: Option[] }
  defaults: Record<string, unknown>
  // Tri à l'intérieur d'une colonne
  sortKey?: string
}

const PRIORITY: Option[] = [
  { value: 'haute', label: 'Haute', color: '#DC2626' },
  { value: 'moyenne', label: 'Moyenne', color: '#D97706' },
  { value: 'basse', label: 'Basse', color: '#6B7280' },
]

export const BOARD_CONFIGS: Record<string, BoardConfig> = {
  phases: {
    resource: 'phases',
    title: 'Feuille de route',
    subtitle: "Les grandes étapes de Betrics, du développement jusqu'au lancement.",
    newLabel: 'Nouvelle phase',
    emptyLabel: 'Aucune phase. Commence par « Développement », « Bêta privée », « Lancement »…',
    fields: [
      { key: 'title', label: 'Nom de la phase', type: 'text', placeholder: 'Bêta privée' },
      { key: 'description', label: 'Objectif de la phase', type: 'textarea', placeholder: 'Ce qui doit être vrai à la fin de cette phase' },
      { key: 'status', label: 'Statut', type: 'select', options: [
        { value: 'a_venir', label: 'À venir', color: '#6B7280' },
        { value: 'en_cours', label: 'En cours', color: '#2342C9' },
        { value: 'termine', label: 'Terminée', color: '#0F7A43' },
      ] },
      { key: 'start_date', label: 'Début', type: 'date' },
      { key: 'end_date', label: 'Fin visée', type: 'date' },
      { key: 'position', label: 'Ordre', type: 'number' },
    ],
    defaults: { status: 'a_venir', position: 0 },
    sortKey: 'position',
  },
  tasks: {
    resource: 'tasks',
    title: 'Tâches',
    subtitle: 'Ce qu’il reste à faire — partagé avec ton partenaire.',
    newLabel: 'Nouvelle tâche',
    emptyLabel: 'Aucune tâche.',
    fields: [
      { key: 'title', label: 'Tâche', type: 'text', placeholder: 'Brancher l’API des cotes' },
      { key: 'status', label: 'Statut', type: 'select', options: [] },
      { key: 'assigned_to', label: 'Assignée à', type: 'person' },
      { key: 'due_date', label: 'Échéance', type: 'date' },
      { key: 'phase_id', label: 'Phase', type: 'phase' },
    ],
    groupBy: { key: 'status', options: [
      { value: 'a_faire', label: 'À faire', color: '#6B7280' },
      { value: 'en_cours', label: 'En cours', color: '#2342C9' },
      { value: 'termine', label: 'Terminé', color: '#0F7A43' },
    ] },
    defaults: { status: 'a_faire' },
    sortKey: 'due_date',
  },
  ideas: {
    resource: 'ideas',
    title: "Idées pour l'app",
    subtitle: 'Fonctionnalités à introduire — trie, priorise, rattache à une phase.',
    newLabel: 'Nouvelle idée',
    emptyLabel: 'Aucune idée pour l’instant.',
    fields: [
      { key: 'title', label: 'Idée', type: 'text', placeholder: 'Alerte push quand une cote +EV apparaît' },
      { key: 'description', label: 'Détails', type: 'textarea' },
      { key: 'status', label: 'Statut', type: 'select', options: [] },
      { key: 'priority', label: 'Priorité', type: 'select', options: PRIORITY },
      { key: 'phase_id', label: 'Phase', type: 'phase' },
    ],
    groupBy: { key: 'status', options: [
      { value: 'idee', label: 'Idées', color: '#6B7280' },
      { value: 'retenue', label: 'Retenues', color: '#7C3AED' },
      { value: 'en_dev', label: 'En développement', color: '#2342C9' },
      { value: 'livree', label: 'Livrées', color: '#0F7A43' },
      { value: 'rejetee', label: 'Mises de côté', color: '#9CA3AF' },
    ] },
    defaults: { status: 'idee', priority: 'moyenne' },
  },
  content: {
    resource: 'content',
    title: 'Contenu',
    subtitle: 'Idées de contenu pour promouvoir Betrics — coulisses, vlogs, démos.',
    newLabel: 'Nouvelle idée de contenu',
    emptyLabel: 'Aucune idée de contenu.',
    fields: [
      { key: 'title', label: 'Idée / accroche', type: 'text', placeholder: 'Je construis une app de paris en 30 jours — jour 1' },
      { key: 'description', label: 'Concept, plans, script', type: 'textarea' },
      { key: 'format', label: 'Format', type: 'select', options: [
        { value: 'reel', label: 'Reel', color: '#DB2777' },
        { value: 'story', label: 'Story', color: '#D97706' },
        { value: 'carrousel', label: 'Carrousel', color: '#7C3AED' },
        { value: 'vlog', label: 'Vlog', color: '#2342C9' },
        { value: 'post', label: 'Post', color: '#6B7280' },
      ] },
      { key: 'status', label: 'Statut', type: 'select', options: [] },
      { key: 'planned_date', label: 'Publication prévue', type: 'date' },
    ],
    groupBy: { key: 'status', options: [
      { value: 'idee', label: 'Idées', color: '#6B7280' },
      { value: 'planifie', label: 'Planifié', color: '#7C3AED' },
      { value: 'tourne', label: 'Tourné', color: '#D97706' },
      { value: 'monte', label: 'Monté', color: '#2342C9' },
      { value: 'publie', label: 'Publié', color: '#0F7A43' },
    ] },
    defaults: { status: 'idee', format: 'reel' },
    sortKey: 'planned_date',
  },
  goals: {
    resource: 'goals',
    title: 'Objectifs',
    subtitle: 'Court terme (ce mois-ci), moyen terme (ce trimestre), long terme (cette année et plus).',
    newLabel: 'Nouvel objectif',
    emptyLabel: 'Aucun objectif.',
    fields: [
      { key: 'title', label: 'Objectif', type: 'text', placeholder: '1 000 inscrits sur la liste d’attente' },
      { key: 'horizon', label: 'Horizon', type: 'select', options: [] },
      { key: 'current_value', label: 'Valeur actuelle', type: 'number' },
      { key: 'target_value', label: 'Cible', type: 'number' },
      { key: 'unit', label: 'Unité', type: 'text', placeholder: 'inscrits, abonnés, $…' },
      { key: 'due_date', label: 'Échéance', type: 'date' },
      { key: 'done', label: 'Atteint', type: 'checkbox' },
    ],
    groupBy: { key: 'horizon', options: [
      { value: 'court', label: 'Court terme', color: '#D97706' },
      { value: 'moyen', label: 'Moyen terme', color: '#2342C9' },
      { value: 'long', label: 'Long terme', color: '#7C3AED' },
    ] },
    defaults: { horizon: 'court', current_value: 0 },
    sortKey: 'due_date',
  },
}

// Les selects « statut/horizon » reprennent les options des colonnes.
for (const cfg of Object.values(BOARD_CONFIGS)) {
  if (!cfg.groupBy) continue
  const f = cfg.fields.find(x => x.key === cfg.groupBy!.key)
  if (f && f.type === 'select' && f.options.length === 0) f.options = cfg.groupBy.options
}
