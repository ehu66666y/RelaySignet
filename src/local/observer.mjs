// For a separately controlled observer on this machine. When an external
// observer signs remotely, bridge only the challenge and the signed packets.
// Never copy that observer's private key to the gateway or the UI.
import { request } from 'node:http'
import { exact, insist, integer, parseInput, un64 } from '../core/codec.mjs'
import { issuer, pulseInterval, silenceLimit } from '../alerts/protocol.mjs'
import { readLimited } from './http.mjs'

async function exchange(port, packet) {
  integer(port, 1, 65535)
  const post = packet !== undefined
  const payload = post ? JSON.stringify(packet) : undefined
  if (post) insist(Buffer.byteLength(payload) <= 2048, 'SIZE_LIMIT')
  const res = await new Promise((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1', port, agent: false,
      path: post ? '/alerts/push' : '/alerts/challenge',
      method: post ? 'POST' : 'GET', timeout: 2500,
      headers: post ? { 'Content-Type': 'application/json' } : {}
    }, resolve)
    req.on('timeout', () => req.destroy(new Error('OBSERVER_TIMEOUT')))
    req.on('error', reject)
    req.end(payload)
  })
  try {
    insist(res.statusCode === 200, 'OBSERVER_REJECTED')
    return parseInput(await readLimited(res, 512))
  } finally { res.destroy() }
}

export async function challenge(port) {
  const data = await exchange(port)
  exact(data, ['session', 'pulseInterval', 'silenceLimit'])
  un64(data.session, 32)
  insist(data.pulseInterval === pulseInterval && data.silenceLimit === silenceLimit, 'OBSERVER_TIMING')
  return data.session
}

export async function deliver(port, packet) {
  const data = await exchange(port, packet)
  exact(data, ['accepted'])
  insist(typeof data.accepted === 'boolean', 'OBSERVER_RESPONSE')
  return data.accepted
}

export async function attachObserver(port, privateKey, channel) {
  const sign = issuer(privateKey, channel, await challenge(port))
  let tail = Promise.resolve()
  // The observer must explicitly vouch for each pulse, and stop issuing them
  // if its monitored access path becomes unavailable. No synthetic keepalive.
  return (operation, requestId, occurredAt) => {
    const packet = sign(operation, requestId, occurredAt)
    const sent = tail.then(() => deliver(port, packet))
    // The caller sees the failure. Later observations remain deliverable and
    // the monitor will surface any break in the signed chain.
    tail = sent.catch(() => {})
    return sent
  }
}
