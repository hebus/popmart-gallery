export interface Sku { name: string; skuCode: string; barCode: string }
export interface Product {
  id: string; name: string; url: string; price: number; currency: string
  images: string[]; skus?: Sku[]; retired?: boolean; key: string
}
export interface CatalogMeta { generatedAt?: string; count?: number; retired?: number }

export const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
export const barcodesOf = (p: Pick<Product, 'skus'>) => [...new Set((p.skus ?? []).map((s) => s.barCode).filter(Boolean))]
export const words = (q: string) => norm(q).split(/\s+/).filter(Boolean)
export const matches = (key: string, ws: string[]) => ws.every((w) => key.includes(w))

export interface Catalog {
  products: Product[]
  live: Product[] // sans les produits retirés du site
  byId: Map<string, Product>
  byBarcode: Map<string, Product[]>
  meta: CatalogMeta
}

// key = nom + codes-barres : la recherche (et un lecteur USB) retrouve aussi par EAN
export async function loadCatalog(): Promise<Catalog> {
  const [raw, meta] = await Promise.all([
    fetch('./products.json').then((r) => r.json()) as Promise<Omit<Product, 'key'>[]>,
    fetch('./catalog-meta.json').then((r) => r.json()).catch(() => ({})) as Promise<CatalogMeta>,
  ])
  const products = raw.map((p) => ({ ...p, key: norm(p.name) + ' ' + barcodesOf(p).join(' ') }))
  const byBarcode = new Map<string, Product[]>()
  for (const p of products) for (const c of barcodesOf(p)) {
    const k = c.replace(/^0+/, '') // UPC-A = EAN-13 précédé d'un 0
    byBarcode.set(k, [...(byBarcode.get(k) ?? []), p])
  }
  return { products, live: products.filter((p) => !p.retired), byId: new Map(products.map((p) => [p.id, p])), byBarcode, meta }
}
