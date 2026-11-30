import { norm, type Catalog } from './catalog'
import { MAX_FOLDER_NAME, MAX_FOLDERS } from './folders'
import { fileToDataUrl, newId, photoStore, processPhoto } from './photos'
import { ID_RE, SHARE_MAX_BYTES, SHARE_TIERS, packShare, tierCost } from './share'
import { useStore, type ColItem, type Folder, type WishItem } from './store'

// Sauvegarde par fichier, format v1 : { app, version: 1, exportedAt, count, items: [catalog | custom], wishlist?, folders? }
const BACKUP_APP = 'popmart-gallery'
const CUSTOM_ID_RE = /^[0-9a-z-]{8,64}$/i
const FOLDER_ID_RE = CUSTOM_ID_RE
const PHOTO_URL_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/
export const MAX_CUSTOM = 200

export interface PhotoTier { side: number; q: number; type: string }

// shrink : photos ré-encodées (partage en ligne) ; raw : photos en Blob (conteneur binaire) au lieu de data URL ;
// onProgress(i, n) peut lever pour annuler
export async function buildBackup(cat: Catalog, { shrink = false, raw = false, photo, onProgress, withWishlist = false, skipCustom = false }: {
  shrink?: boolean; raw?: boolean; photo?: PhotoTier; onProgress?: (i: number, n: number) => void
  withWishlist?: boolean // inclure la wishlist même avec `shrink` (transfert de profil)
  skipCustom?: boolean // ne pas inclure les figurines perso (trop volumineuses)
} = {}) {
  const { collection, wishlist, folders } = useStore.getState()
  const P = photo ?? { side: 640, q: 0.7, type: 'image/jpeg' }
  const items: Record<string, unknown>[] = []
  const total = collection.filter((c) => c.custom).length
  let missing = 0, done = 0, skipped = 0
  for (const c of collection) {
    if (c.custom) {
      if (skipCustom) { skipped++; continue }
      let blob = await photoStore.get(c.src)
      if (!blob) { missing++; continue }
      if (shrink) blob = await processPhoto(blob, P.side, P.q, P.type)
      onProgress?.(++done, total)
      items.push({ type: 'custom', customId: c.src.slice(6), name: c.name, note: c.note, quantity: c.qty, folder: c.folder, photo: raw ? blob : await fileToDataUrl(blob) })
    } else {
      const p = cat.byId.get(c.id)
      items.push({ type: 'catalog', productId: c.id, imageIndex: p ? p.images.indexOf(c.src) : -1, image: c.src, productName: c.name,
        productUrl: p?.url, price: p?.price, currency: p?.currency, quantity: c.qty, folder: c.folder })
    }
  }
  const wish = shrink && !withWishlist ? undefined : wishlist.map((w) => ({ productId: w.id, imageIndex: cat.byId.get(w.id)?.images.indexOf(w.src) ?? -1, image: w.src }))
  const backup = {
    app: BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), count: items.length, items,
    ...(wish ? { wishlist: wish } : {}),
    ...(folders.length ? { folders: folders.map(({ id, name }) => ({ id, name })) } : {}),
  }
  return { backup: backup as typeof backup & { items: { type: string; photo?: Blob | string }[] }, missing, skipped }
}

/**
 * Construit le conteneur binaire d'un partage chiffré : photos ré-encodées au premier niveau (SHARE_TIERS) qui tient sous le plafond
 * du serveur. `reserve` = octets à garder libres (ex. jetons de session ajoutés ensuite). `tooBig` : même le niveau le plus léger dépasse.
 */
export async function buildTiered(cat: Catalog, { withWishlist = false, skipCustom = false, reserve = 0, onStatus, alive }: {
  withWishlist?: boolean; skipCustom?: boolean; reserve?: number; onStatus?: (text: string) => void; alive?: () => void
} = {}) {
  const max = SHARE_MAX_BYTES - 28 - reserve
  let tier = 0
  let built: Awaited<ReturnType<typeof buildBackup>>, packed: Uint8Array
  for (;;) {
    built = await buildBackup(cat, { shrink: true, raw: true, photo: SHARE_TIERS[tier], withWishlist, skipCustom, onProgress: (i, n) => {
      alive?.(); onStatus?.(`Compression des photos${tier ? ` (niveau ${tier + 1}/${SHARE_TIERS.length})` : ''} : ${i}/${n}`)
    } })
    alive?.(); onStatus?.('Assemblage…')
    packed = await packShare(built.backup)
    alive?.()
    if (packed.length <= max || tier === SHARE_TIERS.length - 1) break
    // trop gros : on saute directement au premier niveau qui devrait tenir plutôt que de les essayer un par un
    const need = max / packed.length
    let next = tier + 1
    while (next < SHARE_TIERS.length - 1 && tierCost(SHARE_TIERS[next]) > tierCost(SHARE_TIERS[tier]) * need * 0.9) next++
    tier = next
  }
  return { built, packed, tier, tooBig: packed.length > max }
}

export async function exportBackup(cat: Catalog) {
  const { backup, missing } = await buildBackup(cat)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' }))
  a.download = `popmart-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  return { count: backup.count, missing }
}

export async function readBackup(cat: Catalog, file: File) {
  if (file.size > 100 * 1024 * 1024) throw new Error('Fichier trop volumineux (100 Mo maximum).')
  return parseBackupText(cat, await file.text())
}

export interface ParsedBackup {
  catalog: ColItem[]
  custom: { customId: string; name: string; note?: string; qty: number; folder?: string; photo: string }[]
  ignored: number
  wish: WishItem[] | null // null = sauvegarde sans wishlist : la wishlist actuelle n'est pas touchée
  folders: Folder[]
}

type Raw = Record<string, unknown>

// Le contenu est une donnée non fiable (fichier ou partage) : tout est validé, les photos sont ré-encodées à l'import
export function parseBackupText(cat: Catalog, text: string): ParsedBackup {
  let data: Raw
  try { data = JSON.parse(text) } catch { throw new Error("Ce fichier n'est pas une sauvegarde valide.") }
  if (!Array.isArray(data?.items) || (data.app === BACKUP_APP && data.version !== 1) || (data.app !== BACKUP_APP && data.app !== undefined)) throw new Error("Ce fichier n'est pas une sauvegarde Pop Mart reconnue.")
  if (data.items.length > 2500) throw new Error('Sauvegarde trop volumineuse.')
  const catalog: ColItem[] = [], custom: ParsedBackup['custom'] = [], seen = new Set<string>()
  let ignored = 0
  const fids = new Set<string>(), bFolders: Folder[] = []
  if (Array.isArray(data.folders)) for (const f of (data.folders as Raw[]).slice(0, MAX_FOLDERS)) {
    if (f && typeof f.id === 'string' && FOLDER_ID_RE.test(f.id) && typeof f.name === 'string' && f.name.trim() && !fids.has(f.id)) { fids.add(f.id); bFolders.push({ id: f.id, name: f.name.trim().slice(0, MAX_FOLDER_NAME) }) }
  }
  const fid = (v: unknown) => (typeof v === 'string' && fids.has(v) ? v : undefined)
  const srcOf = (it: Raw) => {
    const p = typeof it.productId === 'string' && ID_RE.test(it.productId) ? cat.byId.get(it.productId) : null
    if (!p) return null
    const src = typeof it.image === 'string' && p.images.includes(it.image) ? it.image : Number.isInteger(it.imageIndex) ? p.images[it.imageIndex as number] : null
    return src ? { p, src } : null
  }
  for (const it of data.items as Raw[]) {
    if (!it || typeof it !== 'object') { ignored++; continue }
    const qty = Number.isInteger(it.quantity) && (it.quantity as number) >= 1 ? Math.min(it.quantity as number, 99) : 1
    if (it.type === 'custom') {
      const photo = it.photo
      const ok = typeof it.name === 'string' && it.name.trim() && typeof photo === 'string' && photo.length <= 6000000 && PHOTO_URL_RE.test(photo)
      if (!ok) { ignored++; continue }
      const cid = typeof it.customId === 'string' && CUSTOM_ID_RE.test(it.customId) ? it.customId : newId()
      if (seen.has(cid)) continue
      seen.add(cid)
      custom.push({ customId: cid, name: (it.name as string).trim().slice(0, 80), note: typeof it.note === 'string' ? it.note.trim().slice(0, 140) || undefined : undefined, qty, folder: fid(it.folder), photo: photo as string })
    } else {
      const r = srcOf(it)
      if (!r) { ignored++; continue }
      if (seen.has(r.src)) continue
      seen.add(r.src)
      const folder = fid(it.folder)
      catalog.push({ src: r.src, id: r.p.id, name: r.p.name, qty, ...(folder ? { folder } : {}) })
    }
  }
  let wish: WishItem[] | null = null
  if (Array.isArray(data.wishlist)) {
    wish = []
    const wseen = new Set<string>()
    for (const it of (data.wishlist as Raw[]).slice(0, 2500)) {
      const r = it ? srcOf(it) : null
      if (!r) { ignored++; continue }
      if (!wseen.has(r.src)) { wseen.add(r.src); wish.push({ src: r.src, id: r.p.id, name: r.p.name }) }
    }
  }
  return { catalog, custom, ignored, wish, folders: bFolders }
}

/** Applique une sauvegarde. « replace » repart de zéro (dossiers du fichier) ; « merge » conserve les quantités locales. */
export async function applyBackup(b: ParsedBackup, mode: 'merge' | 'replace', onProgress?: (text: string) => void) {
  const st = useStore.getState()
  let failed = 0
  let nextFolders = mode === 'replace' ? [] : [...st.folders]
  const idMap = new Map<string, string>()
  for (const bf of b.folders) {
    let f = nextFolders.find((x) => x.id === bf.id) ?? nextFolders.find((x) => norm(x.name) === norm(bf.name))
    if (!f && nextFolders.length < MAX_FOLDERS) { f = { id: bf.id, name: bf.name }; nextFolders = [...nextFolders, f] }
    if (f) idMap.set(bf.id, f.id)
  }
  const mapFolder = (c: ColItem): ColItem => {
    const { folder, ...rest } = c
    return folder && idMap.has(folder) ? { ...rest, folder: idMap.get(folder)! } : rest
  }
  const has = (src: string) => st.collection.some((c) => c.src === src)
  const room = Math.max(0, MAX_CUSTOM - (mode === 'merge' ? st.collection.filter((c) => c.custom).length : 0))
  const todo = b.custom.filter((c) => mode === 'replace' || !has(`local:${c.customId}`))
  failed += Math.max(0, todo.length - room)
  const ready: { c: ParsedBackup['custom'][number]; blob: Blob }[] = []
  for (const [i, c] of todo.slice(0, room).entries()) {
    onProgress?.(`Photos : ${i + 1}/${Math.min(todo.length, room)}`)
    try { ready.push({ c, blob: await processPhoto(await (await fetch(c.photo)).blob()) }) } catch { failed++ }
  }
  const custom: ColItem[] = []
  for (const { c, blob } of ready) {
    try {
      await photoStore.put(c.customId, blob)
      custom.push({ src: `local:${c.customId}`, id: `local:${c.customId}`, name: c.name, note: c.note, qty: c.qty, custom: true, ...(c.folder && idMap.has(c.folder) ? { folder: idMap.get(c.folder)! } : {}) })
    } catch { failed++ }
  }
  const old = st.collection
  const fresh = b.catalog.filter((c) => mode === 'replace' || !has(c.src)).map(mapFolder)
  const collection = mode === 'replace' ? [...fresh, ...custom] : [...old, ...fresh, ...custom]
  if (mode === 'replace') for (const c of old) if (c.custom && !collection.some((n) => n.src === c.src)) photoStore.delete(c.src)
  navigator.storage?.persist?.().catch(() => {})
  // la wishlist est toujours fusionnée, jamais remplacée
  const wishlist = b.wish ? [...st.wishlist, ...b.wish.filter((w) => !st.wishlist.some((x) => x.src === w.src))] : undefined
  useStore.getState().setData({ folders: nextFolders, collection, wishlist })
  return { imported: fresh.length + custom.length, skipped: b.ignored + failed }
}
