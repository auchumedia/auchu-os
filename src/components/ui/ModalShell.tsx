import { cn } from '@/lib/utils'

// Coque de modale partagée — sous md (mobile) : bottom sheet ancrée en bas,
// coins arrondis en haut seulement, hauteur max 90dvh, défilement interne,
// marge de sécurité iOS en bas (env(safe-area-inset-bottom)). À partir de
// md : modale centrée classique — l'appelant reproduit l'apparence bureau
// exacte d'avant via `panelClassName` (max-w-*/rounded-*/etc., préfixés
// `md:`), puisque les classes de base ci-dessous ne visent que le mobile.
export default function ModalShell({
  onClose, children, panelClassName, closeOnBackdrop = true,
}: {
  onClose: () => void
  children: React.ReactNode
  panelClassName?: string
  // Certaines modales d'origine ne fermaient pas au clic sur le fond (seul
  // le X fermait) — mettre à false pour reproduire exactement ce comportement.
  closeOnBackdrop?: boolean
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4">
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={closeOnBackdrop ? onClose : undefined} />
      <div
        className={cn(
          'relative bg-white w-full shadow-2xl',
          'rounded-t-[28px] max-h-[90dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]',
          'md:rounded-[32px] md:max-h-[90vh] md:pb-0',
          panelClassName
        )}
        onClick={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}
