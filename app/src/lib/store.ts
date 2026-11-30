import { create } from 'zustand'
import type { Catalog } from './catalog'
import { MAX_FOLDERS, uniqueFolderName } from './folders'
import { newId, photoStore } from './photos'

// Mêmes clés et mêmes formats que l'appli historique : les données existantes sont reprises telles quelles.
export interface ColItem {
  src: string; id: string; name: string; qty: number
  folder?: string; custom?: boolean; note?: string
}
export interface WishItem { src: string; id: string; name: string }
export interface Folder { id: string; name: string }

const KEY = 'popmart-collection', FOLDER_KEY = 'popmart-folders', WISH_KEY = 'popmart-wishlist'
const FOLDER_ID_RE = /^[0-9a-z-]{8,64}$/i

const read = (k: string): unknown[] => {
  try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* quota / navigation privée */ } }

interface State {
  collection: ColItem[]; folders: Folder[]; wishlist: WishItem[]
  init: (c: Catalog) => void
  toggle: (item: Omit<ColItem, 'qty'>) => void
  setQty: (src: string, n: number) => void
  clear: () => void
  toggleWish: (item: WishItem) => void
  removeWish: (src: string) => void
  cleanWish: () => void
  /** Remplace tout ou partie des données (import, sauvegarde) et persiste. */
  setData: (d: { collection?: ColItem[]; folders?: Folder[]; wishlist?: WishItem[] }) => void
  createFolder: (name: string, srcs: string[]) => Folder | null
  renameFolder: (id: string, name: string) => void
  deleteFolder: (id: string) => void
  moveItems: (srcs: string[], folderId: string | null) => void
  addCustom: (c: { id: string; name: string; note?: string; qty: number }) => void
  updateCustom: (src: string, patch: { name: string; note?: string; qty: number }) => void
  removeCustom: (src: string) => void
}

export const useStore = create<State>((set, get) => {
  const saveCol = (collection: ColItem[]) => { write(KEY, collection); set({ collection }) }
  const saveWish = (wishlist: WishItem[]) => { write(WISH_KEY, wishlist); set({ wishlist }) }
  return {
    collection: [], folders: [], wishlist: [],
    init(cat) {
      // ancien format : liste d'identifiants de produits -> première image
      const collection = (read(KEY) as (string | ColItem)[]).map((c) => {
        if (typeof c !== 'string') return c
        const p = cat.byId.get(c)
        return p?.images[0] ? { src: p.images[0], id: p.id, name: p.name } : null
      }).filter((c): c is ColItem => !!c?.src)
        .map((c) => ({ ...c, qty: Number.isInteger(c.qty) && c.qty >= 1 ? Math.min(c.qty, 99) : 1 }))
      const seen = new Set<string>()
      const folders = (read(FOLDER_KEY) as Folder[])
        .filter((f) => f && typeof f.id === 'string' && FOLDER_ID_RE.test(f.id) && typeof f.name === 'string' && !seen.has(f.id) && seen.add(f.id))
        .slice(0, 200).map((f) => ({ id: f.id, name: f.name.trim().slice(0, 40) || 'Dossier' }))
      for (const c of collection) if (c.folder && !folders.some((f) => f.id === c.folder)) delete c.folder
      const seenW = new Set<string>()
      const wishlist = (read(WISH_KEY) as WishItem[]).map((w) => {
        const p = cat.byId.get(w?.id)
        return p && p.images.includes(w.src) && !seenW.has(w.src) && seenW.add(w.src) ? { src: w.src, id: p.id, name: p.name } : null
      }).filter((w): w is WishItem => !!w)
      set({ collection, folders, wishlist })
    },
    toggle(item) {
      const { collection, wishlist } = get()
      if (collection.some((c) => c.src === item.src)) return saveCol(collection.filter((c) => c.src !== item.src))
      saveCol([...collection, { ...item, qty: 1 }])
      // une image ne peut pas être à la fois possédée et souhaitée
      if (wishlist.some((w) => w.src === item.src)) saveWish(wishlist.filter((w) => w.src !== item.src))
    },
    setQty: (src, n) => saveCol(get().collection.map((c) => (c.src === src ? { ...c, qty: Math.max(1, Math.min(99, n)) } : c))),
    clear() {
      if (get().collection.some((c) => c.custom)) photoStore.clear()
      write(FOLDER_KEY, []); set({ folders: [] }); saveCol([])
    },
    setData(d) {
      if (d.folders) { write(FOLDER_KEY, d.folders); set({ folders: d.folders }) }
      if (d.collection) saveCol(d.collection)
      if (d.wishlist) saveWish(d.wishlist)
    },
    createFolder(name, srcs) {
      const { folders, collection } = get()
      if (folders.length >= MAX_FOLDERS) return null
      const f = { id: newId(), name: uniqueFolderName(folders, name) }
      const set_ = new Set(srcs)
      write(FOLDER_KEY, [...folders, f]); set({ folders: [...folders, f] })
      saveCol(collection.map((c) => (set_.has(c.src) ? { ...c, folder: f.id } : c)))
      return f
    },
    renameFolder(id, name) {
      const folders = get().folders.map((f) => (f.id === id ? { ...f, name: uniqueFolderName(get().folders, name, id) } : f))
      write(FOLDER_KEY, folders); set({ folders })
    },
    deleteFolder(id) {
      const folders = get().folders.filter((f) => f.id !== id)
      write(FOLDER_KEY, folders); set({ folders })
      saveCol(get().collection.map((c) => { if (c.folder !== id) return c; const { folder: _f, ...rest } = c; return rest }))
    },
    moveItems(srcs, folderId) {
      const s_ = new Set(srcs)
      saveCol(get().collection.map((c) => {
        if (!s_.has(c.src)) return c
        const { folder: _f, ...rest } = c
        return folderId ? { ...rest, folder: folderId } : rest
      }))
    },
    addCustom(c) {
      saveCol([...get().collection, { src: `local:${c.id}`, id: `local:${c.id}`, name: c.name, note: c.note, qty: c.qty, custom: true }])
    },
    updateCustom(src, patch) {
      saveCol(get().collection.map((c) => (c.src === src ? { ...c, ...patch } : c)))
    },
    removeCustom(src) {
      saveCol(get().collection.filter((c) => c.src !== src))
      photoStore.delete(src)
    },
    toggleWish(item) {
      const { wishlist } = get()
      saveWish(wishlist.some((w) => w.src === item.src) ? wishlist.filter((w) => w.src !== item.src) : [...wishlist, item])
    },
    removeWish: (src) => saveWish(get().wishlist.filter((w) => w.src !== src)),
    cleanWish() {
      const own = new Set(get().collection.map((c) => c.src))
      saveWish(get().wishlist.filter((w) => !own.has(w.src)))
    },
  }
})

export const ownedCount = (collection: ColItem[], id: string) => collection.filter((c) => c.id === id).length
