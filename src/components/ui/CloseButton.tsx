import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

// Bouton "fermer" partagé pour modales/panneaux — cible tactile 44×44 px
// fixe sur mobile (ignore le padding de `className`), taille actuelle du
// bureau préservée : l'appelant passe le padding/marge/couleurs d'origine
// préfixés `md:` dans `className`, qui ne s'appliquent donc qu'à partir de
// md (≥768px) — en dessous, seule la boîte 44×44 compte.
export default function CloseButton({
  onClick, className, iconClassName = 'w-5 h-5 text-gray-500', label = 'Fermer',
}: {
  onClick: () => void
  className?: string
  iconClassName?: string
  label?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        'flex items-center justify-center rounded-full w-11 h-11 md:w-auto md:h-auto flex-shrink-0 transition-colors',
        className
      )}
    >
      <X className={iconClassName} aria-hidden="true" />
    </button>
  )
}
