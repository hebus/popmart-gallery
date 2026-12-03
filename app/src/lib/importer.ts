import { t as tg } from '@/i18n'
import { barcodesOf, type Catalog } from './catalog'
import { P2P_RE } from './p2p'
import { decodeCollection } from './share'
import { useUi } from './ui'

const stripZeros = (c: string) => c.replace(/^0+/, '')
export const BARCODE_RE = /^\d{8,14}$/

/** Code-barres -> catalogue : un produit = sa fiche ; plusieurs = liste filtrée par ce code ; aucun = écran « introuvable ». */
export function findByBarcode(cat: Catalog, raw: string) {
  const code = raw.trim()
  const hits = cat.byBarcode.get(stripZeros(code))
  if (!hits) return useUi.getState().show({ kind: 'unknownBarcode', code })
  const shown = barcodesOf(hits[0]).find((c) => stripZeros(c) === stripZeros(code)) ?? code
  useUi.getState().search(shown, hits.length === 1 ? hits[0].id : null)
}

/** Point d'entrée unique : lien collé, QR scanné, hash au chargement. */
export async function importFromText(cat: Catalog, text: string) {
  const ui = useUi.getState()
  const sm = /#s=([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})/.exec(text)
  if (sm) return ui.show({ kind: 'importShare', id: sm[1], key: sm[2] })
  const pm = P2P_RE.exec(text)
  if (pm) return ui.show({ kind: 'directReceive', room: pm[1], key: pm[2] })
  const tm = /#t=([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})/.exec(text)
  if (tm) return ui.show({ kind: 'importProfile', id: tm[1], key: tm[2] })
  const wm = /#w=([A-Za-z0-9_-]+)/.exec(text)
  const cm = /#c=([A-Za-z0-9_-]+)/.exec(text)
  try {
    if (!wm && !cm) throw new Error(tg('share.invalidLink'))
    const { items, ignored } = await decodeCollection(cat, (wm ?? cm)![1])
    ui.show({ kind: wm ? 'askWish' : 'askImport', items, ignored })
  } catch (e) {
    ui.notice(tg('backup.importFailed'), (e as Error).message || tg('share.invalidLink'))
  }
}

/** Hash au chargement (appareil photo) : lu puis effacé pour qu'un rechargement ne ré-importe pas. */
export function importFromHash(cat: Catalog) {
  if (!/^#[cswpt]=/.test(location.hash)) return
  const h = location.hash
  history.replaceState(null, '', location.pathname + location.search)
  importFromText(cat, h)
}
