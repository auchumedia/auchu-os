import Board from '../Board'
import SetupNeeded from '../SetupNeeded'
import { loadBetrics, fetchRows, fetchPhases } from '../data'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Betrics · Idées' }

export default async function Page() {
  const b = await loadBetrics()
  if (b.status !== 'ok') return <SetupNeeded />
  const [items, phases] = await Promise.all([
    fetchRows('ideas', b.workspaceId),
    fetchPhases(b.workspaceId),
  ])
  return <Board kind="ideas" initialItems={items} phases={phases} />
}
