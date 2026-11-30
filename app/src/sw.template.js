// Service worker de l'appli (PWA), généré au build par le plugin `pwa` de vite.config.ts : __PRECACHE__ et __VERSION__ sont remplacés.
// Stratégie : même origine = réseau d'abord (toujours la dernière version en ligne), copie en cache hors-ligne ou si le réseau dépasse 4 s.
// Jamais interceptés : requêtes non GET, API Supabase (jetons, partages chiffrés), images du catalogue (sans CORS), autres origines.
const VERSION = '__VERSION__'
const STATIC = `popmart-static-${VERSION}`
const NET_TIMEOUT = 4000
const PRECACHE = __PRECACHE__

const ROOT = new URL('./', self.location).href
const keyFor = (req) => (req.mode === 'navigate' ? ROOT : req)
const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC)
    // un fichier manquant ne doit pas empêcher l'installation
    await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('popmart-') && k !== STATIC) await caches.delete(k)
    await self.clients.claim()
  })())
})

async function networkFirst(req) {
  const cache = await caches.open(STATIC)
  const net = fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' }).then((res) => {
    if (res.ok && res.type === 'basic') cache.put(keyFor(req), res.clone())
    return res
  })
  net.catch(() => {})
  try {
    return await Promise.race([net, timeout(NET_TIMEOUT)])
  } catch {
    const hit = (await cache.match(keyFor(req))) ?? (req.mode === 'navigate' ? await cache.match('index.html') : undefined)
    if (hit) return hit
    try { return await net } catch { return Response.error() }
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  if (new URL(req.url).origin === self.location.origin) event.respondWith(networkFirst(req))
})
