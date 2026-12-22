import SetupNeeded from '../SetupNeeded'
import { loadBetrics, fetchRows } from '../data'
import { localISODate } from '@/lib/localDate'
import StatsClient from './StatsClient'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Betrics · Stats' }

export default async function Page() {
  const b = await loadBetrics()
  if (b.status !== 'ok') return <SetupNeeded />
  const rows = await fetchRows('metrics', b.workspaceId)
  return <StatsClient initial={rows} today={localISODate()} />
}
