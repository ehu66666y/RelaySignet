import { canonical, digest, exact, fixed, insist, parseWire, random, Refusal, safeCode } from '../core/codec.mjs'
import { newAccount, preflight } from '../core/account.mjs'
import { scan } from '../core/privacy.mjs'
import { endpoint, newAgreement, newSigner, publicKey, signed, verifySigned } from '../protocol/crypto.mjs'
import { experiments, pickExperiment, poolMode, surfaces } from './cases.mjs'
import { localRequest } from './network.mjs'
import { startPeer } from './process.mjs'

const slot = 'slot-A'
const claim = fixed({ slot, epoch: 1, product: 'synthetic-subscription', scope: 'all-text', tier: 'uniform' })

function markersIn(buffers, markers) {
  return Object.entries(markers).filter(([, value]) => buffers.some(buffer =>
    Buffer.isBuffer(buffer) ? buffer.includes(Buffer.from(value)) : buffer.includes(value)
  )).map(([key]) => key)
}

function fixture(config, provider) {
  const markers = {
    prompt: 'LAB_PROMPT_' + random(16), context: 'LAB_CONTEXT_' + random(16),
    identity: 'demo' + random(12) + '@example.invalid', secret: 'sk-lab-' + random(17),
    reply: provider.answer, error: provider.errorMarker, authorization: provider.login
  }
  const privateText = '虚构事项 ' + markers.prompt + '，邮箱 ' + markers.identity + '，密钥 ' + markers.secret
  const text = config.short ? markers.prompt : config.mask ? scan(privateText).preview : privateText
  const request = {
    id: random(16), text, context: config.short ? '' : markers.context,
    model: 'mock-quota-pool', store: false, stream: true
  }
  return { markers, request }
}

// Independent harness pins the intended assignment before sealing a synthetic
// request. The generated proof makes no claim about a real account or enclave.
async function handshake(config, worker, host) {
  const client = await newAgreement()
  const root = await newSigner()
  const challenge = random()
  const clientKey = await publicKey(client)
  const serverKey = config.mode === 'host-key' ? host.key : worker.key
  const offerHash = await digest(claim)
  const proof = await signed(root, 'pool-fixture', {
    kind: poolMode, challenge, clientKey, serverKey, signer: worker.signer, issued: Date.now(),
    node: config.fault === 'node' ? 'unapproved' : 'fixture',
    offerHash: config.fault === 'before' ? await digest({ ...claim, slot: 'slot-B' }) : offerHash
  })
  const body = await verifySigned(await publicKey(root), 'pool-fixture', proof, 'INVALID_FIXTURE')
  insist(body.node === 'fixture' && body.challenge === challenge && body.clientKey === clientKey &&
    body.serverKey === serverKey && body.signer === worker.signer, 'UNAPPROVED_NODE')
  insist(body.offerHash === offerHash, 'SLOT_CHANGED')
  const session = await digest(proof)
  const channel = config.mode === 'plain' ? null : await endpoint('client', client, proof)
  return { session, channel, offerHash, proof }
}

async function transmit(config, peers, settings, request, progress) {
  const { provider, worker, host, hostToken } = settings
  const { channel, offerHash, proof, session } = await handshake(config, worker, host)
  try {
    await peers.worker.call('configure', { slot, offerHash, evidence: proof, session, tunnel: host.tunnel })
    await peers.host.call('configure', { evidence: proof })
    const payload = { request, offerHash }
    const frame = channel ? await channel.seal(payload) : payload
    progress.submitted++
    const packet = await localRequest(host.port, '/only-synthetic', hostToken, frame)
    if (packet.status === 409) {
      const code = JSON.parse(packet.text).code
      if (['SLOT_CHANGED', 'PROVIDER_SLOT_CHANGED', 'SLOT_UNOBSERVED', 'LEGACY_UNSUPPORTED', 'QUOTA_STOP', 'TLS_NAME_REJECTED',
        'PROVIDER_REJECTED', 'FRAME_REJECTED'].includes(code)) throw new Refusal(code)
    }
    insist(packet.status === 200, 'POOL_HOP_FAILED')
    const part = parseWire(packet.text)
    const received = channel ? await channel.open(part) : part
    exact(received, ['result', 'proof'])
    const observation = await verifySigned(worker.signer, 'pool-observation', received.proof, 'OBSERVATION_MISMATCH')
    const expected = {
      slot, id: request.id, session, offerHash, requestHash: await digest(request),
      responseHash: await digest(received.result)
    }
    insist(canonical(observation) === canonical(expected) && received.result.chunks.join('') === provider.answer,
      'OBSERVATION_MISMATCH')
    progress.delivered = true
  } finally { channel?.close() }
}

async function inspectOwnerViews(provider, markers) {
  const accountViews = {}
  let controlsDenied = 0
  const read = (name, role) => localRequest(provider.port, '/account/' + name, provider[role], {}, { cert: provider.cert })
  for (const name of surfaces) {
    const authorized = await read(name, 'owner')
    const denied = await read(name, 'outsider')
    insist(authorized.status === 200 && authorized.protocol === 'TLSv1.3' && denied.status === 403 &&
      !markersIn([denied.text], markers).length, 'VIEW_CONTROL_FAILED')
    controlsDenied++
    accountViews[name] = markersIn([authorized.text], markers)
  }
  const monitor = await read('monitor', 'owner')
  insist(monitor.status === 403 && !markersIn([monitor.text], markers).length, 'VIEW_CONTROL_FAILED')
  return { accountViews, controlsDenied, monitorDenied: true }
}

export async function auditPool(id) {
  const config = pickExperiment(id)
  // A real private decision is always made before selecting a simulated route.
  const decision = preflight(newAccount('unknown', 'station', 'pool'))
  insist(!decision.allowPrivate && decision.privacy === 'risk', 'POLICY_FAILED')
  const progress = { submitted: 0, delivered: false }
  const base = { id, kind: poolMode, realPrivateSend: decision.allowPrivate,
    privacy: decision.privacy, permission: decision.provenance.permission }
  if (config.mode === 'blocked') return { ...base, ...progress, outcome: 'PRIVATE_STOP', providerRequests: 0 }
  const peers = { provider: startPeer(), worker: startPeer(), host: startPeer() }
  try {
    const start = (role, settings) => peers[role].call('start', { role, scenario: id, settings })
    const provider = await start('provider', {})
    const hostToken = random()
    const workerToken = random()
    const worker = await start('worker', { workerToken, login: provider.login, cert: provider.cert })
    const host = await start('host', { hostToken, workerToken, workerPort: worker.port, providerPort: provider.port })
    const { request, markers } = fixture(config, provider)
    let outcome = 'OBSERVATION_VERIFIED'
    try {
      await transmit(config, peers, { provider, worker, host, hostToken }, request, progress)
    } catch (error) {
      outcome = safeCode(error)
      if (!['SLOT_CHANGED', 'PROVIDER_SLOT_CHANGED', 'SLOT_UNOBSERVED', 'LEGACY_UNSUPPORTED', 'QUOTA_STOP', 'TLS_NAME_REJECTED',
        'PROVIDER_REJECTED', 'UNAPPROVED_NODE'].includes(outcome)) throw error
    }
    const h = await peers.host.call('report')
    const w = await peers.worker.call('report')
    const p = await peers.provider.call('report')
    const views = await inspectOwnerViews(provider, markers)
    // Only enum names and counts leave the audit. Raw test buffers and keys die
    // with this call. Absence means only "not observed at these capture points".
    return {
      ...base, ...progress, outcome, upstreamAttempts: w.upstreamAttempts, workerRead: w.decrypted,
      workerDiagnostic: markersIn(w.diagnostic, markers),
      providerRequests: p.submissions, providerTls: p.deliveredTls,
      clientObservation: { reportedSlot: p.reportedSlot, allocationEvidence: 'none' },
      // Ground truth is collected by the harness AFTER the exchange. The
      // client has no such privileged view of an actual opaque provider.
      harnessOnly: { chargedSlot: p.chargedSlot },
      hostIngress: markersIn(h.ingress, markers), hostProcessing: markersIn(h.processing, markers),
      hostEgress: markersIn(h.egress, markers), tunnel: markersIn(h.tlsRecords, markers),
      tunnelObserved: h.tlsRecords.every(part => part.length > 0),
      providerSaw: markersIn([p.requests], markers), providerMonitorCount: p.monitorCount,
      ...views
    }
  } finally {
    const closed = await Promise.allSettled(Object.values(peers).map(peer => peer.stop()))
    insist(closed.every(item => item.status === 'fulfilled'), 'PEER_CLEANUP')
  }
}

export async function auditAllPools() {
  const rows = []
  for (const id of Object.keys(experiments)) rows.push(await auditPool(id))
  return { kind: poolMode, remoteConnections: 0, hardwareProof: false, actualSubscriptions: 0, rows }
}
