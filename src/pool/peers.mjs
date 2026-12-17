import { canonical, digest, exact, insist, parseWire, Refusal, safeCode } from '../core/codec.mjs'
import { listenLocal, matchesToken, readLimited, respond } from '../local/http.mjs'
import { endpoint, newAgreement, newSigner, publicKey, signed } from '../protocol/crypto.mjs'
import { parseSyntheticSse } from '../lab/upstream.mjs'
import { localRequest, readPort, tapTunnel } from './network.mjs'

async function listener(token, handler) {
  let used = false
  const server = await listenLocal(0, async (req, res) => {
    insist(!used && !req.headers.origin && req.url === '/only-synthetic' &&
      req.method === 'POST' && matchesToken(req, token), 'LOCAL_ONLY')
    used = true
    try {
      const raw = await readLimited(req, 65536)
      const value = await handler(raw)
      respond(res, 200, Buffer.from(canonical(value)))
    } catch (error) {
      respond(res, 409, { code: safeCode(error) })
    }
  })
  return { port: readPort(server.url), close: server.close }
}

function readReply(res) {
  if (res.status !== 200) {
    if (res.status === 409) {
      const code = JSON.parse(res.text).code
      if (['SLOT_CHANGED', 'PROVIDER_SLOT_CHANGED', 'SLOT_UNOBSERVED', 'QUOTA_STOP', 'TLS_NAME_REJECTED', 'PROVIDER_REJECTED',
        'FRAME_REJECTED', 'UPSTREAM_REJECTED'].includes(code)) throw new Refusal(code)
    }
    throw new Refusal('POOL_HOP_FAILED')
  }
  return parseWire(res.text)
}

// This child owns the mock account and performs upstream TLS itself. There
// is no TLS termination or trust in a certificate chosen by the station.
export async function makeWorker(config, settings) {
  const exchange = await newAgreement()
  const signing = await newSigner()
  let binding
  let channel
  let upstreamAttempts = 0
  let decrypted = false
  const diagnostic = []
  const server = await listener(settings.workerToken, async raw => {
    insist(binding, 'WORKER_NOT_BOUND')
    const packet = parseWire(raw)
    exact(packet, ['slot', 'inner'])
    insist(packet.slot === binding.slot && packet.slot === 'slot-A', 'SLOT_CHANGED')
    const payload = channel ? await channel.open(packet.inner) : packet.inner
    exact(payload, ['offerHash', 'request'])
    insist(payload.offerHash === binding.offerHash, 'SLOT_CHANGED')
    const request = payload.request
    exact(request, ['id', 'text', 'context', 'model', 'store', 'stream'])
    insist(request.model === 'mock-quota-pool' && request.stream === true && request.store === false)
    decrypted = true
    upstreamAttempts++
    const response = await localRequest(binding.tunnel, '/synthetic/text', settings.login, request,
      { cert: settings.cert, wrongName: config.fault === 'certificate' })
    if (response.status === 429) throw new Refusal('QUOTA_STOP')
    insist(response.status === 200 && response.protocol === 'TLSv1.3', 'PROVIDER_REJECTED')
    insist(response.slot !== null, 'SLOT_UNOBSERVED')
    insist(response.slot === binding.slot, 'PROVIDER_SLOT_CHANGED')
    const result = parseSyntheticSse([Buffer.from(response.text)])
    // Deliberate positive control for synthetic markers only. The diagnostic
    // is returned to the test harness in memory, never to stdout or a file.
    if (config.diagnostic) diagnostic.push(canonical({ request, result }))
    const proof = await signed(signing, 'pool-observation', {
      id: request.id, session: binding.session, offerHash: binding.offerHash, slot: response.slot,
      requestHash: await digest(request), responseHash: await digest(result)
    })
    const reply = { result, proof }
    return channel ? channel.seal(reply) : reply
  })
  return {
    setup: { port: server.port, key: await publicKey(exchange), signer: await publicKey(signing) },
    async configure(info) {
      insist(!binding, 'SESSION_CONSUMED')
      binding = info
      if (config.mode === 'sealed') channel = await endpoint('worker', exchange, binding.evidence)
    },
    report: () => ({ upstreamAttempts, decrypted, diagnostic }),
    close: () => server.close()
  }
}

// Both negative controls run exclusively on generated fixtures. The host
// observes only its own ingress, processing, egress and TCP tunnel buffers.
export async function makeHost(config, settings) {
  const exchange = await newAgreement()
  const tunnel = await tapTunnel(settings.providerPort)
  const log = { ingress: [], processing: [], egress: [] }
  let channel
  const server = await listener(settings.hostToken, async raw => {
    log.ingress.push(raw)
    const part = parseWire(raw)
    if (config.fault === 'legacy') {
      // A stock chat handler requires a model and messages at the top level.
      // A sealed frame cannot satisfy this application protocol.
      insist(typeof part.model === 'string' && Array.isArray(part.messages), 'LEGACY_UNSUPPORTED')
    }
    const inner = channel ? await channel.open(part) : part
    log.processing.push(canonical(inner))
    const toWorker = { slot: config.fault === 'late' ? 'slot-B' : 'slot-A', inner }
    const response = await localRequest(settings.workerPort, '/only-synthetic', settings.workerToken, toWorker)
    log.processing.push(response.text)
    const result = readReply(response)
    const returned = channel ? await channel.seal(result) : result
    log.egress.push(canonical(returned))
    return returned
  })
  return {
    setup: { port: server.port, key: await publicKey(exchange), tunnel: tunnel.port },
    async configure(info) {
      if (config.mode === 'host-key') channel = await endpoint('worker', exchange, info.evidence)
    },
    report: () => ({ ...log, tlsRecords: tunnel.data() }),
    async close() { await server.close(); await tunnel.close() }
  }
}
