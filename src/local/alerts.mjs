import { readFile } from 'node:fs/promises'
import { exact, insist, parseInput } from '../core/codec.mjs'
import { makeDrill } from '../alerts/demo.mjs'
import { monitor } from '../alerts/monitor.mjs'
import { pulseInterval, silenceLimit } from '../alerts/protocol.mjs'
import { headers, readLimited, respond } from './http.mjs'

// Local desktop broker. The editor never gets a remote network capability.
// A worker without DOM access may open one EventSource and acknowledge IDs.
export function createAlerts(trust, lab = false) {
  const drill = trust === undefined ? makeDrill() : null
  const inbox = drill ? drill.inbox : monitor(trust, { demo: lab, lab })
  const clients = new Set()
  const watch = setInterval(inbox.check, 500)
  const ticks = setInterval(() => {
    for (const res of clients) write(res, 'event: tick\ndata: 1\n\n')
  }, pulseInterval)
  watch.unref()
  ticks.unref()

  function write(res, data) {
    if (res.destroyed || res.writableLength > 65536) return res.destroy()
    res.write(data)
  }
  function stream(res) {
    if (clients.size >= 12) return respond(res, 503, { error: 'CAPACITY' })
    res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8',
      'X-Accel-Buffering': 'no', 'Cache-Control': 'no-store, no-transform' })
    clients.add(res)
    const send = snapshot => write(res, 'data: ' + JSON.stringify(snapshot) + '\n\n')
    const unsubscribe = inbox.listen(send)
    res.once('close', () => { clients.delete(res); unsubscribe() })
    write(res, 'retry: 1000\n\n')
    send(inbox.snapshot())
  }
  async function asset(req, res, filename, type, allowed) {
    const data = await readFile(new URL('./client/' + filename, import.meta.url))
    const urls = allowed.map(path => 'http://' + req.headers.host + path).join(' ')
    const policy = headers['Content-Security-Policy'].replace("connect-src 'none'", 'connect-src ' + urls)
    res.writeHead(200, { ...headers, 'Content-Security-Policy': policy, 'Content-Length': data.length,
      'Content-Type': type + '; charset=utf-8' })
    res.end(data)
  }
  async function handle(req, res) {
    const get = req.method === 'GET'
    const post = req.method === 'POST' && req.headers['content-type'] === 'application/json'
    const path = req.url
    const local = req.headers['sec-fetch-site'] === 'same-origin'
    const browserPost = post && local && req.headers.origin === 'http://' + req.headers.host
    const adapter = !req.headers.origin && !req.headers['sec-fetch-site'] && !req.headers['sec-fetch-mode']
    if (get && path === '/alerts/worker.mjs' && local && req.headers['sec-fetch-dest'] === 'worker') {
      return asset(req, res, 'alert-worker.mjs', 'text/javascript', ['/alerts/events', '/alerts/seen'])
    }
    if (get && path === '/alerts/events' && local && req.headers.accept === 'text/event-stream') {
      return stream(res)
    }
    if (browserPost && path === '/alerts/seen') {
      inbox.acknowledge(parseInput(await readLimited(req, 256)))
      return respond(res, 200, { ok: true })
    }
    if (drill && get && path === '/alerts/demo') {
      return asset(req, res, 'alert-demo.html', 'text/html', ['/alerts/act'])
    }
    if (drill && get && path === '/alerts/demo.mjs' && local) {
      return asset(req, res, 'alert-demo.mjs', 'text/javascript', ['/alerts/act'])
    }
    if (drill && browserPost && path === '/alerts/act') {
      const data = parseInput(await readLimited(req, 128))
      exact(data, ['action'])
      const payload = drill.act(data.action)
      return respond(res, data.action === 'access-denied' ? 403 : 200, payload)
    }
    if (!drill && adapter && get && path === '/alerts/challenge') {
      return respond(res, 200, { session: inbox.session, pulseInterval, silenceLimit })
    }
    if (!drill && adapter && post && path === '/alerts/push') {
      const packet = parseInput(await readLimited(req, 2048))
      const accepted = inbox.accept(packet)
      return respond(res, 200, { accepted })
    }
    return respond(res, 404, { error: 'NOT_FOUND' })
  }
  return {
    handle,
    close() {
      clearInterval(watch)
      clearInterval(ticks)
      drill?.close()
      for (const res of clients) res.destroy()
    }
  }
}
