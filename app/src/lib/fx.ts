import gsap from 'gsap'
import { Flip } from 'gsap/Flip'

gsap.registerPlugin(Flip)

// Toutes les animations passent par ici ; la logique métier n'en dépend jamais.
// prefers-reduced-motion : aucune animation, tous les parcours restent identiques.
const ok = () => !matchMedia('(prefers-reduced-motion: reduce)').matches
const CLEAR = 'transform,opacity,visibility'

export const fx = {
  /** Apparition en cascade des premiers éléments d'une grille. */
  cardsIn(els: Element[]) {
    if (ok() && els.length)
      gsap.from(els.slice(0, 16), { y: 28, scale: 0.94, autoAlpha: 0, stagger: { each: 0.04, amount: 0.45 }, duration: 0.5, ease: 'power3.out', clearProps: CLEAR })
  },
  /** Glissement d'une vue (détail à l'ouverture : x>0, retour : x<0). */
  slideIn(el: Element, x = 40) {
    if (ok()) gsap.from(el, { x, autoAlpha: 0, duration: 0.35, ease: 'power3.out', clearProps: CLEAR })
  },
  pulse(el: Element | null) {
    if (el && ok()) gsap.fromTo(el, { scale: 0.95 }, { scale: 1, duration: 0.7, ease: 'elastic.out(1,.4)', clearProps: 'transform' })
  },
  /** Bouton + / ✓ : rebond et onde à l'ajout. */
  pop(btn: HTMLElement | null, on: boolean) {
    if (!btn || !ok()) return
    gsap.fromTo(btn, { scale: 0.5 }, { scale: 1, duration: 0.55, ease: 'back.out(3)', clearProps: 'transform' })
    if (!on) return
    const ring = document.createElement('span')
    ring.className = 'pointer-events-none absolute inset-0 rounded-full border-[3px] border-primary'
    btn.append(ring)
    gsap.fromTo(ring, { scale: 0.8, opacity: 0.9 }, { scale: 2.2, opacity: 0, duration: 0.6, ease: 'power2.out', onComplete: () => ring.remove() })
  },
  /** L'image s'envole vers la cible (onglet Collection), puis le compteur rebondit. */
  fly(from: Element | null, to: Element | null, done?: () => void) {
    if (!from || !to || !ok()) return done?.()
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect()
    const c = from.cloneNode(true) as HTMLElement
    Object.assign(c.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', margin: '0', zIndex: '60', pointerEvents: 'none', borderRadius: '18px', objectFit: 'cover' })
    document.body.append(c)
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2)
    gsap.timeline({ onComplete: () => { c.remove(); done?.() } })
      .to(c, { scale: 0.15, duration: 0.7, ease: 'power2.in' }, 0)
      .to(c, { x: dx, duration: 0.7, ease: 'power1.inOut' }, 0)
      .to(c, { y: dy, duration: 0.7, ease: 'power3.in' }, 0)
      .to(c, { opacity: 0.3, duration: 0.2 }, 0.5)
  },
  bump(el: Element | null) {
    if (el && ok()) gsap.fromTo(el, { scale: 1.8 }, { scale: 1, duration: 0.6, ease: 'elastic.out(1,.4)' })
  },
  /** Suppression : la carte se réduit, puis `done` retire l'élément ; la grille se réorganise (Flip). */
  remove(el: HTMLElement | null, grid: HTMLElement | null, done: () => void) {
    if (!el || !ok()) return done()
    gsap.to(el, {
      scale: 0.5, rotation: -6, autoAlpha: 0, duration: 0.28, ease: 'power2.in',
      onComplete: () => {
        const state = grid ? Flip.getState(grid.children) : null
        done()
        // le DOM est mis à jour par React au rendu suivant
        if (state) requestAnimationFrame(() => requestAnimationFrame(() => Flip.from(state, { duration: 0.45, ease: "power3.out" })))
      },
    })
  },
  fadeUp(el: Element | null) {
    if (el && ok()) gsap.from(el, { y: 16, autoAlpha: 0, duration: 0.4, ease: 'power2.out', clearProps: CLEAR })
  },
}
