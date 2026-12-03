import { useCallback, useEffect, useRef, useState, type ComponentType, type Ref } from 'react'
import { fmtDate, t as tg, useT } from '@/i18n'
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
  const { t } = useT()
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
    <BottomSheet open onClose={() => { finish(false); ui.show(null) }} title={t('profile.title')}>
      <P>{t('profile.intro')}</P>
      <Field label={t('profile.pseudo')}><input className={input} maxLength={20} autoComplete="nickname" placeholder={t('profile.pseudoPlaceholder')} value={pseudo} onChange={(e) => setPseudo(e.target.value)} /></Field>
      <Field label={t('profile.contact')}><input className={input} maxLength={120} placeholder={t('profile.contactPlaceholder')} value={contact} onChange={(e) => setContact(e.target.value)} /></Field>
      <P>{t('profile.identity')}</P>
      {err && <P warn>{err}</P>}
      <Btns><Btn primary disabled={busy} onClick={save}>{t('common.save')}</Btn><Btn onClick={() => { finish(false); ui.show(null) }}>{t('common.cancel')}</Btn></Btns>
      <Btns>
        {me?.pseudo && <Btn onClick={() => { finish(false); ui.show({ kind: 'profileTransfer' }) }}>{t('profile.transfer')}</Btn>}
        <Btn onClick={() => { finish(false); ui.show({ kind: 'scanner' }) }}>{t('profile.recover')}</Btn>
      </Btns>
    </BottomSheet>
  )
}

// Proposer une figurine à l'échange ou en vente. Règle : qty proposée <= qty possédée.
export function ListingSheet({ cat, c, existing: ex }: { cat: Catalog; c: ColItem; existing?: Exchange.Listing }) {
  const { t } = useT()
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

  if (index < 0) return <BottomSheet open onClose={() => ui.show(null)} title={t('listing.impossible')}><P>{t('listing.imageGone')}</P><Btns><Btn primary onClick={() => ui.show(null)}>{t('common.close')}</Btn></Btns></BottomSheet>

  const publish = async () => {
    const n = price.trim() === '' ? null : Number(price)
    if (kind === 'sale' && n !== null && !(n >= 0 && n <= 99999)) return setErr(t('listing.invalidPrice'))
    if (needConsent && !consent) return setErr(t('listing.needConsent'))
    setBusy(true); setErr('')
    try {
      const extra: { thumb?: string; custom_name?: string } = {}
      if (c.custom) {
        // miniature : seule la photo réduite quitte l'appareil. Régénérée à chaque mise à jour (les anciennes annonces gagnent en netteté) ;
        // si la photo locale a disparu, une annonce existante garde sa miniature.
        const blob = await photoStore.get(c.src)
        if (blob) extra.thumb = await makeThumb(blob)
        else if (!existing) throw new Error(t('listing.photoMissing'))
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
    <BottomSheet open onClose={() => ui.show(null)} title={t('listing.title')}>
      <P>{t('listing.qtyInfo', { name: c.name, qty: c.qty })}</P>
      <Pills value={kind} options={[['exchange', t('listing.exchange')], ['sale', t('listing.sale')]]} onChange={setKind} />
      {kind === 'sale' && <Field label={t('listing.price')}><input className={input} type="number" min={0} max={99999} step={0.01} inputMode="decimal" placeholder={t('listing.pricePlaceholder')} value={price} onChange={(e) => setPrice(e.target.value)} /></Field>}
      <Field label={t('listing.copies')}>
        <select className={input} value={qty} onChange={(e) => setQty(Number(e.target.value))}>
          {Array.from({ length: c.qty }, (_, i) => i + 1).map((i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </Field>
      <Field label={t('listing.message')}><input className={input} maxLength={140} placeholder={t('listing.messagePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {needConsent && (
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t('listing.consent')}</label>
      )}
      {err && <P warn>{err}</P>}
      <Btns>
        <Btn primary disabled={busy} onClick={publish}>{existing ? t('listing.update') : t('listing.publish')}</Btn>
        {existing && <Btn onClick={remove}>{t('ex.removeListing')}</Btn>}
        <Btn onClick={() => ui.show(null)}>{t('common.cancel')}</Btn>
      </Btns>
    </BottomSheet>
  )
}

// Notifications : créées uniquement par le trigger serveur ; temps réel via la cloche
export function NotificationsSheet({ cat }: { cat: Catalog }) {
  const { t } = useT()
  const ui = useUi.getState()
  const [rows, setRows] = useState<Exchange.Notification[] | null>(null)
  const [err, setErr] = useState('')
  const [confirmAll, setConfirmAll] = useState(false)
  const load = useCallback(async () => {
    try { setRows(await Exchange.listNotifications()); setErr('') } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { load(); window.addEventListener('popmart-notifs', load); return () => window.removeEventListener('popmart-notifs', load) }, [load])
  const run = async (fn: () => Promise<void>) => {
    try { await fn() } catch (e) { return ui.notice(t('ex.actionFailed'), (e as Error).message) }
    await load(); refreshBadge()
  }
  return (
    <BottomSheet open onClose={() => ui.show(null)} title={t('notif.title')}>
      {err ? <P warn>{err}</P> : rows === null ? <P>{t('ex.loading')}</P> : rows.length === 0 ? <P>{t('notif.none')}</P> : (
        <div className="grid gap-2">
          {rows.map((n) => {
            const p = n.listing ? listingProduct(cat, n.listing) : undefined
            const src = p?.images[n.listing?.image_index ?? 0]
            return (
              <div key={n.id} className={`flex gap-3 rounded-2xl border-[1.5px] p-3 ${n.read ? '' : 'border-primary bg-secondary'}`}>
                {src ? <ProductImage src={src} alt="" className="size-16 shrink-0 rounded-xl" /> : <span className="size-16 shrink-0" />}
                <div className="grid min-w-0 flex-1 gap-1 text-sm">
                  <div>{t('notif.interest', { pseudo: n.from?.pseudo ?? t('notif.someone'), name: p?.name ?? t('notif.aListing'), kind: t(n.listing?.kind === 'sale' ? 'notif.kindSale' : 'notif.kindExchange') })}</div>
                  <div className="text-xs text-muted-foreground">{fmtDate(n.created_at, { dateStyle: 'short', timeStyle: 'short' })}</div>
                  <div className="font-medium">{n.contact ? t('ex.contact', { contact: n.contact }) : t('notif.noContact')}</div>
                  <div className="flex flex-wrap gap-2">
                    {!n.read && <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-3 text-xs" onClick={() => run(() => Exchange.markRead([n.id]))}>{t('notif.markRead')}</button>}
                    <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-3 text-xs" onClick={() => { ui.setExScope('mine'); ui.setView('ex'); ui.show(null) }}>{t('notif.seeMine')}</button>
                    <button type="button" className="h-11 rounded-full border-[1.5px] bg-card px-3 text-xs" onClick={() => run(() => Exchange.removeNotifications([n.id]))}>{t('common.delete')}</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {confirmAll && <P warn>{t('notif.confirmAll')}</P>}
      <Btns>
        <Btn onClick={() => run(() => Exchange.markRead())}>{t('notif.markAllRead')}</Btn>
        <Btn onClick={() => { if (confirmAll) { setConfirmAll(false); run(() => Exchange.removeNotifications()) } else setConfirmAll(true) }}>{confirmAll ? t('notif.yesDeleteAll') : t('notif.deleteAll')}</Btn>
        <Btn onClick={() => ui.show(null)}>{t('common.close')}</Btn>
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
  const { t } = useT()
  const ui = useUi.getState()
  type Done = { link: string; count: number; wish: number; folders: number; custom: number; skipped: number; tier: number; mb: string }
  const [stage, setStage] = useState<{ t: 'work'; text: string } | { t: 'done' } & Done | { t: 'err'; msg: string } | { t: 'expired' }>({ t: 'work', text: tg('ptransfer.preparing') })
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
        onStatus(tg('share.encrypting'))
        const tokens = await Exchange.exportSession()
        alive()
        const packed = await packShare({ ...r.built.backup, profile: { t: 'profile', exp: Date.now() + PROFILE_TTL, ...tokens } })
        const { data, key, bytes } = await encryptShare(packed)
        alive(); onStatus(tg('share.sending', { mb: (bytes / 1048576).toFixed(1) }))
        id = await Exchange.createShare(data)
        if (dead) return drop()
        timer = window.setTimeout(() => { drop(); setStage({ t: 'expired' }) }, PROFILE_TTL)
        const b = r.built.backup as unknown as { wishlist?: unknown[]; folders?: unknown[] }
        setStage({ t: 'done', link: `${BASE_URL}#t=${id}.${key}`, count: r.built.backup.count, wish: b.wishlist?.length ?? 0, folders: b.folders?.length ?? 0,
          custom: r.built.backup.items.filter((i) => i.type === 'custom').length, skipped, tier: r.tier, mb: (bytes / 1048576).toFixed(1) })
      } catch (e) { drop(); if (e !== STOP && !dead) setStage({ t: 'err', msg: (e as Error).message || tg('ptransfer.errorWord') }) }
    })()
    return () => { dead = true; drop() } // fermer la fenêtre supprime le partage
  }, [cat])
  const close = () => ui.show(null)
  return (
    <BottomSheet open onClose={close} title={stage.t === 'err' ? t('ptransfer.failed') : stage.t === 'expired' ? t('ptransfer.expired') : t('ptransfer.title')}>
      {stage.t === 'work' && <P>{stage.text}</P>}
      {stage.t === 'err' && <P warn>{stage.msg}</P>}
      {stage.t === 'expired' && <P>{t('ptransfer.expiredText')}</P>}
      {stage.t === 'done' && (
        <>
          <P>{t('ptransfer.scan')}</P>
          <Qr link={stage.link} />
          <P>{t('ptransfer.summary', { items: t('ptransfer.collectionItems', { n: stage.count }), custom: stage.custom ? ' ' + t('ptransfer.including', { custom: t('backup.custom', { n: stage.custom }) }) : '', folders: stage.folders ? ', ' + t('backup.info.folders', { n: stage.folders }) : '', wish: t('backup.info.wish', { n: stage.wish }), mb: stage.mb })}</P>
          {stage.tier > 0 && <P>{t('ptransfer.tier', { tier: stage.tier + 1, max: SHARE_TIERS.length })}</P>}
          {stage.skipped > 0 && <P warn>{t('ptransfer.skipped', { n: stage.skipped })}</P>}
          <P warn>{t('ptransfer.warn')}</P>
          <Btns><LinkButtons link={stage.link} title={t('ptransfer.shareTitle')} /></Btns>
        </>
      )}
      <Btns><Btn onClick={close}>{stage.t === 'done' ? t('ptransfer.cancel') : t('common.close')}</Btn></Btns>
    </BottomSheet>
  )
}

type Tokens = { access_token?: string; refresh_token?: string }

// Récupération d'un profil transféré (#t=) : remplace la session de cet appareil, puis importe la collection, les dossiers, la wishlist
// et les figurines perso qui l'accompagnent (Fusionner / Remplacer si cet appareil a déjà une collection). Les annonces suivent le compte.
// Accepte aussi les anciens transferts (session seule).
export function ImportProfileSheet({ cat, id, keyB64 }: { cat: Catalog; id: string; keyB64: string }) {
  const { t } = useT()
  const ui = useUi.getState()
  const [status, setStatus] = useState(() => tg('share.downloading'))
  const [pending, setPending] = useState<{ t: Tokens; cur: string; backup: ParsedBackup | null } | null>(null)
  const ran = useRef(false)
  const apply = async (t: Tokens, backup: ParsedBackup | null) => {
    setPending(null); setStatus(tg('iprofile.recovering'))
    try {
      const me = await Exchange.importSession(t)
      Exchange.deleteShare(id).catch(() => {})
      useEx.setState({ listings: {} })
      await initExchange(cat) // recharge profil, annonces, notifications
      const who = me?.pseudo ? tg('iprofile.welcome', { pseudo: me.pseudo }) : tg('iprofile.noPseudo')
      const has = backup && (backup.catalog.length || backup.custom.length || backup.wish?.length || backup.folders.length)
      if (has) ui.show({ kind: 'askBackup', backup: backup!, note: who }) // l'import de la collection se termine par le message « Profil récupéré »
      else ui.notice(tg('backup.profileRecovered'), who)
    } catch (e) { ui.notice(tg('iprofile.failed'), (e as Error).message || tg('share.invalidLink')) }
  }
  useEffect(() => {
    if (ran.current) return
    ran.current = true
    ;(async () => {
      try {
        if (!SHARE_ID_RE.test(id) || !SHARE_KEY_RE.test(keyB64)) throw new Error(tg('share.invalidLink'))
        let data: string | null
        try { data = await Exchange.getShare(id) } catch { throw new Error(tg('iprofile.unreachable')) }
        if (!data) throw new Error(tg('iprofile.expiredShare'))
        setStatus(tg('share.decrypting'))
        let text: string, obj: { t?: string; exp?: number; profile?: { t?: string; exp?: number } & Tokens } & Tokens
        try { text = await decryptShare(data, keyB64); obj = JSON.parse(text) } catch { throw new Error(tg('iprofile.tampered')) }
        // nouveau format : sauvegarde + clé `profile` ; ancien format : l'objet est directement le profil
        const prof = obj?.t === 'profile' ? obj : obj?.profile
        if (prof?.t !== 'profile' || !((prof.exp ?? 0) > Date.now())) throw new Error(tg('iprofile.expired5'))
        const backup = Array.isArray((obj as { items?: unknown }).items) ? parseBackupText(cat, text) : null
        const cur = await Exchange.loadMe().catch(() => null)
        if (cur?.pseudo) return setPending({ t: prof, cur: cur.pseudo, backup }) // confirmation avant de remplacer un profil existant
        await apply(prof, backup)
      } catch (e) { ui.notice(tg('iprofile.failed'), (e as Error).message || tg('share.invalidLink')) }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <BottomSheet open onClose={() => ui.show(null)} title={t('iprofile.title')}>
      {pending ? (
        <>
          <P warn>{t('iprofile.replaceAsk', { cur: pending.cur })}</P>
          <P>{t('iprofile.replaceInfo')}</P>
          <Btns><Btn primary onClick={() => apply(pending.t, pending.backup)}>{t('backup.replace')}</Btn><Btn onClick={() => ui.show(null)}>{t('common.cancel')}</Btn></Btns>
        </>
      ) : <P>{status}</P>}
    </BottomSheet>
  )
}
