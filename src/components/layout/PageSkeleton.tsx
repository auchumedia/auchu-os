// Squelette affiché instantanément pendant le chargement d'une page
// (loading.tsx) — la coquille reste en place, seul le contenu clignote.
export default function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6 animate-pulse" aria-busy="true" aria-label="Chargement">
      <div>
        <div className="h-10 md:h-12 w-72 max-w-full rounded-2xl bg-white/80" />
        <div className="h-4 w-56 rounded-full bg-white/70 mt-3" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="md:col-span-2 h-64 rounded-[32px] bg-white/80" />
        <div className="h-64 rounded-[32px] bg-white/80" />
        <div className="h-48 rounded-[32px] bg-white/80" />
        <div className="md:col-span-2 h-48 rounded-[32px] bg-white/80" />
      </div>
    </div>
  )
}
