/**
 * A small in-memory stand-in for Mux, used only by the EyeReport end-to-end check, so the tests need
 * neither real credentials nor the network. It implements the calls EyeReport makes, accepts the browser's
 * chunked upload, and sends a correctly signed "video.asset.ready" webhook a moment after an upload ends. It also makes
 * the MP4 copies ("static renditions") that the Eye TV hand-off asks for.
 */
import { createHmac, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

const id = (n = 12) => randomBytes(n).toString('hex')

export function startMockMux({ port, appUrl, tokenId, tokenSecret, webhookSecret }) {
  const uploads = new Map()
  const assets = new Map()
  const webhooks = []
  const renditionRequests = []
  const self = `http://localhost:${port}`

  async function sendWebhook(type, data) {
    const body = JSON.stringify({ id: id(), type, data, created_at: new Date().toISOString() })
    const t = Math.floor(Date.now() / 1000)
    const v1 = createHmac('sha256', webhookSecret).update(`${t}.${body}`).digest('hex')
    try {
      const res = await fetch(`${appUrl}/api/webhooks/mux`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Mux-Signature': `t=${t},v1=${v1}` }, body })
      webhooks.push({ type, status: res.status })
    } catch {
      webhooks.push({ type, status: 0 })
    }
  }

  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' })
    res.end(body === undefined ? '' : JSON.stringify(body))
  }
  const readBody = (req) =>
    new Promise((resolve) => {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => resolve(Buffer.concat(chunks)))
    })

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, self)
    const path = url.pathname
    const m = req.method

    if (m === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Expose-Headers': 'Range',
      })
      return res.end()
    }

    // The upload target Mux hands to the browser.
    let match = path.match(/^\/upload\/([0-9a-f]+)$/)
    if (match && m === 'PUT') {
      const up = uploads.get(match[1])
      if (!up || up.status === 'cancelled') return send(res, 404, { error: 'unknown upload' })
      const body = await readBody(req)
      up.received += body.length
      const range = /bytes (\d+)-(\d+)\/(\d+)/.exec(req.headers['content-range'] ?? '')
      const total = range ? Number(range[3]) : up.received
      if (up.received < total) return send(res, 308, undefined)
      const a = { id: id(), status: 'preparing', duration: up.duration, passthrough: up.passthrough, playback_ids: [{ id: id(8), policy: 'signed' }] }
      assets.set(a.id, a)
      up.status = 'asset_created'
      up.asset_id = a.id
      setTimeout(() => {
        a.status = 'ready'
        void sendWebhook('video.asset.ready', { ...a }) // Mux sends the whole asset
      }, 700)
      return send(res, 200, {})
    }

    // Test controls.
    if (path === '/__mock/state') return send(res, 200, { uploads: [...uploads.values()], assets: [...assets.values()], webhooks, renditionRequests })
    if (path === '/__mock/next-duration' && m === 'POST') {
      nextDuration = Number(url.searchParams.get('s'))
      return send(res, 200, {})
    }

    if (!path.startsWith('/video/v1/')) return send(res, 404, {})
    if (req.headers.authorization !== `Basic ${Buffer.from(`${tokenId}:${tokenSecret}`).toString('base64')}`)
      return send(res, 401, { error: { type: 'unauthorized', messages: ['Unauthorized request'] } })
    const raw = await readBody(req)
    const body = raw.length ? JSON.parse(raw.toString()) : {}
    const data = (d, status = 200) => send(res, status, { data: d })
    const notFound = () => send(res, 404, { error: { type: 'not_found', messages: ['Not found'] } })

    if (path === '/video/v1/uploads' && m === 'POST') {
      const uid = id()
      const up = { id: uid, url: `${self}/upload/${uid}`, status: 'waiting', received: 0, passthrough: body.new_asset_settings?.passthrough, settings: body, duration: nextDuration }
      nextDuration = 42.5
      uploads.set(uid, up)
      return data({ id: uid, url: up.url, status: up.status }, 201)
    }
    match = path.match(/^\/video\/v1\/uploads\/([0-9a-f]+)(\/cancel)?$/)
    if (match) {
      const up = uploads.get(match[1])
      if (!up) return notFound()
      if (match[2]) {
        up.status = 'cancelled'
        return data({})
      }
      return data({ id: up.id, url: up.url, status: up.status, asset_id: up.asset_id })
    }
    // MP4 copies for Eye TV (D47): asked for one asset at a time, ready a moment later.
    match = path.match(/^\/video\/v1\/assets\/([0-9a-f]+)\/static-renditions$/)
    if (match && m === 'POST') {
      const a = assets.get(match[1])
      if (!a) return notFound()
      if (body.resolution !== 'highest') return send(res, 400, { error: { type: 'invalid_parameters', messages: ['resolution is invalid'] } })
      a.static_renditions ??= { files: [] }
      if (a.static_renditions.files.some((f) => f.resolution === 'highest'))
        return send(res, 400, { error: { type: 'invalid_parameters', messages: ['Static rendition already exists'] } })
      const file = { id: id(), type: 'standard', status: 'preparing', resolution: 'highest', name: 'highest.mp4', ext: 'mp4' }
      a.static_renditions.files.push(file)
      renditionRequests.push(a.id)
      setTimeout(() => (file.status = 'ready'), 700)
      return data(file, 201)
    }
    match = path.match(/^\/video\/v1\/assets\/([0-9a-f]+)$/)
    if (match) {
      const a = assets.get(match[1])
      if (!a) return notFound()
      if (m === 'DELETE') {
        assets.delete(a.id)
        return send(res, 204, undefined)
      }
      return data(a)
    }
    return notFound()
  })
  let nextDuration = 42.5

  return new Promise((resolve) => server.listen(port, () => resolve({ url: self, close: () => server.close() })))
}
