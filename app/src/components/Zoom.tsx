import { useEffect, useRef, useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ProductImage } from './ProductImage'
import { useT } from '@/i18n'

// gallery : toutes les images du produit, pour passer de l'une à l'autre en balayant
export interface ZoomTarget { src: string; alt: string; gallery?: string[] }

const SWIPE_MIN = 50 // px

// Plein écran : se ferme avec ✕, un clic à côté de l'image ou Échap (comportement natif de Base UI)
// Balayage horizontal (ou flèches clavier) pour parcourir les images du produit
export function Zoom({ target, onClose }: { target: ZoomTarget | null; onClose: () => void }) {
  const { t } = useT()
  const list = target?.gallery?.length ? target.gallery : target ? [target.src] : []
  const [index, setIndex] = useState(0)
  const start = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => { setIndex(Math.max(0, list.indexOf(target?.src ?? ''))) }, [target]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (d: number) => setIndex((i) => Math.min(list.length - 1, Math.max(0, i + d)))

  useEffect(() => {
    if (!target || list.length < 2) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1) }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [target]) // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerUp = (e: React.PointerEvent) => {
    const s = start.current; start.current = null
    if (!s) return
    const dx = e.clientX - s.x, dy = e.clientY - s.y
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
  }

  const src = list[index] ?? target?.src
  return (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-w-[min(96vw,720px)] border-0 bg-transparent p-0 ring-0 sm:max-w-[min(96vw,720px)]">
        <DialogTitle className="sr-only">{target?.alt}</DialogTitle>
        <DialogDescription className="sr-only">{t('zoom.description')}</DialogDescription>
        {target && src && (
          <div
            className="touch-pan-y select-none"
            onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY } }}
            onPointerUp={onPointerUp}
            onPointerCancel={() => { start.current = null }}
          >
            <ProductImage src={src} alt={target.alt} className="max-h-[85dvh] rounded-2xl object-contain" />
            {list.length > 1 && (
              <p className="m-0 pt-2 text-center text-sm text-white drop-shadow" aria-live="polite">{index + 1} / {list.length}</p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
