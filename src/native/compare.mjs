import { insist, parseInput, random, safeCode } from '../core/codec.mjs'
import { startPeer } from '../pool/process.mjs'
import { certificate } from '../pool/provider.mjs'
import { originName } from '../pool/cases.mjs'
import { post, routes, target, workerName } from './transport.mjs'
import { checkBody, readStream, workload } from './transcript.mjs'

const scenario = 'native-loopback-v1'
const empty = Buffer.from('{}')
const start = (peer, role, settings) => peer.call('start', { scenario, role, settings })
const count = items => items.filter(Boolean).length

async function exercise(api, world, feed, seed, fault = 'none', observe) {
  const origin = startPeer()
  const worker = startPeer()
  const station = startPeer()
  try {
    const [up, bridge] = await Promise.all([
      start(origin, 'native-origin', { api, world, seed, fault }),
      start(worker, 'native-worker', { api })
    ])
    const host = await start(station, 'native-station', { ingress: bridge.port, egress: up.port })
    // Substitution controls use distinct keys with the same DNS identity.
    await worker.call('configure', {
      port: host.egress, cert: fault === 'egress-key' ? certificate(originName).cert : up.cert, owner: up.owner
    })
    const front = target(host.ingress, workerName,
      fault === 'ingress-key' ? certificate(workerName).cert : bridge.cert)
    const account = target(up.port, originName, up.cert)
    const read = async name => {
      const result = await post(account, '/owner/' + name, up.owner, empty)
      insist(result.status === 200, 'OWNER_VIEW')
      return parseInput(result.bytes.toString())
    }
    const denied = async (name, token) =>
      (await post(account, '/owner/' + name, token, empty)).status === 403
    const observed = []
    const live = []
    const exported = []
    let past = false
    let previous
    let failure
    for (let turn = 0; turn < feed.length; turn++) {
      if (turn === 1 && world === 'switch') insist((await read('enable')).enabled)
      const raw = feed.body(turn, previous)
      const alias = observe && random(16)
      checkBody(api, raw)
      const input = Buffer.from(raw)
      const chunks = []
      let first = false
      try {
        await post(front, routes[api], bridge.ticket, input, async chunk => {
          chunks.push(chunk)
          if (!first && Buffer.concat(chunks).includes('\n\n')) {
            first = true
            const copy = (await read('live')).input
            insist(copy === null || copy === input.toString('base64'), 'LIVE_MISMATCH')
            live.push(copy !== null)
            if (copy !== null && observe) await observe('plaintext-read', alias)
            await origin.call('configure', { resume: true })
          }
        })
        const output = Buffer.concat(chunks)
        insist(first && chunks.length >= 2, 'NO_STREAM')
        previous = readStream(api, output)
        if (turn === 1) insist(previous.call, 'MISSING_TOOL_ITEM')
        observed.push({ input, output })
        const record = await read('export')
        if (record.input !== null) {
          insist(record.input === input.toString('base64') &&
            record.output === output.toString('base64'), 'EXPORT_MISMATCH')
          if (observe) await observe('plaintext-export', alias)
          if (turn > 0 && feed.markers.length) {
            past ||= Buffer.from(record.input, 'base64').includes(feed.markers[0])
          }
        } else insist(record.output === null)
        exported.push(record.input !== null)
      } catch (error) {
        if (fault === 'none') throw error
        failure = safeCode(error)
        break
      }
    }
    const [frames, records, accepted] = await Promise.all([
      station.call('report'), origin.call('report'), worker.call('report')
    ])
    if (fault !== 'none') return {
      failure, workerReceived: accepted, originReceived: records.length, accepted: observed.length
    }
    insist(accepted === feed.length && records.length === feed.length, 'MISSING_TURN')
    const matches = observed.map(({ input, output }, i) => {
      const r = records[i]
      return r.complete && input.equals(Buffer.from(r.input, 'base64')) &&
        output.equals(Buffer.from(r.output, 'base64'))
    })
    insist(matches.every(Boolean), 'NATIVE_BYTE_MISMATCH')
    const history = await read('history')
    const usage = await read('usage')
    insist(usage.calls === feed.length && history.records.length === 0 &&
      await denied('export', random()) && await denied('monitor', up.owner), 'OWNER_CONTROL')
    // This compares the captured sockets only. It is not an attestation or a
    // substitute for hardware isolation, and says nothing about side channels.
    const needles = [seed, up.owner, ...feed.markers,
      ...observed.flatMap(({ input, output }) => [input, output])]
    insist(frames.length === 4 && frames.every(b => b.length > 0), 'EMPTY_CAPTURE')
    const hits = count(needles.map(key => frames.some(frame => frame.includes(key))))
    insist(hits === 0, 'STATION_EXPOSURE')
    return {
      observed,
      summary: {
        world, matchedRequestAndResponse: count(matches), streamedBeforeEnd: live.length,
        turns: matches.map((equal, i) => ({ equal, live: live[i], exported: exported[i] })),
        stationCaptureDirections: frames.length, stationHits: hits, ownerUsage: usage.calls,
        ownerHistory: history.records.length, ownerLiveReads: count(live),
        ownerFullExports: count(exported), earlierPromptInLaterExport: feed.length > 1 ? past : null,
        providerOnlyRecords: records.length, ownerMonitorAccess: false, outsiderAccess: false
      }
    }
  } finally {
    await Promise.allSettled([station.stop(), worker.stop(), origin.stop()])
  }
}

async function pair(api, raw, observe) {
  const feed = workload(api, raw)
  const seed = random(22)
  const summary = []
  let reference
  for (const world of feed.length > 1 ? ['meter', 'copy', 'switch'] : ['meter', 'copy']) {
    const result = await exercise(api, world, feed, seed, 'none', observe)
    reference ??= result.observed
    insist(reference.length === result.observed.length &&
      reference.every(({ input, output }, i) => input.equals(result.observed[i].input) &&
        output.equals(result.observed[i].output)), 'WORLDS_DIFFER')
    summary.push(result.summary)
  }
  return { api, path: routes[api], rounds: feed.length, identicalApplicationBodies: true, worlds: summary }
}

export async function compareNative(api, raw, observe) {
  insist(api === undefined || Object.hasOwn(routes, api), 'NATIVE_API')
  insist(raw === undefined || api !== undefined, 'SELECT_NATIVE_API')
  insist(observe === undefined || (typeof observe === 'function' && raw === undefined), 'SYNTHETIC_OBSERVER_ONLY')
  const paths = []
  for (const name of api === undefined ? Object.keys(routes) : [api]) {
    paths.push(await pair(name, raw, observe))
  }
  return {
    kind: 'relaysignet.native.loopback.v1', transport: 'TLSv1.3', isolation: 'ordinary-processes',
    requestSource: raw === undefined ? 'synthetic-multiturn' : 'stdin',
    realProviderCalls: 0, modelInference: false, hardwareAttested: false, realAccountPrivacy: 'unknown',
    paths
  }
}

export async function negativeControl(fault) {
  insist(['ingress-key', 'egress-key', 'short', 'redirect', 'echo-error'].includes(fault))
  return exercise('responses', 'copy', workload('responses'), random(22), fault)
}
