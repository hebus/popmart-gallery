import { useEffect, useRef } from 'react'
import { PlusIcon } from '@/components/ui/plus'
import { CheckIcon } from '@/components/ui/check'
import { fx } from '@/lib/fx'
import { cn } from '@/lib/utils'

// Bouton rond + / ✓ (cible 44 px) ; onde et rebond quand l'état change. Les icônes lucide-animated se déclenchent aussi au tactile.
export function AddButton({ on, label, onClick, className, ...rest }: React.HTMLAttributes<HTMLButtonElement> & { on: boolean; label: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; className?: string }) {
  const ref = useRef<HTMLButtonElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    fx.pop(ref.current, on)
  }, [on])
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'relative flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors',
        on ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground bg-card text-foreground',
        className,
      )}
    >
      {on ? <CheckIcon size={22} /> : <PlusIcon size={22} />}
    </button>
  )
}
