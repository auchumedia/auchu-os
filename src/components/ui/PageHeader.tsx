// Grand titre "léger + gras" du nouveau dashboard (cf. "Où en est {org} ?"
// dans src/app/dashboard/Bento.tsx / BentoGoal.tsx) — même recette
// typographique (font-light gris + <b> noir extra-gras), généralisée pour
// n'importe quel titre de page. `title` est un ReactNode pour que l'appelant
// place lui-même l'accent gras (ex. <>Vos <b>contacts</b></>).
export default function PageHeader({
  title, subtitle, actions,
}: {
  title: React.ReactNode
  subtitle?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="font-manrope flex items-start justify-between gap-4 flex-wrap">
      <div>
        <h1 className="m-0 text-[32px] md:text-[44px] leading-[1.1] font-light text-[#7A828D] tracking-tight [&_b]:font-extrabold [&_b]:text-[#0B0B0F]">
          {title}
        </h1>
        {subtitle && <p className="mt-2 text-sm text-gray-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  )
}
