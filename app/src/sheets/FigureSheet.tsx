import { useEffect, useRef, useState } from 'react'
import { Camera, Image as ImageIcon } from 'lucide-react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import { ProductImage } from '@/components/ProductImage'
import { MAX_CUSTOM } from '@/lib/backup'
import { newId, photoStore, processPhoto, storageError } from '@/lib/photos'
import { useStore, type ColItem } from '@/lib/store'
import { useUi } from '@/lib/ui'
import { useT } from '@/i18n'

const field = 'h-12 w-full rounded-[14px] border-[1.5px] bg-card px-4 text-base outline-none focus:ring-2 focus:ring-ring'

// Ajout / modification d'une figurine perso (absente du catalogue) : photo (appareil ou galerie), nom, note, quantité.
// La photo reste sur l'appareil : réduite à 1024 px et ré-encodée (EXIF et GPS supprimés).
export function FigureSheet({ existing, preset = '' }: { existing?: ColItem; preset?: string }) {
  const { t } = useT()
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
    } catch (e) { setErr((e as Error).message || t('figure.cannotRead')) }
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
      <BottomSheet open onClose={close} title={t('folder.limit.title')}>
        <P>{t('figure.limit.text', { max: MAX_CUSTOM })}</P>
        <Btns><Btn primary onClick={close}>{t('common.close')}</Btn></Btns>
      </BottomSheet>
    )
  }

  return (
    <BottomSheet open onClose={close} title={existing ? t('figure.editTitle') : t('col.addFigure')}>
      {/* aperçu carré cliquable : ouvre l'appareil photo, même si une photo est déjà visible */}
      <button type="button" aria-label={t('figure.takePhoto')} onClick={() => cam.current?.click()}
        className="relative aspect-square w-[min(100%,240px)] self-center overflow-hidden rounded-2xl bg-muted text-sm text-muted-foreground">
        {preview ? <img src={preview} alt={t('figure.preview')} className="size-full object-cover" />
          : existing ? <ProductImage src={existing.src} alt={existing.name} className="size-full" />
          : <span className="flex flex-col gap-1.5 p-3"><b className="text-base text-foreground">{t('figure.noPhoto')}</b>{t('figure.tapToShoot')}</span>}
        <span className="absolute right-2 bottom-2 flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"><Camera size={22} /></span>
      </button>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.currentTarget)} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => onFile(e.currentTarget)} />
      <Btns><Btn onClick={() => gal.current?.click()}><ImageIcon size={20} /> {t('figure.gallery')}</Btn></Btns>
      <label className="grid gap-1 text-sm font-medium">{t('figure.name')}
        <input className={field} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('figure.namePlaceholder')} />
      </label>
      <label className="grid gap-1 text-sm font-medium">{t('figure.note')}
        <input className={field} maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('figure.notePlaceholder')} />
      </label>
      <label className="grid gap-1 text-sm font-medium">{t('figure.qty')}
        <input className={field} type="number" min={1} max={99} step={1} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      <P>{t('figure.privacy')}</P>
      {err && <P warn>{err}</P>}
      <Btns><Btn primary disabled={!canSave} onClick={save}>{existing ? t('common.save') : t('figure.add')}</Btn><Btn onClick={close}>{t('common.cancel')}</Btn></Btns>
    </BottomSheet>
  )
}
