import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Couche données Supabase (échanges, intérêts, notifications, partages chiffrés, canal temps réel). Aucune UI ici.
// SUPABASE_URL et la clé « publishable » sont publiques par conception (sécurité = RLS, voir supabase/schema.sql).
// Ne JAMAIS mettre la clé service_role ici.
const SUPABASE_URL = 'https://dqchixckhidrgjsyotjn.supabase.co'
const SUPABASE_ANON_KEY = 'sb_publishable_WLinF80d979FNq-NxCmmnA_7YhVttpU'

export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY)
export const PAGE = 60

export interface Me { id: string; pseudo: string | null; contact: string }
export interface Listing {
  id: string; owner_id: string; product_id: string; image_index: number; kind: 'exchange' | 'sale'
  price: number | null; qty: number; note: string | null; custom_name: string | null; thumb: string | null
  created_at: string; owner?: { pseudo: string } | null
}
export interface Notification {
  id: string; read: boolean; created_at: string; from_user_id: string
  listing: Pick<Listing, 'id' | 'product_id' | 'image_index' | 'kind' | 'custom_name' | 'thumb'> | null
  from: { pseudo: string } | null; contact: string
}

let client: SupabaseClient | null = null
const sb = () => (client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } }))

let me: Me | null = null
export const getMe = () => me

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const check = <T = any>({ data, error }: { data: T; error: { code?: string; message: string } | null }): T => {
  if (error) throw Object.assign(new Error(error.code === '23505' ? 'Ce pseudo est déjà pris.' : error.message), { code: error.code })
  return data
}

async function sessionUser() {
  const { data } = await sb().auth.getSession()
  return data.session?.user ?? null
}

// Le compte anonyme n'est créé qu'à la première écriture ; la lecture des annonces marche sans compte
async function ensureUser() {
  const u = await sessionUser()
  if (u) return u
  const { data, error } = await sb().auth.signInAnonymously()
  if (error || !data.user) throw new Error('Impossible de créer le compte anonyme (activé dans Supabase ?).')
  return data.user
}

export async function loadMe(): Promise<Me | null> {
  const u = await sessionUser()
  if (!u) return (me = null)
  const p = check(await sb().from('profiles').select('id,pseudo').eq('id', u.id).maybeSingle())
  if (!p) return (me = { id: u.id, pseudo: null, contact: '' })
  const c = check(await sb().from('contacts').select('value').eq('user_id', u.id).maybeSingle())
  return (me = { id: u.id, pseudo: p.pseudo, contact: c?.value ?? '' })
}

export async function saveProfile(pseudo: string, contact: string) {
  const u = await ensureUser()
  pseudo = String(pseudo).trim()
  contact = String(contact ?? '').trim()
  if (!/^[A-Za-z0-9_.-]{3,20}$/.test(pseudo)) throw new Error('Pseudo : 3 à 20 caractères (lettres, chiffres, _ . -).')
  if (contact.length > 120) throw new Error('Contact : 120 caractères maximum.')
  const existing = check(await sb().from('profiles').select('id').eq('id', u.id).maybeSingle())
  if (existing) check(await sb().from('profiles').update({ pseudo }).eq('id', u.id))
  else check(await sb().from('profiles').insert({ id: u.id, pseudo }))
  if (contact) {
    const has = check(await sb().from('contacts').select('user_id').eq('user_id', u.id).maybeSingle())
    if (has) check(await sb().from('contacts').update({ value: contact }).eq('user_id', u.id))
    else check(await sb().from('contacts').insert({ user_id: u.id, value: contact }))
  } else check(await sb().from('contacts').delete().eq('user_id', u.id))
  return loadMe()
}

const LISTING_COLS = 'id,owner_id,product_id,image_index,kind,price,qty,note,custom_name,thumb,created_at,owner:profiles!owner_id(pseudo)'

export async function myInterestIds(): Promise<Set<string>> {
  const u = await sessionUser()
  if (!u) return new Set()
  return new Set((check(await sb().from('interests').select('listing_id').eq('user_id', u.id)) as { listing_id: string }[]).map((r) => r.listing_id))
}

export async function listListings({ kind, scope = 'all', page = 0 }: { kind?: string; scope?: 'all' | 'mine' | 'interested'; page?: number } = {}) {
  let q = sb().from('listings').select(LISTING_COLS).order('created_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1)
  if (kind) q = q.eq('kind', kind)
  if (scope === 'mine') {
    const u = await sessionUser()
    if (!u) return { items: [] as Listing[], more: false }
    q = q.eq('owner_id', u.id)
  } else if (scope === 'interested') {
    const ids = [...(await myInterestIds())]
    if (!ids.length) return { items: [] as Listing[], more: false }
    q = q.in('id', ids)
  }
  const items = check(await q) as unknown as Listing[]
  return { items, more: items.length === PAGE }
}

export async function myListingsAll(): Promise<Listing[]> {
  if (!(await sessionUser())) return []
  const all: Listing[] = []
  for (let page = 0; page < 4; page++) {
    const { items, more } = await listListings({ scope: 'mine', page })
    all.push(...items)
    if (!more) break
  }
  return all
}

export interface ListingInput { product_id: string; image_index: number; kind: 'exchange' | 'sale'; price: number | null; qty: number; note?: string | null; custom_name?: string | null; thumb?: string }

export async function publish(l: ListingInput): Promise<Listing> {
  const u = await ensureUser()
  if (!me?.pseudo) await loadMe()
  if (!me?.pseudo) throw new Error("Choisissez d'abord un pseudo.")
  const fields: Record<string, unknown> = { kind: l.kind, price: l.kind === 'sale' ? l.price : null, qty: l.qty, note: l.note || null }
  if (l.thumb) fields.thumb = l.thumb
  const ex = check(await sb().from('listings').select('id').eq('owner_id', u.id).eq('product_id', l.product_id).eq('image_index', l.image_index).maybeSingle())
  const row = ex
    ? await sb().from('listings').update(fields).eq('id', ex.id).select(LISTING_COLS).single()
    : await sb().from('listings').insert({ owner_id: u.id, product_id: l.product_id, image_index: l.image_index, ...(l.custom_name ? { custom_name: l.custom_name } : {}), ...fields }).select(LISTING_COLS).single()
  return check(row) as unknown as Listing
}

export async function removeListing(id: string) { check(await sb().from('listings').delete().eq('id', id)) }

export async function setInterest(listingId: string, on: boolean) {
  const u = await ensureUser()
  if (!me?.pseudo) await loadMe()
  if (!me?.pseudo) throw new Error("Choisissez d'abord un pseudo.")
  if (on) check(await sb().from('interests').insert({ listing_id: listingId, user_id: u.id }))
  else check(await sb().from('interests').delete().eq('listing_id', listingId).eq('user_id', u.id))
}

// Contact de l'autre partie d'un intérêt (autorisé par la RLS seulement dans ce cas)
export async function contactsOf(userIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)]
  if (!ids.length) return new Map()
  return new Map((check(await sb().from('contacts').select('user_id,value').in('user_id', ids)) as { user_id: string; value: string }[]).map((r) => [r.user_id, r.value]))
}

export async function listNotifications(): Promise<Notification[]> {
  const u = await sessionUser()
  if (!u) return []
  const rows = check(await sb().from('notifications')
    .select('id,read,created_at,from_user_id,listing:listings(id,product_id,image_index,kind,custom_name,thumb),from:profiles!from_user_id(pseudo)')
    .eq('recipient_id', u.id).order('created_at', { ascending: false }).limit(100)) as unknown as Omit<Notification, 'contact'>[]
  const contacts = await contactsOf(rows.map((r) => r.from_user_id))
  return rows.map((r) => ({ ...r, contact: contacts.get(r.from_user_id) ?? '' }))
}

export async function unreadCount() {
  const u = await sessionUser()
  if (!u) return 0
  const { count, error } = await sb().from('notifications').select('id', { count: 'exact', head: true }).eq('recipient_id', u.id).eq('read', false)
  if (error) throw new Error(error.message)
  return count ?? 0
}

export async function markRead(ids?: string[]) {
  const q = sb().from('notifications').update({ read: true })
  check(await (ids ? q.in('id', ids) : q.eq('read', false)))
}

export async function removeNotifications(ids?: string[]) {
  const q = sb().from('notifications').delete()
  check(await (ids ? q.in('id', ids) : q.not('id', 'is', null)))
}

// Temps réel : onChange() à chaque changement de MES notifications ; retourne la fonction d'arrêt
export async function subscribe(onChange: () => void) {
  const u = await sessionUser()
  if (!u) return () => {}
  const ch = sb().channel('notifications-' + u.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${u.id}` }, () => onChange())
    .subscribe()
  return () => { sb().removeChannel(ch) }
}

// ---- Partage chiffré (voir supabase/shares.sql) : le serveur ne reçoit que du texte chiffré ----
export async function createShare(data: string, { signal }: { signal?: AbortSignal } = {}): Promise<string> {
  await ensureUser()
  let req = sb().rpc('create_share', { p_data: data })
  if (signal) req = req.abortSignal(signal)
  const { data: id, error } = await req
  if (error) throw new Error(error.message)
  return id as string
}

export async function getShare(id: string): Promise<string | null> {
  const { data, error } = await sb().rpc('get_share', { p_id: id })
  if (error) throw new Error(error.message)
  return data as string | null
}

export async function deleteShare(id: string) {
  const { error } = await sb().rpc('delete_share', { p_id: id })
  if (error) throw new Error(error.message)
}

// ---- Migration du profil : la session est transmise (chiffrée par l'appelant) ----
const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const REFRESH_RE = /^[A-Za-z0-9_-]{6,300}$/

// Jetons frais (refreshSession) : le délai avant la prochaine rotation automatique est maximal
export async function exportSession() {
  if (!(await sessionUser())) throw new Error('Aucun profil à transférer sur cet appareil.')
  const { data, error } = await sb().auth.refreshSession()
  const s = data?.session
  if (error || !s) throw new Error('Session expirée : impossible de transférer ce profil.')
  return { access_token: s.access_token, refresh_token: s.refresh_token }
}

// Le jeton de rafraîchissement ne sert qu'une fois : l'ancien appareil perd sa session
export async function importSession(t: { access_token?: string; refresh_token?: string }) {
  if (!JWT_RE.test(t?.access_token ?? '') || !REFRESH_RE.test(t?.refresh_token ?? '')) throw new Error('Transfert invalide.')
  const { error } = await sb().auth.setSession({ access_token: t.access_token!, refresh_token: t.refresh_token! })
  if (error) throw new Error("Ce transfert n'est plus valable (profil déjà récupéré ou session révoquée).")
  return loadMe()
}

// Canal de signalisation éphémère (Realtime « broadcast », aucune table) pour le transfert direct ; messages chiffrés par l'appelant
export function openChannel(name: string, onMessage: (payload: { d?: unknown }) => void) {
  const ch = sb().channel(name, { config: { broadcast: { self: false } } })
  ch.on('broadcast', { event: 'sig' }, ({ payload }) => onMessage(payload))
  const ready = new Promise<void>((resolve, reject) => {
    ch.subscribe((status, err) => {
      if (status === 'SUBSCRIBED') resolve()
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error(err?.message || 'Service de mise en relation indisponible (Realtime désactivé ?).'))
    })
  })
  return {
    ready,
    send: (payload: unknown) => ch.send({ type: 'broadcast', event: 'sig', payload }),
    close: () => { try { sb().removeChannel(ch) } catch { /* déjà fermé */ } },
  }
}

export const onAuthChange = (cb: () => void) => sb().auth.onAuthStateChange(() => cb())
