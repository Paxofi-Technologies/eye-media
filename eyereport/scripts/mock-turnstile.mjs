/**
 * A stand-in for Cloudflare Turnstile, for the unit and end-to-end tests: a widget script that fills in an answer at
 * once (a person who passes), and a siteverify endpoint. Like Cloudflare, each answer works once and carries the
 * form's action; a test can make the next answers fail with POST /__mock/fail.
 */
import { createServer } from 'node:http'

const WIDGET = `
(() => {
  let n = 0
  const widgets = {}
  const fill = (id) => {
    const w = widgets[id]
    if (!w.input.isConnected) w.el.appendChild(w.input)
    w.input.value = (window.__turnstileFail ? 'fail:' : 'pass:') + w.action + ':' + (++n) + ':' + Math.random().toString(36).slice(2)
  }
  window.turnstile = {
    render(el, opts) {
      const id = 'w' + Object.keys(widgets).length
      const input = document.createElement('input')
      input.type = 'hidden'
      input.name = 'cf-turnstile-response'
      el.appendChild(input)
      el.setAttribute('data-sitekey', opts.sitekey)
      widgets[id] = { el, input, action: opts.action }
      fill(id)
      return id
    },
    reset(id) { if (widgets[id]) fill(id) },
    remove(id) { widgets[id]?.input.remove(); delete widgets[id] },
  }
})()
`

export function startMockTurnstile({ port = 0, secret }) {
  const used = new Set()
  const checks = []
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const url = new URL(req.url, 'http://x')
      if (url.pathname === '/turnstile/v0/api.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*' })
        return res.end(WIDGET)
      }
      if (url.pathname === '/turnstile/v0/siteverify' && req.method === 'POST') {
        const form = new URLSearchParams(Buffer.concat(chunks).toString())
        const token = form.get('response') ?? ''
        const reply = (body) => {
          checks.push({ token, ...body })
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify(body))
        }
        if (form.get('secret') !== secret) return reply({ success: false, 'error-codes': ['invalid-input-secret'] })
        const m = /^(pass|fail):([a-z-]+):/.exec(token)
        if (!m) return reply({ success: false, 'error-codes': ['invalid-input-response'] })
        if (used.has(token)) return reply({ success: false, 'error-codes': ['timeout-or-duplicate'] })
        used.add(token)
        if (m[1] === 'fail') return reply({ success: false, 'error-codes': ['invalid-input-response'] })
        return reply({ success: true, action: m[2], hostname: 'localhost' })
      }
      res.writeHead(404)
      res.end()
    })
  })
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}`
      resolve({ url, scriptUrl: `${url}/turnstile/v0/api.js`, verifyUrl: `${url}/turnstile/v0/siteverify`, checks, close: () => new Promise((r) => server.close(r)) })
    }),
  )
}
