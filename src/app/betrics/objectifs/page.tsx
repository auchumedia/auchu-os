import Board from '../Board'
import SetupNeeded from '../SetupNeeded'
import { loadBetrics, fetchRows } from '../data'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Betrics · Objectifs' }

export default async function Page() {
  const b = await loadBetrics()
  if (b.status !== 'ok') return <SetupNeeded />
  const [items] = await Promise.all([
    fetchRows('goals', b.workspaceId),
  ])
  return <Board kind="goals" initialItems={items} />
}
