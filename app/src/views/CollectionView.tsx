import { useEffect, useMemo, useRef, useState } from 'react'
import { Archive, ArrowLeftRight, Check, FolderPlus, ListChecks, Megaphone, Share2 } from 'lucide-react'
import { ConfirmDialog, type Confirm } from '@/components/ConfirmDialog'
import { ProductImage } from '@/components/ProductImage'
import { ArrowLeftIcon } from '@/components/ui/arrow-left'
import { DeleteIcon } from '@/components/ui/delete'
import { FolderOpenIcon } from '@/components/ui/folder-open'
import { PlusIcon } from '@/components/ui/plus'
import { XIcon } from '@/components/ui/x'
import { fx } from '@/lib/fx'
import { matches, norm, words, type Catalog } from '@/lib/catalog'
import * as Exchange from '@/lib/exchange'
import { kindLabel, listingKey, requireProfile, useEx } from '@/lib/exstore'
import { useStore, type ColItem } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { useDnd } from '@/lib/useDnd'
import { createFolderFrom } from '@/sheets/FolderSheets'
import { Empty } from './CatalogView'

const gridCls = 'grid grid-cols-2 gap-3.5 py-2.5 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))]'
const card = 'flex flex-col overflow-hidden rounded-[18px] border-[1.5px] bg-card select-none [-webkit-touch-callout:none]'

function Tool({ label, onClick, children, disabled, on }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; on?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={on} disabled={disabled} onClick={onClick}
      className={`flex size-11 items-center justify-center rounded-full border-[1.5px] disabled:cursor-not-allowed disabled:opacity-45 ${on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card'}`}>
      {children}
    </button>
  )
}

type Entry = { folder: string } | { item: ColItem }

// Collection : dossiers (un niveau), images à quantité, figurines perso, sélection multiple, glisser-déposer.
export function CollectionView({ catalog, query, onZoom, onBrowse }: {
  catalog: Catalog; query: string; onZoom: (src: string, alt: string) => void; onBrowse: () => void
}) {
  const collection = useStore((s) => s.collection)
  const folders = useStore((s) => s.folders)
  const { toggle, setQty, clear, removeCustom, deleteFolder, renameFolder } = useStore.getState()
  const openFolderId = useUi((s) => s.folder)
  const selecting = useUi((s) => s.selecting)
  const selected = useUi((s) => s.selected)
  const listings = useEx((s) => s.listings)
  const ui = useUi.getState()
  const grid = useRef<HTMLDivElement>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)

  const ws = words(query)
  const folder = folders.find((f) => f.id === openFolderId)
  const inFolder = !!folder && !ws.length
  useEffect(() => { if (openFolderId && !folder) useUi.getState().openFolder(null) }, [openFolderId, folder])

  const entries: Entry[] = useMemo(() => {
    const match = (c: ColItem) => matches(catalog.byId.get(c.id)?.key ?? norm(c.name), ws)
    if (ws.length) return [...folders.filter((f) => matches(norm(f.name), ws)).map((f) => ({ folder: f.id })), ...collection.filter(match).map((item) => ({ item }))]
    if (inFolder) return collection.filter((c) => c.folder === folder!.id).map((item) => ({ item }))
    return [...folders.map((f) => ({ folder: f.id })), ...collection.filter((c) => !c.folder).map((item) => ({ item }))]
  }, [collection, folders, catalog, query, inFolder]) // eslint-disable-line react-hooks/exhaustive-deps
  const nFolders = entries.filter((e) => 'folder' in e).length
  const nImages = entries.length - nFolders

  useDnd(grid, entries.length > 0 && !ws.length)
  useEffect(() => { if (grid.current) fx.cardsIn([...grid.current.children]) }, [query, openFolderId])

  const share = collection.some((c) => !c.custom) || collection.length > 0
  const askRemoveFolder = (id: string) => {
    const f = folders.find((x) => x.id === id)
    if (!f) return
    const n = collection.filter((c) => c.folder === id).length
    if (!n) return deleteFolder(id)
    setConfirm({ title: `Supprimer « ${f.name} » ?`, text: `Les ${n} image(s) qu'il contient seront remises à la racine de la collection (aucune image n'est supprimée).`, cta: 'Supprimer le dossier', run: () => { deleteFolder(id); if (openFolderId === id) ui.openFolder(null) } })
  }
  const askRemoveCustom = (c: ColItem) => setConfirm({ title: `Supprimer « ${c.name} » ?`, text: 'La figurine et sa photo seront supprimées de cet appareil.', cta: 'Supprimer', run: () => removeCustom(c.src) })
  const onSelectableClick = (e: React.MouseEvent, c: ColItem) => { if (selecting || e.ctrlKey || e.metaKey) ui.toggleSelect(c.src); else onZoom(c.src, c.name) }

  if (!collection.length && !folders.length) {
    return (
      <Empty title="Collection vide">
        Ouvrez un produit du catalogue et ajoutez ses images avec le bouton +, ou ajoutez votre propre figurine.
        <span className="mt-4 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onBrowse} className="h-11 rounded-full bg-primary px-5 font-bold text-primary-foreground">Parcourir le catalogue</button>
          <button type="button" onClick={() => ui.show({ kind: 'figure' })} className="h-11 rounded-full border-[1.5px] bg-card px-5 font-medium">Ajouter une figurine</button>
        </span>
      </Empty>
    )
  }

  return (
    <section aria-label="Collection">
      {/* outils : actions de la collection sous l'en-tête, boutons-icônes 44 px */}
      <div className="flex flex-wrap gap-2 pt-3">
        <Tool label={share ? 'Partager ma collection' : 'Rien à partager'} disabled={!share} onClick={() => ui.show({ kind: 'share' })}><Share2 size={20} /></Tool>
        <Tool label="Ajouter une figurine" onClick={() => ui.show({ kind: 'figure' })}><PlusIcon size={20} /></Tool>
        <Tool label="Transfert direct vers un autre appareil" onClick={() => ui.show({ kind: 'directMenu' })}><ArrowLeftRight size={20} /></Tool>
        <Tool label="Sauvegarde de la collection" onClick={() => ui.show({ kind: 'backup' })}><Archive size={20} /></Tool>
        {!inFolder && <Tool label="Nouveau dossier" onClick={() => createFolderFrom([])}><FolderPlus size={20} /></Tool>}
        <Tool label="Sélectionner" on={selecting} onClick={() => ui.setSelecting(!selecting)}><ListChecks size={20} /></Tool>
        <Tool label="Vider la collection" onClick={() => setConfirm({
          title: 'Vider la collection ?',
          text: collection.some((c) => c.custom) ? `Les ${collection.filter((c) => c.custom).length} figurine(s) perso et leurs photos seront supprimées, ainsi que les dossiers.` : `Les ${collection.length} image(s) et les dossiers seront supprimés de cet appareil.`,
          cta: 'Vider', run: () => { clear(); ui.openFolder(null); ui.setSelecting(false) },
        })}><DeleteIcon size={20} /></Tool>
      </div>

      {inFolder && (
        <div className="mt-3 grid gap-2">
          <button id="folderBack" type="button" onClick={() => ui.openFolder(null)} className="inline-flex h-11 items-center gap-2 self-start rounded-full border-[1.5px] bg-card px-4 font-medium [&.droptarget]:ring-4 [&.droptarget]:ring-primary">
            <ArrowLeftIcon size={18} /> Retour à la collection
          </button>
          <h2 className="m-0 font-heading text-[1.3rem] font-extrabold">{folder!.name}</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-4 text-sm" onClick={async () => {
              const { askFolderName } = await import('@/lib/ui')
              const n = await askFolderName(folder!.name, 'Renommer le dossier', 'Enregistrer')
              if (n) renameFolder(folder!.id, n)
            }}>Renommer</button>
            <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-4 text-sm" onClick={() => askRemoveFolder(folder!.id)}>Supprimer le dossier</button>
          </div>
        </div>
      )}

      <p className="m-0 pt-3 text-sm text-muted-foreground">{nFolders ? `${nFolders} dossier(s) · ` : ''}{nImages} image(s)</p>

      {entries.length === 0 ? (
        <Empty title={inFolder ? 'Dossier vide' : 'Aucun résultat'}>{inFolder ? 'Retournez à la collection, puis glissez des images sur ce dossier, ou sélectionnez-les et touchez « Déplacer… ».' : 'Essayez un autre nom.'}</Empty>
      ) : (
        <div ref={grid} className={gridCls}>
          {entries.map((e) => {
            if ('folder' in e) {
              const f = folders.find((x) => x.id === e.folder)!
              const items = collection.filter((c) => c.folder === f.id)
              return (
                <article key={'f' + f.id} data-folder={f.id} data-card className={`${card} relative [&.droptarget]:ring-4 [&.droptarget]:ring-primary`}>
                  <button type="button" onClick={() => ui.openFolder(f.id)} aria-label={`Ouvrir le dossier ${f.name}`} className="block w-full bg-muted p-0">
                    <div className="grid aspect-square grid-cols-2 grid-rows-2 gap-px bg-border">
                      {[0, 1, 2, 3].map((i) => items[i]
                        ? <ProductImage key={i} src={items[i].src} alt="" className="size-full" />
                        : <span key={i} className="flex items-center justify-center bg-muted text-muted-foreground">{i === 0 ? <FolderOpenIcon size={26} /> : null}</span>)}
                    </div>
                  </button>
                  <button type="button" data-nodrag aria-label={`Supprimer le dossier ${f.name}`} onClick={() => askRemoveFolder(f.id)} className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-black/55 text-white"><XIcon size={18} /></button>
                  <div className="p-3"><div className="line-clamp-2 text-[.9rem] leading-snug font-bold">{f.name}</div><div className="text-xs text-muted-foreground">{items.length} image(s)</div></div>
                </article>
              )
            }
            const c = e.item
            const sel = selected.includes(c.src)
            return (
              <article key={c.src} data-src={c.src} data-card className={`${card} relative ${sel ? 'ring-4 ring-primary' : ''}`}>
                <div className="relative">
                <button type="button" aria-label={`Agrandir ${c.name}`} aria-pressed={selecting ? sel : undefined} onClick={(ev) => onSelectableClick(ev, c)} className="relative block w-full bg-muted p-0">
                  <ProductImage src={c.src} alt={c.name} />
                  {selecting && <span className={`absolute top-2 left-2 flex size-7 items-center justify-center rounded-full border-2 border-white ${sel ? 'bg-primary text-primary-foreground' : 'bg-black/40'}`}>{sel && <Check size={16} strokeWidth={3} />}</span>}
                </button>
                <button
                  type="button" data-nodrag aria-label={`Retirer ${c.name} de ma collection`}
                  className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full bg-black/55 text-white"
                  onClick={(ev) => {
                    if (c.custom) return askRemoveCustom(c)
                    const el = ev.currentTarget.closest<HTMLElement>('[data-card]')
                    fx.remove(el, grid.current, () => toggle(c))
                  }}
                ><XIcon size={18} /></button>
                {Exchange.configured && (() => {
                  const k = listingKey(c), listed = !!(k && listings[k])
                  const label = listed ? `Modifier l'annonce de ${c.name}` : `Proposer ${c.name} à l'échange ou en vente`
                  return (
                    <button
                      type="button" data-nodrag aria-label={label} title={label} aria-pressed={listed}
                      className={`absolute bottom-2 left-2 flex size-11 items-center justify-center rounded-full ${listed ? 'bg-primary text-primary-foreground' : 'bg-black/55 text-white'}`}
                      onClick={async () => { if (await requireProfile()) ui.show({ kind: 'listing', c }) }}
                    ><Megaphone size={20} /></button>
                  )
                })()}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="line-clamp-2 text-[.9rem] leading-snug font-bold">{c.name}</div>
                  {(() => {
                    const k = listingKey(c), l = k ? listings[k] : undefined
                    return l ? <div className="text-xs font-medium">En annonce · {kindLabel(l)} ×{l.qty}</div>
                      : c.custom ? <div className="text-xs text-muted-foreground">Ma figurine{c.note ? ` · ${c.note}` : ''}</div> : null
                  })()}
                  <div className="flex w-full items-center justify-between rounded-full border-[1.5px]" data-nodrag>
                    <button type="button" aria-label={`Un exemplaire de moins de ${c.name}`} disabled={c.qty <= 1} onClick={() => setQty(c.src, c.qty - 1)} className="size-11 rounded-full text-lg disabled:opacity-40">−</button>
                    <span className="text-center text-sm font-bold">×{c.qty}</span>
                    <button type="button" aria-label={`Un exemplaire de plus de ${c.name}`} disabled={c.qty >= 99} onClick={() => setQty(c.src, c.qty + 1)} className="size-11 rounded-full text-lg disabled:opacity-40">+</button>
                  </div>
                  {c.custom && <button type="button" data-nodrag onClick={() => ui.show({ kind: 'figure', existing: c })} className="h-11 rounded-full border-[1.5px] bg-secondary text-sm font-medium">Modifier</button>}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* barre de sélection : fixe, au-dessus de la navigation */}
      {selecting && (
        <div role="toolbar" aria-label="Sélection" className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-[960px] items-center gap-2 border-t bg-background px-4 py-2">
          <span className="min-w-0 flex-1 text-sm leading-tight font-bold">{selected.length ? `${selected.length} sélectionnée(s)` : 'Sélectionnez des images'}</span>
          <button type="button" disabled={!selected.length} onClick={() => ui.show({ kind: 'move', srcs: selected })} className="h-11 shrink-0 rounded-full bg-primary px-4 font-bold text-primary-foreground disabled:opacity-45">Déplacer…</button>
          <button type="button" onClick={() => ui.setSelecting(false)} className="h-11 rounded-full border-[1.5px] bg-card px-4">Annuler</button>
        </div>
      )}
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
    </section>
  )
}
