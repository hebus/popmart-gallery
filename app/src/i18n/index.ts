import { useEffect } from 'react'
import { create } from 'zustand'
import { fr } from './fr'
import { en } from './en'

export type Dict = Record<keyof typeof fr, string>
type Plural<K> = K extends `${infer B}_${'one' | 'other'}` ? B : K
export type Key = Plural<keyof Dict>

export const LANGS = { fr: 'Français', en: 'English' } as const
export type Lang = keyof typeof LANGS
const DICTS: Record<Lang, Dict> = { fr, en }

const STORAGE_KEY = 'popmart-lang'
const isLang = (v: unknown): v is Lang => typeof v === 'string' && v in LANGS

const initial = (): Lang => {
  try { const s = localStorage.getItem(STORAGE_KEY); if (isLang(s)) return s } catch { /* stockage indisponible */ }
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'fr').slice(0, 2)
  return isLang(nav) ? nav : 'fr'
}

export const useLang = create<{ lang: Lang; setLang: (l: Lang) => void }>((set) => ({
  lang: initial(),
  setLang(lang) {
    try { localStorage.setItem(STORAGE_KEY, lang) } catch { /* quota / navigation privée */ }
    set({ lang })
  },
}))

export type Vars = Record<string, string | number>

export function translate(lang: Lang, key: Key, vars?: Vars): string {
  const d = DICTS[lang] as Record<string, string>
  let s = d[key]
  if (s === undefined && vars && typeof vars.n === 'number') {
    s = d[`${key}_${new Intl.PluralRules(lang).select(vars.n)}`]
  }
  s ??= (DICTS.fr as Record<string, string>)[key] ?? key
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s
}

/** Hors composant (libs, handlers) : lit la langue courante. */
export const t = (key: Key, vars?: Vars) => translate(useLang.getState().lang, key, vars)

/** Dans un composant : se met à jour au changement de langue. */
export function useT() {
  const lang = useLang((s) => s.lang)
  return { lang, t: (key: Key, vars?: Vars) => translate(lang, key, vars) }
}

export const locale = (lang: Lang) => (lang === 'fr' ? 'fr-FR' : 'en-GB')
export const fmtDate = (d: Date | string | number, o?: Intl.DateTimeFormatOptions) =>
  new Date(d).toLocaleString(locale(useLang.getState().lang), o)
export const fmtNumber = (n: number) => n.toLocaleString(locale(useLang.getState().lang))

/** Garde `<html lang>` synchronisé avec la langue choisie. */
export function useHtmlLang() {
  const lang = useLang((s) => s.lang)
  useEffect(() => { document.documentElement.lang = lang }, [lang])
}
