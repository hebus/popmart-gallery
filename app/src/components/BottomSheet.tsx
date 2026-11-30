import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

// Fenêtre mobile first : feuille ancrée en bas (zone du pouce), défilante, au-dessus de la barre de navigation ;
// centrée et plus étroite dès 640 px.
export function BottomSheet({ open, onClose, title, description, children, className }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: React.ReactNode; className?: string
}) {
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <SheetContent
        side="bottom" showCloseButton={false}
        className={cn('mx-auto max-h-[92dvh] max-w-[480px] gap-3 overflow-y-auto rounded-t-[22px] border-x p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:bottom-4 sm:rounded-[22px] sm:border', className)}
      >
        <SheetTitle className="font-heading text-xl font-extrabold">{title}</SheetTitle>
        {description ? <SheetDescription>{description}</SheetDescription> : <SheetDescription className="sr-only">{title}</SheetDescription>}
        {children}
      </SheetContent>
    </Sheet>
  )
}

export const Btns = ({ children }: { children: React.ReactNode }) => <div className="flex flex-wrap gap-2">{children}</div>

export function Btn({ primary, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      className={cn('inline-flex min-h-11 flex-1 basis-[140px] items-center justify-center gap-2 rounded-full border-[1.5px] px-4 font-medium disabled:cursor-not-allowed disabled:opacity-45',
        primary ? 'border-primary bg-primary font-bold text-primary-foreground' : 'bg-card', className)}
    />
  )
}

export const P = ({ warn, children }: { warn?: boolean; children: React.ReactNode }) => (
  <p className={cn('m-0 text-sm leading-snug', warn ? 'font-bold text-foreground' : 'text-muted-foreground')}>{children}</p>
)
