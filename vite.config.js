import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { handleParseRule } from './api/parse-rule.js'

const MAX_BODY_BYTES = 10_000

function readBody(req) {
  return new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
      if (body.length > MAX_BODY_BYTES) req.destroy()
    })
    req.on('end', () => resolve(body))
    req.on('error', () => resolve(''))
  })
}

/**
 * Serves api/parse-rule.js at /api/parse-rule during `npm run dev`, so local
 * development needs no extra tool. On Vercel the same file runs as a function.
 * The key is read from .env on the server side only; it is never exposed to the
 * browser because it has no VITE_ prefix.
 */
function parseRuleDevApi(env) {
  return {
    name: 'parse-rule-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/parse-rule', async (req, res) => {
        const { status, json } = await handleParseRule({ method: req.method, body: await readBody(req), env })
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(json))
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), parseRuleDevApi(loadEnv(mode, process.cwd(), ''))],
  // pdf.js uses modern syntax (e.g. top-level await) that older targets can't express.
  build: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
}))
