import { useState } from 'react'
import { Btn, Btns, BottomSheet } from '@/components/BottomSheet'
import { MAX_FOLDER_NAME, suggestFolderName } from '@/lib/folders'
import { useStore } from '@/lib/store'
import { askFolderName, useUi } from '@/lib/ui'
import { t as tg, useT } from '@/i18n'

// Nom du dossier (prérempli) ; Annuler ou fermer la fenêtre = rien n'est créé
export function FolderNameSheet({ initial, title, cta, done }: { initial: string; title: string; cta: string; done: (n: string | null) => void }) {
  const { t } = useT()
  const [name, setName] = useState(initial || tg('col.newFolder'))
  const ok = !!name.trim()
  return (
    <BottomSheet open onClose={() => done(null)} title={title}>
      <label className="grid gap-1 text-sm font-medium">{t('folder.nameLabel')}
        <input autoFocus onFocus={(e) => e.currentTarget.select()} maxLength={MAX_FOLDER_NAME} value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && ok) done(name.trim()) }} placeholder={t('folder.placeholder')}
          className="h-12 w-full rounded-[14px] border-[1.5px] bg-card px-4 text-base outline-none focus:ring-2 focus:ring-ring" />
      </label>
      <Btns><Btn primary disabled={!ok} onClick={() => done(name.trim())}>{cta}</Btn><Btn onClick={() => done(null)}>{t('common.cancel')}</Btn></Btns>
    </BottomSheet>
  )
}

/** Crée un dossier à la racine contenant `srcs` (peut être vide) après avoir demandé son nom. */
export async function createFolderFrom(srcs: string[]) {
  const st = useStore.getState()
  const items = [...new Set(srcs)].map((s) => st.collection.find((c) => c.src === s)).filter((c) => !!c)
  const name = await askFolderName(suggestFolderName(items))
  if (name == null) return null
  const f = useStore.getState().createFolder(name, srcs)
  if (!f) useUi.getState().notice(tg('folder.limit.title'), tg('folder.limit.text'))
  return f
}

// « Déplacer… » : racine, dossiers existants ou nouveau dossier
export function MoveSheet({ srcs }: { srcs: string[] }) {
  const { t } = useT()
  const { collection, folders, moveItems } = useStore.getState()
  const ui = useUi.getState()
  const current = new Set(srcs.map((s) => collection.find((c) => c.src === s)?.folder ?? null))
  const done = (folderId: string | null) => { ui.show(null); ui.setSelecting(false); moveItems(srcs, folderId) }
  return (
    <BottomSheet open onClose={() => ui.show(null)} title={t('move.title', { n: srcs.length })}>
      <div className="grid gap-2">
        {[...current].some(Boolean) && <Btn onClick={() => done(null)}>{t('move.root')}</Btn>}
        {folders.filter((f) => !(current.size === 1 && current.has(f.id))).map((f) => (
          <Btn key={f.id} onClick={() => done(f.id)}>{f.name} ({collection.filter((c) => c.folder === f.id).length})</Btn>
        ))}
        <Btn primary onClick={async () => { const f = await createFolderFrom(srcs); if (f) ui.setSelecting(false) }}>{t('move.newFolder')}</Btn>
      </div>
      <Btns><Btn onClick={() => ui.show(null)}>{t('common.cancel')}</Btn></Btns>
    </BottomSheet>
  )
}
