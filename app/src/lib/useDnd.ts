import { useEffect, type RefObject } from 'react'
import { useStore } from './store'
import { useUi } from './ui'
import { createFolderFrom } from '@/sheets/FolderSheets'

// Glisser-déposer par événements pointer (le DnD HTML5 est peu fiable sur iOS).
// Souris : glisser dès 6 px. Tactile : appui long (450 ms, entre en sélection) puis glisser.
// Racine : sur une image => nouveau dossier, sur un dossier => déplacer ; dans un dossier : sur « Retour » => racine.
type Target = { type: 'root' | 'folder' | 'item'; id?: string; src?: string; el: Element }
interface Drag {
  el: HTMLElement; pid: number; x0: number; y0: number; x: number; y: number
  mode: 'wait' | 'armed' | 'drag'; touch: boolean; timer?: number
  srcs: string[]; ghost?: HTMLElement; scroller?: number; target?: Target | null
}

export function useDnd(grid: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const g = grid.current
    if (!g || !enabled) return
    let drag: Drag | null = null
    let suppress = false
    const swallow = () => { suppress = true; setTimeout(() => { suppress = false }, 80) }
    const allowed = () => !useUi.getState().input.trim()

    const targetAt = (x: number, y: number, d: Drag): Target | null => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-src], [data-folder], #folderBack')
      if (!el) return null
      if (el.id === 'folderBack') return { type: 'root', el }
      if (useUi.getState().folder) return null // pas de dossier dans un dossier
      if (el.dataset.folder) return { type: 'folder', id: el.dataset.folder, el }
      if (el.dataset.src && !d.srcs.includes(el.dataset.src)) return { type: 'item', src: el.dataset.src, el }
      return null
    }
    const mark = (d: Drag) => {
      const t = targetAt(d.x, d.y, d)
      if (t?.el !== d.target?.el) { d.target?.el.classList.remove('droptarget'); t?.el.classList.add('droptarget') }
      d.target = t
    }
    const move = (e: PointerEvent, d: Drag) => {
      d.x = e.clientX; d.y = e.clientY
      if (d.ghost) d.ghost.style.transform = `translate(${e.clientX - 48}px, ${e.clientY - 48}px)`
      mark(d)
    }
    const start = (e: PointerEvent, d: Drag) => {
      const src = d.el.dataset.src!
      const ui = useUi.getState()
      d.srcs = ui.selecting && ui.selected.includes(src) ? [...ui.selected] : [src]
      d.mode = 'drag'
      const ghost = document.createElement('div')
      ghost.className = 'fixed top-0 left-0 z-[70] size-24 pointer-events-none overflow-hidden rounded-2xl opacity-90 shadow-xl'
      const im = d.el.querySelector('img')
      if (im) { const c = im.cloneNode() as HTMLImageElement; c.className = 'size-full object-cover'; ghost.append(c) }
      if (d.srcs.length > 1) {
        const n = document.createElement('span')
        n.textContent = String(d.srcs.length)
        n.className = 'absolute right-1 bottom-1 min-w-6 rounded-full bg-primary px-1.5 text-center text-sm font-bold text-primary-foreground'
        ghost.append(n)
      }
      document.body.append(ghost)
      d.ghost = ghost
      d.el.classList.add('opacity-40')
      document.body.classList.add('dragging')
      navigator.vibrate?.(10)
      move(e, d)
      d.scroller = window.setInterval(() => {
        const top = document.getElementById('topbar')?.getBoundingClientRect().bottom ?? 0
        if (d.y < top + 40) scrollBy(0, -14); else if (d.y > innerHeight - 110) scrollBy(0, 14)
        mark(d)
      }, 16)
    }
    const drop = async (srcs: string[], t: Target) => {
      const ui = useUi.getState()
      if (t.type === 'folder' || t.type === 'root') { ui.setSelecting(false); useStore.getState().moveItems(srcs, t.type === 'folder' ? t.id! : null) }
      else if (await createFolderFrom([t.src!, ...srcs])) ui.setSelecting(false)
    }
    const end = (commit: boolean) => {
      const d = drag
      if (!d) return
      drag = null
      clearTimeout(d.timer)
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onUp)
      if (d.mode === 'drag') {
        clearInterval(d.scroller)
        d.ghost?.remove()
        d.el.classList.remove('opacity-40')
        d.target?.el.classList.remove('droptarget')
        document.body.classList.remove('dragging')
        swallow()
        if (commit && d.target) drop(d.srcs, d.target)
      } else if (d.mode === 'armed') swallow()
    }
    const longPress = () => {
      if (!drag || drag.mode !== 'wait') return
      drag.mode = 'armed'
      navigator.vibrate?.(15)
      const ui = useUi.getState()
      const src = drag.el.dataset.src!
      if (!ui.selecting) ui.setSelecting(true)
      if (!useUi.getState().selected.includes(src)) ui.toggleSelect(src)
    }
    const onMove = (e: PointerEvent) => {
      const d = drag
      if (!d || e.pointerId !== d.pid) return
      const dist = Math.hypot(e.clientX - d.x0, e.clientY - d.y0)
      if (d.mode === 'wait') {
        if (d.touch) { if (dist > 8) end(false) } // le doigt fait défiler : pas un appui long
        else if (dist > 6 && allowed()) start(e, d)
      } else if (d.mode === 'armed') { if (dist > 8 && allowed()) start(e, d) }
      else move(e, d)
    }
    const onUp = (e: PointerEvent) => { if (drag && e.pointerId === drag.pid) end(e.type === 'pointerup') }
    const onDown = (e: PointerEvent) => {
      if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return
      const el = (e.target as Element).closest<HTMLElement>('[data-src]')
      if (!el || (e.target as Element).closest('button[data-nodrag], [data-nodrag]')) return
      drag = { el, pid: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mode: 'wait', touch: e.pointerType !== 'mouse', srcs: [] }
      if (drag.touch) drag.timer = window.setTimeout(longPress, 450)
      addEventListener('pointermove', onMove)
      addEventListener('pointerup', onUp)
      addEventListener('pointercancel', onUp)
    }
    // une fois l'appui long déclenché, le doigt ne doit plus faire défiler la page
    const onTouchMove = (e: TouchEvent) => { if (drag && drag.mode !== 'wait' && e.cancelable) e.preventDefault() }
    const onClick = (e: MouseEvent) => { if (suppress) { e.preventDefault(); e.stopPropagation() } }
    const onCtx = (e: Event) => { if (matchMedia('(pointer: coarse)').matches && (e.target as Element).closest('[data-src]')) e.preventDefault() }
    g.addEventListener('pointerdown', onDown)
    g.addEventListener('touchmove', onTouchMove, { passive: false })
    g.addEventListener('click', onClick, true)
    g.addEventListener('contextmenu', onCtx)
    return () => {
      end(false)
      g.removeEventListener('pointerdown', onDown)
      g.removeEventListener('touchmove', onTouchMove)
      g.removeEventListener('click', onClick, true)
      g.removeEventListener('contextmenu', onCtx)
    }
  }, [grid, enabled])
}
