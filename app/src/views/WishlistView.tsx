import { useMemo } from 'react'
import { Share2 } from 'lucide-react'
import { XIcon } from '@/components/ui/x'
import { AddButton } from '@/components/AddButton'
import { useUi } from '@/lib/ui'
import { ProductImage } from '@/components/ProductImage'
import { matches, norm, words, type Catalog } from '@/lib/catalog'
import { useStore } from '@/lib/store'
import { Empty } from './CatalogView'

// Wishlist : « Déplacer » = ajouter à la collection (qty 1), ce qui retire le souhait ; les souhaits déjà possédés sont signalés
export function WishlistView({ catalog, query, onZoom }: { catalog: Catalog; query: string; onZoom: (src: string, alt: string) => void }) {
  const wishlist = useStore((s) => s.wishlist)
  const collection = useStore((s) => s.collection)
  const { toggle, removeWish, cleanWish } = useStore.getState()
  const own = useMemo(() => new Set(collection.map((c) => c.src)), [collection])
  const found = useMemo(() => {
    const ws = words(query)
    return wishlist.filter((w) => matches(catalog.byId.get(w.id)?.key ?? norm(w.name), ws))
  }, [wishlist, catalog, query])
  const owned = wishlist.filter((w) => own.has(w.src)).length

  if (!wishlist.length) return <Empty title="Wishlist vide">Ouvrez un produit du catalogue et touchez le cœur sur une image pour l'ajouter à votre wishlist.</Empty>

  return (
    <section aria-label="Wishlist">
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
        <p className="m-0 text-sm text-muted-foreground">{found.length} souhait(s)</p>
        <button type="button" aria-label="Partager ma wishlist" title="Partager ma wishlist" onClick={() => useUi.getState().show({ kind: 'wishShare' })} className="flex size-11 items-center justify-center rounded-full border-[1.5px] bg-card"><Share2 size={20} /></button>
        {owned > 0 && <button type="button" onClick={cleanWish} className="h-11 rounded-full border-[1.5px] bg-card px-4 text-sm">Retirer les possédés ({owned})</button>}
      </div>
      {found.length === 0 ? <Empty title="Aucun résultat">Essayez un autre nom.</Empty> : (
        <div className="grid grid-cols-2 gap-3.5 py-2.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {found.map((w) => {
            const have = own.has(w.src)
            return (
              <article key={w.src} className="relative flex flex-col overflow-hidden rounded-[18px] border-[1.5px] bg-card">
                <div className="relative">
                <button type="button" aria-label={`Agrandir ${w.name}`} onClick={() => onZoom(w.src, w.name)} className="block w-full bg-muted p-0">
                  <ProductImage src={w.src} alt={w.name} />
                </button>
                <AddButton
                  on={have} className="absolute right-2 bottom-2"
                  label={have ? `Retirer ${w.name} des souhaits` : `Déplacer ${w.name} vers ma collection`}
                  onClick={() => (have ? removeWish(w.src) : toggle({ src: w.src, id: w.id, name: w.name }))}
                />
                </div>
                <button type="button" aria-label={`Retirer ${w.name} des souhaits`} onClick={() => removeWish(w.src)} className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-black/55 text-white"><XIcon size={18} /></button>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="line-clamp-2 text-[.9rem] leading-snug font-bold">{w.name}</div>
                  {have && <div className="text-xs font-bold text-muted-foreground">✓ Déjà en collection</div>}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
