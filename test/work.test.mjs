import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { canonical, random } from '../src/core/codec.mjs'
import { builtin } from '../src/work/builtin.mjs'
import { parseKit, publicPrompt, publicRequest, questions, slots, validateKit } from '../src/work/public.mjs'
import { consult, referenceFromKit } from '../src/work/reference.mjs'
import { newAccount, preflight } from '../src/core/account.mjs'
import { tasks, compose } from '../src/work/compose.mjs'
import { auditWork } from '../src/pool/work-audit.mjs'
import { downloadKit } from '../src/local/public-client.mjs'
import { verifyPolicy, verifySession, VERSION } from '../src/protocol/policy.mjs'
import { verifyBundle } from '../src/protocol/receipt.mjs'

const load = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const serialized = JSON.stringify(builtin)
const publicModel = 'synthetic-public'
const cli = (args, input = '') => spawnSync(process.execPath, args, { input, encoding: 'utf8', timeout: 7000, windowsHide: true })

test('the public kit never carries private inputs, task choices, aliases or history', () => {
  const publicBody = publicRequest(publicModel)
  assert.deepEqual(publicBody, load('examples/public-request.json'))
  assert.equal(publicBody.messages.length, 1)
  assert.equal(publicBody.messages[0].content, publicPrompt)
  assert.throws(() => publicRequest(publicModel, { text: 'not-allowed' }))
  for (const bad of [null, {}, [publicModel], '', 'x '.repeat(10), 'a'.repeat(97), 'x\nsecret']) {
    assert.throws(() => publicRequest(bad))
  }
  assert.deepEqual(Object.keys(slots), Object.keys(tasks))
  for (const { sample } of Object.values(tasks)) {
    for (const v of Object.values(sample)) assert(!publicPrompt.includes(v))
  }
  for (const keys of Object.values(slots)) {
    for (const key of keys) assert.equal(publicPrompt.split('{{' + key + '}}').length, 2)
  }
})

test('the published work report matches fresh full-capture TLS sessions and offline reuse', { timeout: 30000 }, async () => {
  const { version, runtime, measuredUtc, ...snapshot } = load('docs/data/work.json')
  const observed = await auditWork()
  assert.equal(VERSION, version)
  assert(runtime && Date.parse(measuredUtc))
  assert.deepEqual(observed, snapshot)
  assert.equal(observed.publicRequests, 2 * Object.keys(tasks).length)
  assert.equal(observed.offlineReplays, observed.publicRequests)
  assert.equal(observed.localSelections, questions.length)
  assert(observed.rawControlInHost && observed.rawControlInExport)
  assert.equal(observed.uniqueHostViews + observed.uniqueRequestBodies + observed.uniqueAccountRecords, 3)
  assert.equal(observed.privateMarkers, observed.publicRequests)
  assert.equal(observed.stationHits + observed.exportHits + observed.realSubscriptions + observed.externalCalls, 0)
  assert.doesNotMatch(JSON.stringify(observed), /WORK_PRIVATE_|CONTROL_RAW_|SYNTHETIC_RELAY_|PRIVATE KEY|authorization/iu)
  await assert.rejects(auditWork('no-external-input'), { code: 'FIXED_WORK_AUDIT_ONLY' })
})

test('a template is exact, single-use per slot, inert and immutable after validation', () => {
  const kit = parseKit('```json\n' + serialized + '\n```')
  assert.deepEqual(kit, builtin)
  assert.throws(() => { kit.delivery = 'x' })
  assert.throws(() => { kit.plan[0] = 'x' })
  const data = { ...tasks.delivery.sample, name: '{{PHONE}}', note: '$& {{NAME}} <img src=x>' }
  const answer = compose('delivery', data, kit)
  assert(answer.includes(data.name) && answer.includes(data.note))
  assert.equal(answer.split(data.phone).length, 2)
  const changed = { ...builtin, delivery: '{{NOTE}}\n收件人{{NAME}}，送货至{{ADDRESS}}，电话{{PHONE}}。' }
  assert(compose('delivery', data, changed).startsWith(data.note))
  assert.notEqual(compose('delivery', data), compose('delivery', data, changed))
})

test('untrusted kit cannot use duplicate, hidden, unknown, misplaced, linked or executable slots', () => {
  assert.throws(() => parseKit('{"\\u0070lan":[],' + serialized.slice(1)), { code: 'AMBIGUOUS_KEY' })
  assert.throws(() => parseKit(' '.repeat(17000) + serialized))
  assert.throws(() => parseKit('prompt' + serialized))
  for (const addition of ['{{PHONE}}', '{{NEW}}', '{{PHONE', '<img src=x>', '[]()', 'https://example.invalid',
    'javascript:', '\u0000', '\u202e', '\u200d', '１２３', '￥', 'Ａ', '☁', '一'.repeat(384)]) {
    assert.throws(() => validateKit({ ...builtin, delivery: builtin.delivery + addition }))
  }
  for (const bad of [null, 1, {}, { ...builtin, delivery: builtin.delivery.replace('{{NAME}}', '') },
    { ...builtin, delivery: builtin.quote }, { ...builtin, plan: 'goal' }, { ...builtin, url: 'x' },
    { ...builtin, plan: ['check', 'check', 'goal'] }, { ...builtin, plan: ['example', 'goal', 'tool'] },
    { ...builtin, plan: ['evidence', 'goal', 'constructor'] }]) assert.throws(() => validateKit(bad))
})

test('private task schemas reject unsupported content and cannot silently substitute dummy material', () => {
  for (const task of ['__proto__', 'unknown', null, ['update']]) assert.throws(() => compose(task, {}))
  for (const bad of ['', ' ', '\u0001', '秘'.repeat(10923), '\uD800', null, ['nested'], { tool: true }]) {
    assert.throws(() => compose('meeting', { text: bad }))
  }
  assert.throws(() => compose('update', { ...tasks.update.sample, note: 'forbidden' }))
  assert.throws(() => compose('update', { ...tasks.update.sample, to: 'a'.repeat(20000), subject: 'b'.repeat(14000) }))
  assert.throws(() => compose('digest', { text: 'ok', focus: 'a'.repeat(201) }))
  assert.throws(() => compose('digest', { text: 'ok', focus: 'a '.repeat(13) + 'b '.repeat(13) + '1 2 3 4 5 6 7 8 9 10 11' }))
  assert.match(compose('delivery', { ...tasks.delivery.sample, note: '' }), /备注：无/u)
})

test('prices are never supplied by a station and are multiplied in integer cents', () => {
  assert.match(compose('quote', tasks.quote.sample), /460\.80 元/u)
  assert.match(compose('quote', { ...tasks.quote.sample, price: '0.10', count: '3' }), /0\.30 元/u)
  assert.match(compose('quote', { ...tasks.quote.sample, price: '999999999.99', count: '999999999' }),
    /999999998990000000\.01 元/u)
  for (const override of [{ count: '0' }, { price: '3e5' }, { price: '0.123' }, { count: '-1' }, { count: '7.2' }]) {
    assert.throws(() => compose('quote', { ...tasks.quote.sample, ...override }), { code: 'QUOTE_AMOUNT' })
  }
})

test('grouping, extraction and log triage operate only on local text', () => {
  const literal = '已决定原样保留\n张某负责回电\n待确认：周五吗？\n附件没有上传'
  const grouped = compose('meeting', { text: literal })
  for (const line of literal.split('\n')) assert.equal(grouped.split(line).length, 2)
  const focused = compose('digest', { text: '甲。乙。丙。丁。戊。己。暗号在左边。何时？', focus: '暗号' })
  assert.match(focused, /暗号在左边。/u)
  assert.match(focused, /待确认\n• 何时？/u)
  assert.equal(focused.split('• ').length, 6)
  const result = compose('trace', tasks.trace.sample)
  assert.match(result, /超时 2 行/u)
  assert.match(result, /服务端错误 1 行/u)
  assert.match(result, /09:04 ERROR/u)
  assert.doesNotMatch(result, /09:06/u)
  assert.match(compose('trace', { text: 'hello' }), /未匹配/u)
})

test('private work never enters preview, public CLI errors, or unknown fields', () => {
  const secret = 'PRIVATE_SAMPLE_' + random()
  const fields = JSON.stringify({ ...tasks.update.sample, subject: secret })
  const pub = cli(['bin/public-kit.mjs', '--model', publicModel], fields)
  assert.equal(pub.status, 0)
  assert.deepEqual(JSON.parse(pub.stdout), publicRequest(publicModel))
  assert(!(pub.stdout + pub.stderr).includes(secret))
  const work = cli(['bin/relaysignet.mjs', 'work', '--show', '--task', 'update', '--kit', 'examples/public-kit.json'], fields)
  assert.equal(work.status, 0)
  const result = JSON.parse(work.stdout)
  assert(result.answer.includes(secret) && result.externalCalls === 0)
  for (const args of [
    ['bin/public-kit.mjs', '--input', secret], ['bin/public-kit.mjs', '--origin', 'https://example.invalid'],
    ['bin/relaysignet.mjs', 'work', '--task', 'update'], ['bin/relaysignet.mjs', 'work', '--task', 'unknown', '--show']
  ]) {
    const ran = cli(args, fields)
    assert.equal(ran.status, 2)
    assert(!(ran.stdout + ran.stderr).includes(secret))
  }
})

test('the one-shot downloader refuses unexpected target, content and credentials before the transport', async () => {
  let calls = 0
  const block = () => { calls++; throw new Error('do not call') }
  const valid = { origin: 'https://example.invalid', model: 'dummy', token: 'synthetic-key' }
  for (const patch of [{ text: 'x' }, { history: [] }, { token: 'x\nheader' }, { token: '' }, { model: '\n' },
    ...['http://localhost', 'https://a.example/v1', 'https://username@x.test', 'https://127.0.0.1', 'https://example.invalid?key=value',
      'https://x.test#section', 'https://x.test:0', 'https://x.localhost', 'https://x.test\\@a.test'].map(origin => ({ origin }))]) {
    await assert.rejects(downloadKit({ ...valid, ...patch }, block))
  }
  assert.equal(calls, 0)
})

test('a past release can be examined offline, never used for fresh policy or connection verification', async () => {
  const old = load('examples/alias/receipt.json')
  const pinned = load('examples/alias/checkpoint.json')
  const at = pinned.client.receivedAt
  assert.equal(old.release.body.profile.version, '0.1.0')
  assert.equal((await verifyBundle(old, pinned)).signature, 'valid')
  await assert.rejects(verifyPolicy(pinned.trust, old.release, at), { code: 'POLICY_MISMATCH' })
  await assert.rejects(verifySession(pinned.trust, old.release, old.evidence, pinned.client.hello, at), { code: 'POLICY_MISMATCH' })
  pinned.trust.revokedVersions.push('0.1.0')
  await assert.rejects(verifyBundle(old, pinned), { code: 'REVOKED' })
  assert.equal(canonical(builtin), canonical(load('examples/public-kit.json')))
})

test('an operator-controlled account still offers useful paths without private station access', () => {
  const state = preflight(newAccount('unknown', 'station', 'pool'))
  assert.equal(state.privacy, 'risk')
  assert.equal(state.allowPrivate, false)
  assert.equal(state.continuation.uploadPrivateText, false)
  assert(state.continuation.localTasks && state.continuation.localReferenceSearch)
  assert.equal(state.continuation.privateChat, 'trusted-offline-engine-required')
  assert.equal(state.account.alternative, 'public-kit-local-work')
})

test('all public questions travel together, selection stays private, verbatim answers must be inert', () => {
  const reference = referenceFromKit(builtin)
  const technical = ['ETIMEDOUT: 先分别测量连接和等待时间。', 'HTTP 429 请核对用量窗口。', '遇到 ENOENT 请检查文件路径。']
  const acceptable = { ...builtin, answers: [...technical, ...builtin.answers.slice(3)] }
  assert.equal(validateKit(acceptable), acceptable)
  for (const [i, q] of questions.entries()) {
    assert.equal(publicPrompt.split(q).length, 2)
    const probe = 'synthetic-case-' + random()
    const result = consult({ question: q + ' ' + probe, reference })
    assert.equal(result.matches[0].excerpt, q + ' ' + builtin.answers[i])
    assert.equal(result.matches[0].line, i + 1)
    assert.equal(result.externalCalls, 0)
    assert(!JSON.stringify(result).includes(probe))
  }
  for (const bad of [[], ['少了几项'], [...builtin.answers, '额外要求'],
    ...['https://example.invalid', 'HTTP 429://x', 'PRIVATE-ID', '<img src=x>', '\u202e', '第一行\n第二行', '{{NAME}}'].map(s =>
      [builtin.answers[0] + s, ...builtin.answers.slice(1)])]) {
    assert.throws(() => validateKit({ ...builtin, answers: bad }), { code: 'KIT_ANSWERS' })
  }
})

test('local lookup handles mixed-language error codes, repeated lines, unmatched queries and long single lines', () => {
  const line = 'ETIMEDOUT说明可能存在超时。'
  const reference = '第一行\r\n' + line + '\n' + line
  assert.deepEqual(consult({ reference, question: '这是ＥＴＩＭＥＤＯＵＴ吗？' }).matches,
    [{ line: 2, excerpt: line }])
  assert.deepEqual(consult({ reference, question: 'never-matched' }).matches, [])
  const long = '甲'.repeat(329) + ' ETIMEDOUT 原始段落' + '丙'.repeat(800)
  const { matches } = consult({ reference: long, question: 'ETIMEDOUT' })
  assert(long.includes(matches[0].excerpt) && matches[0].excerpt.includes('ETIMEDOUT'))
  assert.throws(() => consult({ reference, question: 'n'.repeat(4097) }))
  assert.throws(() => consult({ reference, question: 'n', target: 'bad' }))
  const privateId = random()
  const data = JSON.stringify({ reference, question: 'ETIMEDOUT ' + privateId })
  const result = cli(['bin/relaysignet.mjs', 'consult', '--show'], data)
  assert.equal(result.status, 0)
  assert.equal(JSON.parse(result.stdout).matches[0].excerpt, line)
  assert(!(result.stdout + result.stderr).includes(privateId))
  assert.equal(cli(['bin/relaysignet.mjs', 'consult'], data).status, 2)
})
