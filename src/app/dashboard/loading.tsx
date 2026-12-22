// Squelette bento léger — affiché immédiatement par Next.js pendant que
// DashboardPage (Server Component) charge ses données, pour que le
// changement d'espace (/moi ↔ /dashboard) montre un état de chargement au
// lieu d'un écran figé (cf. docs/workspaces-plan.md "Option A").
export default function DashboardLoading() {
  return (
    <div className="font-manrope flex flex-col gap-6 animate-pulse">
      <div className="flex flex-col gap-2">
        <div className="h-9 w-72 max-w-full rounded-full bg-[#E1E4E9]" />
        <div className="h-4 w-48 rounded-full bg-[#E1E4E9]" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="bg-white rounded-[32px] h-[220px]" />
        ))}
      </div>
    </div>
  )
}
