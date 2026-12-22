import { cn } from '@/lib/utils'

export interface PillTabItem {
  key: string
  label: React.ReactNode
}

// Pilules d'onglets/filtres — même recette que le sélecteur d'espace
// (src/components/layout/WorkspaceSwitcher.tsx) et les filtres tous/actif/
// inactif : conteneur blanc arrondi, pilule noire pleine sur l'onglet actif.
// Généralisé pour servir à la fois les filtres de liste et les onglets de
// la fiche client.
export default function PillTabs({
  items, active, onChange, 'aria-label': ariaLabel,
}: {
  items: PillTabItem[]
  active: string
  onChange: (key: string) => void
  'aria-label': string
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="bg-white rounded-full p-1.5 flex gap-1 flex-nowrap overflow-x-auto scrollbar-hide md:flex-wrap md:overflow-visible"
    >
      {items.map(item => {
        const isActive = item.key === active
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.key)}
            className={cn(
              'rounded-full px-4 py-2 text-sm font-bold transition-colors whitespace-nowrap flex-shrink-0',
              isActive ? 'bg-[#0B0B0F] text-white' : 'text-gray-500 hover:bg-gray-100'
            )}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}
