// Isolated test network. The lab supervisor pins both ephemeral leafs out of
// band. This proves TLS possession only. It never designates a TEE or real URL.
import { request } from 'node:https'
import { checkServerIdentity } from 'node:tls'
import { X509Certificate } from 'node:crypto'
import { Refusal, insist, integer } from '../core/codec.mjs'
import { loopback } from '../pool/network.mjs'
import { originName } from '../pool/cases.mjs'

export const workerName = 'worker.relaysignet.invalid'
// Leave space for base64 expansion and the mock transcript in owner exports.
export const maxBody = 160 * 1024
export const routes = Object.freeze({
  responses: '/v1/responses', messages: '/v1/messages', chat: '/v1/chat/completions'
})
const accountPaths = ['usage', 'history', 'live', 'export', 'monitor', 'enable'].map(k => '/owner/' + k)
export const streamType = 'text/event-stream'

export function target(port, name, cert) {
  insist(name === workerName || name === originName, 'LOCAL_ONLY')
  return { port: integer(port, 1, 65535), name, cert }
}

// One fresh TLS connection, no session cache, redirects, env proxy or retries.
// Request bytes never become a URL, a header, an exception or a routing hint.
export function post(endpoint, path, token, bytes, onChunk) {
  const { port, name, cert } = target(endpoint.port, endpoint.name, endpoint.cert)
  insist(Object.values(routes).includes(path) ||
    (name === originName && accountPaths.includes(path)), 'LOCAL_ONLY')
  insist(Buffer.isBuffer(bytes) && bytes.length <= maxBody, 'SIZE_LIMIT')
  const pin = new X509Certificate(cert)
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Refusal('NATIVE_TLS_OR_STREAM_REJECTED'))
    const req = request({
      hostname: loopback, port, path, method: 'POST', agent: false, timeout: 8000,
      servername: name, ca: cert, rejectUnauthorized: true, minVersion: 'TLSv1.3',
      checkServerIdentity(host, leaf) {
        if (!pin.raw.equals(leaf.raw)) return new Error('PIN_MISMATCH')
        return checkServerIdentity(host, leaf)
      },
      headers: {
        authorization: 'Bearer ' + token, 'content-length': bytes.length,
        'content-type': 'application/json', connection: 'close'
      }
    }, res => {
      async function receive() {
        const protocol = res.socket.getProtocol()
        const status = res.statusCode
        const type = res.headers['content-type']?.split(';')[0]
        insist(protocol === 'TLSv1.3', 'TLS_VERSION')
        if (onChunk) insist(status === 200 && type === streamType, 'BAD_STREAM')
        const chunks = []
        let size = 0
        for await (const chunk of res) {
          size += chunk.length
          insist(size <= (onChunk ? maxBody : maxBody * 2), 'SIZE_LIMIT')
          if (onChunk) await onChunk(chunk)
          else chunks.push(chunk)
        }
        insist(res.complete, 'PARTIAL_STREAM')
        resolve({ status, type, protocol, bytes: Buffer.concat(chunks) })
      }
      receive().catch(() => { res.destroy(); fail() })
    })
    req.once('error', fail)
    req.once('timeout', () => req.destroy())
    req.end(bytes)
  })
}
