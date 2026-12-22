import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getOrgContext } from '@/lib/org'
import NotesCard from '../NotesCard'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Notes' }

export default async function NotesPage() {
  const ctx = await getOrgContext()
  if (!ctx?.isOwner) redirect('/dashboard')
  const supabase = await createClient()
  const { data } = await supabase.from('user_notes').select('content').eq('user_id', ctx.userId).maybeSingle()
  return (
    <div className="font-manrope">
      <NotesCard initialContent={(data as { content: string } | null)?.content ?? ''} expanded />
    </div>
  )
}
