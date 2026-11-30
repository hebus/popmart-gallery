import { useEffect, useMemo, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { buildBackup, parseBackupText } from '@/lib/backup'
import type { Catalog } from '@/lib/catalog'
import * as Exchange from '@/lib/exchange'
import { BASE_URL, SHARE_ID_RE, SHARE_KEY_RE, SHARE_MAX_BYTES, SHARE_TIERS, decryptShare, encodeCollection, encryptShare, packShare, tierCost, type ImageRef } from '@/lib/share'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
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
  return <div role="img" aria-label="QR code de partage" className="w-[min(100%,380px)] self-center rounded-[14px] bg-white p-3 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
}
export const qrPossible = (link: string) => { try { const q = qrcode(0, 'L'); q.addData(link, 'Byte'); q.make(); return true } catch { return false } }

export function LinkButtons({ link, title }: { link: string; title: string }) {
  const [label, setLabel] = useState('Copier le lien')
  return (
    <>
      <Btn primary onClick={async () => {
        try { await navigator.clipboard.writeText(link); setLabel('Lien copié') } catch { setLabel('Copie impossible') }
        setTimeout(() => setLabel('Copier le lien'), 1800)
      }}>{label}</Btn>
      {typeof navigator.share === 'function' && <Btn onClick={() => navigator.share({ title, url: link }).catch(() => {})}>Partager…</Btn>}
    </>
  )
}

const DENSE = "QR code très dense : si le scan échoue, augmentez la luminosité de l'écran ou utilisez « Copier le lien »."

// Collection : avec figurines perso ou dossiers (et Supabase), partage chiffré de bout en bout valable 24 h ; sinon QR `#c=` hors-ligne.
export function ShareSheet({ cat }: { cat: Catalog }) {
  const { collection, folders } = useStore.getState()
  const encrypted = (collection.some((c) => c.custom) || folders.length > 0) && Exchange.configured
  const [stage, setStage] = useState<{ t: 'work'; text: string } | { t: 'done'; link: string; id: string; text: string; notes: string[] } | { t: 'legacy'; why: string }>(
    encrypted ? { t: 'work', text: 'Préparation du partage chiffré…' } : { t: 'legacy', why: 'le partage en ligne est indisponible' })
  const [stopped, setStopped] = useState('')
  const close = () => useUi.getState().show(null)

  useEffect(() => {
    if (!encrypted) return
    const ac = new AbortController()
    const alive = () => { if (ac.signal.aborted) throw ac }
    ;(async () => {
      try {
        let tier = 0, built, packed
        for (;;) {
          const t = SHARE_TIERS[tier]
          built = await buildBackup(cat, { shrink: true, raw: true, photo: t, onProgress: (i, n) => {
            alive(); setStage({ t: 'work', text: `Compression des photos${tier ? ` (niveau ${tier + 1}/${SHARE_TIERS.length})` : ''} : ${i}/${n}` })
          } })
          alive(); setStage({ t: 'work', text: 'Assemblage…' })
          packed = await packShare(built.backup)
          alive()
          if (packed.length + 28 <= SHARE_MAX_BYTES || tier === SHARE_TIERS.length - 1) break
          // trop gros : on saute au premier niveau qui devrait tenir
          const need = (SHARE_MAX_BYTES - 28) / packed.length
          let next = tier + 1
          while (next < SHARE_TIERS.length - 1 && tierCost(SHARE_TIERS[next]) > tierCost(SHARE_TIERS[tier]) * need * 0.9) next++
          tier = next
        }
        setStage({ t: 'work', text: 'Chiffrement…' })
        const { data, key, bytes } = await encryptShare(packed)
        alive(); setStage({ t: 'work', text: `Envoi (${(bytes / 1048576).toFixed(1)} Mo)…` })
        let timedOut = false
        const timer = setTimeout(() => { timedOut = true; ac.abort() }, 90000)
        let id: string
        try { id = await Exchange.createShare(data, { signal: ac.signal }) }
        catch (e) {
          if (timedOut) throw new Error("l'envoi a pris trop de temps (connexion trop lente ou trop de photos)")
          if (ac.signal.aborted) throw ac
          throw e
        } finally { clearTimeout(timer) }
        alive()
        const { backup, missing } = built
        const nCustom = backup.items.filter((i) => i.type === 'custom').length
        const notes = []
        if (tier) notes.push(`Photos compressées (niveau ${tier + 1}/${SHARE_TIERS.length}) pour tenir dans un partage en ligne ; la sauvegarde par fichier garde la pleine qualité.`)
        if (missing) notes.push(`${missing} photo(s) introuvable(s) non partagée(s).`)
        setStage({ t: 'done', id, link: `${BASE_URL}#s=${id}.${key}`, notes,
          text: `${backup.count} élément(s), dont ${nCustom} figurine(s) perso avec photo (${(bytes / 1048576).toFixed(1)} Mo).${'folders' in backup ? ` Organisation en ${(backup as { folders: unknown[] }).folders.length} dossier(s) incluse.` : ''} Lien chiffré, valable 24 h.` })
      } catch (e) {
        if (e === ac) return // fenêtre fermée : on ne rouvre rien
        setStage({ t: 'legacy', why: `partage en ligne impossible (${(e as Error).message || 'erreur'})` })
      }
    })()
    return () => ac.abort() // fermer la fenêtre interrompt la préparation et l'envoi
  }, [cat, encrypted])

  if (stage.t === 'work') return <BottomSheet open onClose={close} title="Partager ma collection"><P>{stage.text}</P><Btns><Btn onClick={close}>Annuler</Btn></Btns></BottomSheet>

  if (stage.t === 'done') {
    const { link, id } = stage
    return (
      <BottomSheet open onClose={close} title="Partager ma collection">
        <P>{stage.text}</P>
        {stage.notes.map((n) => <P key={n} warn={n.includes('introuvable')}>{n}</P>)}
        {stopped ? <P warn>{stopped}</P> : (
          <>
            <Qr link={link} />
            <P>Scannez ce QR code avec l'appareil photo ou le scanner de l'appli. Les photos sont chiffrées : seul ce lien permet de les lire.</P>
          </>
        )}
        <Btns>
          {!stopped && <LinkButtons link={link} title="Ma collection Pop Mart" />}
          {!stopped && <Btn onClick={async () => {
            try { await Exchange.deleteShare(id); setStopped('Partage arrêté : ce lien ne fonctionne plus.') }
            catch (e) { setStopped(`Action impossible : ${(e as Error).message}`) }
          }}>Arrêter le partage</Btn>}
          <Btn onClick={close}>Fermer</Btn>
        </Btns>
      </BottomSheet>
    )
  }
  return <LegacyShare cat={cat} why={stage.why} />
}

// QR sans serveur : images du catalogue uniquement (jamais d'URL d'image ni de photo)
function LegacyShare({ cat, why }: { cat: Catalog; why: string }) {
  const { collection, folders } = useStore.getState()
  const [r, setR] = useState<{ payload: string; products: number; images: number } | null>(null)
  useEffect(() => { encodeCollection(cat, collection).then(setR) }, [cat, collection])
  const close = () => useUi.getState().show(null)
  const nCustom = collection.filter((c) => c.custom).length
  const link = r ? BASE_URL + '#c=' + r.payload : ''
  const qr = r && r.images && qrPossible(link)
  return (
    <BottomSheet open onClose={close} title="Partager ma collection">
      {r ? <P>{r.images} image(s) · {r.products} produit(s)</P> : <P>Préparation…</P>}
      {nCustom > 0 && <P warn>{nCustom} figurine(s) perso non incluse(s) dans ce QR : {why}. La sauvegarde par fichier les inclut avec leurs photos.</P>}
      {folders.length > 0 && <P warn>Les {folders.length} dossier(s) ne sont pas inclus dans ce QR ({why}). La sauvegarde par fichier les conserve.</P>}
      {r && (qr ? <><Qr link={link} /><P>Scannez ce QR code avec l'appareil photo ou avec le scanner de l'appli.</P></>
        : <P warn>{!r.images ? 'Aucune image du catalogue à partager par ce QR. Utilisez la sauvegarde par fichier.' : `Collection trop grande pour un QR code (${r.products} produits). Utilisez la sauvegarde par fichier.`}</P>)}
      {qr && link.length > 1100 && <P>{DENSE}</P>}
      <Btns>
        {qr && <LinkButtons link={link} title="Ma collection Pop Mart" />}
        <Btn onClick={() => useUi.getState().show({ kind: 'backup' })}>Sauvegarde par fichier</Btn>
        <Btn onClick={close}>Fermer</Btn>
      </Btns>
    </BottomSheet>
  )
}

// Wishlist : lien `#w=` (même charge utile que `#c=`), sans serveur ni photo
export function WishShareSheet({ cat }: { cat: Catalog }) {
  const wishlist = useStore.getState().wishlist
  const [r, setR] = useState<{ payload: string; products: number; images: number } | null>(null)
  useEffect(() => { encodeCollection(cat, wishlist).then(setR) }, [cat, wishlist])
  const close = () => useUi.getState().show(null)
  const link = r ? BASE_URL + '#w=' + r.payload : ''
  const qr = r && qrPossible(link)
  return (
    <BottomSheet open onClose={close} title="Partager ma wishlist">
      {r ? <P>{r.images} image(s) · {r.products} produit(s)</P> : <P>Préparation…</P>}
      {r && (qr ? <><Qr link={link} /><P>Faites scanner ce QR code avec l'appareil photo ou avec le scanner de l'appli, ou envoyez le lien.</P></>
        : <P warn>Wishlist trop grande pour un QR code : utilisez « Copier le lien ».</P>)}
      {qr && link.length > 1100 && <P>{DENSE}</P>}
      <Btns>{r && <LinkButtons link={link} title="Ma wishlist Pop Mart" />}<Btn onClick={close}>Fermer</Btn></Btns>
    </BottomSheet>
  )
}

function Ask({ title, lines, merge, replace, replaceWarn }: { title: string; lines: string[]; merge: () => void; replace: () => void; replaceWarn: string }) {
  const [confirm, setConfirm] = useState(false)
  const close = () => useUi.getState().show(null)
  return (
    <BottomSheet open onClose={close} title={title}>
      {lines.map((l) => <P key={l}>{l}</P>)}
      {confirm && <P warn>{replaceWarn}</P>}
      <Btns>
        {!confirm && <Btn primary onClick={merge}>Fusionner</Btn>}
        <Btn onClick={() => (confirm ? replace() : setConfirm(true))}>{confirm ? 'Oui, remplacer' : 'Remplacer'}</Btn>
        <Btn onClick={close}>Annuler</Btn>
      </Btns>
    </BottomSheet>
  )
}

const toRefs = (items: ImageRef[]) => items.map((i) => ({ src: i.src, id: i.id, name: i.name }))

// Collection reçue par QR #c= : « Remplacer » conserve les figurines perso
export function AskImportSheet({ items, ignored }: { items: ImageRef[]; ignored: number }) {
  const st = useStore.getState()
  const ui = useUi.getState()
  const np = new Set(items.map((i) => i.id)).size
  const skipped = ignored ? ` · ${ignored} ignorée(s) (produit inconnu de ce catalogue)` : ''
  const nCat = st.collection.filter((c) => !c.custom).length
  const apply = (mode: 'merge' | 'replace') => {
    const own = st.collection.filter((c) => c.custom)
    const fresh = (l: ImageRef[]) => l.map((i) => ({ ...i, qty: 1 }))
    const has = (s: string) => st.collection.some((c) => c.src === s)
    st.setData({ collection: mode === 'merge' ? [...st.collection, ...fresh(items.filter((i) => !has(i.src)))] : [...own, ...fresh(items)] })
    ui.setView('mine')
    if (ignored && mode === 'replace' && !nCat) ui.notice('Collection importée', `${items.length} image(s)` + skipped)
    else ui.show(null)
  }
  useEffect(() => { if (items.length && !nCat) apply('replace') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return <BottomSheet open onClose={() => ui.show(null)} title="Collection vide"><P>{'Aucune image reconnue dans ce lien.' + skipped}</P><Btns><Btn primary onClick={() => ui.show(null)}>Fermer</Btn></Btns></BottomSheet>
  if (!nCat) return null
  return <Ask title="Collection reçue" lines={[`${items.length} image(s) · ${np} produit(s)` + skipped, `Vous avez déjà ${nCat} image(s) du catalogue dans votre collection.`]}
    merge={() => apply('merge')} replace={() => apply('replace')} replaceWarn={`Remplacer vos ${nCat} image(s) du catalogue par celles reçues ? Vos figurines perso sont conservées.`} />
}

// Wishlist reçue par QR #w=
export function AskWishSheet({ items, ignored }: { items: ImageRef[]; ignored: number }) {
  const st = useStore.getState()
  const ui = useUi.getState()
  const np = new Set(items.map((i) => i.id)).size
  const skipped = ignored ? ` · ${ignored} ignorée(s) (produit inconnu de ce catalogue)` : ''
  const apply = (mode: 'merge' | 'replace') => {
    const mine = new Set(st.wishlist.map((w) => w.src))
    const list = toRefs(items)
    st.setData({ wishlist: mode === 'replace' ? list : [...st.wishlist, ...list.filter((i) => !mine.has(i.src))] })
    ui.setView('wish')
    if (ignored && !st.wishlist.length) ui.notice('Wishlist importée', `${items.length} image(s)` + skipped)
    else ui.show(null)
  }
  useEffect(() => { if (items.length && !st.wishlist.length) apply('replace') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return <BottomSheet open onClose={() => ui.show(null)} title="Wishlist vide"><P>{'Aucune image reconnue dans ce lien.' + skipped}</P><Btns><Btn primary onClick={() => ui.show(null)}>Fermer</Btn></Btns></BottomSheet>
  if (!st.wishlist.length) return null
  const owned = items.filter((i) => st.collection.some((c) => c.src === i.src)).length
  return <Ask title="Wishlist reçue"
    lines={[`${items.length} image(s) · ${np} produit(s)` + skipped, `Vous avez déjà ${st.wishlist.length} souhait(s).` + (owned ? ` ${owned} image(s) reçue(s) sont déjà dans votre collection (elles seront signalées).` : '')]}
    merge={() => apply('merge')} replace={() => apply('replace')} replaceWarn={`Remplacer vos ${st.wishlist.length} souhait(s) par ceux reçus ?`} />
}

// Partage chiffré reçu (#s=) : téléchargement, déchiffrement, puis le même dialogue que la sauvegarde par fichier
export function ImportShareSheet({ cat, id, keyB64 }: { cat: Catalog; id: string; keyB64: string }) {
  const [status, setStatus] = useState('Téléchargement…')
  const [backup, setBackup] = useState<ReturnType<typeof parseBackupText> | null>(null)
  const ran = useRef(false)
  useEffect(() => {
    if (ran.current) return
    ran.current = true
    ;(async () => {
      const ui = useUi.getState()
      try {
        if (!SHARE_ID_RE.test(id) || !SHARE_KEY_RE.test(keyB64)) throw new Error('Lien invalide')
        if (!Exchange.configured) throw new Error("Le partage en ligne n'est pas disponible dans cette version de l'appli.")
        let data: string | null
        try { data = await Exchange.getShare(id) } catch { throw new Error('Impossible de joindre le serveur de partage (hors ligne ?).') }
        if (!data) throw new Error('Ce partage a expiré ou a été arrêté.')
        setStatus('Déchiffrement…')
        setBackup(parseBackupText(cat, await decryptShare(data, keyB64)))
      } catch (e) { ui.notice('Import impossible', (e as Error).message || 'Lien invalide') }
    })()
  }, [cat, id, keyB64])
  if (backup) return <AskBackupSheet backup={backup} />
  return <BottomSheet open onClose={() => useUi.getState().show(null)} title="Collection reçue"><P>{status}</P></BottomSheet>
}

