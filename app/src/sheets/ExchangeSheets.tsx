import { useCallback, useEffect, useRef, useState, type ComponentType, type Ref } from 'react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { ProductImage } from '@/components/ProductImage'
import type { Catalog } from '@/lib/catalog'
import * as Exchange from '@/lib/exchange'
import { listingKey, listingProduct, refreshBadge, setMyListing, useEx, initExchange } from '@/lib/exstore'
import { makeThumb, photoStore } from '@/lib/photos'
import { buildTiered, parseBackupText, type ParsedBackup } from '@/lib/backup'
import { BASE_URL, SHARE_ID_RE, SHARE_KEY_RE, SHARE_TIERS, decryptShare, encryptShare, packShare } from '@/lib/share'
import type { ColItem } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { LinkButtons, Qr } from './ShareSheets'

const input = 'h-12 w-full rounded-[14px] border-[1.5px] bg-card px-4 text-base outline-none focus:ring-2 focus:ring-ring'
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <label className="grid gap-1 text-sm font-medium">{label}{children}</label>

interface IconHandle { startAnimation: () => void; stopAnimation: () => void }
type PillIcon = ComponentType<{ size?: number; ref?: Ref<IconHandle> }>

function Pills<T extends string>({ value, options, onChange }: { value: T; options: [T, string, PillIcon?][]; onChange: (v: T) => void }) {
  const handles = useRef<Record<string, IconHandle | null>>({})
  const stacked = options.some((o) => o[2]) // avec icônes : icône au-dessus du libellé, pour que « Mes annonces » tienne sur une ligne à 360 px
  return (
    <div className="flex flex-wrap gap-2" role="group">
      {options.map(([k, l, Icon]) => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => { onChange(k); handles.current[k]?.startAnimation() }}
          className={`flex flex-1 items-center justify-center rounded-[22px] border-[1.5px] ${stacked ? 'h-14 flex-col gap-0.5 px-1 text-[.8rem] leading-tight' : 'h-11 gap-1.5 px-3 text-sm'} ${value === k ? 'border-primary bg-primary font-bold text-primary-foreground' : 'bg-card'}`}>
          {Icon && <Icon size={18} ref={(h) => { handles.current[k] = h }} />}
          <span>{l}</span>
        </button>
      ))}
    </div>
  )
}
export { Pills }

// Profil (pseudo + contact), requis à la première écriture. Le pseudo est public ; le contact n'est montré qu'aux personnes liées par un intérêt.
export function ProfileSheet({ cat, done }: { cat: Catalog; done?: (ok: boolean) => void }) {
  const me = useEx((s) => s.me)
  const [pseudo, setPseudo] = useState(me?.pseudo ?? '')
  const [contact, setContact] = useState(me?.contact ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const finished = useRef(false)
  const ui = useUi.getState()
  const finish = useCallback((ok: boolean) => { if (!finished.current) { finished.current = true; done?.(ok) } }, [done])
  useEffect(() => { Exchange.loadMe().then((m) => { if (m) { useEx.setState({ me: m }); setPseudo((p) => p || m.pseudo || ''); setContact((c) => c || m.contact) } }).catch(() => {}) }, [])
  useEffect(() => () => finish(false), [finish])

  const save = async () => {
    setBusy(true); setErr('')
    try { await Exchange.saveProfile(pseudo, contact); finish(true); ui.show(null); initExchange(cat) }
    catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  return (
    <BottomSheet open onClose={() => { finish(false); ui.show(null) }} title="Mon profil">
      <P>Le pseudo est visible des autres utilisateurs. Le contact n'est montré qu'aux personnes liées à vos annonces par un intérêt.</P>
      <Field label="Pseudo (3 à 20 caractères)"><input className={input} maxLength={20} autoComplete="nickname" placeholder="Ex. FigurineFan" value={pseudo} onChange={(e) => setPseudo(e.target.value)} /></Field>
      <Field label="Contact"><input className={input} maxLength={120} placeholder="Discord, email… (optionnel)" value={contact} onChange={(e) => setContact(e.target.value)} /></Field>
      <P>Votre identité est liée à ce navigateur : vider ses données la fait perdre. Pour changer de téléphone, transférez le profil tant que l'ancien appareil fonctionne.</P>
      {err && <P warn>{err}</P>}
      <Btns><Btn primary disabled={busy} onClick={save}>Enregistrer</Btn><Btn onClick={() => { finish(false); ui.show(null) }}>Annuler</Btn></Btns>
      <Btns>
        {me?.pseudo && <Btn onClick={() => { finish(false); ui.show({ kind: 'profileTransfer' }) }}>Transférer vers un autre appareil</Btn>}
        <Btn onClick={() => { finish(false); ui.show({ kind: 'scanner' }) }}>Récupérer un profil</Btn>
      </Btns>
    </BottomSheet>
  )
}

// Proposer une figurine à l'échange ou en vente. Règle : qty proposée <= qty possédée.
export function ListingSheet({ cat, c, existing: ex }: { cat: Catalog; c: ColItem; existing?: Exchange.Listing }) {
  const ui = useUi.getState()
  const key = listingKey(c)
  const existing = ex ?? (key ? useEx.getState().listings[key] : undefined)
  const [kind, setKind] = useState<'exchange' | 'sale'>(existing?.kind ?? 'exchange')
  const [qty, setQty] = useState(Math.min(existing?.qty ?? 1, c.qty))
  const [price, setPrice] = useState(existing?.price != null ? String(existing.price) : '')
  const [note, setNote] = useState(existing?.note ?? '')
  const [consent, setConsent] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const index = c.custom ? 0 : (cat.byId.get(c.id)?.images.indexOf(c.src) ?? -1)
  const needConsent = !!c.custom && !existing

  if (index < 0) return <BottomSheet open onClose={() => ui.show(null)} title="Annonce impossible"><P>Cette image ne fait plus partie du catalogue.</P><Btns><Btn primary onClick={() => ui.show(null)}>Fermer</Btn></Btns></BottomSheet>

  const publish = async () => {
    const n = price.trim() === '' ? null : Number(price)
    if (kind === 'sale' && n !== null && !(n >= 0 && n <= 99999)) return setErr('Prix invalide.')
    if (needConsent && !consent) return setErr('Cochez la case pour publier la photo.')
    setBusy(true); setErr('')
    try {
      const extra: { thumb?: string; custom_name?: string } = {}
      if (c.custom) {
        // miniature : seule la photo réduite quitte l'appareil. Régénérée à chaque mise à jour (les anciennes annonces gagnent en netteté) ;
        // si la photo locale a disparu, une annonce existante garde sa miniature.
        const blob = await photoStore.get(c.src)
        if (blob) extra.thumb = await makeThumb(blob)
        else if (!existing) throw new Error('Photo introuvable sur cet appareil.')
        extra.custom_name = c.name
      }
      const l = await Exchange.publish({ product_id: c.id, image_index: index, kind, price: n, qty, note: note.trim(), ...extra })
      setMyListing(l, `${c.id}:${index}`)
      ui.show(null)
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  const remove = async () => {
    try { await Exchange.removeListing(existing!.id); setMyListing(null, `${c.id}:${index}`); ui.show(null) }
    catch (e) { setErr((e as Error).message) }
  }
  return (
    <BottomSheet open onClose={() => ui.show(null)} title="Proposer à l'échange ou en vente">
      <P>{c.name} · vous en avez {c.qty} dans votre collection, vous pouvez en proposer jusqu'à {c.qty}.</P>
      <Pills value={kind} options={[['exchange', 'Échange'], ['sale', 'Vente']]} onChange={setKind} />
      {kind === 'sale' && <Field label="Prix"><input className={input} type="number" min={0} max={99999} step={0.01} inputMode="decimal" placeholder="Prix en € (optionnel)" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>}
      <Field label="Nombre d'exemplaires proposés">
        <select className={input} value={qty} onChange={(e) => setQty(Number(e.target.value))}>
          {Array.from({ length: c.qty }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </Field>
      <Field label="Message (optionnel)"><input className={input} maxLength={140} placeholder="Ex. contre Molly, état neuf…" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {needConsent && (
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />Ma photo (en miniature) sera visible par les autres utilisateurs.</label>
      )}
      {err && <P warn>{err}</P>}
      <Btns>
        <Btn primary disabled={busy} onClick={publish}>{existing ? 'Mettre à jour' : 'Publier'}</Btn>
        {existing && <Btn onClick={remove}>Retirer l'annonce</Btn>}
        <Btn onClick={() => ui.show(null)}>Annuler</Btn>
      </Btns>
    </BottomSheet>
  )
}

// Notifications : créées uniquement par le trigger serveur ; temps réel via la cloche
export function NotificationsSheet({ cat }: { cat: Catalog }) {
  const ui = useUi.getState()
  const [rows, setRows] = useState<Exchange.Notification[] | null>(null)
  const [err, setErr] = useState('')
  const [confirmAll, setConfirmAll] = useState(false)
  const load = useCallback(async () => {
    try { setRows(await Exchange.listNotifications()); setErr('') } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { load(); window.addEventListener('popmart-notifs', load); return () => window.removeEventListener('popmart-notifs', load) }, [load])
  const run = async (fn: () => Promise<void>) => {
    try { await fn() } catch (e) { return ui.notice('Action impossible', (e as Error).message) }
    await load(); refreshBadge()
  }
  return (
    <BottomSheet open onClose={() => ui.show(null)} title="Notifications">
      {err ? <P warn>{err}</P> : rows === null ? <P>Chargement…</P> : rows.length === 0 ? <P>Aucune notification.</P> : (
        <div className="grid gap-2">
          {rows.map((n) => {
            const p = n.listing ? listingProduct(cat, n.listing) : undefined
            const src = p?.images[n.listing?.image_index ?? 0]
            return (
              <div key={n.id} className={`flex gap-3 rounded-2xl border-[1.5px] p-3 ${n.read ? '' : 'border-primary bg-secondary'}`}>
                {src ? <ProductImage src={src} alt="" className="size-16 shrink-0 rounded-xl" /> : <span className="size-16 shrink-0" />}
                <div className="grid min-w-0 flex-1 gap-1 text-sm">
                  <div>{n.from?.pseudo ?? "Quelqu'un"} est intéressé·e par « {p?.name ?? 'une annonce'} » ({n.listing?.kind === 'sale' ? 'en vente' : "à l'échange"})</div>
                  <div className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</div>
                  <div className="font-medium">{n.contact ? `Contact : ${n.contact}` : "Pas de contact renseigné : répondez via l'annonce."}</div>
                  <div className="flex flex-wrap gap-2">
                    {!n.read && <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-3 text-xs" onClick={() => run(() => Exchange.markRead([n.id]))}>Marquer lu</button>}
                    <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-3 text-xs" onClick={() => { ui.setExScope('mine'); ui.setView('ex'); ui.show(null) }}>Voir mes annonces</button>
                    <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-3 text-xs" onClick={() => run(() => Exchange.removeNotifications([n.id]))}>Supprimer</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {confirmAll && <P warn>Supprimer toutes les notifications ?</P>}
      <Btns>
        <Btn onClick={() => run(() => Exchange.markRead())}>Tout marquer lu</Btn>
        <Btn onClick={() => { if (confirmAll) { setConfirmAll(false); run(() => Exchange.removeNotifications()) } else setConfirmAll(true) }}>{confirmAll ? 'Oui, tout supprimer' : 'Tout supprimer'}</Btn>
        <Btn onClick={() => ui.show(null)}>Fermer</Btn>
      </Btns>
    </BottomSheet>
  )
}

const PROFILE_TTL = 5 * 60 * 1000
const STOP = Symbol('stop')

// Transfert complet du profil : session Supabase (donc pseudo, contact, annonces et intérêts, qui sont rattachés au compte) + collection,
// dossiers, wishlist et figurines perso avec leurs photos. Chiffré (clé dans le fragment), valable 5 min.
// Transfert, pas copie : l'ancien appareil perd sa session (sa collection locale reste en place).
export function ProfileTransferSheet({ cat }: { cat: Catalog }) {
  const ui = useUi.getState()
  type Done = { link: string; count: number; wish: number; folders: number; custom: number; skipped: number; tier: number; mb: string }
  const [stage, setStage] = useState<{ t: 'work'; text: string } | { t: 'done' } & Done | { t: 'err'; msg: string } | { t: 'expired' }>({ t: 'work', text: 'Préparation du transfert…' })
  useEffect(() => {
    let id: string | null = null, timer = 0, dead = false
    const drop = () => { clearTimeout(timer); if (id) { const i = id; id = null; Exchange.deleteShare(i).catch(() => {}) } }
    const alive = () => { if (dead) throw STOP }
    const onStatus = (text: string) => setStage({ t: 'work', text })
    ;(async () => {
      try {
        // 1) contenu (compression des photos au niveau qui tient) ; on garde de la place pour les jetons ajoutés ensuite
        let r = await buildTiered(cat, { withWishlist: true, reserve: 4096, onStatus, alive })
        let skipped = 0
        if (r.tooBig) { // trop de photos : on transfère le profil et le reste, sans les figurines perso (le transfert direct les emporte en pleine qualité)
          r = await buildTiered(cat, { withWishlist: true, skipCustom: true, reserve: 4096, onStatus, alive })
          skipped = r.built.skipped
        }
        // 2) jetons frais au dernier moment (l'échéance de 5 min part d'ici)
        onStatus('Chiffrement…')
        const tokens = await Exchange.exportSession()
        alive()
        const packed = await packShare({ ...r.built.backup, profile: { t: 'profile', exp: Date.now() + PROFILE_TTL, ...tokens } })
        const { data, key, bytes } = await encryptShare(packed)
        alive(); onStatus(`Envoi (${(bytes / 1048576).toFixed(1)} Mo)…`)
        id = await Exchange.createShare(data)
        if (dead) return drop()
        timer = window.setTimeout(() => { drop(); setStage({ t: 'expired' }) }, PROFILE_TTL)
        const b = r.built.backup as unknown as { wishlist?: unknown[]; folders?: unknown[] }
        setStage({ t: 'done', link: `${BASE_URL}#t=${id}.${key}`, count: r.built.backup.count, wish: b.wishlist?.length ?? 0, folders: b.folders?.length ?? 0,
          custom: r.built.backup.items.filter((i) => i.type === 'custom').length, skipped, tier: r.tier, mb: (bytes / 1048576).toFixed(1) })
      } catch (e) { drop(); if (e !== STOP && !dead) setStage({ t: 'err', msg: (e as Error).message || 'Erreur' }) }
    })()
    return () => { dead = true; drop() } // fermer la fenêtre supprime le partage
  }, [cat])
  const close = () => ui.show(null)
  return (
    <BottomSheet open onClose={close} title={stage.t === 'err' ? 'Transfert impossible' : stage.t === 'expired' ? 'Transfert expiré' : 'Transférer mon profil'}>
      {stage.t === 'work' && <P>{stage.text}</P>}
      {stage.t === 'err' && <P warn>{stage.msg}</P>}
      {stage.t === 'expired' && <P>Le délai de 5 minutes est dépassé. Recommencez si besoin.</P>}
      {stage.t === 'done' && (
        <>
          <P>Sur le nouvel appareil, ouvrez ce QR code avec l'appareil photo ou avec le scanner de l'appli. Valable 5 minutes.</P>
          <Qr link={stage.link} />
          <P>Transférés avec le profil : {stage.count} élément(s) de collection{stage.custom ? ` (dont ${stage.custom} figurine(s) perso avec photo)` : ''}{stage.folders ? `, ${stage.folders} dossier(s)` : ''}, {stage.wish} souhait(s), et vos annonces et intérêts ({stage.mb} Mo).</P>
          {stage.tier > 0 && <P>Photos compressées (niveau {stage.tier + 1}/{SHARE_TIERS.length}) pour tenir dans le transfert.</P>}
          {stage.skipped > 0 && <P warn>{stage.skipped} figurine(s) perso non incluse(s) (trop de photos pour ce transfert) : utilisez le transfert direct ou la sauvegarde par fichier pour les déplacer.</P>}
          <P warn>Ce lien donne accès à votre profil : ne le partagez avec personne. Une fois le profil récupéré, il ne fonctionne plus sur cet appareil.</P>
          <Btns><LinkButtons link={stage.link} title="Mon profil Pop Mart" /></Btns>
        </>
      )}
      <Btns><Btn onClick={close}>{stage.t === 'done' ? 'Annuler le transfert' : 'Fermer'}</Btn></Btns>
    </BottomSheet>
  )
}

type Tokens = { access_token?: string; refresh_token?: string }

// Récupération d'un profil transféré (#t=) : remplace la session de cet appareil, puis importe la collection, les dossiers, la wishlist
// et les figurines perso qui l'accompagnent (Fusionner / Remplacer si cet appareil a déjà une collection). Les annonces suivent le compte.
// Accepte aussi les anciens transferts (session seule).
export function ImportProfileSheet({ cat, id, keyB64 }: { cat: Catalog; id: string; keyB64: string }) {
  const ui = useUi.getState()
  const [status, setStatus] = useState('Téléchargement…')
  const [pending, setPending] = useState<{ t: Tokens; cur: string; backup: ParsedBackup | null } | null>(null)
  const ran = useRef(false)
  const apply = async (t: Tokens, backup: ParsedBackup | null) => {
    setPending(null); setStatus('Récupération du profil…')
    try {
      const me = await Exchange.importSession(t)
      Exchange.deleteShare(id).catch(() => {})
      useEx.setState({ listings: {} })
      await initExchange(cat) // recharge profil, annonces, notifications
      const who = me?.pseudo ? `Bienvenue, ${me.pseudo}. Vos annonces et notifications sont de nouveau accessibles.` : "Profil récupéré, mais aucun pseudo n'est encore défini : ouvrez « Mon profil »."
      const has = backup && (backup.catalog.length || backup.custom.length || backup.wish?.length || backup.folders.length)
      if (has) ui.show({ kind: 'askBackup', backup: backup!, note: who }) // l'import de la collection se termine par le message « Profil récupéré »
      else ui.notice('Profil récupéré', who)
    } catch (e) { ui.notice('Récupération impossible', (e as Error).message || 'Lien invalide') }
  }
  useEffect(() => {
    if (ran.current) return
    ran.current = true
    ;(async () => {
      try {
        if (!SHARE_ID_RE.test(id) || !SHARE_KEY_RE.test(keyB64)) throw new Error('Lien invalide')
        let data: string | null
        try { data = await Exchange.getShare(id) } catch { throw new Error('Impossible de joindre le serveur (hors ligne ?).') }
        if (!data) throw new Error('Ce transfert a expiré ou a été annulé.')
        setStatus('Déchiffrement…')
        let text: string, obj: { t?: string; exp?: number; profile?: { t?: string; exp?: number } & Tokens } & Tokens
        try { text = await decryptShare(data, keyB64); obj = JSON.parse(text) } catch { throw new Error('Lien invalide ou altéré.') }
        // nouveau format : sauvegarde + clé `profile` ; ancien format : l'objet est directement le profil
        const prof = obj?.t === 'profile' ? obj : obj?.profile
        if (prof?.t !== 'profile' || !((prof.exp ?? 0) > Date.now())) throw new Error("Ce transfert a expiré (5 minutes). Recommencez depuis l'ancien appareil.")
        const backup = Array.isArray((obj as { items?: unknown }).items) ? parseBackupText(cat, text) : null
        const cur = await Exchange.loadMe().catch(() => null)
        if (cur?.pseudo) return setPending({ t: prof, cur: cur.pseudo, backup }) // confirmation avant de remplacer un profil existant
        await apply(prof, backup)
      } catch (e) { ui.notice('Récupération impossible', (e as Error).message || 'Lien invalide') }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <BottomSheet open onClose={() => ui.show(null)} title="Profil reçu">
      {pending ? (
        <>
          <P warn>Cet appareil a déjà le profil « {pending.cur} ». Le remplacer par le profil transféré ?</P>
          <P>Ses annonces restent en ligne mais ne seront plus modifiables d'ici. La collection reçue vous sera ensuite proposée en Fusionner / Remplacer.</P>
          <Btns><Btn primary onClick={() => apply(pending.t, pending.backup)}>Remplacer</Btn><Btn onClick={() => ui.show(null)}>Annuler</Btn></Btns>
        </>
      ) : <P>{status}</P>}
    </BottomSheet>
  )
}
