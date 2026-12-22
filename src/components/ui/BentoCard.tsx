import { cn } from '@/lib/utils'

// Carte bento — blanche arrondie (rounded-[32px]) ou noire (variant="black"),
// langage visuel du nouveau dashboard (cf. src/app/dashboard/Bento.tsx,
// ThisMonthCard.tsx, DeliverablesCard.tsx). Purement présentationnel :
// aucune logique, juste le conteneur + les classes de base — tout le
// contenu (titres de section, listes, formulaires) reste à la charge de
// l'appelant.
export default function BentoCard({
  children, className, variant = 'white', span2 = false, as: As = 'article', ...rest
}: React.HTMLAttributes<HTMLElement> & {
  children?: React.ReactNode
  className?: string
  variant?: 'white' | 'black'
  span2?: boolean
  as?: React.ElementType
}) {
  return (
    <As
      className={cn(
        'rounded-[32px] p-6',
        variant === 'black' ? 'bg-[#0B0B0F] text-white' : 'bg-white',
        span2 && 'md:col-span-2',
        className
      )}
      {...rest}
    >
      {children}
    </As>
  )
}
