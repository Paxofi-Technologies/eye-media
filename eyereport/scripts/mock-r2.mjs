/**
 * An in-memory stand-in for a Cloudflare R2 bucket (the few S3 calls EyeReport makes), for the unit and end-to-end
 * tests. It checks each request is signed for the right key and region and that the body matches its declared hash;
 * the signature arithmetic itself is tested against AWS's published example in r2.test.ts.
 */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'

export function startMockR2({ port = 0, accessKeyId, bucket }) {
  const objects = new Map()
  const log = []
  const server = createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      const url = new URL(req.url, 'http://x')
      const [, b, ...rest] = url.pathname.split('/')
      const key = rest.map(decodeURIComponent).join('/')
      const auth = req.headers.authorization ?? ''
      const end = (status, data, headers = {}) => {
        log.push({ method: req.method, key, status })
        res.writeHead(status, headers)
        res.end(data)
      }
      const xmlError = (status, code) => end(status, `<?xml version="1.0"?><Error><Code>${code}</Code></Error>`, { 'Content-Type': 'application/xml' })
      if (!new RegExp(`^AWS4-HMAC-SHA256 Credential=${accessKeyId}/\\d{8}/auto/s3/aws4_request, SignedHeaders=[a-z0-9;-]+, Signature=[0-9a-f]{64}$`).test(auth)) return xmlError(403, 'AccessDenied')
      if (req.headers['x-amz-content-sha256'] !== createHash('sha256').update(body).digest('hex')) return xmlError(400, 'XAmzContentSHA256Mismatch')
      if (b !== bucket) return xmlError(404, 'NoSuchBucket')
      if (req.method === 'PUT') {
        objects.set(key, { body, type: req.headers['content-type'] })
        return end(200, '', { ETag: '"x"' })
      }
      const obj = objects.get(key)
      if (req.method === 'GET') return obj ? end(200, obj.body, { 'Content-Type': obj.type ?? 'application/octet-stream' }) : xmlError(404, 'NoSuchKey')
      if (req.method === 'HEAD') return end(obj ? 200 : 404, '')
      if (req.method === 'DELETE') {
        objects.delete(key)
        return end(204, '')
      }
      xmlError(405, 'MethodNotAllowed')
    })
  })
  return new Promise((resolve) =>
    server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, objects, log, close: () => new Promise((r) => server.close(r)) })),
  )
}
