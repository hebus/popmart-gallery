import { useEffect, useRef, useState, type ComponentType, type Ref } from 'react'
import { Library, ScanLine, Store } from 'lucide-react'
import { BellIcon } from '@/components/ui/bell'
import { UserIcon } from '@/components/ui/user'
import { HeartIcon } from '@/components/ui/heart'
import { SearchIcon } from '@/components/ui/search'
import { SendIcon } from '@/components/ui/send'
import { XIcon } from '@/components/ui/x'
import { Zoom, type ZoomTarget } from '@/components/Zoom'
import { fx } from '@/lib/fx'
import { importFromHash } from '@/lib/importer'
import { useUi, type View } from '@/lib/ui'
import * as Exchange from '@/lib/exchange'
import { initExchange, useEx } from '@/lib/exstore'
import { InstallBanner } from '@/components/InstallBanner'
import { ExchangeView } from '@/views/ExchangeView'
import { Sheets } from '@/sheets/Sheets'
import { loadCatalog, type Catalog, type Product } from '@/lib/catalog'
import { useStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { CatalogView, Empty } from '@/views/CatalogView'
import { CollectionView } from '@/views/CollectionView'
import { DetailView } from '@/views/DetailView'
import { WishlistView } from '@/views/WishlistView'

const APP_VERSION = '2.0.0-alpha.3'
interface Animated { startAnimation: () => void; stopAnimation: () => void }

function NavItem({ id, label, count, active, onSelect, Icon, animated }: {
  id: View; label: string; count?: number; active: boolean; onSelect: (v: View) => void
  Icon: ComponentType<{ size?: number; className?: string; ref?: Ref<Animated> }> | ComponentType<{ size?: number; className?: string }>
  animated: boolean
}) {
  const icon = useRef<Animated>(null)
  const I = Icon as ComponentType<{ size?: number; ref?: Ref<Animated> }>
  return (
    <button
      type="button" id={`nav-${id}`} aria-current={active ? 'page' : undefined}
      onClick={() => { onSelect(id); icon.current?.startAnimation() }}
      className={cn('relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[.7rem] font-medium', active ? 'font-bold text-foreground' : 'text-muted-foreground')}
    >
      <span className={cn('flex h-8 min-w-14 items-center justify-center gap-1 rounded-full transition-colors', active && 'bg-secondary')}>
        {animated ? <I ref={icon} size={20} /> : <I size={20} />}
        {count !== undefined && count > 0 && <span id={`count-${id}`} className="text-xs font-bold">{count}</span>}
      </span>
      {label}
    </button>
  )
}

export default function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [error, setError] = useState(false)
  const view = useUi((u) => u.view)
  const productId = useUi((u) => u.productId)
  const input = useUi((u) => u.input)
  const { setView, openProduct, setInput } = useUi.getState()
  const product: Product | null = (catalog && productId && catalog.byId.get(productId)) || null
  const [query, setQuery] = useState('')
  const [zoom, setZoom] = useState<ZoomTarget | null>(null)
  const [offline, setOffline] = useState(!navigator.onLine)
  const scroll = useRef(0)
  const colCount = useStore((s) => s.collection.length)
  const wishCount = useStore((s) => s.wishlist.length)
  const unread = useEx((s) => s.unread)
  const bell = useRef<{ startAnimation: () => void; stopAnimation: () => void }>(null)
  const prevUnread = useRef(0)
  useEffect(() => { if (unread > prevUnread.current) bell.current?.startAnimation(); prevUnread.current = unread }, [unread])

  useEffect(() => {
    loadCatalog().then((c) => { useStore.getState().init(c); setCatalog(c); initExchange(c); importFromHash(c); addEventListener('hashchange', () => importFromHash(c)) }).catch(() => setError(true))
    const on = () => setOffline(false), off = () => setOffline(true)
    addEventListener('online', on); addEventListener('offline', off)
    return () => { removeEventListener('online', on); removeEventListener('offline', off) }
  }, [])
  // recherche : délai de 200 ms ; modifier la recherche quitte le détail
  useEffect(() => { const t = setTimeout(() => { setQuery(input) }, 200); return () => clearTimeout(t) }, [input])

  const select = (v: View) => { setView(v); scrollTo({ top: 0 }) }
  const open = (p: Product) => { scroll.current = scrollY; openProduct(p.id); scrollTo({ top: 0 }) }
  const back = () => { openProduct(null); requestAnimationFrame(() => { scrollTo({ top: scroll.current }); fx.slideIn(document.getElementById('main')!, -30) }) }
  const onZoom = (src: string, alt: string) => setZoom({ src, alt })

  if (error) return <Empty title="Catalogue indisponible">Impossible de charger le catalogue. Vérifiez la connexion puis rechargez.</Empty>
  if (!catalog) return <div className="grid min-h-dvh place-items-center text-muted-foreground">Chargement…</div>

  const m = catalog.meta
  return (
    <div className="mx-auto min-h-dvh max-w-[960px] px-[max(16px,env(safe-area-inset-left))] pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
      <header id="topbar" className="sticky top-0 z-10 transform-gpu will-change-transform -mx-4 border-b bg-background px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3">
        <div className="mb-2.5 flex items-center justify-between">
          <h1 className="m-0 font-heading text-2xl font-extrabold tracking-tight sm:text-[1.75rem]">Pop Mart</h1>
          {Exchange.configured && (
            <div className="flex items-center gap-2">
              <button id="profileBtn" type="button" aria-label="Mon profil" title="Mon profil" onClick={() => useUi.getState().show({ kind: 'profile' })}
                className="flex size-11 items-center justify-center rounded-full border-[1.5px] bg-card"><UserIcon size={20} /></button>
              <button id="bell" type="button" aria-label={unread ? `Notifications (${unread} non lues)` : 'Notifications'} title="Notifications" onClick={() => useUi.getState().show({ kind: 'notifications' })}
                className="relative flex size-11 items-center justify-center rounded-full border-[1.5px] bg-card">
                <BellIcon ref={bell} size={20} />
                {unread > 0 && <span id="bellBadge" className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[.7rem] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
              </button>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <SearchIcon size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="q" type="search" value={input} onChange={(e) => { setInput(e.target.value); openProduct(null) }}
              placeholder="Nom ou code-barres" aria-label="Rechercher" autoComplete="off" enterKeyHint="search"
              className="h-12 w-full rounded-[14px] border-[1.5px] bg-card pr-12 pl-11 text-base outline-none focus:border-transparent focus:ring-2 focus:ring-ring"
            />
            {input && (
              <button type="button" aria-label="Effacer la recherche" onClick={() => { setInput(''); openProduct(null) }} className="absolute top-1/2 right-1 flex size-11 -translate-y-1/2 items-center justify-center text-muted-foreground"><XIcon size={18} /></button>
            )}
          </div>
          <button id="scanBtn" type="button" aria-label="Scanner un code-barres ou un QR code" title="Scanner" onClick={() => useUi.getState().show({ kind: 'scanner' })}
            className="flex size-12 shrink-0 items-center justify-center rounded-[14px] border-[1.5px] bg-card"><ScanLine size={22} /></button>
        </div>
      </header>

      {offline && <p role="status" className="mt-2.5 rounded-xl bg-muted px-3 py-2 text-[.8rem]">Hors ligne : le catalogue et la collection restent disponibles.</p>}

      <main id="main">
        {product ? <DetailView product={product} onBack={back} onZoom={onZoom} flyTarget={() => document.getElementById('nav-mine')} />
          : view === 'all' ? <CatalogView key={query} catalog={catalog} query={query} onOpen={open} />
          : view === 'mine' ? <CollectionView catalog={catalog} query={query} onZoom={onZoom} onBrowse={() => select('all')} />
          : view === 'wish' ? <WishlistView catalog={catalog} query={query} onZoom={onZoom} />
          : Exchange.configured ? <ExchangeView catalog={catalog} query={query} onZoom={onZoom} />
          : <Empty title="Échanges indisponibles">Le service d'échanges n'est pas configuré.</Empty>}
      </main>

      <footer id="ver" className="px-4 pt-2 pb-6 text-center text-xs text-muted-foreground">
        Version {APP_VERSION}{m.generatedAt && ` · catalogue du ${new Date(m.generatedAt).toLocaleDateString('fr-FR')} (${m.count} produits)`}
      </footer>

      <nav aria-label="Navigation principale" className="fixed inset-x-0 bottom-0 z-20 border-t bg-background pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto flex max-w-[960px]">
          <NavItem id="all" label="Catalogue" active={!product && view === 'all'} onSelect={select} Icon={Store} animated={false} />
          <NavItem id="mine" label="Collection" count={colCount} active={view === 'mine' && !product} onSelect={select} Icon={Library} animated={false} />
          <NavItem id="wish" label="Wishlist" count={wishCount} active={view === 'wish' && !product} onSelect={select} Icon={HeartIcon} animated />
          <NavItem id="ex" label="Échanges" active={view === 'ex' && !product} onSelect={select} Icon={SendIcon} animated />
        </div>
      </nav>

      <Zoom target={zoom} onClose={() => setZoom(null)} />
      <Sheets cat={catalog} />
      <InstallBanner />
    </div>
  )
}
