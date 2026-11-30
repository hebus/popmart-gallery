import { useEffect, useState } from 'react'
import { Btn, Btns } from '@/components/BottomSheet'
import { fx } from '@/lib/fx'

// Invitation à installer l'appli (mobile uniquement, jamais si déjà installée). Un refus est mémorisé 14 jours.
const KEY = 'popmart-install-dismissed'
interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
const dismissedRecently = () => { try { return Date.now() - Number(localStorage.getItem(KEY)) < 14 * 864e5 } catch { return false } }
const remember = () => { try { localStorage.setItem(KEY, String(Date.now())) } catch { /* ignoré */ } }

export function InstallBanner() {
  const [mode, setMode] = useState<'android' | 'ios' | null>(null)
  const [ev, setEv] = useState<InstallEvent | null>(null)

  useEffect(() => {
    const touch = matchMedia('(pointer: coarse)').matches
    let timer = 0
    const show = (m: 'android' | 'ios') => { if (!standalone() && !dismissedRecently()) setMode(m) }
    const onPrompt = (e: Event) => { e.preventDefault(); setEv(e as InstallEvent); if (touch) timer = window.setTimeout(() => show('android'), 3000) }
    const onInstalled = () => { setEv(null); setMode(null) }
    addEventListener('beforeinstallprompt', onPrompt)
    addEventListener('appinstalled', onInstalled)
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    if (ios && touch) timer = window.setTimeout(() => show('ios'), 3000)
    return () => { clearTimeout(timer); removeEventListener('beforeinstallprompt', onPrompt); removeEventListener('appinstalled', onInstalled) }
  }, [])

  useEffect(() => { if (mode) fx.fadeUp(document.getElementById('install')) }, [mode])
  if (!mode) return null
  const hide = (r: boolean) => { if (r) remember(); setMode(null) }
  return (
    <div id="install" role="region" aria-label="Installer l'application"
      className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 mx-auto grid max-w-[440px] gap-3 rounded-[18px] border-[1.5px] bg-card p-4 shadow-lg">
      <div className="flex items-center gap-3">
        <img src="./icons/icon-192.png" alt="" className="size-12 shrink-0 rounded-xl" />
        <div>
          <b className="block font-heading text-base">Installer Pop Mart</b>
          <p className="m-0 text-sm text-muted-foreground">{mode === 'ios' ? "Touchez Partager (le carré avec une flèche), puis « Sur l'écran d'accueil »." : "Ajoutez l'appli à votre écran d'accueil : accès rapide, et utilisable hors ligne."}</p>
        </div>
      </div>
      <Btns>
        {mode === 'ios' ? <Btn primary onClick={() => hide(true)}>Compris</Btn> : (
          <>
            <Btn primary onClick={async () => {
              if (!ev) return hide(false)
              ev.prompt()
              const { outcome } = await ev.userChoice
              setEv(null); hide(outcome !== 'accepted')
            }}>Installer</Btn>
            <Btn onClick={() => hide(true)}>Plus tard</Btn>
          </>
        )}
      </Btns>
    </div>
  )
}
