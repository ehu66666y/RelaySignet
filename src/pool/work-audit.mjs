import { request } from 'node:https'
import { createHash } from 'node:crypto'
import { canonical, insist, random } from '../core/codec.mjs'
import { compose, tasks } from '../work/compose.mjs'
import { publicRequest, questions } from '../work/public.mjs'
import { consult, referenceFromKit } from '../work/reference.mjs'
import { downloadKit } from '../local/public-client.mjs'
import { startPeer } from './process.mjs'
import { originName } from './cases.mjs'
import { localRequest } from './network.mjs'

const mode = 'rs-public-kit-audit.v1'
const model = 'synthetic-public'
const keys = { delivery: 'name', update: 'subject', meeting: 'text', digest: 'text', trace: 'text', quote: 'client' }

function synthetic(kind, long) {
  const marker = 'WORK_PRIVATE_' + random(16)
  const key = keys[kind]
  const form = { ...tasks[kind].sample }
  const extra = long ? '甲乙丙。'.repeat(400) + ' <img src="https://example.invalid/"> {{TOTAL}}' : ''
  form[key] = (kind === 'trace' ? 'ERROR ' : '') + marker + ' ' + extra + '\n' + form[key]
  if (kind === 'digest') form.focus = marker
  return { marker, form }
}

export async function auditWork() {
  insist(!arguments.length, 'FIXED_WORK_AUDIT_ONLY')
  const peer = startPeer()
  const results = []
  const rows = []
  const markers = []
  let shared
  let report
  try {
    const station = await peer.call('start', { role: 'archive', scenario: 'public-kit' })
    const { port, token, owner, cert } = station
    const options = { origin: 'https://' + originName + ':' + port, model, token }
    // Alter only transport routing and trust for this test. The public
    // client builds exactly the same headers and body as the real sender.
    function loopback(settings, callback) {
      insist(settings.hostname === originName && Number(settings.port) === port &&
        settings.rejectUnauthorized && settings.path === '/v1/chat/completions', 'FIXED_LOOPBACK_ONLY')
      return request({ ...settings, hostname: '127.0.0.1', servername: originName, ca: cert,
        headers: { ...settings.headers, host: originName + ':' + port } }, callback)
    }
    // Positive control. A normal prompt deliberately reaches the mock account.
    const control = 'CONTROL_RAW_' + random(16)
    const normal = { model, stream: false, messages: [{ role: 'user', content: control }] }
    const positive = await localRequest(port, '/v1/chat/completions', token, normal, { cert })
    insist(positive.status === 200, 'NO_POSITIVE_CONTROL')
    for (const kind of Object.keys(tasks)) {
      const answers = []
      for (const long of [false, true]) {
        const { form, marker } = synthetic(kind, long)
        markers.push(marker)
        // Private material deliberately exists before the request. The public
        // sender has no input position for it. Normal use prefetches just once.
        const kit = await downloadKit(options, loopback)
        shared ??= kit
        const answer = compose(kind, form, kit)
        insist(answer.includes(marker), 'MISSING_LOCAL_VALUE')
        answers.push(answer)
        results.push({ kind, form, answer })
      }
      insist(answers[0] !== answers[1], 'OUTPUT_NOT_PERSONALIZED')
      rows.push({ task: kind, inputs: 2, distinctLocalResults: 2 })
    }
    const [raw, ...stationViews] = await peer.call('report')
    const archive = await localRequest(port, '/account/export', owner, {}, { cert })
    insist(archive.status === 200 && archive.protocol === 'TLSv1.3', 'EXPORT_REQUIRED')
    const [copy, ...exports] = JSON.parse(archive.text)
    insist(raw.body.includes(control) && canonical(copy).includes(control), 'CONTROL_NOT_VISIBLE')
    insist(stationViews.length === results.length && exports.length === results.length, 'CAPTURE_COUNT')
    const expected = JSON.stringify(publicRequest(model))
    for (const [index, view] of stationViews.entries()) {
      insist(view.protocol === 'TLSv1.3' && view.body === expected, 'UNEXPECTED_BODY')
      insist(canonical(view) === canonical(stationViews[0]), 'STATION_DIFFERENCE')
      insist(canonical(exports[index]) === canonical(exports[0]) &&
        canonical(exports[index].request) === canonical(JSON.parse(expected)), 'EXPORT_DIFFERENCE')
    }
    const observed = canonical([stationViews, exports])
    const hostText = canonical(stationViews)
    const exportText = canonical(exports)
    const stationHits = markers.filter(value => hostText.includes(value)).length
    const exportHits = markers.filter(value => exportText.includes(value)).length
    insist(!stationHits && !exportHits && !observed.includes(control), 'PRIVATE_MARKER')
    report = {
      kind: mode, hardwareProof: false, realSubscriptions: 0, externalCalls: 0, tls: 'TLSv1.3',
      rawControlInHost: true, rawControlInExport: true, publicRequests: results.length,
      uniqueRequestBodies: new Set(stationViews.map(v => v.body)).size,
      uniqueHostViews: new Set(stationViews.map(v => canonical(v))).size,
      uniqueAccountRecords: new Set(exports.map(v => canonical(v))).size,
      publicRequestBytes: Buffer.byteLength(expected),
      publicRequestSha256: createHash('sha256').update(expected).digest('hex'),
      privateMarkers: markers.length, stationHits, exportHits, rows
    }
  } finally { await peer.stop() }
  // All tasks must still work when the station no longer exists.
  for (const { kind, form, answer } of results) {
    insist(compose(kind, form, shared) === answer, 'OFFLINE_REUSE_FAILED')
  }
  const reference = referenceFromKit(shared)
  const probes = ['ETIMEDOUT', 'HTTP 429', 'ENOENT', '报价扣款差额', '交付延期', '会议纪要决策']
  insist(probes.length === questions.length)
  let localSelections = 0
  for (const [index, key] of probes.entries()) {
    const { matches } = consult({ reference, question: markers[index] + ' ' + key })
    insist(matches[0]?.line === index + 1 && matches[0].excerpt.includes(shared.answers[index]), 'WRONG_LOCAL_SELECTION')
    localSelections++
  }
  return { ...report, offlineReplays: results.length, localSelections, kitDownloadsNeededForReuse: 0 }
}
