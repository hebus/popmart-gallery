import { norm } from './catalog'
import type { ColItem, Folder } from './store'

export const MAX_FOLDER_NAME = 40
export const MAX_FOLDERS = 200
const GENERIC_FIRST = new Set(['the', 'mega', 'pop', 'baby', 'twinkle', 'sweet']) // premiers mots trop courants pour nommer un dossier
const clip = (s: string) => s.trim().slice(0, MAX_FOLDER_NAME).trim()

// « <personnage> <série> » : nom du produit coupé avant « Series »
function seriesOf(name: string) {
  const s = name.replace(/[[<][^\]>]*[\]>]/g, ' ').replace(/\s+/g, ' ').trim()
  const m = /^(.*?)\s*[-–—]?\s*\bseries\b/i.exec(s)
  if (m && m[1].trim()) return m[1].trim()
  return s.split(/\s+[-–—×]\s+|\s+x\s+|\s+with\s+/i)[0].trim()
}

// Nom identique > plus long préfixe de mots commun > préfixe majoritaire ; '' si rien de fiable
export function suggestFolderName(items: ColItem[]) {
  const pool = items.some((c) => !c.custom) ? items.filter((c) => !c.custom) : items
  const names = pool.map((c) => seriesOf(c.name)).filter(Boolean)
  if (!names.length) return ''
  if (names.every((n) => norm(n) === norm(names[0]))) return clip(names[0])
  const words = names.map((n) => n.split(' '))
  let k = 0
  while (words.every((w) => w[k] && norm(w[k]) === norm(words[0][k]))) k++
  if (k >= 2 || (k === 1 && !GENERIC_FIRST.has(norm(words[0][0])))) return clip(words[0].slice(0, k).join(' '))
  for (const n of [2, 1]) {
    const count = new Map<string, [string, number]>()
    for (const w of words) {
      if (w.length < n || (n === 1 && GENERIC_FIRST.has(norm(w[0])))) continue
      const p = w.slice(0, n).join(' '), key = norm(p)
      count.set(key, [p, (count.get(key)?.[1] ?? 0) + 1])
    }
    const best = [...count.values()].sort((a, b) => b[1] - a[1])[0]
    if (best && best[1] * 2 > words.length) return clip(best[0])
  }
  return ''
}

// Un nom déjà pris reçoit un suffixe « (2) »
export function uniqueFolderName(folders: Folder[], name: string, exceptId?: string) {
  const base = clip(name) || 'Dossier'
  let n = base, i = 2
  while (folders.some((f) => f.id !== exceptId && norm(f.name) === norm(n))) n = `${base.slice(0, MAX_FOLDER_NAME - 5)} (${i++})`
  return n
}
