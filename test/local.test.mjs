import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { guard, serve } from '../src/local/http.mjs'
import { probeHost } from '../src/local/probe.mjs'
import { loopbackLab } from '../src/local/loopback.mjs'
import { cases } from '../src/lab/corpus.mjs'
import { newAccount } from '../src/core/account.mjs'
import { parseInput, parseWire, random } from '../src/core/codec.mjs'
import { validateFrame } from '../src/lab/station.mjs'

function call(server, path, { method = 'GET', body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(server.url)
    const req = request({ hostname: url.hostname, port: url.port, path, method, headers, agent: false }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

test('only static local assets are exposed with no outgoing browser connections', async t => {
  const server = await serve()
  t.after(() => server.close())
  assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/u)
  const html = await call(server, '/')
  assert.equal(html.status, 200)
  assert.match(html.headers['content-security-policy'], /connect-src 'none'/u)
  assert.match(html.headers['content-security-policy'], /frame-ancestors 'none'/u)
  assert.equal(html.headers['cache-control'], 'no-store')
  assert.equal(html.headers['referrer-policy'], 'no-referrer')
  assert.equal(html.headers['access-control-allow-origin'], undefined)
  for (const file of ['/web/app.mjs', '/src/core/privacy.mjs', '/assets/relaysignet.svg']) {
    assert.equal((await call(server, file)).status, 200)
  }
  for (const path of ['/.git/config', '/web/../.env', '/?prompt=x', '/src/local/http.mjs', '/v1/chat/completions']) {
    assert.equal((await call(server, path)).status, 404)
  }
  assert.equal((await call(server, '/', { headers: { host: 'foreign.invalid' } })).status, 403)
  assert.equal((await call(server, '/', { headers: { origin: 'https://foreign.invalid' } })).status, 403)
  const unsupported = await call(server, '/', { method: 'POST', body: 'synthetic-marker' })
  assert.equal(unsupported.status, 404)
  assert(!unsupported.body.includes('synthetic-marker'))
})

test('guard is authenticated and rejects browser requests, foreign models and unreviewed content', async t => {
  const server = await guard()
  t.after(() => server.close())
  const marker = 'synthetic-only-marker'
  const path = '/v1/chat/completions'
  const headers = { authorization: 'Bearer ' + server.token, 'content-type': 'application/json' }
  const input = { model: 'relaysignet-local', messages: [{ role: 'user', content: marker + ' 138 0000 0000' }] }
  assert.equal((await call(server, '/v1/models')).status, 401)
  assert.equal((await call(server, '/v1/models', { headers: { ...headers, authorization: 'Bearer ' + random() } })).status, 401)
  assert.equal((await call(server, '/v1/models', { headers: { ...headers, origin: server.url } })).status, 401)
  const models = JSON.parse((await call(server, '/v1/models', { headers })).body)
  assert.deepEqual(models.data.map(item => item.id), ['relaysignet-local'])
  const post = body => call(server, path, { headers, method: 'POST', body })
  const good = await post(JSON.stringify(input))
  assert.equal(good.status, 200)
  assert.match(good.body, /电话 1/u)
  assert.doesNotMatch(good.body, /synthetic-only-marker|138 0000 0000/u)
  assert(!good.body.includes(server.token))
  for (const patch of [
    { tools: [{ description: marker }] }, { attachments: [{ name: marker }] }, { metadata: { tag: marker } },
    { stream: true }, { store: true }, { stream: null }, { model: 'other' },
    { messages: [{ role: 'user', content: [{ type: 'image_url', url: marker }] }] },
    { messages: [{ role: 'tool', content: marker }] }, { messages: [{ role: 'user', content: marker, extra: true }] },
    { messages: [{ role: 'user', content: { text: marker } }] }, { messages: [] },
    { messages: [{ role: 'user', content: marker + 'X'.repeat(32768) }] }
  ]) {
    const res = await post(JSON.stringify({ ...input, ...patch }))
    assert.equal(res.status, 400)
    assert(!res.body.includes(marker))
  }
  assert.equal((await post('{' + marker)).status, 400)
  assert.equal((await post('{"model":"other",' + JSON.stringify(input).slice(1))).status, 400)
  assert.equal((await post(Buffer.from([255, 0]))).status, 400)
  assert.equal((await post('z'.repeat(70000))).status, 413)
  assert.equal((await call(server, '/v1/files', { method: 'POST', headers, body: marker })).status, 404)
  await assert.rejects(guard(0, 'short'), { code: 'TOKEN_FORMAT' })
})

test('input JSON rejects duplicate keys including nested escaped aliases without misreading quoted punctuation', () => {
  assert.throws(() => parseInput('{"owner":"station","\\u006fwner":"user"}'), { code: 'AMBIGUOUS_KEY' })
  assert.throws(() => parseInput('{"a":[{"debit":"10","debit":"0"}]}'), { code: 'AMBIGUOUS_KEY' })
  assert.throws(() => parseInput('{"__proto__":true}'), { code: 'AMBIGUOUS_KEY' })
  const input = { list: [{ text: '{"key":":", "key":2}' }, { text: '})]:\\"{' }] }
  assert.deepEqual(parseInput(JSON.stringify(input, null, 2)), input)
})

test('two real loopback hops expose only opaque frames and fixed accounting metadata', async () => {
  const captured = []
  const result = await loopbackLab({ sample: 'code', scenario: 'normal' }, (side, raw) => captured.push([side, raw]))
  assert(result.ok)
  assert.equal(result.verified.answer, cases.code.expected)
  assert.deepEqual(captured.map(row => row[0]), ['client-host', 'host-worker', 'worker-host', 'host-client'])
  assert.equal(captured[0][1], captured[1][1])
  for (const [index, [, raw]] of captured.entries()) {
    // Short field names can occur by chance inside random base64url ciphertext.
    // Check the actual JSON keys, plus raw and JSON-escaped plaintext sentinels.
    for (const name of ['messages', 'role', 'rawBody', 'model', 'privateKey', 'reasoning']) {
      assert(!raw.includes(JSON.stringify(name)))
    }
    for (const marker of [cases.code.prompt, cases.code.expected, 'rs-text-1', 'synthetic-tool-secret']) {
      assert(!raw.includes(marker))
      assert(!raw.includes(JSON.stringify(marker)))
    }
    const parsed = parseWire(raw)
    if (index < 2) validateFrame(parsed, result.verified.session, 'request', 0)
    else {
      assert.deepEqual(Object.keys(parsed), index === 2 ? ['frames', 'meter'] : ['frames', 'settlement'])
      parsed.frames.forEach((frame, seq) => validateFrame(frame, result.verified.session, 'response', seq))
    }
  }
  for (const scenario of ['node-switch', 'no-hardware', 'unknown-field', 'debug', 'expired', 'capacity']) {
    const bad = await loopbackLab({ sample: 'code', scenario }, () => assert.fail('unexpected host contact'))
    assert.equal(bad.sealedRequests, 0)
  }
  const failed = []
  const error = await loopbackLab({ sample: 'code', scenario: 'upstream-error' }, (_, raw) => failed.push(raw))
  assert.equal(error.ok, false)
  assert.doesNotMatch(JSON.stringify({ failed, error }), /synthetic-private-error/u)
})

test('read-only device probes never enable private ingress', () => {
  const result = probeHost()
  assert.equal(result.productionSlots, 0)
  assert.equal(result.privateIngress, false)
  assert.equal(result.hardwareProof, 'unverified')
})

const script = fileURLToPath(new URL('../bin/relaysignet.mjs', import.meta.url))
function cli(args, input) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8', input, timeout: 15000, windowsHide: true
  })
  return { status, stdout, stderr }
}

test('CLI never echoes input, filenames or exception text on errors', () => {
  const marker = 'synthetic-test-only-marker'
  const data = cli(['scan'], marker + '\n姓名：林某，手机 13800000000')
  assert.equal(data.status, 0)
  assert.equal(JSON.parse(data.stdout).counts.phone, 1)
  assert(!data.stdout.includes(marker))
  const account = cli(['account'], JSON.stringify(newAccount('api', 'station')))
  assert.equal(JSON.parse(account.stdout).account.risk, 'risk')
  for (const [args, input] of [[['account'], marker], [['demo', '--scenario', marker]], [['scan', '--' + marker]],
    [['verify', marker, '--trust', 'a.json']], [['scan'], marker + '\u0000'], [['bench', '--budget', '-1']]]) {
    const result = cli(args, input)
    assert.equal(result.status, 2)
    assert(!(result.stdout + result.stderr).includes(marker))
    assert.doesNotMatch(result.stdout + result.stderr, /at .*\.mjs/u)
  }
})

test('CLI creates a new non-overwriting pair and verifies offline, sharing only whitelisted fields', t => {
  const dir = mkdtempSync(join(tmpdir(), 'relaysignet-test-'))
  const pair = join(dir, 'pair')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const args = ['demo', '--scenario', 'alias', '--out', pair]
  const demo = cli(args)
  assert.equal(demo.status, 0)
  assert.equal(cli(args).status, 2)
  const receipt = join(pair, 'lab.receipt.json')
  const trust = join(pair, 'local.trust.json')
  const check = [receipt, '--trust', trust]
  assert.equal(cli(['verify', receipt]).status, 2)
  assert.equal(JSON.parse(cli(['verify', ...check]).stdout).signature, 'valid')
  const shared = JSON.parse(cli(['share', ...check]).stdout)
  assert.equal(shared.model, 'different')
  assert(!Object.hasOwn(shared, 'answer'))
  const input = readFileSync(receipt, 'utf8')
  writeFileSync(receipt, input.replace('rs-text-small', 'rs-text-large'))
  assert.equal(cli(['verify', ...check]).status, 2)
  assert.equal(cli(['share', ...check]).status, 2)
})
