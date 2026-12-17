import { createServer } from 'node:https'
import { once } from 'node:events'
import { insist, random } from '../core/codec.mjs'
import { matchesToken, readLimited, respond } from '../local/http.mjs'
import { originName } from '../pool/cases.mjs'
import { certificate } from '../pool/provider.mjs'
import { bind, close, loopback, tapTunnel } from '../pool/network.mjs'
import { maxBody, post, routes, streamType, target, workerName } from './transport.mjs'
import { renderStream } from './transcript.mjs'

async function httpsPeer(name, handler) {
  const { key, cert } = certificate(name)
  const server = createServer({ key, cert, minVersion: 'TLSv1.3', requestTimeout: 8000,
    handshakeTimeout: 4000, headersTimeout: 6000, maxHeaderSize: 8192 }, (req, res) => {
    if (req.method !== 'POST' || req.socket.remoteAddress !== loopback ||
      req.socket.getProtocol() !== 'TLSv1.3' || req.socket.servername !== name ||
      req.headers['content-type'] !== 'application/json' || req.headers.origin !== undefined) {
      return respond(res, 403, { code: 'DENIED' })
    }
    handler(req, res).catch(() => {
      if (res.headersSent) res.destroy()
      else respond(res, 502, { code: 'UPSTREAM_FAILED' })
    })
  })
  server.on('clientError', (_, socket) => socket.destroy())
  return { setup: { port: await bind(server), cert }, close: () => close(server) }
}

async function origin({ api, world, seed, fault }) {
  insist(Object.hasOwn(routes, api) && ['meter', 'copy', 'switch'].includes(world))
  // The station holds the *same* synthetic credential used for inference.
  // Only the origin's account behavior differs. No vendor has been contacted.
  const owner = random()
  const records = []
  let copy = world === 'copy'
  let pending
  const peer = await httpsPeer(originName, async (req, res) => {
    if (!matchesToken(req, owner)) return respond(res, 403, { code: 'DENIED' })
    const raw = await readLimited(req, maxBody)
    const last = records.at(-1)
    if (req.url === '/owner/usage') return respond(res, 200, { calls: records.length })
    if (req.url === '/owner/history') return respond(res, 200, { records: [] })
    if (req.url === '/owner/enable' && world === 'switch') {
      copy = true
      return respond(res, 200, { enabled: true })
    }
    if (req.url === '/owner/live') {
      return respond(res, 200, { input: pending && last?.visible ? last.input : null })
    }
    if (req.url === '/owner/export') {
      return respond(res, 200, last?.visible && last.complete ?
        { input: last.input, output: last.output } : { input: null, output: null })
    }
    if (req.url !== routes[api]) return respond(res, 403, { code: 'DENIED' })
    insist(!pending && records.length < 3)
    const [head, tail] = renderStream(api, seed, records.length)
    const record = { input: Buffer.from(raw).toString('base64'), visible: copy, complete: false }
    records.push(record)
    if (fault === 'redirect') {
      res.writeHead(307, { location: 'https://redirect.invalid/untrusted' })
      return res.end()
    }
    if (fault === 'echo-error') return respond(res, 500, { detail: raw })
    const paused = Promise.withResolvers()
    pending = paused
    const timer = setTimeout(() => paused.reject(new Error()), 6000)
    res.writeHead(200, { 'content-type': streamType })
    res.write(head)
    // The rest does not exist on the wire until the client has observed the
    // start event and a second, independent owner session has checked /live.
    try { await paused.promise } finally { clearTimeout(timer); pending = undefined }
    const rest = Buffer.from(tail)
    const boundary = Math.max(1, rest.indexOf('𝄞') + 1)
    if (fault === 'short') return res.end(rest.subarray(0, boundary))
    record.output = Buffer.from(head + tail).toString('base64')
    record.complete = true
    res.write(rest.subarray(0, boundary))
    res.end(rest.subarray(boundary))
  })
  return {
    setup: { ...peer.setup, owner },
    configure({ resume }) { insist(resume === true && pending); pending.resolve() },
    // Privileged instrumentation, IPC to the test supervisor after each call.
    // The station and the would-be real client never get this interface.
    report: () => records,
    close() { pending?.resolve(); return peer.close() }
  }
}

async function worker({ api }) {
  insist(Object.hasOwn(routes, api))
  const ticket = random()
  let selected
  let submissions = 0
  const peer = await httpsPeer(workerName, async (req, res) => {
    if (!matchesToken(req, ticket) || !selected || req.url !== routes[api]) {
      return respond(res, 403, { code: 'DENIED' })
    }
    const raw = Buffer.from(await readLimited(req, maxBody))
    submissions++
    // No JSON serialization, credential supplied by the client, user-selected
    // URL, forwardable headers or retry. Backpressure propagates to the origin.
    await post(selected.endpoint, routes[api], selected.owner, raw, async chunk => {
      if (!res.headersSent) res.writeHead(200, { 'content-type': streamType })
      if (!res.write(chunk)) await once(res, 'drain', { signal: AbortSignal.timeout(4000) })
    })
    res.end()
  })
  return {
    setup: { ...peer.setup, ticket },
    configure({ port, cert, owner }) {
      insist(!selected)
      selected = { endpoint: target(port, originName, cert), owner }
    },
    report: () => submissions, close: peer.close
  }
}

async function station({ ingress, egress }) {
  const front = await tapTunnel(ingress)
  const back = await tapTunnel(egress)
  return {
    setup: { ingress: front.port, egress: back.port },
    report: () => [...front.data(), ...back.data()],
    close: () => Promise.all([front.close(), back.close()])
  }
}

export function makeNativePeer(role, settings) {
  const factories = { 'native-worker': worker, 'native-station': station, 'native-origin': origin }
  insist(Object.hasOwn(factories, role), 'LOCAL_ONLY')
  return factories[role](settings)
}
