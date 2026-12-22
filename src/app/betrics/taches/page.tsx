import Board from '../Board'
import SetupNeeded from '../SetupNeeded'
import { loadBetrics, fetchRows, fetchPeople, fetchPhases } from '../data'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Betrics · Tâches' }

export default async function Page() {
  const b = await loadBetrics()
  if (b.status !== 'ok') return <SetupNeeded />
  const [items, people, phases] = await Promise.all([
    fetchRows('tasks', b.workspaceId),
    fetchPeople(b.workspaceId),
    fetchPhases(b.workspaceId),
  ])
  return <Board kind="tasks" initialItems={items} people={people} phases={phases} />
}
