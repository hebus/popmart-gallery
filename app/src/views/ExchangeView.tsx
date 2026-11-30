import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ProductImage } from '@/components/ProductImage'
import { BookmarkCheckIcon } from '@/components/ui/bookmark-check'
import { BoxIcon } from '@/components/ui/box'
import { XIcon } from '@/components/ui/x'
import { ConfirmDialog, type Confirm } from '@/components/ConfirmDialog'
import { Pills } from '@/sheets/ExchangeSheets'
import { matches, words, type Catalog } from '@/lib/catalog'
import * as Exchange from '@/lib/exchange'
import { kindLabel, listingProduct, requireProfile, setMyListing, useEx } from '@/lib/exstore'
import { fx } from '@/lib/fx'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { Empty } from './CatalogView'

type Kind = '' | 'exchange' | 'sale'

// Onglet Échanges : annonces des utilisateurs, filtres, « Ça m'intéresse » (tag persisté côté serveur), mes annonces
export function ExchangeView({ catalog, query, onZoom }: { catalog: Catalog; query: string; onZoom: (src: string, alt: string) => void }) {
  const scope = useUi((s) => s.exScope)
  const { setExScope: setScope } = useUi.getState()
  const [kind, setKind] = useState<Kind>('')
  const [items, setItems] = useState<Exchange.Listing[]>([])
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [interests, setInterests] = useState<Set<string>>(new Set())
  const [contacts, setContacts] = useState<Map<string, string>>(new Map())
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const token = useRef(0)
  const grid = useRef<HTMLDivElement>(null)
  const me = useEx((s) => s.me)
  const collection = useStore((s) => s.collection)

  const load = useCallback(async (reset: boolean, pg: number) => {
    const t = ++token.current
    setLoading(true); setError(null)
    try {
      const r = await Exchange.listListings({ kind: kind || undefined, scope, page: pg })
      if (t !== token.current) return
      setItems((prev) => (reset ? r.items : prev.concat(r.items))); setMore(r.more); setPage(pg)
      const ids = await Exchange.myInterestIds()
      if (t !== token.current) return
      setInterests(ids)
      const list = reset ? r.items : [...items, ...r.items]
      const owners = list.filter((l) => ids.has(l.id)).map((l) => l.owner_id)
      setContacts(owners.length ? await Exchange.contactsOf(owners) : new Map())
    } catch (e) {
      if (t !== token.current) return
      const m = (e as Error).message
      setError(!navigator.onLine || /Failed to fetch|NetworkError|Load failed/i.test(m) ? 'Connexion indisponible : les échanges nécessitent internet.' : m)
    }
    setLoading(false)
  }, [kind, scope]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setItems([]); load(true, 0) }, [load])

  const found = useMemo(() => {
    const ws = words(query)
    return items.map((l) => ({ l, p: listingProduct(catalog, l) }))
      .filter(({ l, p }) => p && p.images[l.image_index] !== undefined && matches(p.key, ws))
  }, [items, catalog, query])
  useEffect(() => { if (!loading && grid.current) fx.cardsIn([...grid.current.children]) }, [loading, scope, kind])

  const tag = async (l: Exchange.Listing) => {
    if (!(await requireProfile())) return
    const on = !interests.has(l.id)
    try {
      await Exchange.setInterest(l.id, on)
      const next = new Set(interests)
      if (on) { next.add(l.id); setContacts(new Map([...contacts, ...(await Exchange.contactsOf([l.owner_id]))])) } else next.delete(l.id)
      setInterests(next)
      if (!on && scope === 'interested') setItems((it) => it.filter((x) => x.id !== l.id))
    } catch (e) { useUi.getState().notice('Action impossible', (e as Error).message) }
  }
  const remove = (l: Exchange.Listing) => setConfirm({
    title: 'Retirer cette annonce ?', text: 'Elle ne sera plus visible des autres utilisateurs.', cta: 'Retirer',
    run: async () => {
      try { await Exchange.removeListing(l.id); setMyListing(null, `${l.product_id}:${l.image_index}`); setItems((it) => it.filter((x) => x.id !== l.id)) }
      catch (e) { useUi.getState().notice('Action impossible', (e as Error).message) }
    },
  })

  const hint = scope === 'mine' ? "Vous n'avez publié aucune annonce. Proposez une figurine depuis l'onglet Collection."
    : scope === 'interested' ? "Vous n'avez marqué aucun intérêt." : 'Aucune annonce pour le moment.'

  return (
    <section aria-label="Échanges">
      <div className="grid gap-2 pt-3">
        <Pills value={scope} options={[['all', 'Toutes'], ['mine', 'Mes annonces', BoxIcon], ['interested', 'Mes intérêts', BookmarkCheckIcon]]} onChange={setScope} />
        <Pills value={kind} options={[['', 'Tous'], ['exchange', 'Échange'], ['sale', 'Vente']]} onChange={setKind} />
      </div>
      <p className="m-0 pt-3 text-sm text-muted-foreground">{loading ? 'Chargement…' : `${found.length} annonce(s)`}</p>
      {error ? <Empty title="Échanges indisponibles">{error}</Empty>
        : !loading && found.length === 0 ? <Empty title="Aucune annonce">{hint}</Empty> : (
        <div ref={grid} className="grid grid-cols-2 gap-3.5 py-2.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]">
          {found.map(({ l, p }) => {
            const src = p!.images[l.image_index]
            const mine = l.owner_id === me?.id
            const on = interests.has(l.id)
            const own = l.custom_name ? collection.find((x) => x.id === l.product_id) : collection.find((x) => x.src === src)
            const contact = on ? contacts.get(l.owner_id) : ''
            return (
              <article key={l.id} className={`relative flex flex-col overflow-hidden rounded-[18px] border-[1.5px] bg-card ${on ? 'border-primary' : ''}`}>
                <button type="button" aria-label={`Agrandir ${p!.name}`} onClick={() => onZoom(src, p!.name)} className="block w-full bg-muted p-0">
                  <ProductImage src={src} alt={p!.name} />
                </button>
                {mine && (
                  <button type="button" aria-label={`Retirer mon annonce ${p!.name}`} title="Retirer l'annonce" onClick={() => remove(l)}
                    className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-black/55 text-white"><XIcon size={18} /></button>
                )}
                {on && <span className="absolute top-2 left-2 rounded-full bg-primary px-3 py-1 text-xs font-bold text-primary-foreground">Intéressé</span>}
                <div className="flex flex-1 flex-col gap-1.5 p-3">
                  <div className="line-clamp-2 text-[.9rem] leading-snug font-bold">{p!.name}</div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-secondary px-2.5 py-1 font-bold">{kindLabel(l)}</span>
                    <span className="font-bold">×{l.qty}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">par {l.owner?.pseudo ?? '?'}</div>
                  {l.note && <div className="text-xs">{l.note}</div>}
                  {contact && <div className="text-xs font-medium">Contact : {contact}</div>}
                  <div className="mt-auto grid gap-2 pt-1">
                    {mine ? (
                      <>
                        <button type="button" disabled={!own} onClick={() => own && useUi.getState().show({ kind: 'listing', c: own, existing: l })} className="h-11 rounded-full border-[1.5px] bg-secondary text-sm font-medium disabled:opacity-45">Modifier</button>
                      </>
                    ) : (
                      <button type="button" aria-pressed={on} onClick={() => tag(l)} className={`h-11 rounded-full border-[1.5px] text-sm font-medium ${on ? 'border-primary bg-primary font-bold text-primary-foreground' : 'bg-secondary'}`}>
                        {on ? '✓ Intéressé·e' : "Ça m'intéresse"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
      {more && !loading && <button type="button" onClick={() => load(false, page + 1)} className="mx-auto mb-8 flex h-11 items-center rounded-full bg-primary px-6 font-bold text-primary-foreground">Afficher plus</button>}
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </section>
  )
}
