import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ProductImage } from './ProductImage'
import { useT } from '@/i18n'

export interface ZoomTarget { src: string; alt: string }

// Plein écran : se ferme avec ✕, un clic à côté de l'image ou Échap (comportement natif de Base UI)
export function Zoom({ target, onClose }: { target: ZoomTarget | null; onClose: () => void }) {
  const { t } = useT()
  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-[min(96vw,720px)] border-0 bg-transparent p-0 ring-0 sm:max-w-[min(96vw,720px)]">
        <DialogTitle className="sr-only">{target?.alt}</DialogTitle>
        <DialogDescription className="sr-only">{t('zoom.description')}</DialogDescription>
        {target && <ProductImage src={target.src} alt={target.alt} className="max-h-[85dvh] rounded-2xl object-contain" />}
      </DialogContent>
    </Dialog>
  )
}
