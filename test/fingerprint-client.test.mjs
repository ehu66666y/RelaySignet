import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { collect } from '../src/local/fingerprint-client.mjs'
import { resource } from '../src/local/fingerprint-data.mjs'
import { checkSample, plan } from '../src/fingerprint/sample.mjs'
import { verifyPair } from '../src/fingerprint/compare.mjs'
import { replayRelay } from '../scripts/replay-fingerprint.mjs'

const [suite, reference] = await Promise.all(['suite', 'reference'].map(resource))

test('192 real answer codes survive loopback TLS despite a misleading model name and constant self-report',
  { timeout: 30000 }, async () => {
    const report = await replayRelay()
    assert.equal(report.externalCalls, 0)
    assert.equal(report.delivered, 192)
    assert.equal(report.tls, 'TLSv1.3')
    assert.equal(report.js, 0.437926)
    assert.equal(report.p, 0.0005)
    assert.equal(report.result, 'different')
    assert.equal(report.nearest, 'openai/gpt-5.4-mini')
  })
const settings = {
  origin: 'https://relay.example.invalid', model: 'example-model', token: 'TEST-CREDENTIAL-ONLY',
  mode: 'quick', enroll: false, limit: 48, consent: true
}
const preview = (...args) => spawnSync(process.execPath, ['bin/fingerprint-probe.mjs', ...args], {
  input: 'PRIVATE-INPUT', encoding: 'utf8', env: { ...process.env, RELAYSIGNET_RELAY_KEY: settings.token }
})

// Intercept at the HTTP request boundary. No DNS, sockets, credentials or billable traffic.
function offline(replies = {}) {
  const capture = []
  function transport(options, callback) {
    const request = new EventEmitter()
    request.destroy = () => {}
    request.end = raw => {
      capture.push({ options, payload: JSON.parse(raw.toString()) })
      const override = replies[capture.length] ?? {}
      const message = { role: 'assistant', content: 'TOKEN-FROM-TEST-ONLY', ...override.message }
      const envelope = { model: 'claimed-by-relay', choices: [{ message, finish_reason: override.end ?? 'stop' }] }
      const response = Readable.from([Buffer.from(override.body ?? JSON.stringify(envelope))])
      response.headers = { 'content-type': 'application/json', location: 'https://other.invalid' }
      response.statusCode = override.status ?? 200
      response.complete = override.complete ?? true
      queueMicrotask(() => callback(response))
    }
    return request
  }
  return { capture, transport }
}

test('explicit consent, request budget and fixed schema are enforced before networking', async () => {
  const spy = offline()
  for (const change of [
    { consent: false }, { consent: 'true' }, { model: undefined }, { model: 'site\nX: header' },
    { limit: 0 }, { limit: 47 }, { limit: 49 }, { limit: '48' }, { mode: 'full' }, { enroll: true },
    { prompt: 'replace' }, { origin: 'https://wrong.invalid/path' }, { origin: 'http://example.invalid' },
    { origin: 'https://token@example.invalid' }, { origin: 'https://[::1]' },
    { origin: 'https://xn--omg.example.invalid' }, { token: 'header\nsplit' }, { token: '' }
  ]) await assert.rejects(collect(suite, reference, { ...settings, ...change }, spy.transport))
  await assert.rejects(collect({ ...suite, quick: ['tamper'] }, reference, settings, spy.transport))
  await assert.rejects(collect(suite, { ...reference, models: {} }, settings, spy.transport))
  assert.equal(spy.capture.length, 0)
})

test('actual serialized probes match the pinned plan and use constrained TLS settings', async () => {
  const { transport, capture } = offline()
  const completed = []
  const sample = await collect(suite, reference, settings, transport, n => completed.push(n))
  checkSample(suite, reference, sample)
  assert.deepEqual(completed, Array.from({ length: 48 }, (_, i) => i + 1))
  const probes = plan(suite, 'quick', settings.model).probes
  const requests = probes.flatMap(p => Array(6).fill(JSON.stringify(p.body))).sort()
  assert.deepEqual(capture.map(r => JSON.stringify(r.payload)).sort(), requests)
  for (const { options, payload } of capture) {
    assert.equal(options.hostname, 'relay.example.invalid')
    assert.equal(options.method, 'POST')
    assert.equal(options.path, '/v1/chat/completions')
    assert.equal(options.minVersion, 'TLSv1.2')
    assert.equal(options.servername, options.hostname)
    assert.equal(options.rejectUnauthorized, true)
    assert.equal(options.agent, false)
    assert.equal(typeof options.lookup, 'function')
    assert.equal(options.headers.authorization, 'Bearer ' + settings.token)
    assert.equal(options.headers.cookie, undefined)
    assert.equal(payload.messages.length, 2)
    assert.equal(payload.tools, undefined)
    assert(!JSON.stringify(payload).includes(settings.token))
  }
  assert.doesNotMatch(JSON.stringify(sample), /CREDENTIAL|TOKEN-FROM|example-model|claimed-by|\.invalid/iu)
  const baseline = await collect(suite, reference, {
    ...settings, origin: 'https://openrouter.ai', limit: 96, enroll: true
  }, transport)
  assert.equal(capture.length, 144)
  assert(capture.slice(48).every(entry => entry.options.path === '/api/v1/chat/completions'))
  assert.equal(verifyPair(suite, reference, sample, baseline).claimed.js, 0)
})

test('an empty, partial, malformed, oversized, redirect or tool response stops every remaining request', async () => {
  for (const reply of [
    { message: { content: '   ' } }, { message: { content: 'x'.repeat(129) } },
    { message: { tool_calls: [{}] } }, { end: 'length' }, { end: 'content_filter' },
    { body: 'malformed' }, { status: 302 }, { status: 429 }, { complete: false },
    { body: 'x'.repeat(300000) }, { message: { refusal: 'true' } }
  ]) {
    const spy = offline({ 3: reply })
    await assert.rejects(collect(suite, reference, settings, spy.transport))
    assert.equal(spy.capture.length, 3)
  }
})

test('probe CLI previews with no credentials, and refuses accidental sends and file replacement', t => {
  const tmp = mkdtempSync(join(tmpdir(), 'rs-fp-guard-'))
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const dest = join(tmp, 'do-not-overwrite.rsfp.json')
  writeFileSync(dest, 'untouched')
  const base = ['--model', settings.model, '--origin', settings.origin, '--out', dest]
  const planned = preview('--mode', 'full', '--enroll')
  assert.equal(planned.status, 0)
  const info = JSON.parse(planned.stdout)
  assert.equal(info.networkRequests, 0)
  assert.equal(info.requests, 384)
  assert.doesNotMatch(planned.stdout, /TEST-CREDENTIAL|PRIVATE-INPUT/u)
  for (const args of [base, ['--send-probes', ...base], ['--send-probes', '--max-requests', '47', ...base],
    ['--mode', 'full', '--mode', 'quick'], ['--input', 'PRIVATE-INPUT'], ['--send-probes', '--max-requests', '48', ...base]]) {
    const result = preview(...args)
    assert.equal(result.status, 2)
    assert.doesNotMatch(result.stdout + result.stderr, /TEST-CREDENTIAL|PRIVATE-INPUT|relay\.example|do-not-overwrite/u)
  }
  assert.equal(readFileSync(dest, 'utf8'), 'untouched')
})
