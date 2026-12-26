import { createReadStream, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const PDF_ASSETS = join(import.meta.dirname, 'node_modules/pdfjs-dist')
const PDF_FOLDERS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']

function pdfAssets(): Plugin {
  return {
    name: 'pdf-assets',
    configureServer(server) {
      server.middlewares.use('/pdf/', (request, response, next) => {
        const path = normalize(decodeURIComponent((request.url ?? '').split('?')[0])).replace(/^\/+/, '')
        const file = join(PDF_ASSETS, path)
        if (!PDF_FOLDERS.includes(path.split('/')[0]) || !existsSync(file)) return next()
        if (file.endsWith('.wasm')) response.setHeader('Content-Type', 'application/wasm')
        createReadStream(file).on('error', next).pipe(response)
      })
    },
    generateBundle() {
      for (const folder of PDF_FOLDERS) {
        for (const name of readdirSync(join(PDF_ASSETS, folder))) {
          this.emitFile({ type: 'asset', fileName: `pdf/${folder}/${name}`, source: readFileSync(join(PDF_ASSETS, folder, name)) })
        }
      }
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), pdfAssets()],
})
