import { create } from 'zustand'
import { fmtNumber, t } from '@/i18n'
import type { Catalog } from './catalog'
import * as Exchange from './exchange'
import type { ColItem } from './store'
import { useStore } from './store'

// État des échanges : profil, mes annonces (par image), notifications non lues. Tout le réseau est dans exchange.ts.
interface ExState {
  me: Exchange.Me | null
  listings: Record<string, Exchange.Listing> // clé `${productId}:${imageIndex}`
  unread: number
  setUnread: (n: number) => void
}
export const useEx = create<ExState>((set) => ({ me: null, listings: {}, unread: 0, setUnread: (unread) => set({ unread }) }))

let cat: Catalog | null = null
export const listingKey = (c: Pick<ColItem, 'src' | 'id' | 'custom'>) => {
  if (c.custom) return `${c.id}:0`
  const i = cat?.byId.get(c.id)?.images.indexOf(c.src) ?? -1
  return i < 0 ? null : `${c.id}:${i}`
}
export const listingProduct = (c: Catalog, l: Pick<Exchange.Listing, 'product_id' | 'custom_name' | 'thumb'>) =>
  l.custom_name ? { name: l.custom_name, key: l.custom_name.toLowerCase(), images: [l.thumb ?? ''] } : c.byId.get(l.product_id)
export const kindLabel = (l: Pick<Exchange.Listing, 'kind' | 'price'>) =>
  l.kind === 'sale' ? (l.price != null ? t('listing.salePrice', { price: `${fmtNumber(Number(l.price))} €` }) : t('listing.sale')) : t('listing.exchange')

export async function refreshBadge() {
  if (!Exchange.configured) return
  let n = 0
  try { n = await Exchange.unreadCount() } catch { /* hors ligne */ }
  useEx.getState().setUnread(n)
}

export function setMyListing(l: Exchange.Listing | null, key: string) {
  const listings = { ...useEx.getState().listings }
  if (l) listings[key] = l; else delete listings[key]
  useEx.setState({ listings })
}

// Une annonce ne peut jamais proposer plus d'exemplaires que la quantité possédée
async function reconcile(c: ColItem, removed: boolean) {
  const key = listingKey(c), l = key ? useEx.getState().listings[key] : null
  if (!key || !l) return
  const max = removed ? 0 : c.qty
  try {
    if (max < 1) { await Exchange.removeListing(l.id); setMyListing(null, key) }
    else if (l.qty > max) setMyListing(await Exchange.publish({ product_id: l.product_id, image_index: l.image_index, kind: l.kind, price: l.price, qty: max, note: l.note, custom_name: l.custom_name }), key)
  } catch { /* réessayé à la prochaine modification */ }
}

// Pendant l'import d'un profil, la collection change massivement sans que les annonces (déjà celles du profil récupéré) doivent suivre
export const reconcileGuard = { enabled: true }

let unsubscribe: (() => void) | null = null
let watching = false

/** Charge profil, annonces, compteur et abonnement temps réel. Sans compte, rien n'est créé. */
export async function initExchange(c: Catalog) {
  cat = c
  if (!Exchange.configured) return
  if (!watching) {
    watching = true
    // retirer une image ou baisser sa quantité réduit ou supprime l'annonce correspondante
    useStore.subscribe((s, prev) => {
      if (!reconcileGuard.enabled || s.collection === prev.collection || !Object.keys(useEx.getState().listings).length) return
      const now = new Map(s.collection.map((x) => [x.src, x]))
      for (const old of prev.collection) {
        const cur = now.get(old.src)
        if (!cur) reconcile(old, true)
        else if (cur.qty < old.qty) reconcile(cur, false)
      }
    })
  }
  try {
    const me = await Exchange.loadMe()
    useEx.setState({ me })
    if (!me) return
    unsubscribe?.()
    unsubscribe = await Exchange.subscribe(() => { refreshBadge(); window.dispatchEvent(new Event('popmart-notifs')) })
    refreshBadge()
    const listings: Record<string, Exchange.Listing> = {}
    for (const l of await Exchange.myListingsAll()) listings[`${l.product_id}:${l.image_index}`] = l
    useEx.setState({ listings })
  } catch { /* hors ligne : les échanges restent inactifs */ }
}

export async function requireProfile(): Promise<boolean> {
  try {
    const me = useEx.getState().me ?? (await Exchange.loadMe())
    if (me?.pseudo) { useEx.setState({ me }); return true }
  } catch (e) {
    const { useUi } = await import('./ui')
    useUi.getState().notice(t('err.exchangeUnavailable'), (e as Error).message)
    return false
  }
  const { useUi } = await import('./ui')
  return new Promise((resolve) => useUi.getState().show({ kind: 'profile', done: resolve }))
}
