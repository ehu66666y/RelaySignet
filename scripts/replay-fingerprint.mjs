// An intentionally mislabeled loopback stream of ordinary chat responses.
// Only fixed public data, a fresh local credential, and an ephemeral TLS leaf.
import { createServer, request } from 'node:https'
import { deepStrictEqual, equal } from 'node:assert/strict'
import { canonical, random } from '../src/core/codec.mjs'
import { verifyFingerprint } from '../src/fingerprint/compare.mjs'
import { plan, replay } from '../src/fingerprint/sample.mjs'
import { collect } from '../src/local/fingerprint-client.mjs'
import { resource } from '../src/local/fingerprint-data.mjs'
import { matchesToken, readLimited, respond } from '../src/local/http.mjs'
import { originName } from '../src/pool/cases.mjs'
import { bind, close, loopback } from '../src/pool/network.mjs'
import { certificate } from '../src/pool/provider.mjs'

export async function replayRelay() {
  const [suite, reference, holdout] = await Promise.all(['suite', 'reference', 'holdout'].map(resource))
  const claim = 'openai/gpt-5.4'
  const actual = 'openai/gpt-5.4-mini'
  const mode = 'full'
  const token = random()
  const tls = certificate()
  const expected = replay(suite, reference, holdout, actual, mode)
  const batch = plan(suite, mode, claim)
  const responses = new Map()
  for (const { id, body } of batch.probes) {
    const answers = expected.cells[id].map(code => reference.dictionary[id][code])
    equal(answers.every(Boolean), true)
    responses.set(canonical(body), answers)
  }
  equal(responses.size, batch.probes.length)
  let delivered = 0
  const server = createServer({ ...tls, minVersion: 'TLSv1.3' }, async (req, res) => {
    try {
      equal(req.socket.remoteAddress, loopback)
      equal(req.socket.getProtocol(), 'TLSv1.3')
      equal(req.method, 'POST')
      equal(req.url, '/v1/chat/completions')
      equal(matchesToken(req, token), true)
      const raw = await readLimited(req, 4096)
      const content = responses.get(canonical(JSON.parse(raw)))?.shift()
      equal(typeof content, 'string')
      delivered++
      respond(res, 200, { model: claim, system_fingerprint: 'same-declared-value-for-every-response',
        choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] })
    } catch { respond(res, 400, { error: 'UNEXPECTED_PROBE' }) }
  })
  const port = await bind(server)
  try {
    const local = (options, callback) => {
      equal(options.hostname, originName)
      equal(Number(options.port), port)
      equal(options.servername, originName)
      equal(options.rejectUnauthorized, true)
      return request({ ...options, hostname: loopback, ca: tls.cert,
        headers: { ...options.headers, host: originName + ':' + port } }, callback)
    }
    const captured = await collect(suite, reference, { token, origin: 'https://' + originName + ':' + port,
      model: claim, mode, limit: batch.requests, consent: true, enroll: false }, local)
    deepStrictEqual(captured, expected)
    equal(delivered, 192)
    const result = verifyFingerprint(suite, reference, captured, claim)
    equal(result.result, 'different')
    equal(result.nearest[0].name, actual)
    return { scope: 'public-holdout-loopback', tls: 'TLSv1.3', delivered, externalCalls: 0,
      advertised: claim, replayed: actual, sameSelfReportedFingerprint: true, result: result.result,
      js: result.claimed.js, p: result.claimed.p, nearest: result.nearest[0].name }
  } finally { await close(server) }
}

if (import.meta.main) console.log(JSON.stringify(await replayRelay(), null, 2))
