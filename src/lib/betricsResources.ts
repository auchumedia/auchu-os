// Ressources de l'espace Betrics exposées par /api/betrics/[resource] —
// table Supabase + champs modifiables (liste blanche : tout autre champ
// envoyé par le navigateur est ignoré). La RLS (migration 057) garantit
// qu'on ne lit/écrit que dans un espace dont on est membre.
export const BETRICS_RESOURCES = {
  phases:   { table: 'ws_phases',  order: 'position', fields: ['title', 'description', 'status', 'start_date', 'end_date', 'position'] },
  ideas:    { table: 'ws_ideas',   order: 'created_at', fields: ['title', 'description', 'status', 'priority', 'phase_id'] },
  content:  { table: 'ws_content', order: 'created_at', fields: ['title', 'description', 'format', 'status', 'planned_date'] },
  tasks:    { table: 'ws_tasks',   order: 'created_at', fields: ['title', 'status', 'assigned_to', 'due_date', 'phase_id'] },
  goals:    { table: 'ws_goals',   order: 'created_at', fields: ['title', 'horizon', 'target_value', 'current_value', 'unit', 'due_date', 'done'] },
  metrics:  { table: 'ws_metrics', order: 'entry_date', fields: ['entry_date', 'followers', 'reach', 'views', 'waitlist', 'notes'] },
} as const

export type BetricsResource = keyof typeof BETRICS_RESOURCES

export function pickFields(resource: BetricsResource, body: Record<string, unknown>) {
  const out: Record<string, unknown> = {}
  for (const f of BETRICS_RESOURCES[resource].fields) {
    if (!(f in body)) continue
    const v = body[f]
    // Chaîne vide → null (dates, nombres, ids optionnels)
    out[f] = v === '' ? null : v
  }
  return out
}
