import type { WorkspaceInfo } from '@/lib/workspaces'

// Logo rond d'un espace de travail : image si disponible (logo de l'agence,
// photo de profil pour Perso), sinon monogramme sur fond de couleur.
export default function WorkspaceLogo({
  workspace, size = 56, className = '',
}: {
  workspace: WorkspaceInfo
  size?: number
  className?: string
}) {
  return (
    <div
      className={`rounded-full ring-1 ring-black/5 flex items-center justify-center flex-shrink-0 overflow-hidden text-white font-extrabold ${className}`}
      style={{ width: size, height: size, background: workspace.logoUrl ? '#0B0B0F' : workspace.monogramBg, fontSize: Math.round(size * 0.34) }}
    >
      {workspace.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={workspace.logoUrl} alt="" className="w-full h-full object-cover" />
      ) : (
        <span aria-hidden="true">{workspace.monogram}</span>
      )}
    </div>
  )
}
