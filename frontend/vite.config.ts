import { createHash } from 'node:crypto'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

// Keep the shell and rules available on first offline use, without downloading 3D assets.
const offlineAssets: Plugin = {
  name: 'sportsnap-offline-assets',
  apply: 'build',
  generateBundle(_, bundle) {
    const files = new Set<string>()
    function include(file: string) {
      const output = bundle[file]
      if (!output || files.has(file)) return
      files.add(file)
      if (output.type === 'chunk') output.imports.forEach(include)
    }
    for (const output of Object.values(bundle)) {
      if (output.type === 'chunk' ? output.isEntry || output.name === 'rules' : /\.(css|woff2)$/.test(output.fileName)) {
        include(output.fileName)
      }
    }
    const urls = [...files].sort().map((file) => `/${file}`)
    const version = createHash('sha256').update(JSON.stringify(urls)).digest('hex').slice(0, 16)
    this.emitFile({
      type: 'asset',
      fileName: 'offline-assets.js',
      source: `self.offlineAssets = ${JSON.stringify({ version, urls })};`,
    })
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), offlineAssets],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
