import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { auditPool } from '../src/pool/audit.mjs'
import { experiments, surfaces } from '../src/pool/cases.mjs'
import { newAccount, preflight, sources } from '../src/core/account.mjs'
import { VERSION } from '../src/protocol/policy.mjs'

const published = JSON.parse(readFileSync(new URL('../docs/data/pool.json', import.meta.url)))
const inputs = ['prompt', 'context', 'identity', 'secret']
const both = [...inputs, 'reply']

test('the station cannot obtain permission through a source selection, clean checklist or good score', () => {
  for (const source of Object.keys(sources)) {
    for (const owner of ['unknown', 'station', 'user']) {
      const account = newAccount('api', owner, source)
      for (const key of Object.keys(account.access)) account.access[key] = 'declared'
      const plan = preflight(account)
      assert.equal(plan.allowPrivate, false)
      assert.equal(plan.provenance.privateSend, false)
      assert.equal(plan.provenance.realPoolTest, 'not-performed')
      if (source === 'unauthorized' || source === 'pool' || owner === 'station') assert.equal(plan.privacy, 'risk')
      assert.throws(() => preflight({ ...account, trustOverride: true }))
    }
  }
  assert.throws(() => preflight(newAccount('api', 'station', 'verified')), { code: 'BAD_SOURCE' })
  const legacy = newAccount()
  delete legacy.source
  assert.equal(preflight(legacy).provenance.source, 'unknown')
})

test('pool lab takes fixed IDs only, no targets, bearer or prompts', async () => {
  for (const invalid of ['https://example.invalid/', 'custom', '__proto__', ['ordinary'],
    { id: 'ordinary', body: 'PRIVATE' }, null]) await assert.rejects(auditPool(invalid), { code: 'POOL_IDS_ONLY' })
  assert.equal(published.version, VERSION)
  assert.equal(published.hardwareProof, false)
  assert.equal(published.actualSubscriptions, 0)
  assert.deepEqual(published.rows.map(row => row.id), Object.keys(experiments))
})

// Every invocation creates a fresh certificate and test markers. Exact enum
// reports must remain equal to the public snapshot, independent of key bytes.
for (const [id, config] of Object.entries(experiments)) {
  test('pool wire / ' + id, { timeout: 45000 }, async () => {
    const result = await auditPool(id)
    assert.deepEqual(result, published.rows.find(r => r.id === id))
    assert.equal(result.privacy, 'risk')
    assert.equal(result.realPrivateSend, false)
    assert.equal(result.permission, 'unverified')
    assert.doesNotMatch(JSON.stringify(result), /LAB_(PROMPT|REPLY|ERROR|CONTEXT)_|SYNTHETIC_POOL_|@example\.invalid|sk-lab-|PRIVATE KEY/u)
    if (id === 'private-stop') {
      assert.equal(result.outcome, 'PRIVATE_STOP')
      assert.equal(result.submitted + result.providerRequests, 0)
      return
    }
    assert(result.submitted <= 1 && result.providerRequests <= 1 && result.upstreamAttempts <= 1)
    assert.equal(result.controlsDenied, surfaces.length)
    assert.deepEqual(result.workerDiagnostic, config.diagnostic ? both : [])
    if (id === 'legacy-gateway') {
      assert.equal(result.outcome, 'LEGACY_UNSUPPORTED')
      assert.equal(result.submitted, 1)
      assert.equal(result.providerRequests, 0)
      assert.equal(result.delivered, false)
    }
    assert.equal(result.monitorDenied, true)
    assert.deepEqual(result.tunnel, [])
    if (result.providerRequests) {
      assert.equal(result.providerTls, 'TLSv1.3')
      assert.equal(result.tunnelObserved, true)
      assert.deepEqual(result.providerSaw, config.short ? ['prompt'] : config.mask ? ['prompt', 'context'] : inputs)
    }
    if (config.mode === 'plain') {
      assert.deepEqual(result.hostIngress, inputs)
      assert.deepEqual(result.hostProcessing, both)
      assert.deepEqual(result.hostEgress, ['reply'])
    } else if (config.mode === 'host-key') {
      assert.deepEqual(result.hostIngress, [])
      assert.deepEqual(result.hostProcessing, both)
      assert.deepEqual(result.hostEgress, [])
    } else {
      assert.deepEqual(result.hostIngress, [])
      assert.deepEqual(result.hostProcessing, [])
      assert.deepEqual(result.hostEgress, [])
    }
    for (const name of surfaces) {
      const expected = config.retained === name ? config.mask ? ['prompt', 'context', 'reply'] : both : []
      assert.deepEqual(result.accountViews[name], expected)
    }
    assert.equal(result.providerMonitorCount, config.retained === 'monitor' ? 1 : 0)
    if (['before', 'node'].includes(config.fault)) assert.equal(result.submitted, 0)
    if (['late', 'before', 'node'].includes(config.fault)) assert.equal(result.workerRead, false)
    if (config.fault === 'certificate') {
      assert.equal(result.outcome, 'TLS_NAME_REJECTED')
      assert.equal(result.providerRequests, 0)
      assert.equal(result.tunnelObserved, true)
    }
    if (config.fault === 'quota') assert.equal(result.providerRequests, 1)
    if (config.fault === 'provider') {
      assert.equal(result.outcome, 'PROVIDER_SLOT_CHANGED')
      assert.equal(result.providerRequests, 1)
      assert.equal(result.delivered, false)
    }
    if (config.fault === 'falseA') {
      assert.equal(result.delivered, true)
      assert.notEqual(result.harnessOnly.chargedSlot, result.clientObservation.reportedSlot)
    }
    assert.equal(result.clientObservation.allocationEvidence, 'none')
  })
}

test('the same client evidence is compatible with different quota accounts', () => {
  const row = name => published.rows.find(r => r.id === name)
  for (const [first, second] of [['slot-hidden-a', 'slot-hidden-b'], ['sealed-export', 'slot-false']]) {
    const a = row(first)
    const b = row(second)
    const visible = ({ id, harnessOnly, ...rest }) => rest
    assert.deepEqual(visible(a), visible(b))
    assert.notDeepEqual(a.harnessOnly, b.harnessOnly)
  }
})
