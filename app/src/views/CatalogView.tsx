import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ProductImage } from '@/components/ProductImage'
import { fx } from '@/lib/fx'
import { matches, words, type Catalog, type Product } from '@/lib/catalog'
import { ownedCount, useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { useT } from '@/i18n'

const BATCH = 40

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => fx.fadeUp(ref.current), [])
  return (
    <div ref={ref} className="flex min-h-[40dvh] flex-col items-center justify-center gap-1.5 px-2 py-10 text-center text-muted-foreground">
      <b className="font-heading text-xl text-foreground">{title}</b>
      <p className="m-0 max-w-[34ch]">{children}</p>
    </div>
  )
}

// Catalogue : grille 2 colonnes (mobile first), lots de 40 ; un clic sur une carte ouvre le détail du produit
export function CatalogView({ catalog, query, onOpen }: { catalog: Catalog; query: string; onOpen: (p: Product) => void }) {
  const { t } = useT()
  const collection = useStore((s) => s.collection)
  const [shown, setShown] = useState(BATCH)
  const found = useMemo(() => { const ws = words(query); return catalog.live.filter((p) => matches(p.key, ws)) }, [catalog, query])
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => { if (grid.current) fx.cardsIn([...grid.current.children]) }, [query])

  return (
    <section aria-label={t('nav.catalog')}>
      <p className="m-0 pt-3 text-sm text-muted-foreground">{t('catalog.count', { n: found.length })}</p>
      {found.length === 0 ? <Empty title={t('catalog.none')}>
          {t('catalog.notFound')}
          <button type="button" onClick={() => useUi.getState().show({ kind: 'figure', preset: query.trim().slice(0, 80) })} className="mx-auto mt-4 block h-11 rounded-full bg-primary px-5 font-bold text-primary-foreground">
            {query.trim() ? t('catalog.addNamed', { name: query.trim().slice(0, 40) }) : t('catalog.addFigure')}
          </button>
        </Empty> : (
        <div ref={grid} className="grid grid-cols-2 gap-3.5 py-2.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {found.slice(0, shown).map((p) => {
            const n = ownedCount(collection, p.id)
            return (
              <article key={p.id} className="flex flex-col overflow-hidden rounded-[18px] border-[1.5px] bg-card">
                <button type="button" onClick={() => onOpen(p)} aria-label={t('catalog.viewImages', { name: p.name })} className="block w-full bg-muted p-0">
                  {p.images[0] ? <ProductImage src={p.images[0]} alt={p.name} /> : <span className="block aspect-square" />}
                </button>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <div className="line-clamp-2 text-[.9rem] leading-snug font-bold">{p.name}</div>
                  <div className="mt-auto flex min-w-0 flex-wrap items-center justify-between gap-x-2 pt-2">
                    <span className="font-bold">{p.price} {p.currency}</span>
                    <span className="text-xs text-muted-foreground">{n ? t('catalog.owned', { n, total: p.images.length }) : t('catalog.images', { n: p.images.length })}</span>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
      {shown < found.length && (
        <Button className="mx-auto mb-8 flex h-11 rounded-full px-6 font-bold" onClick={() => setShown((s) => s + BATCH)}>{t('catalog.more')}</Button>
      )}
    </section>
  )
}
