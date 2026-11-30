import { useEffect, useState } from 'react'
import { isLocal, photoStore } from '@/lib/photos'
import { cn } from '@/lib/utils'

// Photos du catalogue (serveur sans CORS, sans referrer) ou figurines perso (`local:`, lues dans IndexedDB)
export function ProductImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const local = isLocal(src)
  const [url, setUrl] = useState<string | null | undefined>(undefined) // undefined = chargement, null = introuvable
  useEffect(() => {
    if (!local) return
    let alive = true
    photoStore.url(src).then((u) => { if (alive) setUrl(u) })
    return () => { alive = false }
  }, [src, local])

  if (local && url === null) {
    return <span className={cn('flex aspect-square w-full items-center justify-center bg-muted text-[.8rem] text-muted-foreground', className)}>Photo introuvable</span>
  }
  return (
    <img
      src={local ? url ?? undefined : encodeURI(src)}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      draggable={false}
      className={cn('block aspect-square w-full bg-muted object-cover text-transparent select-none', className)}
    />
  )
}
