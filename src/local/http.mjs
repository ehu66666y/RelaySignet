import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { decode, insist, integer, parseInput, random, Refusal } from '../core/codec.mjs'
import { guidance, scan, textOnly, labels, TEXT_LIMIT } from '../core/privacy.mjs'
import { readGuide } from '../core/guide.mjs'

const host = '127.0.0.1'
const files = new Map([
  ['/', 'web/index.html'], ['/web/app.mjs', 'web/app.mjs'], ['/web/style.css', 'web/style.css'],
  ['/web/render.mjs', 'web/render.mjs'], ['/web/editor.mjs', 'web/editor.mjs'],
  ['/web/work.mjs', 'web/work.mjs'],
  ['/web/pool.mjs', 'web/pool.mjs'], ['/src/pool/cases.mjs', 'src/pool/cases.mjs'],
  ['/web/pool-data.mjs', 'docs/data/pool.json'],
  ['/web/native.mjs', 'web/native.mjs'], ['/web/native-data.mjs', 'docs/data/native.json'],
  ['/web/alerts.mjs', 'web/alerts.mjs'],
  ['/web/fingerprint.mjs', 'web/fingerprint.mjs'],
  ...['suite', 'reference', 'holdout'].map(name =>
    ['/web/fp-' + name + '.mjs', 'data/fingerprint/' + name + '.json']),
  ['/web/security.mjs', 'web/security.mjs'], ['/web/security-data.mjs', 'docs/security.md'],
  ['/assets/relaysignet.svg', 'assets/relaysignet.svg'],
  ...[
    'core/codec', 'core/account', 'core/privacy', 'core/endpoint', 'core/billing', 'core/vault', 'core/statement', 'core/markers',
    'work/public', 'work/builtin', 'work/compose', 'work/reference',
    'protocol/crypto', 'protocol/policy', 'protocol/receipt',
    'fingerprint/pins', 'fingerprint/integrity', 'fingerprint/sample', 'fingerprint/compare',
    'fingerprint/report', 'fingerprint/history',
    'lab/authority', 'lab/corpus', 'lab/benchmark', 'lab/run', 'lab/station', 'lab/worker', 'lab/upstream'
  ].map(p => ['/src/' + p + '.mjs', 'src/' + p + '.mjs'])
])
const mimes = { mjs: 'text/javascript', html: 'text/html', css: 'text/css', svg: 'image/svg+xml' }

export const headers = Object.freeze({
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; " +
    "connect-src 'none'; worker-src 'self'; media-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
})

export function respond(res, status, value, type = 'application/json') {
  const body = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value))
  res.writeHead(status, { ...headers, 'Content-Type': type + '; charset=utf-8', 'Content-Length': body.length })
  res.end(body)
}

export async function readLimited(source, limit) {
  const chunks = []
  let size = 0
  for await (const part of source) {
    const data = Buffer.from(part)
    size += data.length
    insist(size <= limit, 'SIZE_LIMIT')
    chunks.push(data)
  }
  return decode(Buffer.concat(chunks))
}

export function matchesToken(req, token) {
  const actual = Buffer.from(req.headers.authorization ?? '')
  const expected = Buffer.from('Bearer ' + token)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

export async function listenLocal(port, handler) {
  integer(port, 0, 65535)
  const server = createServer({
    requestTimeout: 12000, headersTimeout: 6000, keepAliveTimeout: 2000,
    maxHeaderSize: 8192, requireHostHeader: true
  }, (req, res) => {
    const authority = host + ':' + server.address().port
    if (req.headers.host !== authority || (req.headers.origin !== undefined &&
        req.headers.origin !== 'http://' + authority)) {
      return respond(res, 403, { error: 'LOCAL_ONLY' })
    }
    Promise.resolve().then(() => handler(req, res)).catch(error => {
      if (res.headersSent) return res.destroy()
      const oversized = error instanceof Refusal && error.code === 'SIZE_LIMIT'
      respond(res, oversized ? 413 : 400, { error: oversized ? 'SIZE_LIMIT' : 'REQUEST_REJECTED' })
    })
  })
  server.on('clientError', (_error, socket) => socket.destroy())
  server.on('checkContinue', (_req, res) => respond(res, 417, { error: 'UNSUPPORTED' }))
  server.maxConnections = 32
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ port, host, exclusive: true }, resolve)
  })
  return {
    url: 'http://' + host + ':' + server.address().port,
    async close() {
      await new Promise(resolve => {
        server.close(resolve)
        server.closeAllConnections()
      })
    }
  }
}

export async function serve(port = 0, alertTrust, { lab = false } = {}) {
  const { createAlerts } = await import('./alerts.mjs')
  const alerts = createAlerts(alertTrust, lab)
  const server = await listenLocal(port, async (req, res) => {
    if (req.url.startsWith('/alerts/')) return alerts.handle(req, res)
    const file = files.get(req.url)
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) return respond(res, 404, { error: 'NOT_FOUND' })
    const body = await readFile(new URL('../../' + file, import.meta.url))
    if (file.startsWith('data/fingerprint/')) {
      // Public data only. Treat strings as data even in a JS module context.
      return respond(res, 200, Buffer.from('export default JSON.parse(' +
        JSON.stringify(decode(body)) + ')\n'), mimes.mjs)
    }
    if (file === 'docs/security.md') {
      const data = JSON.stringify(readGuide(decode(body)))
      return respond(res, 200, Buffer.from('export default ' + data + '\n'), mimes.mjs)
    }
    // Chromium treats JSON modules as connections. Keep connect-src 'none'
    // and expose only the pre-recorded, re-serialized public fixture as JS.
    if (file === 'docs/data/pool.json' || file === 'docs/data/native.json') {
      const json = JSON.stringify(JSON.parse(decode(body)))
      return respond(res, 200, Buffer.from('export default ' + json + '\n'), mimes.mjs)
    }
    respond(res, 200, body, mimes[file.split('.').pop()])
  }).catch(error => {
    alerts.close()
    throw error
  })
  return { url: server.url, async close() { alerts.close(); await server.close() } }
}

function shape(value, required, optional = []) {
  insist(value && Object.getPrototypeOf(value) === Object.prototype &&
    required.every(k => Object.hasOwn(value, k)) &&
    Object.keys(value).every(k => required.includes(k) || optional.includes(k)), 'TEXT_ONLY')
}

const model = 'relaysignet-local'
const roles = ['system', 'developer', 'user', 'assistant']

export function inspectChat(data) {
  shape(data, ['model', 'messages'], ['stream', 'store'])
  insist(data.model === model && (!Object.hasOwn(data, 'stream') || data.stream === false) &&
    (!Object.hasOwn(data, 'store') || data.store === false), 'LOCAL_MODEL_ONLY')
  insist(Array.isArray(data.messages) && data.messages.length > 0 && data.messages.length <= 64, 'TEXT_ONLY')
  const text = data.messages.map(item => {
    shape(item, ['role', 'content'])
    insist(roles.includes(item.role), 'TEXT_ONLY')
    return textOnly(item.content)
  }).join('\n')
  const { summary } = scan(text)
  const details = Object.entries(summary.counts).map(([k, n]) => labels[k] + ' ' + n).join('，')
  const notes = summary.warnings.filter(k => Object.hasOwn(guidance, k)).map(k => guidance[k])
  const content = '仅本机检查，未调用模型。发现 ' + summary.total + ' 处候选信息。' +
    (details ? details + '。' : '') + notes.join('') + '仍需人工检查上下文，私密外发已关闭。'
  return {
    id: 'local-' + random(12), object: 'chat.completion', created: Math.floor(Date.now() / 1000), model,
    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }]
  }
}

export async function guard(port = 0, token = random()) {
  insist(typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/u.test(token), 'TOKEN_FORMAT')
  const server = await listenLocal(port, async (req, res) => {
    if (req.headers.origin !== undefined || req.headers['sec-fetch-site'] !== undefined ||
        !matchesToken(req, token)) return respond(res, 401, { error: 'AUTH_REQUIRED' })
    if (req.method === 'GET' && req.url === '/v1/models') {
      return respond(res, 200, { object: 'list', data: [{ id: model, object: 'model', owned_by: 'local' }] })
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return respond(res, 404, { error: 'LOCAL_ROUTE_ONLY' })
    }
    insist(/^application\/json(?:;\s*charset=utf-8)?$/iu.test(req.headers['content-type'] ?? '') &&
      !req.headers['content-encoding'], 'UNSUPPORTED_FORMAT')
    const raw = await readLimited(req, 2 * TEXT_LIMIT)
    const data = parseInput(raw)
    respond(res, 200, inspectChat(data))
  })
  return { ...server, token }
}
