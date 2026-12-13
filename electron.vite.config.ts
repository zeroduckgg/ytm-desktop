import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import preact from '@preact/preset-vite'
import type { Plugin } from 'vite'

// Content-Security-Policy hanya disuntikkan saat build produksi.
// Di mode dev, Vite butuh inline script untuk HMR sehingga CSP ketat akan merusaknya.
const productionCsp = (): Plugin => ({
  name: 'inject-production-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' https: data:",
      "media-src 'self' http://127.0.0.1:*",
      "font-src 'self' data:",
      "connect-src 'self'"
    ].join('; ')
    return html.replace('</head>', `  <meta http-equiv="Content-Security-Policy" content="${csp}" />\n  </head>`)
  }
})

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: { input: { index: resolve('src/main/index.ts') } }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: { input: { index: resolve('src/preload/index.ts') } }
    }
  },
  renderer: {
    root: 'src/renderer',
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    css: { postcss: resolve('.') },
    // Preact + alias otomatis react -> preact/compat: kode & library React (zustand, lucide-react) tetap jalan.
    plugins: [preact(), productionCsp()],
    build: {
      rollupOptions: { input: resolve('src/renderer/index.html') }
    }
  }
})
