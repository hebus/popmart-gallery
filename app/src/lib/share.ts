import type { Catalog } from './catalog'
import { fileToDataUrl } from './photos'

// Liens de partage : #c= (collection), #w= (wishlist) sans serveur ; #s= chiffré AES-GCM (clé dans le fragment, jamais envoyée).
export const BASE_URL = 'https://hebus.github.io/popmart-gallery/'
export const MAX_PAYLOAD = 200000
export const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const SHARE_ID_RE = ID_RE
export const SHARE_KEY_RE = /^[A-Za-z0-9_-]{43}$/
export const SHARE_MAX_BYTES = 6 * 1024 * 1024
const SHARE_MAX_PLAIN = 60 * 1024 * 1024

export const b64 = {
  enc(bytes: Uint8Array) {
    let s = ''
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  },
  dec(str: string) { return Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)) },
}

export async function deflate(bytes: Uint8Array) {
  return new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
}

// Décompression plafonnée (anti zip-bomb)
export async function inflate(bytes: Uint8Array, max = MAX_PAYLOAD) {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) { reader.cancel(); throw new Error('Charge utile trop volumineuse') }
    parts.push(value)
  }
  return new Blob(parts as BlobPart[]).text()
}

export interface ImageRef { src: string; id: string; name: string }

// Format v1 : `1|<idProduit>:<i,j,k>|<idProduit2>:<i>…` ; préfixe `z` (deflate) ou `r` (brut)
export async function encodeCollection(cat: Catalog, items: ImageRef[]) {
  const byProduct = new Map<string, number[]>()
  let images = 0
  for (const c of items) {
    const i = cat.byId.get(c.id)?.images.indexOf(c.src) ?? -1
    if (i < 0) continue
    byProduct.set(c.id, [...(byProduct.get(c.id) ?? []), i])
    images++
  }
  const raw = new TextEncoder().encode('1|' + [...byProduct].map(([id, idx]) => `${id}:${idx.join(',')}`).join('|'))
  let payload = 'r' + b64.enc(raw)
  if (typeof CompressionStream !== 'undefined') { try { payload = 'z' + b64.enc(await deflate(raw)) } catch { /* brut */ } }
  return { payload, products: byProduct.size, images }
}

// La charge utile vient de l'extérieur : tout est validé
export async function decodeCollection(cat: Catalog, payload: string) {
  if (!/^[zr][A-Za-z0-9_-]+$/.test(payload) || payload.length > MAX_PAYLOAD) throw new Error('Lien invalide')
  const bytes = b64.dec(payload.slice(1))
  let text: string
  if (payload[0] === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error('Navigateur non compatible')
    text = await inflate(bytes)
  } else text = new TextDecoder().decode(bytes)
  const [version, ...parts] = text.split('|')
  if (version !== '1') throw new Error('Version de partage non supportée')
  const items: ImageRef[] = [], seen = new Set<string>()
  let ignored = 0
  for (const part of parts.slice(0, 2000)) {
    const [id, list = ''] = part.split(':')
    const idx = list.split(',').filter(Boolean).slice(0, 500)
    const p = ID_RE.test(id) ? cat.byId.get(id) : null
    if (!p) { ignored += idx.length || 1; continue }
    for (const s of idx) {
      const i = Number(s)
      if (!Number.isInteger(i) || i < 0 || i >= p.images.length) { ignored++; continue }
      const src = p.images[i]
      if (seen.has(src)) continue
      seen.add(src)
      items.push({ src, id: p.id, name: p.name })
    }
  }
  return { items, ignored }
}

// Conteneur binaire v2 : [2][1 = JSON compressé | 0 = brut][u32 longueur du JSON][JSON][photos concaténées]
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']

export async function packShare(backup: { items: { type: string; photo?: Blob | string }[] } & Record<string, unknown>) {
  const blobs: Blob[] = []
  const items = backup.items.map((it) => {
    if (it.type !== 'custom') return it
    const { photo, ...rest } = it
    const b = photo as Blob
    blobs.push(b)
    return { ...rest, photoType: PHOTO_TYPES.includes(b.type) ? b.type : 'image/jpeg', photoLen: b.size }
  })
  const json = new TextEncoder().encode(JSON.stringify({ ...backup, items }))
  let body = json, comp = 0
  if (typeof CompressionStream !== 'undefined') { try { body = await deflate(json); comp = 1 } catch { /* brut */ } }
  const head = new Uint8Array(6)
  head[0] = 2; head[1] = comp
  new DataView(head.buffer).setUint32(2, body.length)
  return new Uint8Array(await new Blob([head, body, ...blobs] as BlobPart[]).arrayBuffer())
}

export async function unpackShare(plain: Uint8Array) {
  const bad = () => new Error('Partage non reconnu')
  if (plain.length < 6) throw bad()
  const comp = plain[1], n = new DataView(plain.buffer, plain.byteOffset + 2, 4).getUint32(0)
  if (n > plain.length - 6) throw bad()
  const body = plain.subarray(6, 6 + n)
  let text: string
  if (comp === 1) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Navigateur non compatible avec ce partage.')
    text = await inflate(body, SHARE_MAX_PLAIN)
  } else if (comp === 0) text = new TextDecoder().decode(body)
  else throw bad()
  let data: { items?: { type?: string; photoLen?: number; photoType?: string; photo?: string }[] }
  try { data = JSON.parse(text) } catch { throw bad() }
  if (!Array.isArray(data?.items)) throw bad()
  let pos = 6 + n
  for (const it of data.items) {
    if (it?.type !== 'custom') continue
    const { photoLen: len, photoType: type } = it
    if (!Number.isInteger(len) || len! < 0 || pos + len! > plain.length || !PHOTO_TYPES.includes(type!)) throw bad()
    it.photo = await fileToDataUrl(new Blob([plain.subarray(pos, pos + len!) as BlobPart], { type }))
    pos += len!
    delete it.photoLen; delete it.photoType
  }
  if (pos !== plain.length) throw bad()
  return JSON.stringify(data) // même texte qu'une sauvegarde : parseBackupText valide tout
}

export async function encryptShare(plain: Uint8Array) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain as BufferSource))
  const out = new Uint8Array(12 + ct.length)
  out.set(iv); out.set(ct, 12)
  if (out.length > SHARE_MAX_BYTES) throw Object.assign(new Error(`Collection trop volumineuse pour un partage en ligne (${(out.length / 1048576).toFixed(1)} Mo, maximum ${SHARE_MAX_BYTES / 1048576} Mo)`), { tooBig: true })
  return { data: b64.enc(out), key: b64.enc(new Uint8Array(await crypto.subtle.exportKey('raw', key))), bytes: out.length }
}

export async function decryptShare(data: string, keyB64: string) {
  if (typeof data !== 'string' || !/^[A-Za-z0-9_-]+$/.test(data) || data.length > 8500000 || !SHARE_KEY_RE.test(keyB64)) throw new Error('Lien invalide')
  const bytes = b64.dec(data)
  if (bytes.length < 29) throw new Error('Lien invalide')
  let plain: Uint8Array
  try {
    const key = await crypto.subtle.importKey('raw', b64.dec(keyB64) as BufferSource, { name: 'AES-GCM' }, false, ['decrypt'])
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12)))
  } catch { throw new Error('Lien invalide ou altéré : impossible de déchiffrer ce partage.') }
  if (plain[0] === 1) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Navigateur non compatible avec ce partage.')
    return inflate(plain.subarray(1), SHARE_MAX_PLAIN)
  }
  if (plain[0] === 2) return unpackShare(plain)
  if (plain[0] === 0) return new TextDecoder().decode(plain.subarray(1))
  throw new Error('Partage non reconnu')
}

// Niveaux de compression des photos du partage (du plus fin au plus léger)
export const SHARE_TIERS = [
  { side: 640, q: 0.7, type: 'image/webp' },
  { side: 520, q: 0.62, type: 'image/webp' },
  { side: 420, q: 0.55, type: 'image/webp' },
  { side: 340, q: 0.5, type: 'image/webp' },
  { side: 260, q: 0.45, type: 'image/webp' },
]
export const tierCost = (t: { side: number; q: number }) => t.side * t.side * t.q
