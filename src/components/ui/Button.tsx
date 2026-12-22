import Link from 'next/link'
import { cn } from '@/lib/utils'

// Boutons pilule noir/blanc du nouveau dashboard — distincts de .btn-primary/
// .btn-secondary (globals.css, accent bleu, pages pas encore refaites).
// Polymorphes : avec `href`, rend un <Link> (navigation normale, pas une
// page dépendant de l'espace — sans rapport avec l'incident du 2026-12-22) ;
// sans `href`, un <button> standard (type par défaut "button", jamais
// "submit" implicite, pour ne jamais soumettre un formulaire par accident).
type CommonProps = {
  children: React.ReactNode
  className?: string
  href?: string
  type?: 'button' | 'submit'
  disabled?: boolean
  onClick?: () => void
}

function renderTag(className: string, { children, href, type = 'button', disabled, onClick }: CommonProps) {
  if (href) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    )
  }
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={className}>
      {children}
    </button>
  )
}

export function PrimaryButton(props: CommonProps) {
  return renderTag(
    cn(
      'inline-flex items-center justify-center gap-2 bg-[#0B0B0F] hover:bg-[#1A1A20] text-white',
      'text-sm font-bold px-5 py-3 rounded-full transition-colors min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed',
      props.className
    ),
    props
  )
}

export function SecondaryButton(props: CommonProps) {
  return renderTag(
    cn(
      'inline-flex items-center justify-center gap-2 bg-[#F0F1F3] hover:bg-gray-200 text-[#0B0B0F]',
      'text-sm font-bold px-5 py-3 rounded-full transition-colors min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed',
      props.className
    ),
    props
  )
}
