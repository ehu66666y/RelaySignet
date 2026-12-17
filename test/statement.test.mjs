import assert from 'node:assert/strict'
import { test } from 'node:test'
import { auditStatement } from '../src/core/statement.mjs'
import { readFileSync } from 'node:fs'

const example = JSON.parse(readFileSync(new URL('../examples/statement.json', import.meta.url)))

test('station statement arithmetic stays separate from the unobservable subscription ledger', () => {
  const report = auditStatement(example)
  assert.deepEqual(report.lines, { regular: '0.2', cached: '0.005', output: '0.016' })
  assert.equal(report.expected, '0.221')
  assert.equal(report.delta, '0.02')
  assert.equal(report.status, 'over')
  assert.equal(report.upstreamQuotaCost, 'unknown')
  assert.equal(report.authorization, 'unverified')
  assert.equal(auditStatement({ ...example, debit: '0.2210' }).status, 'match')
  assert.equal(auditStatement({ ...example, debit: '0' }).delta, '-0.221')
})

test('decimal rounding uses exact integer arithmetic and rounds only the final total', () => {
  const half = {
    currency: 'CNY', digits: 2, tokens: { input: 5000, cachedInput: 2500, output: 0 },
    prices: { input: '1', cachedInput: '1', output: '0' }, debit: '0.01'
  }
  const report = auditStatement(half)
  assert.equal(report.exactTotal, '0.005')
  assert.equal(report.expected, '0.01')
  assert.equal(report.status, 'match')
  const tiny = { ...half, digits: 12, tokens: { input: 1, cachedInput: 0, output: 0 },
    prices: { ...half.prices, input: '0.000001' }, debit: '0.000000000001' }
  assert.equal(auditStatement(tiny).expected, tiny.debit)
  assert.equal(auditStatement(tiny).status, 'match')
})

test('an empty manual value cannot silently become a zero rate or a zero debit', () => {
  for (const section of ['prices', 'tokens']) {
    for (const field of Object.keys(example[section])) {
      const copy = structuredClone(example)
      copy[section][field] = null
      const result = auditStatement(copy)
      assert.equal(result.status, 'unknown')
      assert.equal(result.expected, null)
      assert.deepEqual(result.missing, [section + '.' + field])
    }
  }
  const noDebit = auditStatement({ ...example, debit: null })
  assert.equal(noDebit.expected, '0.221')
  assert.equal(noDebit.status, 'unknown')
})

test('statement input rejects unknown fields, impossible usage and ambiguous decimal formats', () => {
  for (const debit of [1, '1e3', 'NaN', '-1', '.5', '1.', '0.0000000000001', '0x10', '01', '12.3\n']) {
    assert.throws(() => auditStatement({ ...example, debit }))
  }
  for (const patch of [
    { tokens: { ...example.tokens, input: 10 } }, { tokens: { ...example.tokens, input: 0.5 } },
    { prices: { ...example.prices, input: '0.0000001' } }, { currency: 'XXX' },
    { upstream: 'unknown' }, { digits: 9 }
  ]) assert.throws(() => auditStatement({ ...example, ...patch }))
})
