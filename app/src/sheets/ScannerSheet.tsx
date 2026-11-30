import { useEffect, useRef, useState } from 'react'
import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import type { Catalog } from '@/lib/catalog'
import { BARCODE_RE, findByBarcode, importFromText } from '@/lib/importer'
import { useUi } from '@/lib/ui'

const HELP = "Visez le code-barres d'un produit (pour le retrouver dans le catalogue) ou le QR code d'une collection. Si la lecture échoue : rapprochez-vous, ou saisissez le code / collez le lien ci-dessous."

type BD = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
declare const BarcodeDetector: { new (o: { formats: string[] }): BD; getSupportedFormats: () => Promise<string[]> }

// Scanner intégré : caméra arrière (HTTPS requis). BarcodeDetector natif s'il sait lire les formats (Chrome Android),
// sinon jsQR (QR) et ZXing (codes-barres), chargés à la demande. Le flux caméra est toujours arrêté à la fermeture.
export function ScannerSheet({ cat }: { cat: Catalog }) {
  const video = useRef<HTMLVideoElement>(null)
  const [msg, setMsg] = useState(HELP)
  const [text, setText] = useState('')
  const close = () => useUi.getState().show(null)
  const go = (v: string) => { v = v.trim(); if (!v) return; if (BARCODE_RE.test(v)) findByBarcode(cat, v); else importFromText(cat, v) }

  useEffect(() => {
    let stream: MediaStream | null = null
    let dead = false
    const stop = () => { dead = true; stream?.getTracks().forEach((t) => t.stop()); stream = null }
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      } catch {
        return setMsg("Caméra indisponible ou refusée. Collez le lien de partage ci-dessous, ou scannez le QR avec l'appareil photo du téléphone.")
      }
      if (dead) { stream.getTracks().forEach((t) => t.stop()); return }
      // la feuille est montée dans un portail : on attend que la vidéo existe
      let v = video.current
      for (let i = 0; !v && i < 20; i++) { await new Promise((r) => setTimeout(r, 50)); v = video.current }
      if (!v || dead) { stop(); return }
      v.srcObject = stream
      await v.play().catch(() => {})

      // BarcodeDetector peut exister sans savoir tout lire (Chrome sur Windows) : on vérifie les formats
      let supported: string[] = []
      if ('BarcodeDetector' in window) { try { supported = await BarcodeDetector.getSupportedFormats() } catch { /* aucun */ } }
      const formats = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e'].filter((f) => supported.includes(f))
      const nativeQr = formats.includes('qr_code'), nativeCodes = formats.some((f) => f !== 'qr_code')
      const det = formats.length ? new BarcodeDetector({ formats }) : null
      let jsQR: ((d: Uint8ClampedArray, w: number, h: number, o?: object) => { data: string } | null) | null = null
      let zxing: ((c: HTMLCanvasElement) => string | undefined) | null = null
      if (!nativeQr) { try { jsQR = (await import('jsqr')).default } catch { /* hors ligne */ } }
      if (!nativeCodes) {
        setMsg('Chargement du lecteur de codes-barres…')
        try {
          const Z = await import('@zxing/library')
          const hints = new Map()
          hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E])
          hints.set(Z.DecodeHintType.TRY_HARDER, true)
          const reader = new Z.MultiFormatReader()
          reader.setHints(hints)
          zxing = (c) => { try { return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)))).getText() } catch { return undefined } }
        } catch { /* hors ligne */ }
      }
      if (dead) return
      if (!det && !jsQR && !zxing) return setMsg('Décodeur indisponible (hors ligne ?). Saisissez le code-barres ou collez le lien de partage ci-dessous.')
      setMsg(zxing || nativeCodes ? HELP : 'Lecteur de codes-barres indisponible (hors ligne ?) : saisissez le code ci-dessous (ou tapez-le dans la recherche). Les QR codes restent lisibles.')

      const el = v
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })!
      let frame = 0
      const detect = async () => {
        const hit = det && (await det.detect(el))[0]?.rawValue
        const useJs = !!jsQR && !nativeQr
        if (hit || (!useJs && !zxing)) return hit || undefined
        const k = Math.min(1, 1280 / el.videoWidth)
        canvas.width = Math.round(el.videoWidth * k); canvas.height = Math.round(el.videoHeight * k)
        ctx.drawImage(el, 0, 0, canvas.width, canvas.height)
        // un seul décodeur logiciel par image, en alternance, pour ne pas saturer le processeur du téléphone
        if (zxing && (!useJs || frame++ % 2 === 0)) return zxing(canvas)
        const d = ctx.getImageData(0, 0, canvas.width, canvas.height)
        return jsQR!(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' })?.data ?? undefined
      }
      const tick = async () => {
        if (dead) return
        if (el.readyState >= 2 && el.videoWidth) {
          let t: string | undefined
          try { t = await detect() } catch { /* image suivante */ }
          if (dead) return
          if (t && BARCODE_RE.test(t)) { stop(); findByBarcode(cat, t); return }
          if (t && /#[cswpt]=/.test(t)) { stop(); importFromText(cat, t); return }
          if (t) setMsg("Ce code n'est ni un code-barres produit ni une collection, wishlist ou transfert Pop Mart.")
        }
        requestAnimationFrame(tick)
      }
      tick()
    })()
    return stop
  }, [cat])

  return (
    <BottomSheet open onClose={close} title="Scanner">
      <video ref={video} playsInline muted className="aspect-square w-full rounded-[14px] bg-black object-cover" />
      <P>{msg}</P>
      <label className="grid gap-1 text-sm font-medium">Ou saisissez un code-barres, ou collez le lien de partage
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(text) }}
          autoComplete="off" placeholder="https://…/#…  ou  6923886168562"
          className="h-12 w-full rounded-[14px] border-[1.5px] bg-card px-4 text-base outline-none focus:ring-2 focus:ring-ring" />
      </label>
      <Btns><Btn primary onClick={() => go(text)}>Importer le lien</Btn><Btn onClick={close}>Fermer</Btn></Btns>
    </BottomSheet>
  )
}
