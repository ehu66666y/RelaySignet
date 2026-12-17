import { request } from 'node:http'
import { canonical, insist, MAX_BYTES, parseWire, random } from '../core/codec.mjs'
import { runWithStation } from '../lab/run.mjs'
import { listenLocal, matchesToken, readLimited, respond } from './http.mjs'

// Actual loopback hops make the ordinary host's view auditable. The worker
// and the host still share an OS process in v0.1. No proxy or remote address.
async function post(local, token, payload) {
  const body = Buffer.from(canonical(payload))
  return new Promise((resolve, reject) => {
    const req = request(local.url + '/v1/cipher', {
      method: 'POST', agent: false, timeout: 3000,
      headers: { authorization: 'Bearer ' + token, 'content-length': body.length, 'content-type': 'application/json' }
    }, res => {
      readLimited(res, MAX_BYTES).then(data => {
        insist(res.statusCode === 200, 'LOCAL_TRANSPORT_REJECTED')
        resolve(parseWire(data))
      }).catch(reject)
    })
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.end(body)
  })
}

async function listener(token, handle) {
  return listenLocal(0, async (req, res) => {
    insist(req.method === 'POST' && req.url === '/v1/cipher' && !req.headers.origin && matchesToken(req, token))
    const frame = parseWire(await readLimited(req, MAX_BYTES))
    const reply = await handle(frame)
    respond(res, 200, Buffer.from(canonical(reply)))
  })
}

export function loopbackLab(options, observe = () => {}) {
  return runWithStation(options, async (station, worker, frame) => {
    const workerToken = random()
    const hostToken = random()
    let workerServer
    let hostServer
    try {
      workerServer = await listener(workerToken, worker)
      hostServer = await listener(hostToken, async input => {
        observe('client-host', canonical(input))
        const output = await station.forward(input, async inner => {
          observe('host-worker', canonical(inner))
          const result = await post(workerServer, workerToken, inner)
          observe('worker-host', canonical(result))
          return result
        })
        observe('host-client', canonical(output))
        return output
      })
      return await post(hostServer, hostToken, frame)
    } finally {
      await hostServer?.close()
      await workerServer?.close()
    }
  })
}
