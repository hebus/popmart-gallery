// Photos des figurines perso : blobs dans IndexedDB (clé = uuid), jamais envoyées sur le réseau.
const urls = new Map<string, Promise<string | null>>()
let dbp: Promise<IDBDatabase> | null = null

const open = () => (dbp ??= new Promise<IDBDatabase>((res, rej) => {
  if (!window.indexedDB) return rej(new Error('IndexedDB indisponible'))
  const r = indexedDB.open('popmart', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('photos')
  r.onsuccess = () => res(r.result)
  r.onerror = () => { dbp = null; rej(r.error) }
}))

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | undefined): Promise<T | undefined> {
  const db = await open()
  return new Promise((res, rej) => {
    const t = db.transaction('photos', mode)
    const req = fn(t.objectStore('photos'))
    t.oncomplete = () => res(req?.result)
    t.onerror = t.onabort = () => rej(t.error ?? new Error('Stockage impossible'))
  })
}

const revoke = (key: string, delay = 0) => {
  const u = urls.get(key)
  urls.delete(key)
  u?.then((url) => url && setTimeout(() => URL.revokeObjectURL(url), delay))
}

// valeur stockée : { type, data: ArrayBuffer } (plus fiable qu'un Blob selon les navigateurs) ; la lecture accepte aussi un Blob
const read = (key: string): Promise<Blob | null> =>
  tx<unknown>('readonly', (s) => s.get(key))
    .then((r) => (r instanceof Blob ? r : r ? new Blob([(r as { data: ArrayBuffer }).data], { type: (r as { type: string }).type }) : null))
    .catch(() => null)

export const isLocal = (src: string) => src.startsWith('local:')

export const photoStore = {
  async put(key: string, blob: Blob) {
    const data = await blob.arrayBuffer()
    await tx('readwrite', (s) => s.put({ type: blob.type, data }, key))
    revoke(key)
  },
  get: (src: string) => read(src.slice(6)),
  url(src: string): Promise<string | null> {
    const key = src.slice(6)
    if (!urls.has(key)) urls.set(key, read(key).then((b) => (b ? URL.createObjectURL(b) : null)))
    return urls.get(key)!
  },
  async delete(src: string) {
    const key = src.slice(6)
    revoke(key, 1000)
    await tx('readwrite', (s) => s.delete(key)).catch(() => {})
  },
  async clear() {
    for (const k of [...urls.keys()]) revoke(k, 1000)
    await tx('readwrite', (s) => s.clear()).catch(() => {})
  },
}

export const newId = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

export const fileToDataUrl = (blob: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(r.result as string)
  r.onerror = () => rej(r.error)
  r.readAsDataURL(blob)
})

// Réduit à 1024 px et ré-encode : supprime aussi les métadonnées EXIF (dont le GPS).
// type : WebP préféré pour le partage ; repli JPEG si le navigateur ne sait pas l'encoder (Safari).
export async function processPhoto(file: Blob, maxSide = 1024, quality = 0.82, type = 'image/jpeg'): Promise<Blob> {
  if (file.type && !file.type.startsWith('image/')) throw new Error("Ce fichier n'est pas une image.")
  if (file.size > 25 * 1024 * 1024) throw new Error('Image trop volumineuse (25 Mo maximum).')
  let bmp: ImageBitmap | HTMLImageElement
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }) }
  catch {
    bmp = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image(), u = URL.createObjectURL(file)
      i.onload = () => { URL.revokeObjectURL(u); res(i) }
      i.onerror = () => { URL.revokeObjectURL(u); rej(new Error()) }
      i.src = u
    }).catch(() => { throw new Error("Format d'image non supporté par ce navigateur (essayez en JPEG ou PNG).") })
  }
  const w = 'naturalWidth' in bmp ? bmp.naturalWidth : bmp.width, h = 'naturalHeight' in bmp ? bmp.naturalHeight : bmp.height
  const k = Math.min(1, maxSide / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k))
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  if ('close' in bmp) bmp.close()
  const toBlob = (t: string) => new Promise<Blob | null>((res) => c.toBlob(res, t, quality))
  let blob = await toBlob(type)
  if (blob && blob.type !== type) blob = await toBlob('image/jpeg')
  if (!blob) throw new Error('Impossible de traiter cette image.')
  return blob
}

// Miniature publiée avec une annonce : la plus grande taille qui tient sous le plafond de la base (`listings.thumb` <= 40 000 caractères,
// data URL JPEG ou WebP, voir supabase/custom-listings.sql). WebP est ~30 % plus léger que le JPEG à qualité égale : à plafond égal, la
// miniature est plus grande et plus nette. Si le navigateur ne sait pas encoder en WebP (Safari), `processPhoto` retombe sur JPEG.
// On essaie du plus net au plus léger et on garde le premier qui passe.
export const THUMB_MAX_CHARS = 39500
const THUMB_TIERS: [number, number][] = [[640, 0.8], [560, 0.78], [480, 0.76], [420, 0.72], [360, 0.68], [320, 0.65], [280, 0.62], [240, 0.58], [200, 0.55], [160, 0.5]]
export async function makeThumb(photo: Blob): Promise<string> {
  for (const [side, q] of THUMB_TIERS) {
    const url = await fileToDataUrl(await processPhoto(photo, side, q, 'image/webp'))
    if (url.length <= THUMB_MAX_CHARS && /^data:image\/(jpeg|webp);base64,/.test(url)) return url
  }
  throw new Error('Photo trop détaillée pour être publiée en miniature.')
}

export function storageError(e: unknown) {
  const x = e as { name?: string; message?: string }
  const detail = `${x?.name || 'Erreur'}${x?.message ? ': ' + x.message : ''}`
  if (x?.name === 'QuotaExceededError') return `Stockage de l'appareil plein : libérez de l'espace puis réessayez. (${detail})`
  if (/IndexedDB|SecurityError|InvalidStateError|UnknownError|mutation/i.test(detail)) return `Le navigateur bloque le stockage des photos (navigation privée ou stockage désactivé pour ce site ?). (${detail})`
  return `Impossible d'enregistrer la photo. (${detail})`
}
