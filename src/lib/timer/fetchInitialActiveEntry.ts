import type { createClient } from '@/lib/supabase/server'
import type { ActiveTimerEntry } from './TimerContext'

type SupabaseClient = Awaited<ReturnType<typeof createClient>>

// Chrono actif de l'utilisateur, avec le workspace_id de sa tâche — partagé
// par dashboard/layout.tsx ET moi/layout.tsx (même chrono global, jamais
// scopé par zone : un utilisateur n'a qu'un seul chrono actif à la fois,
// cf. index unique partiel migration 038).
export async function fetchInitialActiveEntry(supabase: SupabaseClient, userId: string): Promise<ActiveTimerEntry | null> {
  const { data } = await supabase
    .from('time_entries')
    .select('id, task_id, accumulated_seconds, segment_started_at, task:tasks(title, workspace_id)')
    .eq('user_id', userId)
    .is('ended_at', null)
    .maybeSingle()

  if (!data) return null

  const task = data.task as unknown as
    | { title: string; workspace_id: string | null }
    | { title: string; workspace_id: string | null }[]
    | null
  const t = Array.isArray(task) ? task[0] : task

  return {
    id: data.id,
    task_id: data.task_id,
    task_title: t?.title ?? null,
    task_workspace_id: t?.workspace_id ?? null,
    accumulated_seconds: data.accumulated_seconds,
    segment_started_at: data.segment_started_at,
  }
}
