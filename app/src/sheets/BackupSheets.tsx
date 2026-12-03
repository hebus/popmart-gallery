import { useEffect, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { applyBackup, exportBackup, readBackup, type ParsedBackup } from '@/lib/backup'
import type { Catalog } from '@/lib/catalog'
import { reconcileGuard } from '@/lib/exstore'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { useT } from '@/i18n'

// Fenêtre « Sauvegarde » : exporter / importer un fichier (seul moyen de transférer les figurines perso avec photos)
export function BackupSheet({ cat }: { cat: Catalog }) {
  const { t } = useT()
  const collection = useStore((s) => s.collection)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const ui = useUi.getState()
  const nCustom = collection.filter((c) => c.custom).length

  const onFile = async () => {
    const f = file.current?.files?.[0]
    if (file.current) file.current.value = ''
    if (!f) return
    setStatus(t('backup.reading'))
    try { ui.show({ kind: 'askBackup', backup: await readBackup(cat, f) }) }
    catch (e) { ui.notice(t('backup.importFailed'), (e as Error).message || t('backup.unreadable')) }
  }
  const exp = async () => {
    setBusy(true); setStatus(t('backup.preparing'))
    try {
      const { count, missing } = await exportBackup(cat)
      setStatus(t('backup.downloaded', { n: count }) + (missing ? ' ' + t('backup.missingPhotos', { n: missing }) : ''))
    } catch (e) { setStatus(t('backup.exportFailed', { name: (e as Error)?.name || t('backup.errorWord') })) }
    setBusy(false)
  }
  return (
    <BottomSheet open onClose={() => ui.show(null)} title={t('backup.title')}>
      <P>{t('backup.intro')}</P>
      <P>{nCustom ? t('backup.summaryCustom', { items: t('common.items', { n: collection.length }), n: nCustom }) : t('backup.summary', { items: t('common.items', { n: collection.length }) })}</P>
      <Btns>
        <Btn primary disabled={busy} onClick={exp}><Download size={20} /> {t('backup.export')}</Btn>
        <Btn onClick={() => file.current?.click()}><Upload size={20} /> {t('backup.import')}</Btn>
        <Btn onClick={() => ui.show(null)}>{t('common.close')}</Btn>
      </Btns>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={onFile} />
      {status && <P>{status}</P>}
    </BottomSheet>
  )
}

// Sauvegarde reçue (fichier, partage chiffré) : collection vide = import direct, sinon Fusionner / Remplacer / Annuler
export function AskBackupSheet({ backup: b, note }: { backup: ParsedBackup; note?: string }) {
  const { t } = useT()
  const collection = useStore((s) => s.collection)
  const [progress, setProgress] = useState<string | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const started = useRef(false)
  const ui = useUi.getState()
  const total = b.catalog.length + b.custom.length + (b.wish?.length ?? 0)

  const run = async (mode: 'merge' | 'replace') => {
    if (started.current) return
    started.current = true
    setProgress(t('backup.preparingShort'))
    // import d'un profil : les annonces sont déjà celles du profil récupéré, la collection importée ne doit pas les réconcilier
    if (note) reconcileGuard.enabled = false
    let r
    try { r = await applyBackup(b, mode, setProgress) } finally { reconcileGuard.enabled = true }
    ui.setView('mine')
    const skipped = r.skipped ? t('backup.skipped', { n: r.skipped }) : ''
    if (note) ui.notice(t('backup.profileRecovered'), `${note} ${t('backup.imported', { n: r.imported })}${skipped}`)
    else if (r.skipped) ui.notice(t('backup.importDone'), `${t('backup.imported', { n: r.imported })}${skipped}`)
    else ui.show(null)
  }

  // collection vide : import direct, sans question
  useEffect(() => { if (total && !useStore.getState().collection.length) run('replace') }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (progress) return <BottomSheet open onClose={() => {}} title={t('backup.importing')}><P>{progress}</P></BottomSheet>
  if (!total) return <BottomSheet open onClose={() => ui.show(null)} title={t('backup.emptyTitle')}><P>{t('backup.emptyText')}</P><Btns><Btn primary onClick={() => ui.show(null)}>{t('common.close')}</Btn></Btns></BottomSheet>
  if (!collection.length) return null

  const info = [t('backup.info.catalog', { n: b.catalog.length }), t('backup.custom', { n: b.custom.length }), b.wish?.length ? t('backup.info.wish', { n: b.wish.length }) : '', b.folders.length ? t('backup.info.folders', { n: b.folders.length }) : '', b.ignored ? t('backup.info.ignored', { n: b.ignored }) : ''].filter(Boolean).join(' · ')
  return (
    <BottomSheet open onClose={() => ui.show(null)} title={t('backup.received')}>
      <P>{info}</P>
      <P>{t('backup.alreadyHas', { items: t('common.items', { n: collection.length }) })}</P>
      {confirmReplace && <P warn>{t('backup.confirmReplace', { items: t('common.items', { n: collection.length }) })}</P>}
      <Btns>
        {!confirmReplace && <Btn primary onClick={() => run('merge')}>{t('backup.merge')}</Btn>}
        <Btn onClick={() => (confirmReplace ? run('replace') : setConfirmReplace(true))}>{confirmReplace ? t('backup.yesReplace') : t('backup.replace')}</Btn>
        <Btn onClick={() => ui.show(null)}>{t('common.cancel')}</Btn>
      </Btns>
    </BottomSheet>
  )
}
