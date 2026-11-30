import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const root = path.resolve(import.meta.dirname, '..')

// Le catalogue (products.json / products.js) reste à la racine du dépôt, généré par `node list-products.mjs`.
// Servi en dev et copié dans dist en build : l'appli le charge par fetch('./products.json') et './catalog-meta.json'.
function catalog(): Plugin {
  const meta = () => {
    const m = /window\.PRODUCTS_META=(\{.*?\});/.exec(readFileSync(path.join(root, 'products.js'), 'utf8'))
    return m ? m[1] : '{}'
  }
  const files: Record<string, () => string | Buffer> = {
    'products.json': () => readFileSync(path.join(root, 'products.json')),
    'catalog-meta.json': meta,
  }
  return {
    name: 'popmart-catalog',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url ?? '').split('?')[0].split('/').pop() ?? ''
        const f = files[name]
        if (!f) return next()
        res.setHeader('content-type', 'application/json')
        res.end(f())
      })
    },
    generateBundle() {
      for (const [fileName, f] of Object.entries(files)) this.emitFile({ type: 'asset', fileName, source: f() })
    },
  }
}

// Service worker : généré au build avec la liste des fichiers à précacher (noms hachés) et une version = empreinte du build
function pwa(): Plugin {
  return {
    name: 'popmart-pwa',
    apply: 'build',
    generateBundle(_o, bundle) {
      const files = ['./', ...Object.keys(bundle), 'products.json', 'catalog-meta.json', 'manifest.webmanifest',
        'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg']
      const version = createHash('sha1').update(Object.keys(bundle).join()).update(String(Date.now())).digest('hex').slice(0, 10)
      const tpl = readFileSync(path.resolve(import.meta.dirname, 'src/sw.template.js'), 'utf8')
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: tpl.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify([...new Set(files)])) })
    },
  }
}

// base relative : GitHub Pages sert l'appli sous /popmart-gallery/
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), catalog(), pwa()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
})
