import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function haiLocalInventoryPlugin(): Plugin {
  const inventoryPath = resolve(process.cwd(), '.cache', 'hardware-inventory.json')
  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url?.split('?')[0] !== '/__hai/hardware-inventory.json') {
      next()
      return
    }
    if (req.method !== 'GET') {
      res.statusCode = 405
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: 'Method not allowed' }))
      return
    }
    try {
      const raw = await readFile(inventoryPath, 'utf8')
      res.statusCode = 200
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(raw)
    } catch {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.end(
        JSON.stringify({
          error: 'No .cache/hardware-inventory.json found. Run `npm run inventory` first.',
        }),
      )
    }
  }

  return {
    name: 'hai-local-workstation-inventory',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next)
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        void handler(req, res, next)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), haiLocalInventoryPlugin()],
  server: {
    host: '127.0.0.1',
    strictPort: true,
    port: 5173,
  },
})
