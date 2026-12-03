import { useEffect, useMemo, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { buildTiered, parseBackupText } from '@/lib/backup'
import type { Catalog } from '@/lib/catalog'
import * as Exchange from '@/lib/exchange'
import { BASE_URL, SHARE_ID_RE, SHARE_KEY_RE, SHARE_TIERS, decryptShare, encodeCollection, encryptShare, type ImageRef } from '@/lib/share'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { t as tg, useT } from '@/i18n'
import { AskBackupSheet } from './BackupSheets'

// QR généré localement (SVG de qrcode-generator) : seule donnée injectée en HTML, jamais de contenu utilisateur
export function Qr({ link }: { link: string }) {
  const svg = useMemo(() => {
    try {
      const q = qrcode(0, 'L')
      q.addData(link, 'Byte'); q.make()
      return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })
    } catch { return null }
  }, [link])
  if (!svg) return null
  return <div role="img" aria-label={tg('share.qrLabel')} className="w-[min(100%,380px)] self-center rounded-[14px] bg-white p-3 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
}
export const qrPossible = (link: string) => { try { const q = qrcode(0, 'L'); q.addData(link, 'Byte'); q.make(); return true } catch { return false } }

export function LinkButtons({ link, title }: { link: string; title: string }) {
  const { t } = useT()
  const [label, setLabel] = useState<'copyLink' | 'copied' | 'copyFailed'>('copyLink')
  return (
    <>
      <Btn primary onClick={async () => {
        try { await navigator.clipboard.writeText(link); setLabel('copied') } catch { setLabel('copyFailed') }
        setTimeout(() => setLabel('copyLink'), 1800)
      }}>{t(`share.${label}`)}</Btn>
      {typeof navigator.share === 'function' && <Btn onClick={() => navigator.share({ title, url: link }).catch(() => {})}>{t('share.share')}</Btn>}
    </>
  )
}

// Collection : avec figurines perso ou dossiers (et Supabase), partage chiffré de bout en bout valable 24 h ; sinon QR `#c=` hors-ligne.
export function ShareSheet({ cat }: { cat: Catalog }) {
  const { t } = useT()
  const { collection, folders } = useStore.getState()
  const encrypted = (collection.some((c) => c.custom) || folders.length > 0) && Exchange.configured
  const [stage, setStage] = useState<{ t: 'work'; text: string } | { t: 'done'; link: string; id: string; text: string; notes: { text: string; warn?: boolean }[] } | { t: 'legacy'; why: string }>(
    encrypted ? { t: 'work', text: tg('share.preparingEncrypted') } : { t: 'legacy', why: tg('share.onlineUnavailable') })
  const [stopped, setStopped] = useState('')
  const close = () => useUi.getState().show(null)

  useEffect(() => {
    if (!encrypted) return
    const ac = new AbortController()
    const alive = () => { if (ac.signal.aborted) throw ac }
    ;(async () => {
      try {
        const { built, packed, tier } = await buildTiered(cat, { onStatus: (text) => setStage({ t: 'work', text }), alive })
        setStage({ t: 'work', text: tg('share.encrypting') })
        const { data, key, bytes } = await encryptShare(packed)
        alive(); setStage({ t: 'work', text: tg('share.sending', { mb: (bytes / 1048576).toFixed(1) }) })
        let timedOut = false
        const timer = setTimeout(() => { timedOut = true; ac.abort() }, 90000)
        let id: string
        try { id = await Exchange.createShare(data, { signal: ac.signal }) }
        catch (e) {
          if (timedOut) throw new Error(tg('share.tooSlow'))
          if (ac.signal.aborted) throw ac
          throw e
        } finally { clearTimeout(timer) }
        alive()
        const { backup, missing } = built
        const nCustom = backup.items.filter((i) => i.type === 'custom').length
        const notes: { text: string; warn?: boolean }[] = []
        if (tier) notes.push({ text: tg('share.tier', { tier: tier + 1, max: SHARE_TIERS.length }) })
        if (missing) notes.push({ text: tg('share.missing', { n: missing }), warn: true })
        setStage({ t: 'done', id, link: `${BASE_URL}#s=${id}.${key}`, notes,
          text: tg('share.done', { items: tg('common.items', { n: backup.count }), custom: tg('backup.custom', { n: nCustom }), mb: (bytes / 1048576).toFixed(1) }) + ('folders' in backup ? ' ' + tg('share.foldersIncluded', { n: (backup as { folders: unknown[] }).folders.length }) : '') + ' ' + tg('share.encrypted24') })
      } catch (e) {
        if (e === ac) return // fenêtre fermée : on ne rouvre rien
        setStage({ t: 'legacy', why: tg('share.onlineFailed', { msg: (e as Error).message || tg('share.errorWord') }) })
      }
    })()
    return () => ac.abort() // fermer la fenêtre interrompt la préparation et l'envoi
  }, [cat, encrypted])

  if (stage.t === 'work') return <BottomSheet open onClose={close} title={t('share.collectionTitle')}><P>{stage.text}</P><Btns><Btn onClick={close}>{t('common.cancel')}</Btn></Btns></BottomSheet>

  if (stage.t === 'done') {
    const { link, id } = stage
    return (
      <BottomSheet open onClose={close} title={t('share.collectionTitle')}>
        <P>{stage.text}</P>
        {stage.notes.map((n) => <P key={n.text} warn={n.warn}>{n.text}</P>)}
        {stopped ? <P warn>{stopped}</P> : (
          <>
            <Qr link={link} />
            <P>{t('share.scanHint')}</P>
          </>
        )}
        <Btns>
          {!stopped && <LinkButtons link={link} title={t('share.myCollectionTitle')} />}
          {!stopped && <Btn onClick={async () => {
            try { await Exchange.deleteShare(id); setStopped(t('share.stopped')) }
            catch (e) { setStopped(t('share.actionFailed', { msg: (e as Error).message })) }
          }}>{t('share.stop')}</Btn>}
          <Btn onClick={close}>{t('common.close')}</Btn>
        </Btns>
      </BottomSheet>
    )
  }
  return <LegacyShare cat={cat} why={stage.why} />
}

// QR sans serveur : images du catalogue uniquement (jamais d'URL d'image ni de photo)
function LegacyShare({ cat, why }: { cat: Catalog; why: string }) {
  const { t } = useT()
  const { collection, folders } = useStore.getState()
  const [r, setR] = useState<{ payload: string; products: number; images: number } | null>(null)
  useEffect(() => { encodeCollection(cat, collection).then(setR) }, [cat, collection])
  const close = () => useUi.getState().show(null)
  const nCustom = collection.filter((c) => c.custom).length
  const link = r ? BASE_URL + '#c=' + r.payload : ''
  const qr = r && r.images && qrPossible(link)
  return (
    <BottomSheet open onClose={close} title={t('share.collectionTitle')}>
      {r ? <P>{t('share.imagesLine', { images: t('share.images', { n: r.images }), products: t('share.products', { n: r.products }) })}</P> : <P>{t('share.preparing')}</P>}
      {nCustom > 0 && <P warn>{t('share.customExcluded', { custom: t('backup.custom', { n: nCustom }), why })}</P>}
      {folders.length > 0 && <P warn>{t('share.foldersExcluded', { n: folders.length, why })}</P>}
      {r && (qr ? <><Qr link={link} /><P>{t('share.qrHint')}</P></>
        : <P warn>{!r.images ? t('share.noImages') : t('share.tooBig', { products: t('share.products', { n: r.products }) })}</P>)}
      {qr && link.length > 1100 && <P>{t('share.dense')}</P>}
      <Btns>
        {qr && <LinkButtons link={link} title={t('share.myCollectionTitle')} />}
        <Btn onClick={() => useUi.getState().show({ kind: 'backup' })}>{t('share.fileBackup')}</Btn>
        <Btn onClick={close}>{t('common.close')}</Btn>
      </Btns>
    </BottomSheet>
  )
}

// Wishlist : lien `#w=` (même charge utile que `#c=`), sans serveur ni photo
export function WishShareSheet({ cat }: { cat: Catalog }) {
  const { t } = useT()
  const wishlist = useStore.getState().wishlist
  const [r, setR] = useState<{ payload: string; products: number; images: number } | null>(null)
  useEffect(() => { encodeCollection(cat, wishlist).then(setR) }, [cat, wishlist])
  const close = () => useUi.getState().show(null)
  const link = r ? BASE_URL + '#w=' + r.payload : ''
  const qr = r && qrPossible(link)
  return (
    <BottomSheet open onClose={close} title={t('share.wishTitle')}>
      {r ? <P>{t('share.imagesLine', { images: t('share.images', { n: r.images }), products: t('share.products', { n: r.products }) })}</P> : <P>{t('share.preparing')}</P>}
      {r && (qr ? <><Qr link={link} /><P>{t('share.wishQrHint')}</P></>
        : <P warn>{t('share.wishTooBig')}</P>)}
      {qr && link.length > 1100 && <P>{t('share.dense')}</P>}
      <Btns>{r && <LinkButtons link={link} title={t('share.myWishTitle')} />}<Btn onClick={close}>{t('common.close')}</Btn></Btns>
    </BottomSheet>
  )
}

function Ask({ title, lines, merge, replace, replaceWarn }: { title: string; lines: string[]; merge: () => void; replace: () => void; replaceWarn: string }) {
  const { t } = useT()
  const [confirm, setConfirm] = useState(false)
  const close = () => useUi.getState().show(null)
  return (
    <BottomSheet open onClose={close} title={title}>
      {lines.map((l) => <P key={l}>{l}</P>)}
      {confirm && <P warn>{replaceWarn}</P>}
      <Btns>
        {!confirm && <Btn primary onClick={merge}>{t('backup.merge')}</Btn>}
        <Btn onClick={() => (confirm ? replace() : setConfirm(true))}>{confirm ? t('backup.yesReplace') : t('backup.replace')}</Btn>
        <Btn onClick={close}>{t('common.cancel')}</Btn>
      </Btns>
    </BottomSheet>
  )
}

const toRefs = (items: ImageRef[]) => items.map((i) => ({ src: i.src, id: i.id, name: i.name }))

// Collection reçue par QR #c= : « Remplacer » conserve les figurines perso
export function AskImportSheet({ items, ignored }: { items: ImageRef[]; ignored: number }) {
  const { t } = useT()
  const st = useStore.getState()
  const ui = useUi.getState()
  const np = new Set(items.map((i) => i.id)).size
  const skipped = ignored ? t('share.ignored', { n: ignored }) : ''
  const nCat = st.collection.filter((c) => !c.custom).length
  const apply = (mode: 'merge' | 'replace') => {
    const own = st.collection.filter((c) => c.custom)
    const fresh = (l: ImageRef[]) => l.map((i) => ({ ...i, qty: 1 }))
    const has = (s: string) => st.collection.some((c) => c.src === s)
    st.setData({ collection: mode === 'merge' ? [...st.collection, ...fresh(items.filter((i) => !has(i.src)))] : [...own, ...fresh(items)] })
    ui.setView('mine')
    if (ignored && mode === 'replace' && !nCat) ui.notice(t('share.imported'), t('share.images', { n: items.length }) + skipped)
    else ui.show(null)
  }
  useEffect(() => { if (items.length && !nCat) apply('replace') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return <BottomSheet open onClose={() => ui.show(null)} title={t('col.empty.title')}><P>{t('share.noneRecognised') + skipped}</P><Btns><Btn primary onClick={() => ui.show(null)}>{t('common.close')}</Btn></Btns></BottomSheet>
  if (!nCat) return null
  return <Ask title={t('share.received')} lines={[t('share.imagesLine', { images: t('share.images', { n: items.length }), products: t('share.products', { n: np }) }) + skipped, t('share.alreadyCat', { n: nCat })]}
    merge={() => apply('merge')} replace={() => apply('replace')} replaceWarn={t('share.replaceCat', { n: nCat })} />
}

// Wishlist reçue par QR #w=
export function AskWishSheet({ items, ignored }: { items: ImageRef[]; ignored: number }) {
  const { t } = useT()
  const st = useStore.getState()
  const ui = useUi.getState()
  const np = new Set(items.map((i) => i.id)).size
  const skipped = ignored ? t('share.ignored', { n: ignored }) : ''
  const apply = (mode: 'merge' | 'replace') => {
    const mine = new Set(st.wishlist.map((w) => w.src))
    const list = toRefs(items)
    st.setData({ wishlist: mode === 'replace' ? list : [...st.wishlist, ...list.filter((i) => !mine.has(i.src))] })
    ui.setView('wish')
    if (ignored && !st.wishlist.length) ui.notice(t('share.wishImported'), t('share.images', { n: items.length }) + skipped)
    else ui.show(null)
  }
  useEffect(() => { if (items.length && !st.wishlist.length) apply('replace') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return <BottomSheet open onClose={() => ui.show(null)} title={t('wish.empty.title')}><P>{t('share.noneRecognised') + skipped}</P><Btns><Btn primary onClick={() => ui.show(null)}>{t('common.close')}</Btn></Btns></BottomSheet>
  if (!st.wishlist.length) return null
  const owned = items.filter((i) => st.collection.some((c) => c.src === i.src)).length
  return <Ask title={t('share.wishReceived')}
    lines={[t('share.imagesLine', { images: t('share.images', { n: items.length }), products: t('share.products', { n: np }) }) + skipped, t('share.alreadyWish', { n: st.wishlist.length }) + (owned ? t('share.ownedInWish', { n: owned }) : '')]}
    merge={() => apply('merge')} replace={() => apply('replace')} replaceWarn={t('share.replaceWish', { n: st.wishlist.length })} />
}

// Partage chiffré reçu (#s=) : téléchargement, déchiffrement, puis le même dialogue que la sauvegarde par fichier
export function ImportShareSheet({ cat, id, keyB64 }: { cat: Catalog; id: string; keyB64: string }) {
  const { t } = useT()
  const [status, setStatus] = useState(() => tg('share.downloading'))
  const [backup, setBackup] = useState<ReturnType<typeof parseBackupText> | null>(null)
  const ran = useRef(false)
  useEffect(() => {
    if (ran.current) return
    ran.current = true
    ;(async () => {
      const ui = useUi.getState()
      try {
        if (!SHARE_ID_RE.test(id) || !SHARE_KEY_RE.test(keyB64)) throw new Error(tg('share.invalidLink'))
        if (!Exchange.configured) throw new Error(tg('share.notAvailable'))
        let data: string | null
        try { data = await Exchange.getShare(id) } catch { throw new Error(tg('share.serverUnreachable')) }
        if (!data) throw new Error(tg('share.expired'))
        setStatus(tg('share.decrypting'))
        setBackup(parseBackupText(cat, await decryptShare(data, keyB64)))
      } catch (e) { ui.notice(tg('backup.importFailed'), (e as Error).message || tg('share.invalidLink')) }
    })()
  }, [cat, id, keyB64])
  if (backup) return <AskBackupSheet backup={backup} />
  return <BottomSheet open onClose={() => useUi.getState().show(null)} title={t('share.received')}><P>{status}</P></BottomSheet>
}

