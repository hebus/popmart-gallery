import { useEffect, useRef, useState } from 'react'
import { Camera, Image as ImageIcon } from 'lucide-react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { ProductImage } from '@/components/ProductImage'
import { MAX_CUSTOM } from '@/lib/backup'
import { newId, photoStore, processPhoto, storageError } from '@/lib/photos'
import { useStore, type ColItem } from '@/lib/store'
import { useUi } from '@/lib/ui'

const field = 'h-12 w-full rounded-[14px] border-[1.5px] bg-card px-4 text-base outline-none focus:ring-2 focus:ring-ring'

// Ajout / modification d'une figurine perso (absente du catalogue) : photo (appareil ou galerie), nom, note, quantité.
// La photo reste sur l'appareil : réduite à 1024 px et ré-encodée (EXIF et GPS supprimés).
export function FigureSheet({ existing, preset = '' }: { existing?: ColItem; preset?: string }) {
  const [name, setName] = useState(existing?.name ?? preset)
  const [note, setNote] = useState(existing?.note ?? '')
  const [qty, setQty] = useState(String(existing?.qty ?? 1))
  const [blob, setBlob] = useState<Blob | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const cam = useRef<HTMLInputElement>(null), gal = useRef<HTMLInputElement>(null)
  const ui = useUi.getState()
  const close = () => ui.show(null)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const onFile = async (inp: HTMLInputElement) => {
    const f = inp.files?.[0]
    inp.value = ''
    if (!f) return
    setErr(''); setBusy(true)
    try {
      const b = await processPhoto(f)
      setBlob(b)
      setPreview(URL.createObjectURL(b))
    } catch (e) { setErr((e as Error).message || 'Impossible de lire cette photo.') }
    setBusy(false)
  }

  const canSave = !busy && !!name.trim() && !!(blob || existing)
  const save = async () => {
    const n = Math.min(99, Math.max(1, Math.floor(Number(qty)) || 1))
    setBusy(true); setErr('')
    const id = existing ? existing.src.slice(6) : newId()
    try { if (blob) await photoStore.put(id, blob) }
    catch (e) { console.error('photoStore.put', e); setBusy(false); return setErr(storageError(e)) }
    // la métadonnée n'est écrite qu'après la photo : en cas d'échec, rien n'est ajouté
    const st = useStore.getState()
    const patch = { name: name.trim(), note: note.trim() || undefined, qty: n }
    if (existing) st.updateCustom(existing.src, patch)
    else st.addCustom({ id, ...patch })
    navigator.storage?.persist?.().catch(() => {})
    close()
    ui.setView('mine')
  }

  if (!existing && useStore.getState().collection.filter((c) => c.custom).length >= MAX_CUSTOM) {
    return (
      <BottomSheet open onClose={close} title="Limite atteinte">
        <P>Vous ne pouvez pas ajouter plus de {MAX_CUSTOM} figurines perso.</P>
        <Btns><Btn primary onClick={close}>Fermer</Btn></Btns>
      </BottomSheet>
    )
  }

  return (
    <BottomSheet open onClose={close} title={existing ? 'Modifier ma figurine' : 'Ajouter une figurine'}>
      {/* aperçu carré cliquable : ouvre l'appareil photo, même si une photo est déjà visible */}
      <button type="button" aria-label="Prendre une photo" onClick={() => cam.current?.click()}
        className="relative aspect-square w-[min(100%,240px)] self-center overflow-hidden rounded-2xl bg-muted text-sm text-muted-foreground">
        {preview ? <img src={preview} alt="Aperçu" className="size-full object-cover" />
          : existing ? <ProductImage src={existing.src} alt={existing.name} className="size-full" />
          : <span className="flex flex-col gap-1.5 p-3"><b className="text-base text-foreground">Aucune photo</b>Touchez pour prendre une photo</span>}
        <span className="absolute right-2 bottom-2 flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Camera size={22} /></span>
      </button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.currentTarget)} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => onFile(e.currentTarget)} />
      <Btns><Btn onClick={() => gal.current?.click()}><ImageIcon size={20} /> Galerie</Btn></Btns>
      <label className="grid gap-1 text-sm font-medium">Nom (obligatoire)
        <input className={field} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Molly édition limitée" />
      </label>
      <label className="grid gap-1 text-sm font-medium">Note
        <input className={field} maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Série, état, où vous l'avez trouvée… (optionnel)" />
      </label>
      <label className="grid gap-1 text-sm font-medium">Quantité
        <input className={field} type="number" min={1} max={99} step={1} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <P>La photo reste sur cet appareil. Elle n'est envoyée (en miniature) que si vous proposez cette figurine à l'échange, après votre accord. Vider les données du site la supprime.</P>
      {err && <P warn>{err}</P>}
      <Btns><Btn primary disabled={!canSave} onClick={save}>{existing ? 'Enregistrer' : 'Ajouter'}</Btn><Btn onClick={close}>Annuler</Btn></Btns>
    </BottomSheet>
  )
}
