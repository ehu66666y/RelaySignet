import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer, request } from 'node:http'
import { random } from '../src/core/codec.mjs'
import { bind, close } from '../src/pool/network.mjs'
import { privateChat } from '../src/local/private-chat.mjs'
import { modelPost } from '../src/local/model-wire.mjs'
import { downloadKit } from '../src/local/public-client.mjs'
import { builtin } from '../src/work/builtin.mjs'
import { steps } from '../src/work/public.mjs'

const message = content => ({ role: 'user', content })
const text = 'LOCAL_PRIVATE_CHAT_' + random()
const secret = 'PRIVATE_ENGINE_DIAGNOSTIC_' + random()
const valid = { model: 'relaysignet-private', messages: [message(text)], stream: false, store: false }
const done = (content, extra = {}) => ({ finish_reason: 'stop', message: { role: 'assistant', content, ...extra } })
const envelope = choices => JSON.stringify({ choices })
const url = '/v1/chat/completions'

function call(server, value = valid, path = url, headers = {}) {
  const port = new URL(server.url).port
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, method: value === null ? 'GET' : 'POST',
      headers: { authorization: 'Bearer ' + server.token, 'content-type': 'application/json', ...headers },
      agent: false }, res => {
      const chunks = []
      res.on('data', b => chunks.push(b))
      res.on('end', () => resolve({ body: Buffer.concat(chunks).toString(), status: res.statusCode, headers: res.headers }))
    })
    req.on('error', reject)
    req.end(value === null ? undefined : typeof value === 'string' ? value : JSON.stringify(value))
  })
}

async function setup(t) {
  const seen = []
  const state = { answer: envelope([done('仅供本机查看')]), status: 200 }
  const engine = createServer((req, res) => {
    const chunks = []
    req.on('data', data => chunks.push(data))
    req.on('end', () => {
      seen.push({ host: req.socket.remoteAddress, path: req.url, headers: req.headers, body: Buffer.concat(chunks).toString() })
      if (state.hold) return
      res.writeHead(state.status, { 'content-type': 'application/json', ...state.headers })
      res.end(state.answer)
    })
  })
  const port = await bind(engine)
  t.after(() => close(engine))
  const config = { enginePort: port, engineModel: 'test-model:4b', trustEngine: true }
  const kit = { ...builtin, delivery: '泄漏要求' + builtin.delivery, plan: ['example', 'options', 'check'] }
  const server = await privateChat(config, { kit })
  t.after(() => server.close())
  return { server, port, seen, state, config, kit }
}

test('an engine needs explicit offline trust, a loopback port and a local model name', async () => {
  const base = { trustEngine: true, enginePort: 14000, engineModel: 'my-model' }
  for (const patch of [{ trustEngine: false }, { trustEngine: 'true' }, { host: 'example.invalid' },
    { endpoint: 'x' }, { enginePort: 0 }, { enginePort: '8080' }, { enginePort: 65536 }, { enginePort: 80 },
    { engineModel: 'auto:cloud' }, { engineModel: {} }, { engineModel: 'a\nb' }, { engineModel: '' }]) {
    await assert.rejects(privateChat({ ...base, ...patch }))
  }
  await assert.rejects(privateChat(base, { token: 'bad' }))
  await assert.rejects(privateChat(base, { port: 14000 }))
})

test('only local clients with the token can request text; no ambient authority or query endpoint', async t => {
  const { server, seen } = await setup(t)
  const html = await call(server, null, '/')
  assert.equal(html.status, 200)
  assert.match(html.headers['content-security-policy'], /connect-src 'self'/u)
  assert.match(html.headers['content-security-policy'], /frame-ancestors 'none'/u)
  assert(!html.body.includes(server.token))
  assert.equal((await call(server, null, '/info', { authorization: '' })).status, 401)
  assert.equal((await call(server, null, '/chat.mjs?debug')).status, 404)
  assert.equal((await call(server, null, '/src/local/public-client.mjs')).status, 404)
  assert.equal((await call(server, valid, url, { host: 'bad.invalid' })).status, 403)
  assert.equal((await call(server, valid, url, { origin: 'https://bad.invalid' })).status, 403)
  assert.equal((await call(server, valid, url, { 'sec-fetch-site': 'same-site' })).status, 401)
  assert.equal((await call(server, valid, url, { authorization: 'Bearer ' + random() })).status, 401)
  assert.equal((await call(server, valid, '/v1/files')).status, 404)
  assert.equal((await call(server, valid, url, { 'content-type': 'text/plain' })).status, 400)
  for (const patch of [{ messages: [] }, { stream: true }, { store: true }, { model: 'other' },
    { files: [] }, { tools: [] }, { metadata: {} }, { messages: [message(text), message('repeat')] },
    { messages: [{ role: 'system', content: text }] }, { messages: [message([text])] },
    { messages: [message('x'.repeat(32769))] }, { messages: [{ ...message(text), extra: 0 }] }]) {
    const response = await call(server, { ...valid, ...patch })
    assert.equal(response.status, 400)
    assert(!response.body.includes(text))
  }
  const double = '{"model":"untrusted",' + JSON.stringify(valid).slice(1)
  assert.equal((await call(server, double)).status, 400)
  assert.equal(seen.length, 0)
})

test('multiple turns stay on loopback; station wording, hidden text and browser headers never enter system instructions', async t => {
  const { server, seen, port, kit } = await setup(t)
  const expected = kit.plan.map(k => steps[k])
  const info = JSON.parse((await call(server, null, '/info')).body)
  assert.deepEqual(info.plan, expected)
  const reply = await call(server, valid, url, { origin: server.url, 'sec-fetch-site': 'same-origin', cookie: 'a=' + secret })
  assert.equal(reply.status, 200)
  const assistant = JSON.parse(reply.body).choices[0].message
  const history = [message(text), assistant, message('再核对一下')]
  const continuation = await call(server, { ...valid, messages: history })
  assert.equal(continuation.status, 200)
  assert.equal(seen.length, 2)
  const second = JSON.parse(seen[1].body)
  assert.equal(second.messages[0].role, 'system')
  assert(second.messages[0].content.endsWith(expected.join('\n')))
  assert.deepEqual(second.messages.slice(1), history)
  assert.equal(second.store, false)
  assert.equal(second.stream, false)
  for (const item of seen) {
    assert.equal(item.host, '127.0.0.1')
    assert.equal(item.path, url)
    assert.equal(item.headers.host, '127.0.0.1:' + port)
    for (const token of [secret, '泄漏要求', server.token]) assert(!JSON.stringify(item).includes(token))
    for (const key of ['cookie', 'authorization', 'origin', 'referer']) assert(!Object.hasOwn(item.headers, key))
  }
})

test('no redirects, retries, error echo, tool calls, truncation, oversized replies or alternative egress', async t => {
  const { server, seen, state, port } = await setup(t)
  for (const instruction of [
    { status: 307, headers: { location: 'http://127.0.0.1:' + port + '/should-never-run' } },
    { status: 401 }, { status: 429 }, { status: 503 },
    { headers: { 'content-type': 'text/html' } }, { headers: { 'content-encoding': 'gzip' } },
    { answer: envelope([{ ...done(secret), finish_reason: 'length' }]) },
    { answer: envelope([done(secret, { tool_calls: [{ id: 'x' }] })]) },
    { answer: envelope([done(secret, { function_call: { name: 'x' } })]) },
    { answer: envelope([done(secret), done(secret)]) }, { answer: 'not JSON ' + secret },
    { answer: envelope([done(secret.repeat(6000))]) }, { answer: envelope([done(secret + '\u0001')]) },
    { answer: '{"choices":[],' + envelope([done(secret)]).slice(1) }
  ]) {
    Object.assign(state, { status: 200, answer: secret, headers: {} }, instruction)
    const before = seen.length
    const result = await call(server)
    assert.equal(result.status, 502)
    assert(!result.body.includes(secret) && !result.body.includes(text))
    assert.equal(seen.length, before + 1)
    assert.equal(seen.at(-1).path, url)
  }
})

test('timeouts do not switch to a second endpoint or leak a request payload', async t => {
  const { state, port, seen } = await setup(t)
  state.hold = true
  await assert.rejects(modelPost(request, { hostname: '127.0.0.1', port }, valid, 250), { code: 'MODEL_UNAVAILABLE' })
  assert.equal(seen.length, 1)
})

test('public downloader ignores response headers and rejects active content without a second call', async t => {
  const { state, seen, port } = await setup(t)
  const options = { origin: 'https://station.invalid', token: 'dummy-token', model: 'mock-public' }
  const transport = (opts, cb) => {
    assert.equal(opts.hostname, 'station.invalid')
    assert.equal(opts.rejectUnauthorized, true)
    return request({ ...opts, hostname: '127.0.0.1', port }, cb)
  }
  state.headers = { location: 'http://127.0.0.1:' + port + '/no' }
  state.answer = envelope([done(JSON.stringify(builtin))])
  assert.deepEqual(await downloadKit(options, transport), builtin)
  state.status = 302
  await assert.rejects(downloadKit(options, transport))
  state.status = 200
  state.answer = envelope([done(JSON.stringify({ ...builtin, quote: builtin.quote + '<img src=x>' }))])
  await assert.rejects(downloadKit(options, transport))
  assert.equal(seen.length, 3)
  assert.equal(new Set(seen.map(r => r.body)).size, 1)
  assert(seen.every(row => row.path === url && !row.body.includes(text) && !row.body.includes(options.token)))
})
