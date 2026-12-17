import { createServer as createTunnel, connect } from 'node:net'
import { request as http } from 'node:http'
import { request as https } from 'node:https'
import { checkServerIdentity } from 'node:tls'
import { X509Certificate } from 'node:crypto'
import { canonical, insist, MAX_BYTES, Refusal } from '../core/codec.mjs'
import { originName } from './cases.mjs'

export const loopback = '127.0.0.1'

export async function bind(server) {
  server.maxConnections = 8
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ host: loopback, port: 0, exclusive: true }, resolve)
  })
  return server.address().port
}

export function close(server) {
  return new Promise(resolve => {
    server.close(resolve)
    server.closeAllConnections?.()
  })
}

// All destinations are literal loopback addresses, never proxy URLs or user
// input. The generated leaf is the only accepted certificate for this run.
export function localRequest(port, path, token, payload, tls = null) {
  return new Promise((resolve, reject) => {
    const raw = Buffer.from(canonical(payload))
    const pinned = tls ? new X509Certificate(tls.cert) : null
    const opts = {
      hostname: loopback, port, path, method: 'POST', agent: false, timeout: 5000,
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json',
        'content-length': raw.length, connection: 'close' },
      ...(tls ? {
        ca: tls.cert, servername: tls.wrongName ? 'different.relaysignet.invalid' : originName,
        rejectUnauthorized: true, minVersion: 'TLSv1.3',
        checkServerIdentity(name, cert) {
          if (!cert.raw.equals(pinned.raw)) return new Error('PIN_MISMATCH')
          return checkServerIdentity(name, cert)
        }
      } : {})
    }
    const req = (tls ? https : http)(opts, response => {
      const chunks = []
      const protocol = response.socket.getProtocol?.() ?? 'local-http'
      let size = 0
      response.on('data', data => {
        size += data.length
        if (size > MAX_BYTES) response.destroy()
        else chunks.push(data)
      })
      response.once('error', () => reject(new Refusal('LOCAL_IO')))
      response.once('aborted', () => reject(new Refusal('LOCAL_IO')))
      response.once('end', () => resolve({
        status: response.statusCode, text: Buffer.concat(chunks).toString('utf8'),
        slot: response.headers['x-lab-slot'] ?? null, protocol
      }))
    })
    req.on('error', error => {
      const code = error.code === 'ERR_TLS_CERT_ALTNAME_INVALID' ? 'TLS_NAME_REJECTED' : 'LOCAL_IO'
      reject(new Refusal(code))
    })
    req.on('timeout', () => req.destroy())
    req.end(raw)
  })
}

// A transparent TCP hop under the simulated operator's control. Capture each
// direction separately to detect a test marker even across record boundaries.
export async function tapTunnel(port) {
  const inbound = []
  const outbound = []
  const connections = new Set()
  const server = createTunnel(client => {
    if (connections.size >= 4) return client.destroy()
    const remote = connect({ host: loopback, port })
    const stop = () => { client.destroy(); remote.destroy() }
    for (const [socket, capture] of [[client, outbound], [remote, inbound]]) {
      connections.add(socket)
      socket.setTimeout(5000, stop)
      socket.on('error', stop)
      socket.on('close', () => connections.delete(socket))
      let size = 0
      socket.on('data', bytes => {
        size += bytes.length
        if (size > MAX_BYTES) stop()
        else capture.push(bytes)
      })
    }
    client.pipe(remote)
    remote.pipe(client)
  })
  return {
    port: await bind(server),
    data: () => [Buffer.concat(outbound), Buffer.concat(inbound)],
    async close() {
      for (const socket of connections) socket.destroy()
      await close(server)
    }
  }
}

export function readPort(url) {
  const u = new URL(url)
  insist(u.hostname === loopback && u.protocol === 'http:' && u.port, 'LOCAL_ONLY')
  return Number(u.port)
}
