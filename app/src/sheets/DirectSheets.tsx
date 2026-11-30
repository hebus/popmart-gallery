import { useEffect, useMemo, useRef, useState } from 'react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { parseBackupText } from '@/lib/backup'
import type { Catalog } from '@/lib/catalog'
import { P2P_CANCELLED, connect, directUnavailable, hex, newKey, pct, receiveAll, sendAll } from '@/lib/p2p'
import { BASE_URL } from '@/lib/share'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { AskBackupSheet } from './BackupSheets'
import { LinkButtons, Qr } from './ShareSheets'

export function DirectMenuSheet() {
  const ui = useUi.getState()
  return (
    <BottomSheet open onClose={() => ui.show(null)} title="Transfert vers un autre appareil">
      <P>Les deux appareils se connectent directement, sans limite de taille ni de durée de lien : photos en pleine qualité, dossiers et wishlist, chiffrés de bout en bout, sans rien stocker en ligne. Gardez les deux écrans ouverts pendant le transfert.</P>
      <Btns>
        <Btn primary onClick={() => ui.show({ kind: 'directSend' })}>Envoyer ma collection</Btn>
        <Btn onClick={() => ui.show({ kind: 'scanner' })}>Recevoir (scanner le QR)</Btn>
        <Btn onClick={() => ui.show(null)}>Fermer</Btn>
      </Btns>
    </BottomSheet>
  )
}

// Fermer la fenêtre (Annuler, fond, Échap) interrompt tout : l'AbortController est annulé au démontage
function useAbort() {
  const ac = useMemo(() => new AbortController(), [])
  useEffect(() => () => ac.abort(), [ac])
  return ac.signal
}

export function DirectSendSheet({ cat }: { cat: Catalog }) {
  const ui = useUi.getState()
  const signal = useAbort()
  const why = directUnavailable()
  const empty = !useStore.getState().collection.length && !useStore.getState().folders.length
  const [room] = useState(hex(16))
  const [key] = useState(newKey())
  const link = `${BASE_URL}#p=${room}.${key}`
  const [status, setStatus] = useState('Connexion au service…')
  const [done, setDone] = useState<number | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (why || empty || started.current) return
    started.current = true
    let peer: { dc: RTCDataChannel; close: () => void } | undefined
    ;(async () => {
      try {
        peer = await connect('send', room, key, { signal, onState: setStatus })
        setStatus('Connecté : préparation des photos…')
        const bytes = await sendAll(cat, peer.dc, {
          signal,
          onPrepare: (i, n) => setStatus(`Préparation des photos : ${i}/${n}`),
          onProgress: (n, total) => setStatus(`Envoi : ${pct(n, total)} (${(total / 1048576).toFixed(1)} Mo)`),
        })
        setDone(bytes)
      } catch (e) { if (e !== P2P_CANCELLED) ui.notice('Transfert impossible', (e as Error).message || 'Erreur inconnue') }
      finally { setTimeout(() => peer?.close(), 1500) }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => ui.show(null)
  if (why) return <BottomSheet open onClose={close} title="Transfert direct indisponible"><P>{why}</P><Btns><Btn primary onClick={close}>Fermer</Btn></Btns></BottomSheet>
  if (empty) return <BottomSheet open onClose={close} title="Collection vide"><P>Il n'y a rien à envoyer.</P><Btns><Btn primary onClick={close}>Fermer</Btn></Btns></BottomSheet>
  if (done !== null) {
    return (
      <BottomSheet open onClose={close} title="Transfert terminé">
        <P>✓ Collection envoyée ({(done / 1048576).toFixed(1)} Mo). L'autre appareil propose maintenant de fusionner ou de remplacer.</P>
        <Btns><Btn primary onClick={close}>Fermer</Btn></Btns>
      </BottomSheet>
    )
  }
  return (
    <BottomSheet open onClose={close} title="Envoyer à un autre appareil">
      <Qr link={link} />
      <P>Sur l'autre appareil : ouvrez Pop Mart, touchez l'icône de transfert puis « Recevoir », et scannez ce code (ou ouvrez le lien avec l'appareil photo). Gardez cet écran ouvert jusqu'à la fin.</P>
      <P warn>{status}</P>
      <P>Un serveur STUN public (Google) aide à trouver le chemin réseau : il voit l'adresse IP des appareils, jamais vos données. Fonctionne mieux sur le même Wi-Fi.</P>
      <Btns><LinkButtons link={link} title="Recevoir ma collection Pop Mart" /><Btn onClick={close}>Annuler</Btn></Btns>
    </BottomSheet>
  )
}

export function DirectReceiveSheet({ cat, room, keyB64 }: { cat: Catalog; room: string; keyB64: string }) {
  const ui = useUi.getState()
  const signal = useAbort()
  const why = directUnavailable()
  const [status, setStatus] = useState('Connexion…')
  const [backup, setBackup] = useState<ReturnType<typeof parseBackupText> | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (why || started.current) return
    started.current = true
    let peer: { dc: RTCDataChannel; close: () => void } | undefined
    ;(async () => {
      try {
        peer = await connect('recv', room, keyB64, { signal, onState: setStatus })
        setStatus('Connecté : réception…')
        const { text, ack } = await receiveAll(peer.dc, { signal, onProgress: (n, total) => setStatus(`Réception : ${pct(n, total)} (${(total / 1048576).toFixed(1)} Mo)`) })
        setStatus('Vérification…')
        let parsed
        try { parsed = parseBackupText(cat, text) } catch (e) { ack(false); throw e }
        ack(true)
        setBackup(parsed)
      } catch (e) { if (e !== P2P_CANCELLED) ui.notice('Réception impossible', (e as Error).message || 'Erreur inconnue') }
      finally { setTimeout(() => peer?.close(), 2000) }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (backup) return <AskBackupSheet backup={backup} />
  const close = () => ui.show(null)
  if (why) return <BottomSheet open onClose={close} title="Transfert direct indisponible"><P>{why}</P><Btns><Btn primary onClick={close}>Fermer</Btn></Btns></BottomSheet>
  return <BottomSheet open onClose={close} title="Réception depuis un autre appareil"><P>{status}</P><Btns><Btn onClick={close}>Annuler</Btn></Btns></BottomSheet>
}
