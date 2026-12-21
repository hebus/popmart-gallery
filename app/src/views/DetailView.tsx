import { useEffect, useRef } from 'react'
import { ArrowLeftIcon } from '@/components/ui/arrow-left'
import { HeartIcon } from '@/components/ui/heart'
import { MaximizeIcon } from '@/components/ui/maximize'
import { AddButton } from '@/components/AddButton'
import { ProductImage } from '@/components/ProductImage'
import { fx } from '@/lib/fx'
import type { Product } from '@/lib/catalog'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useT } from '@/i18n'

// Détail : toutes les images du produit, chacune ajoutable à la collection (clic sur l'image ou le bouton) ou aux souhaits
export function DetailView({ product: p, onBack, onZoom, flyTarget }: {
  product: Product; onBack: () => void; onZoom: (src: string, alt: string, gallery?: string[]) => void; flyTarget: () => Element | null
}) {
  const { t } = useT()
  const collection = useStore((s) => s.collection)
  const wishlist = useStore((s) => s.wishlist)
  const { toggle, toggleWish } = useStore.getState()
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!root.current) return
    fx.slideIn(root.current)
    fx.cardsIn([...root.current.querySelectorAll('[data-tile]')])
  }, [p.id])

  const codes = new Map<string, string[]>()
  for (const s of p.skus ?? []) if (s.barCode) codes.set(s.barCode, [...(codes.get(s.barCode) ?? []), s.name])

  return (
    <article ref={root} className="pt-4 pb-8">
      <button type="button" onClick={onBack} className="mb-3 inline-flex h-11 items-center gap-2 rounded-full border-[1.5px] bg-card px-4 font-medium">
        <ArrowLeftIcon size={18} /> {t('detail.back')}
      </button>
      <h2 className="m-0 mb-1 font-heading text-[1.4rem] leading-tight font-extrabold">{p.name}</h2>
      <div className="mb-3.5 text-sm text-muted-foreground">
        {p.price} {p.currency} · {t('detail.imageCount', { n: p.images.length })} ·{' '}
        <a href={p.url} target="_blank" rel="noopener" className="text-foreground underline">{t('detail.seeOnSite')}</a>
        {p.retired && <><br />{t('detail.retired')}</>}
        {codes.size > 0 && (
          <div>{t('detail.barcode', { codes: [...codes].map(([c, names]) => (codes.size > 1 ? `${c} (${[...new Set(names)].join(', ')})` : c)).join(' · ') })}</div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
        {p.images.map((src) => {
          const item = { src, id: p.id, name: p.name }
          const on = collection.some((c) => c.src === src)
          const wished = wishlist.some((w) => w.src === src)
          const add = (el: Element | null) => {
            const adding = !on
            toggle(item)
            if (adding) fx.fly(el, flyTarget(), () => fx.bump(flyTarget()))
            fx.pulse(el?.closest('[data-tile]') ?? null)
          }
          return (
            <div
              key={src}
              data-tile
              onClick={(e) => add(e.currentTarget.querySelector('img'))}
              className={cn('relative cursor-pointer overflow-hidden rounded-[18px] border-2 bg-card transition-colors', on ? 'border-primary' : 'border-border')}
            >
              <ProductImage src={src} alt={p.name} className={cn('transition-opacity', on && 'opacity-80')} />
              <button
                type="button" aria-label={t('detail.zoom')}
                onClick={(e) => { e.stopPropagation(); onZoom(src, p.name, p.images) }}
                className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-black/55 text-white"
              ><MaximizeIcon size={18} /></button>
              {!on && (
                <button
                  type="button" aria-label={t('detail.toggleWish')} aria-pressed={wished}
                  onClick={(e) => { e.stopPropagation(); toggleWish(item) }}
                  className={cn('absolute top-2 left-2 flex size-11 items-center justify-center rounded-full', wished ? 'bg-primary text-primary-foreground [&_svg]:fill-current' : 'bg-black/55 text-white')}
                ><HeartIcon size={22} /></button>
              )}
              <AddButton
                on={on} label={t('detail.toggleCollection')} className="absolute right-2 bottom-2"
                onClick={(e) => { e.stopPropagation(); add(e.currentTarget.closest('[data-tile]')!.querySelector('img')) }}
              />
            </div>
          )
        })}
      </div>
    </article>
  )
}
