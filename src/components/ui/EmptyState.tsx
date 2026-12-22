import BentoCard from './BentoCard'

// État vide — même recette que les cartes "Rien à signaler" du dashboard
// (src/app/dashboard/ToDoSection.tsx) : carte bento blanche, icône discrète,
// message centré, action optionnelle (ex. bouton "Ajouter un contact").
export default function EmptyState({
  icon: Icon, title, description, action,
}: {
  icon?: React.ElementType
  title?: React.ReactNode
  description: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <BentoCard className="p-10 text-center flex flex-col items-center gap-2">
      {Icon && <Icon className="w-8 h-8 text-gray-200 mb-1" aria-hidden="true" />}
      {title && <h3 className="text-sm font-bold text-[#0B0B0F]">{title}</h3>}
      <p className="text-sm text-gray-400">{description}</p>
      {action && <div className="mt-3">{action}</div>}
    </BentoCard>
  )
}
