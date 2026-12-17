import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { random } from '../src/core/codec.mjs'
import { compareNative, negativeControl } from '../src/native/compare.mjs'
import { checkBody, readStream, renderStream, workload } from '../src/native/transcript.mjs'
import { maxBody, routes, target } from '../src/native/transport.mjs'

const published = JSON.parse(readFileSync(new URL('../docs/data/native.json', import.meta.url)))
const { controls, ...summary } = published

test('same native bodies over 27 fresh double TLS sessions, different owner observations', async () => {
  const result = await compareNative()
  assert.deepEqual(result, summary)
  assert.equal(result.hardwareAttested, false)
  assert.equal(result.realProviderCalls, 0)
  assert.equal(result.realAccountPrivacy, 'unknown')
  assert.equal(result.paths.length, 3)
  for (const path of result.paths) {
    assert.equal(path.identicalApplicationBodies, true)
    for (const row of path.worlds) {
      assert.equal(row.stationHits, 0)
      assert.equal(row.stationCaptureDirections, 4)
      assert.equal(row.ownerHistory, 0)
      assert.equal(row.ownerUsage, 3)
      assert.equal(row.matchedRequestAndResponse, 3)
      assert.equal(row.streamedBeforeEnd, 3)
      assert.equal(row.ownerMonitorAccess, false)
      assert.equal(row.outsiderAccess, false)
      const expected = { meter: [false, false, false], copy: [true, true, true],
        switch: [false, true, true] }[row.world]
      assert.deepEqual(row.turns.map(r => r.live), expected)
      assert.deepEqual(row.turns.map(r => r.exported), expected)
      assert.equal(row.earlierPromptInLaterExport, expected[2])
    }
  }
})

for (const [fault, expected] of Object.entries(controls)) {
  test('native control · ' + fault + ' · no automatic retry or usable reply', async () => {
    assert.deepEqual(await negativeControl(fault), expected)
    assert.equal(expected.accepted, 0)
    if (fault === 'ingress-key') assert.equal(expected.workerReceived, 0)
    if (fault.endsWith('key')) assert.equal(expected.originReceived, 0)
    else assert.equal(expected.originReceived, 1)
  })
}

test('arbitrary caller bytes and model options survive, reports omit all private fields', () => {
  const marker = random()
  const raw = ' {\r\n   "store": false, "model": "' + marker + '", "stream": true,' +
    '"input":[{"role":"user","content":"𝄞  你好\\r\\n\\tfoo()\\\\bar"}],' +
    '"custom":{"β":1.00e-7,"url":"https://not-a-route.invalid/' + marker + '"} }\r\n'
  const result = spawnSync(process.execPath,
    ['bin/relaysignet.mjs', 'native', '--api', 'responses', '--stdin'],
    { input: raw, encoding: 'utf8', timeout: 30000 })
  assert.equal(result.status, 0)
  assert.equal(result.stderr, '')
  assert(!result.stdout.includes(marker) && !result.stdout.includes('foo()'))
  const report = JSON.parse(result.stdout)
  assert.equal(report.requestSource, 'stdin')
  const [path] = report.paths
  assert.equal(path.rounds, 1)
  assert.deepEqual(path.worlds.map(w => w.matchedRequestAndResponse), [1, 1])
  assert.deepEqual(path.worlds.map(w => w.ownerFullExports), [0, 1])
})

test('a large Chat Completions payload arrives with unchanged whitespace and Unicode', async () => {
  const raw = JSON.stringify({ model: random(), stream: true, messages: [
    { role: 'user', content: 'e\u0301 x\n\t🤖'.repeat(12000) }
  ] })
  const input = raw.padEnd(raw.length + maxBody - Buffer.byteLength(raw))
  assert.equal(Buffer.byteLength(input), 160 * 1024)
  const report = await compareNative('chat', input)
  assert.equal(report.paths[0].worlds[1].ownerFullExports, 1)
  assert.equal(report.paths[0].worlds[0].stationHits, 0)
  assert.throws(() => workload('chat', input + ' '), { code: 'SIZE_LIMIT' })
})

test('a URL or a supplied path cannot select the mock destination', async () => {
  assert.throws(() => target(80, 'example.invalid', ''), { code: 'LOCAL_ONLY' })
  await assert.rejects(compareNative('https://example.invalid'), { code: 'NATIVE_API' })
  await assert.rejects(compareNative('constructor'), { code: 'NATIVE_API' })
  await assert.rejects(compareNative(undefined, '{}'), { code: 'SELECT_NATIVE_API' })
  const sample = { model: random(), stream: true, store: false, input: ['x'] }
  for (const extra of [{ previous_response_id: null }, { conversation: 'x' }, { store: true }, { background: true }]) {
    assert.throws(() => checkBody('responses', JSON.stringify({ ...sample, ...extra })), { code: 'STATELESS_INPUT_REQUIRED' })
  }
  assert.throws(() => checkBody('responses', '{"store":true,"st\\u006fre":false}'), { code: 'AMBIGUOUS_KEY' })
})

for (const api of Object.keys(routes)) {
  test('actual SSE items, tool call id, result and source propagate to turn 3 · ' + api, () => {
    const feed = workload(api)
    const key = random(25)
    let previous
    for (let i = 0; i < 3; i++) {
      const raw = feed.body(i, previous)
      checkBody(api, raw)
      assert(raw.includes(feed.markers[0]))
      if (i === 2) {
        assert(feed.markers.every(mark => raw.includes(mark)))
        assert(raw.includes(previous.call) && raw.includes(key + '_0'))
        if (api === 'responses') assert(raw.includes('synthetic_' + key + '_1'))
      }
      const [head, tail] = renderStream(api, key, i)
      assert.throws(() => readStream(api, Buffer.from(head)), { code: 'INCOMPLETE_NATIVE_STREAM' })
      assert.throws(() => readStream(api, Buffer.from(head + tail + tail)), { code: 'INCOMPLETE_NATIVE_STREAM' })
      previous = readStream(api, Buffer.from(head + tail))
    }
  })
}
