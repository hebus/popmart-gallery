import { Btn, Btns, BottomSheet, P } from '@/components/BottomSheet'
import type { Catalog } from '@/lib/catalog'
import { useUi } from '@/lib/ui'
import { useT } from '@/i18n'
import { AskBackupSheet, BackupSheet } from './BackupSheets'
import { DirectMenuSheet, DirectReceiveSheet, DirectSendSheet } from './DirectSheets'
import { ImportProfileSheet, ListingSheet, NotificationsSheet, ProfileSheet, ProfileTransferSheet } from './ExchangeSheets'
import { FigureSheet } from './FigureSheet'
import { FolderNameSheet, MoveSheet } from './FolderSheets'
import { ScannerSheet } from './ScannerSheet'
import { AskImportSheet, AskWishSheet, ImportShareSheet, ShareSheet, WishShareSheet } from './ShareSheets'

// Code-barres absent du catalogue : écran lisible (code en grand, cause probable, actions)
function UnknownBarcode({ code }: { code: string }) {
  const { t } = useT()
  const ui = useUi.getState()
  return (
    <BottomSheet open onClose={() => ui.show(null)} title={t('barcode.title')}>
      <div className="rounded-[14px] border-2 border-dashed border-primary p-3 text-center font-mono text-2xl font-bold tracking-wider">{code}</div>
      <P warn>{t('barcode.notInCatalog')}</P>
      <P>{t('barcode.why')}</P>
      <Btns>
        <Btn primary onClick={() => ui.show({ kind: 'scanner' })}>{t('barcode.scanAgain')}</Btn>
        <Btn onClick={() => { ui.search(''); setTimeout(() => document.getElementById('q')?.focus(), 50) }}>{t('barcode.searchByName')}</Btn>
        <Btn onClick={() => ui.show(null)}>{t('common.close')}</Btn>
      </Btns>
    </BottomSheet>
  )
}

export function Sheets({ cat }: { cat: Catalog }) {
  const { t } = useT()
  const sheet = useUi((s) => s.sheet)
  if (!sheet) return null
  switch (sheet.kind) {
    case 'notice':
      return (
        <BottomSheet open onClose={() => useUi.getState().show(null)} title={sheet.title}>
          <P>{sheet.text}</P>
          <Btns><Btn primary onClick={() => useUi.getState().show(null)}>{t('common.close')}</Btn></Btns>
        </BottomSheet>
      )
    case 'figure': return <FigureSheet existing={sheet.existing} preset={sheet.preset} />
    case 'backup': return <BackupSheet cat={cat} />
    case 'askBackup': return <AskBackupSheet backup={sheet.backup} note={sheet.note} />
    case 'askImport': return <AskImportSheet items={sheet.items} ignored={sheet.ignored} />
    case 'askWish': return <AskWishSheet items={sheet.items} ignored={sheet.ignored} />
    case 'importShare': return <ImportShareSheet cat={cat} id={sheet.id} keyB64={sheet.key} />
    case 'share': return <ShareSheet cat={cat} />
    case 'wishShare': return <WishShareSheet cat={cat} />
    case 'scanner': return <ScannerSheet cat={cat} />
    case 'unknownBarcode': return <UnknownBarcode code={sheet.code} />
    case 'folderName': return <FolderNameSheet initial={sheet.initial} title={sheet.title} cta={sheet.cta} done={sheet.done} />
    case 'move': return <MoveSheet srcs={sheet.srcs} />
    case 'profile': return <ProfileSheet cat={cat} done={sheet.done} />
    case 'listing': return <ListingSheet cat={cat} c={sheet.c} existing={sheet.existing} />
    case 'notifications': return <NotificationsSheet cat={cat} />
    case 'profileTransfer': return <ProfileTransferSheet cat={cat} />
    case 'importProfile': return <ImportProfileSheet cat={cat} id={sheet.id} keyB64={sheet.key} />
    case 'directMenu': return <DirectMenuSheet />
    case 'directSend': return <DirectSendSheet cat={cat} />
    case 'directReceive': return <DirectReceiveSheet cat={cat} room={sheet.room} keyB64={sheet.key} />
  }
}
