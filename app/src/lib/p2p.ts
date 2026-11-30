import { buildBackup } from './backup'
import type { Catalog } from './catalog'
import * as Exchange from './exchange'
import { b64, packShare, unpackShare } from './share'

// Transfert direct entre deux appareils (WebRTC). Mise en relation : canal Supabase Realtime `popmart-p2p-<room>` ; tous les messages
// (offre, réponse, candidats ICE) sont chiffrés AES-GCM avec une clé présente seulement dans le fragment du lien `#p=<room>.<clé>`.
// Données : RTCDataChannel (DTLS), jamais stockées. Contenu : conteneur de packShare (v2), photos en pleine qualité.
export const P2P_RE = /#p=([0-9a-f]{32})\.([A-Za-z0-9_-]{43})/
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }]
const CHUNK = 16 * 1024 // taille sûre entre navigateurs
const BUFFER = 4 * 1024 * 1024 // contre-pression
const MAX_BYTES = 300 * 1024 * 1024
const WAIT_PEER = 5 * 60 * 1000, WAIT_LINK = 30 * 1000, WAIT_ACK = 60 * 1000
export const P2P_CANCELLED = Symbol('p2p-cancelled')

export const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('')
export const newKey = () => b64.enc(crypto.getRandomValues(new Uint8Array(32)))
const importKey = (keyB64: string) => crypto.subtle.importKey('raw', b64.dec(keyB64) as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])

async function seal(key: CryptoKey, obj: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj))))
  const out = new Uint8Array(12 + ct.length)
  out.set(iv); out.set(ct, 12)
  return b64.enc(out)
}

type Msg = { t: string; sdp?: RTCSessionDescriptionInit; c?: RTCIceCandidateInit }
async function open(key: CryptoKey, str: unknown): Promise<Msg | null> { // null si ce n'est pas un message authentique
  try {
    if (typeof str !== 'string' || str.length > 60000 || !/^[A-Za-z0-9_-]+$/.test(str)) return null
    const bytes = b64.dec(str)
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12))))
  } catch { return null }
}

export const directUnavailable = () => !Exchange.configured ? "Le service de mise en relation (Supabase) n'est pas configuré."
  : !window.RTCPeerConnection || !crypto.subtle ? 'Ce navigateur ne permet pas la connexion directe entre appareils.'
  : !navigator.onLine ? "Hors ligne : le transfert direct a besoin d'internet pour mettre les deux appareils en relation." : ''

const closedErr = () => new Error("L'autre appareil s'est déconnecté avant la fin du transfert.")
export const pct = (n: number, total: number) => `${Math.floor((n * 100) / total)} %`

/** role 'send' : attend le « hello » puis envoie l'offre ; 'recv' : dit « hello » puis répond. Résout quand le canal de données est ouvert. */
export async function connect(role: 'send' | 'recv', room: string, keyB64: string, { signal, onState = () => {} }: { signal: AbortSignal; onState?: (s: string) => void }) {
  const key = await importKey(keyB64)
  return new Promise<{ dc: RTCDataChannel; close: () => void }>((resolve, reject) => {
    let pc: RTCPeerConnection | null = null
    let helloTimer = 0, timer = 0
    let settled = false, started = false, haveRemote = false
    const queue: RTCIceCandidateInit[] = []
    const chan = Exchange.openChannel('popmart-p2p-' + room, (p) => { onSig(p).catch(fail) })
    const stopSignal = () => { clearInterval(helloTimer); clearTimeout(timer); chan.close() }
    const fail = (e: unknown) => { if (settled) return; settled = true; stopSignal(); signal.removeEventListener('abort', onAbort); try { pc?.close() } catch { /* fermé */ } reject(e) }
    const onAbort = () => fail(P2P_CANCELLED)
    const arm = (ms: number, msg: string) => { clearTimeout(timer); timer = window.setTimeout(() => fail(new Error(msg)), ms) }
    const done = (dc: RTCDataChannel) => {
      if (settled) return
      settled = true; stopSignal(); signal.removeEventListener('abort', onAbort)
      resolve({ dc, close: () => { try { pc?.close() } catch { /* fermé */ } } })
    }
    const send = (m: unknown) => seal(key, m).then((d) => chan.send({ d })).catch(() => {})
    const hook = (dc: RTCDataChannel) => { dc.binaryType = 'arraybuffer'; if (dc.readyState === 'open') done(dc); else dc.onopen = () => done(dc) }
    const addIce = async (c: RTCIceCandidateInit) => { try { await pc!.addIceCandidate(c) } catch { /* candidat périmé */ } }
    const flushIce = async () => { haveRemote = true; for (const c of queue.splice(0)) await addIce(c) }
    const makePc = () => {
      pc = new RTCPeerConnection({ iceServers: ICE })
      pc.onicecandidate = (e) => { if (e.candidate) send({ t: 'ice', c: e.candidate.toJSON() }) }
      pc.onconnectionstatechange = () => { if (pc?.connectionState === 'failed') fail(new Error('Connexion directe impossible : appareils sur des réseaux différents ou réseau filtré ? Essayez sur le même Wi-Fi, ou utilisez le partage par lien.')) }
      pc.ondatachannel = (e) => hook(e.channel)
      return pc
    }
    async function onSig(payload: { d?: unknown }) {
      const m = await open(key, payload?.d)
      if (!m || settled) return
      if (role === 'send' && m.t === 'hello' && !started) {
        started = true
        onState('Appareil détecté, connexion…')
        arm(WAIT_LINK, 'La connexion directe a échoué (délai dépassé).')
        const p = makePc()
        hook(p.createDataChannel('popmart', { ordered: true }))
        await p.setLocalDescription(await p.createOffer())
        send({ t: 'offer', sdp: p.localDescription!.toJSON() })
      } else if (role === 'recv' && m.t === 'offer' && !started) {
        started = true
        clearInterval(helloTimer)
        onState('Connexion…')
        arm(WAIT_LINK, 'La connexion directe a échoué (délai dépassé).')
        const p = makePc()
        await p.setRemoteDescription(m.sdp!)
        await flushIce()
        await p.setLocalDescription(await p.createAnswer())
        send({ t: 'answer', sdp: p.localDescription!.toJSON() })
      } else if (role === 'send' && m.t === 'answer' && started && !haveRemote) {
        await pc!.setRemoteDescription(m.sdp!)
        await flushIce()
      } else if (m.t === 'ice' && m.c) {
        if (pc && haveRemote) await addIce(m.c); else queue.push(m.c)
      }
    }
    if (signal.aborted) { chan.close(); return reject(P2P_CANCELLED) }
    signal.addEventListener('abort', onAbort, { once: true })
    chan.ready.then(() => {
      if (role === 'recv') {
        onState("Recherche de l'autre appareil…")
        arm(WAIT_LINK, "L'autre appareil ne répond pas. Vérifiez qu'il affiche toujours le QR code.")
        send({ t: 'hello' })
        helloTimer = window.setInterval(() => send({ t: 'hello' }), 2500) // le « hello » n'est pas mis en file : on le répète
      } else {
        onState("En attente de l'autre appareil…")
        arm(WAIT_PEER, "Aucun appareil ne s'est connecté (5 minutes écoulées).")
      }
    }).catch(fail)
  })
}

/** Envoi : conteneur de packShare en blocs de 16 Ko avec contre-pression, puis attente de l'accusé de réception. */
export async function sendAll(cat: Catalog, dc: RTCDataChannel, { signal, onPrepare, onProgress }: {
  signal: AbortSignal; onPrepare: (i: number, n: number) => void; onProgress: (n: number, total: number) => void
}) {
  const alive = () => { if (signal.aborted) throw P2P_CANCELLED; if (dc.readyState !== 'open') throw closedErr() }
  const { backup } = await buildBackup(cat, { raw: true, onProgress: (i, n) => { alive(); onPrepare(i, n) } })
  const plain = await packShare(backup)
  if (plain.length > MAX_BYTES) throw new Error(`Collection trop volumineuse pour le transfert direct (${Math.round(plain.length / 1048576)} Mo, maximum ${MAX_BYTES / 1048576} Mo).`)
  alive()
  const ack = new Promise<boolean>((resolve, reject) => {
    dc.onmessage = (e) => { try { const m = typeof e.data === 'string' && JSON.parse(e.data); if (m?.t === 'ack') resolve(m.ok !== false) } catch { /* ignoré */ } }
    dc.onclose = () => reject(closedErr())
  })
  ack.catch(() => {})
  dc.bufferedAmountLowThreshold = BUFFER / 4
  dc.send(JSON.stringify({ t: 'start', size: plain.length }))
  let last = -1
  for (let off = 0; off < plain.length; off += CHUNK) {
    while (dc.bufferedAmount > BUFFER) {
      alive()
      await new Promise<void>((r) => { const t = setTimeout(r, 500); dc.addEventListener('bufferedamountlow', () => { clearTimeout(t); r() }, { once: true }) })
    }
    alive()
    dc.send(plain.subarray(off, off + CHUNK) as Uint8Array<ArrayBuffer>)
    const p = Math.floor(((off + CHUNK) * 100) / plain.length)
    if (p !== last) { last = p; onProgress(Math.min(off + CHUNK, plain.length), plain.length) }
  }
  dc.send(JSON.stringify({ t: 'end' }))
  const ok = await Promise.race([ack, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("Pas d'accusé de réception de l'autre appareil : vérifiez qu'il a bien reçu la collection.")), WAIT_ACK))])
  if (!ok) throw new Error("L'autre appareil n'a pas pu lire les données reçues.")
  return plain.length
}

/** Réception : assemble les blocs (taille annoncée vérifiée, jamais dépassée) puis unpackShare ; parseBackupText valide ensuite tout. */
export function receiveAll(dc: RTCDataChannel, { signal, onProgress }: { signal: AbortSignal; onProgress: (n: number, total: number) => void }) {
  return new Promise<{ text: string; ack: (ok: boolean) => void }>((resolve, reject) => {
    const chunks: ArrayBuffer[] = []
    let size = -1, got = 0, finished = false, last = -1
    const fail = (e: unknown) => { if (!finished) { finished = true; reject(e) } }
    signal.addEventListener('abort', () => fail(P2P_CANCELLED), { once: true })
    dc.onclose = () => fail(closedErr())
    dc.onmessage = async (e) => {
      if (finished) return
      if (typeof e.data === 'string') {
        let m: { t?: string; size?: number }
        try { m = JSON.parse(e.data) } catch { return fail(new Error('Transfert invalide.')) }
        if (m?.t === 'start') {
          if (size >= 0 || !Number.isInteger(m.size) || m.size! < 7 || m.size! > MAX_BYTES) return fail(new Error('Transfert invalide ou trop volumineux.'))
          size = m.size!
        } else if (m?.t === 'end') {
          if (size < 0 || got !== size) return fail(new Error('Transfert incomplet.'))
          finished = true
          const ack = (ok: boolean) => { try { dc.send(JSON.stringify({ t: 'ack', ok })) } catch { /* fermé */ } }
          try {
            const plain = new Uint8Array(await new Blob(chunks).arrayBuffer())
            if (plain[0] !== 2) throw new Error('Transfert invalide.')
            resolve({ text: await unpackShare(plain), ack })
          } catch (err) { ack(false); reject(err) }
        }
      } else {
        if (size < 0) return fail(new Error('Transfert invalide.'))
        got += (e.data as ArrayBuffer).byteLength
        if (got > size) return fail(new Error('Transfert invalide.'))
        chunks.push(e.data as ArrayBuffer)
        const p = Math.floor((got * 100) / size)
        if (p !== last) { last = p; onProgress(got, size) }
      }
    }
  })
}
