import { useEffect, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { applyBackup, exportBackup, readBackup, type ParsedBackup } from '@/lib/backup'
import type { Catalog } from '@/lib/catalog'
import { reconcileGuard } from '@/lib/exstore'
import { useStore } from '@/lib/store'
import { useUi } from '@/lib/ui'

// Fenêtre « Sauvegarde » : exporter / importer un fichier (seul moyen de transférer les figurines perso avec photos)
export function BackupSheet({ cat }: { cat: Catalog }) {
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
    setStatus('Lecture du fichier…')
    try { ui.show({ kind: 'askBackup', backup: await readBackup(cat, f) }) }
    catch (e) { ui.notice('Import impossible', (e as Error).message || 'Fichier illisible.') }
  }
  const exp = async () => {
    setBusy(true); setStatus('Préparation du fichier…')
    try {
      const { count, missing } = await exportBackup(cat)
      setStatus(`Fichier téléchargé (${count} élément(s)).` + (missing ? ` ${missing} photo(s) introuvable(s) ignorée(s).` : ''))
    } catch (e) { setStatus(`Export impossible (${(e as Error)?.name || 'erreur'}).`) }
    setBusy(false)
  }
  return (
    <BottomSheet open onClose={() => ui.show(null)} title="Sauvegarde de la collection">
      <P>Un seul fichier avec vos images, vos quantités, votre wishlist et vos figurines perso (photos incluses). Importez-le sur un autre appareil ou après avoir vidé les données du navigateur.</P>
      <P>{nCustom ? `${collection.length} élément(s), dont ${nCustom} figurine(s) perso avec photo.` : `${collection.length} élément(s).`}</P>
      <Btns>
        <Btn primary disabled={busy} onClick={exp}><Download size={20} /> Exporter</Btn>
        <Btn onClick={() => file.current?.click()}><Upload size={20} /> Importer</Btn>
        <Btn onClick={() => ui.show(null)}>Fermer</Btn>
      </Btns>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={onFile} />
      {status && <P>{status}</P>}
    </BottomSheet>
  )
}

// Sauvegarde reçue (fichier, partage chiffré) : collection vide = import direct, sinon Fusionner / Remplacer / Annuler
export function AskBackupSheet({ backup: b, note }: { backup: ParsedBackup; note?: string }) {
  const collection = useStore((s) => s.collection)
  const [progress, setProgress] = useState<string | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const started = useRef(false)
  const ui = useUi.getState()
  const total = b.catalog.length + b.custom.length + (b.wish?.length ?? 0)

  const run = async (mode: 'merge' | 'replace') => {
    if (started.current) return
    started.current = true
    setProgress('Préparation…')
    // import d'un profil : les annonces sont déjà celles du profil récupéré, la collection importée ne doit pas les réconcilier
    if (note) reconcileGuard.enabled = false
    let r
    try { r = await applyBackup(b, mode, setProgress) } finally { reconcileGuard.enabled = true }
    ui.setView('mine')
    const skipped = r.skipped ? ` ${r.skipped} ignoré(s) (produit inconnu, photo illisible ou limite atteinte).` : ''
    if (note) ui.notice('Profil récupéré', `${note} ${r.imported} élément(s) importé(s).${skipped}`)
    else if (r.skipped) ui.notice('Import terminé', `${r.imported} élément(s) importé(s).${skipped}`)
    else ui.show(null)
  }

  // collection vide : import direct, sans question
  useEffect(() => { if (total && !useStore.getState().collection.length) run('replace') }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (progress) return <BottomSheet open onClose={() => {}} title="Import en cours…"><P>{progress}</P></BottomSheet>
  if (!total) return <BottomSheet open onClose={() => ui.show(null)} title="Sauvegarde vide"><P>Aucun élément reconnu dans ce fichier.</P><Btns><Btn primary onClick={() => ui.show(null)}>Fermer</Btn></Btns></BottomSheet>
  if (!collection.length) return null

  const info = `${b.catalog.length} image(s) du catalogue · ${b.custom.length} figurine(s) perso` + (b.wish?.length ? ` · ${b.wish.length} souhait(s)` : '') + (b.folders.length ? ` · ${b.folders.length} dossier(s)` : '') + (b.ignored ? ` · ${b.ignored} ignoré(s)` : '')
  return (
    <BottomSheet open onClose={() => ui.show(null)} title="Sauvegarde reçue">
      <P>{info}</P>
      <P>Votre collection contient déjà {collection.length} élément(s). Fusionner conserve vos quantités actuelles.</P>
      {confirmReplace && <P warn>Remplacer toute votre collection ({collection.length} élément(s)) par cette sauvegarde ?</P>}
      <Btns>
        {!confirmReplace && <Btn primary onClick={() => run('merge')}>Fusionner</Btn>}
        <Btn onClick={() => (confirmReplace ? run('replace') : setConfirmReplace(true))}>{confirmReplace ? 'Oui, remplacer' : 'Remplacer'}</Btn>
        <Btn onClick={() => ui.show(null)}>Annuler</Btn>
      </Btns>
    </BottomSheet>
  )
}
