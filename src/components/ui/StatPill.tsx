import { cn } from '@/lib/utils'
import BentoCard from './BentoCard'

// Tuile de chiffre clé — même recette que les cartes KPI du dashboard
// (icône en badge rond, grand chiffre gras, libellé gris discret).
export default function StatPill({
  icon: Icon, iconClass, value, label,
}: {
  icon: React.ElementType
  iconClass?: string
  value: React.ReactNode
  label: React.ReactNode
}) {
  return (
    <BentoCard className="flex flex-col gap-4">
      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center', iconClass ?? 'bg-gray-100 text-[#0B0B0F]')}>
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <div>
        <p className="text-2xl font-extrabold text-[#0B0B0F]">{value}</p>
        <p className="text-xs text-gray-400 mt-1">{label}</p>
      </div>
    </BentoCard>
  )
}
