import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scan, TEXT_LIMIT } from '../src/core/privacy.mjs'
import { newAccount, preflight, assessAccount, axes } from '../src/core/account.mjs'
import { saveText, loadText } from '../src/core/vault.mjs'
import { canonical, parseWire, random } from '../src/core/codec.mjs'

const patterns = [
  ['phone', '138 0000 0000'], ['phone', '+86-139-0000-0000'], ['phone', '１３８００００００００'],
  ['phone', '010-00000000'], ['email', 'test.user+rs@example.invalid'],
  ['id', '11010119900101001X'], ['name', '林小满', '收件人：'],
  ['name', 'Robin Example', 'Contact: '], ['address', '星河市青岚区白鹭路17号'],
  ['address', '虚构区 42 号 05 室', '地址：'], ['account', '0000 0000 0000 0000'],
  ['secret', 'sk-proj-DEMO_EXAMPLE_ONLY'], ['secret', 'artificial-private-value', 'Authorization: Bearer '],
  ['secret', 'testing_0123456789', '"api_key": "'], ['secret', 'dummy-pass-987', '密码：'],
  ['secret', '-----BEGIN PRIVATE KEY-----\nSECRET-SYNTHETIC-BLOCK\n-----END PRIVATE KEY-----'],
  ['secret', 'example-user:example-pass@', 'https://'],
  ['secret', 'synthetic multi word value', 'password: "'],
  ['secret', "artificial sample with spaces'", "密码：'"],
  ['secret', '-----BEGIN PRIVATE KEY-----\nINCOMPLETE-TEST']
]
for (const [kind, marker, prefix = ''] of patterns) {
  test('preview suppresses ' + kind + ' candidate ' + patterns.findIndex(row => row[1] === marker), () => {
    const data = scan(prefix + marker)
    assert.equal(data.summary.counts[kind], 1)
    assert.equal(JSON.stringify(data).includes(marker), false)
    assert.equal(data.summary.send, false)
  })
}

test('overlapping manual selections consume entire spans, never retain original characters', () => {
  const text = '组合线索 林小满 alpha'
  const data = scan(text, [{ start: 3, end: 7 }, { start: 4, end: text.length }])
  assert.equal(data.summary.total, 1)
  assert(!data.preview.includes('林'))
  assert.throws(() => scan('A😀B', [{ start: 1, end: 2 }]), { code: 'INVALID_RANGE' })
  assert.throws(() => scan(text, [{ start: -1, end: 1 }]))
  assert.throws(() => scan(text, [{ start: 0, end: text.length + 1 }]))
})

test('placeholders rotate and never turn ordinary text into a clearance', () => {
  const input = '收件人：林一，电话 13900000000'
  assert.notEqual(scan(input).preview, scan(input).preview)
  const summary = scan('明天见').summary
  assert.equal(summary.total, 0)
  assert.equal(summary.send, false)
  assert.equal(summary.disposition, 'local-only')
  assert.equal(scan('https://example.invalid/a').summary.warnings.includes('LINK_OR_PATH'), true)
  assert.equal(scan('隐藏\u200D字符').summary.warnings.includes('INVISIBLE_TEXT'), true)
})

test('input limits apply in bytes, across controls, invalid Unicode and unsupported structures', () => {
  for (const bad of ['', '  ', 'test\0file', 'x\ud800', '中'.repeat(11000), ['file'], { tool: true }]) {
    assert.throws(() => scan(bad))
  }
  assert.equal(scan('a'.repeat(TEXT_LIMIT)).summary.total, 0)
  assert.throws(() => scan('1'.repeat(TEXT_LIMIT + 1)))
})

test('owner, recovery, history, organization, file and export risks are independent', () => {
  const self = newAccount('api', 'user')
  assert.equal(assessAccount(self).risk, 'unknown')
  for (const k of Object.keys(axes)) self.access[k] = 'declared'
  assert.equal(assessAccount(self).risk, 'unverified')
  assert.equal(preflight(self).allowPrivate, false)
  for (const key of Object.keys(axes)) {
    const caseData = structuredClone(self)
    caseData.access[key] = 'exposed'
    const result = preflight(caseData)
    assert.deepEqual(result.account.exposed, [key])
    assert.equal(result.account.risk, 'risk')
    assert.equal(result.allowPrivate, false)
  }
  self.owner = 'station'
  assert.equal(assessAccount(self).risk, 'risk')
  assert.equal(assessAccount(newAccount()).risk, 'unknown')
})

test('client rejects station-defined exceptions, false proofs and undeclared dimensions', () => {
  for (const key of ['tier', 'user', 'load', 'model', 'time', 'fee', 'verified', 'privacyScore', 'fallback']) {
    assert.throws(() => preflight({ ...newAccount(), [key]: true }), { code: 'UNSUPPORTED_FIELD' })
  }
  const data = newAccount()
  data.access.exports = 'verified'
  assert.throws(() => preflight(data), { code: 'BAD_ACCOUNT' })
  delete data.access.files
  assert.throws(() => preflight(data), { code: 'UNSUPPORTED_FIELD' })
  assert.throws(() => preflight(newAccount('__proto__', 'user')))
})

test('encrypted text uses fresh salt and IV, opens locally and fails closed', async () => {
  const text = '密钥：synthetic-only-09877 这是本地往返测试'
  const passphrase = 'local synthetic passphrase'
  const a = await saveText(text, passphrase)
  const b = await saveText(text, passphrase)
  assert.notEqual(a, b)
  assert(!a.includes('synthetic'))
  assert.equal(await loadText(a, passphrase), text)
  await assert.rejects(() => loadText(a, passphrase + 'x'), { code: 'VAULT_OPEN_FAILED' })
  await assert.rejects(() => saveText(text, 'short'), { code: 'PASSPHRASE_LENGTH' })
  for (const change of [v => { v.header.rounds++ }, v => { v.header.salt = random(16) },
    v => { v.header.iv = random(12) }, v => { v.data = random(40) }, v => { v.hint = text }]) {
    const v = parseWire(a)
    change(v)
    await assert.rejects(() => loadText(canonical(v), passphrase), { code: 'VAULT_OPEN_FAILED' })
  }
})
