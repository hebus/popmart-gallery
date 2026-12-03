import { create } from 'zustand'
import type { ParsedBackup } from './backup'
import type { ImageRef } from './share'
import type { ColItem } from './store'
import { t as tg } from '@/i18n'

export type View = 'all' | 'mine' | 'wish' | 'ex'

// Fenêtres (feuilles du bas sur mobile). Une seule à la fois ; les parcours d'import les enchaînent.
export type Sheet =
  | { kind: 'notice'; title: string; text: string }
  | { kind: 'figure'; existing?: ColItem; preset?: string }
  | { kind: 'backup' }
  | { kind: 'askBackup'; backup: ParsedBackup; note?: string }
  | { kind: 'askImport'; items: ImageRef[]; ignored: number }
  | { kind: 'askWish'; items: ImageRef[]; ignored: number }
  | { kind: 'importShare'; id: string; key: string }
  | { kind: 'share' }
  | { kind: 'wishShare' }
  | { kind: 'scanner' }
  | { kind: 'unknownBarcode'; code: string }
  | { kind: 'folderName'; initial: string; title: string; cta: string; done: (name: string | null) => void }
  | { kind: 'move'; srcs: string[] }
  | { kind: 'profile'; done?: (ok: boolean) => void }
  | { kind: 'listing'; c: ColItem; existing?: import('./exchange').Listing }
  | { kind: 'notifications' }
  | { kind: 'profileTransfer' }
  | { kind: 'importProfile'; id: string; key: string }
  | { kind: 'directMenu' }
  | { kind: 'directSend' }
  | { kind: 'directReceive'; room: string; key: string }

interface Ui {
  view: View
  productId: string | null // détail ouvert
  input: string // texte de la recherche (champ)
  sheet: Sheet | null
  exScope: 'all' | 'mine' | 'interested'
  setExScope: (s: 'all' | 'mine' | 'interested') => void
  folder: string | null // dossier ouvert dans la collection
  selecting: boolean
  selected: string[]
  setView: (v: View) => void
  openProduct: (id: string | null) => void
  setInput: (q: string) => void
  /** Recherche et retour au catalogue (code-barres scanné). */
  search: (q: string, productId?: string | null) => void
  show: (s: Sheet | null) => void
  notice: (title: string, text: string) => void
  openFolder: (id: string | null) => void
  setSelecting: (on: boolean) => void
  toggleSelect: (src: string) => void
}

export const useUi = create<Ui>((set, get) => ({
  view: 'all', productId: null, input: '', sheet: null, exScope: 'all', setExScope: (exScope) => set({ exScope }), folder: null, selecting: false, selected: [],
  setView: (view) => set({ view, productId: null, folder: null, selecting: false, selected: [] }),
  openProduct: (productId) => set({ productId }),
  setInput: (input) => set({ input }),
  search: (q, productId = null) => set({ view: 'all', input: q, productId, sheet: null, folder: null, selecting: false, selected: [] }),
  show: (sheet) => set({ sheet }),
  notice: (title, text) => set({ sheet: { kind: 'notice', title, text } }),
  openFolder: (folder) => set({ folder, input: '', selecting: false, selected: [] }),
  setSelecting: (selecting) => set({ selecting, selected: selecting ? get().selected : [] }),
  toggleSelect(src) {
    const { selected } = get()
    set({ selecting: true, selected: selected.includes(src) ? selected.filter((s) => s !== src) : [...selected, src] })
  },
}))

/** Demande un nom de dossier (prérempli) ; résout null si on annule. */
export const askFolderName = (initial: string, title = tg('folder.nameLabel'), cta = tg('folder.create')) =>
  new Promise<string | null>((resolve) => {
    useUi.getState().show({ kind: 'folderName', initial, title, cta, done: (n) => { useUi.getState().show(null); resolve(n) } })
  })
