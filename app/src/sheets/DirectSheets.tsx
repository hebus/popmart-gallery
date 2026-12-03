import { useEffect, useMemo, useRef, useState } from 'react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { parseBackupText } from '@/lib/backup'
import type { Catalog } from '@/lib/catalog'
import { P2P_CANCELLED, connect, directUnavailable, hex, newKey, pct, receiveAll, sendAll } from '@/lib/p2p'
import { BASE_URL } from '@/lib/share'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { t as tg, useT } from '@/i18n'
import { AskBackupSheet } from './BackupSheets'
import { LinkButtons, Qr } from './ShareSheets'

export function DirectMenuSheet() {
  const { t } = useT()
  const ui = useUi.getState()
  return (
    <BottomSheet open onClose={() => ui.show(null)} title={t('direct.menu.title')}>
      <P>{t('direct.menu.text')}</P>
      <Btns>
        <Btn primary onClick={() => ui.show({ kind: 'directSend' })}>{t('direct.menu.send')}</Btn>
        <Btn onClick={() => ui.show({ kind: 'scanner' })}>{t('direct.menu.receive')}</Btn>
        <Btn onClick={() => ui.show(null)}>{t('common.close')}</Btn>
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
  const { t } = useT()
  const ui = useUi.getState()
  const signal = useAbort()
  const why = directUnavailable()
  const empty = !useStore.getState().collection.length && !useStore.getState().folders.length
  const [room] = useState(hex(16))
  const [key] = useState(newKey())
  const link = `${BASE_URL}#p=${room}.${key}`
  const [status, setStatus] = useState(() => tg('direct.connectingService'))
  const [done, setDone] = useState<number | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (why || empty || started.current) return
    started.current = true
    let peer: { dc: RTCDataChannel; close: () => void } | undefined
    ;(async () => {
      try {
        peer = await connect('send', room, key, { signal, onState: setStatus })
        setStatus(tg('direct.connectedPreparing'))
        const bytes = await sendAll(cat, peer.dc, {
          signal,
          onPrepare: (i, n) => setStatus(tg('direct.preparing', { i, n })),
          onProgress: (n, total) => setStatus(tg('direct.sending', { pct: pct(n, total), mb: (total / 1048576).toFixed(1) })),
        })
        setDone(bytes)
      } catch (e) { if (e !== P2P_CANCELLED) ui.notice(tg('direct.sendFailed'), (e as Error).message || tg('direct.unknownError')) }
      finally { setTimeout(() => peer?.close(), 1500) }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => ui.show(null)
  if (why) return <BottomSheet open onClose={close} title={t('direct.unavailable')}><P>{why}</P><Btns><Btn primary onClick={close}>{t('common.close')}</Btn></Btns></BottomSheet>
  if (empty) return <BottomSheet open onClose={close} title={t('col.empty.title')}><P>{t('direct.nothingToSend')}</P><Btns><Btn primary onClick={close}>{t('common.close')}</Btn></Btns></BottomSheet>
  if (done !== null) {
    return (
      <BottomSheet open onClose={close} title={t('direct.done.title')}>
        <P>{t('direct.done.text', { mb: (done / 1048576).toFixed(1) })}</P>
        <Btns><Btn primary onClick={close}>{t('common.close')}</Btn></Btns>
      </BottomSheet>
    )
  }
  return (
    <BottomSheet open onClose={close} title={t('direct.send.title')}>
      <Qr link={link} />
      <P>{t('direct.send.text')}</P>
      <P warn>{status}</P>
      <P>{t('direct.stun')}</P>
      <Btns><LinkButtons link={link} title={t('direct.shareTitle')} /><Btn onClick={close}>{t('common.cancel')}</Btn></Btns>
    </BottomSheet>
  )
}

export function DirectReceiveSheet({ cat, room, keyB64 }: { cat: Catalog; room: string; keyB64: string }) {
  const { t } = useT()
  const ui = useUi.getState()
  const signal = useAbort()
  const why = directUnavailable()
  const [status, setStatus] = useState(() => tg('direct.connecting'))
  const [backup, setBackup] = useState<ReturnType<typeof parseBackupText> | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (why || started.current) return
    started.current = true
    let peer: { dc: RTCDataChannel; close: () => void } | undefined
    ;(async () => {
      try {
        peer = await connect('recv', room, keyB64, { signal, onState: setStatus })
        setStatus(tg('direct.connectedReceiving'))
        const { text, ack } = await receiveAll(peer.dc, { signal, onProgress: (n, total) => setStatus(tg('direct.receiving', { pct: pct(n, total), mb: (total / 1048576).toFixed(1) })) })
        setStatus(tg('direct.verifying'))
        let parsed
        try { parsed = parseBackupText(cat, text) } catch (e) { ack(false); throw e }
        ack(true)
        setBackup(parsed)
      } catch (e) { if (e !== P2P_CANCELLED) ui.notice(tg('direct.receiveFailed'), (e as Error).message || tg('direct.unknownError')) }
      finally { setTimeout(() => peer?.close(), 2000) }
    })()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (backup) return <AskBackupSheet backup={backup} />
  const close = () => ui.show(null)
  if (why) return <BottomSheet open onClose={close} title={t('direct.unavailable')}><P>{why}</P><Btns><Btn primary onClick={close}>{t('common.close')}</Btn></Btns></BottomSheet>
  return <BottomSheet open onClose={close} title={t('direct.receive.title')}><P>{status}</P><Btns><Btn onClick={close}>{t('common.cancel')}</Btn></Btns></BottomSheet>
}
