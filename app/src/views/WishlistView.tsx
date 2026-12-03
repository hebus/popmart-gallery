import { useMemo } from 'react'
import { Share2 } from 'lucide-react'
import { XIcon } from '@/components/ui/x'
import { AddButton } from '@/components/AddButton'
import { useUi } from '@/lib/ui'
import { ProductImage } from '@/components/ProductImage'
import { matches, norm, words, type Catalog } from '@/lib/catalog'
import { useStore } from '@/lib/store'
import { Empty } from './CatalogView'
import { useT } from '@/i18n'

// Wishlist : « Déplacer » = ajouter à la collection (qty 1), ce qui retire le souhait ; les souhaits déjà possédés sont signalés
export function WishlistView({ catalog, query, onZoom }: { catalog: Catalog; query: string; onZoom: (src: string, alt: string) => void }) {
  const { t } = useT()
  const wishlist = useStore((s) => s.wishlist)
  const collection = useStore((s) => s.collection)
  const { toggle, removeWish, cleanWish } = useStore.getState()
  const own = useMemo(() => new Set(collection.map((c) => c.src)), [collection])
  const found = useMemo(() => {
    const ws = words(query)
    return wishlist.filter((w) => matches(catalog.byId.get(w.id)?.key ?? norm(w.name), ws))
  }, [wishlist, catalog, query])
  const owned = wishlist.filter((w) => own.has(w.src)).length

  if (!wishlist.length) return <Empty title={t('wish.empty.title')}>{t('wish.empty.text')}</Empty>

  return (
    <section aria-label={t('nav.wishlist')}>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
        <p className="m-0 text-sm text-muted-foreground">{t('wish.count', { n: found.length })}</p>
        <button type="button" aria-label={t('wish.share')} title={t('wish.share')} onClick={() => useUi.getState().show({ kind: 'wishShare' })} className="flex size-11 items-center justify-center rounded-full border-[1.5px] bg-card"><Share2 size={20} /></button>
        {owned > 0 && <button type="button" onClick={cleanWish} className="h-11 rounded-full border-[1.5px] bg-card px-4 text-sm">{t('wish.cleanOwned', { n: owned })}</button>}
      </div>
      {found.length === 0 ? <Empty title={t('catalog.none')}>{t('wish.tryOther')}</Empty> : (
        <div className="grid grid-cols-2 gap-3.5 py-2.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {found.map((w) => {
            const have = own.has(w.src)
            return (
              <article key={w.src} className="relative flex flex-col overflow-hidden rounded-[18px] border-[1.5px] bg-card">
                <div className="relative">
                <button type="button" aria-label={t('wish.zoom', { name: w.name })} onClick={() => onZoom(w.src, w.name)} className="block w-full bg-muted p-0">
                  <ProductImage src={w.src} alt={w.name} />
                </button>
                <AddButton
                  on={have} className="absolute right-2 bottom-2"
                  label={have ? t('wish.removeNamed', { name: w.name }) : t('wish.moveNamed', { name: w.name })}
                  onClick={() => (have ? removeWish(w.src) : toggle({ src: w.src, id: w.id, name: w.name }))}
                />
                </div>
                <button type="button" aria-label={t('wish.removeNamed', { name: w.name })} onClick={() => removeWish(w.src)} className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-black/55 text-white"><XIcon size={18} /></button>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="line-clamp-2 text-[.9rem] leading-snug font-bold">{w.name}</div>
                  {have && <div className="text-xs font-bold text-muted-foreground">{t('wish.alreadyOwned')}</div>}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
