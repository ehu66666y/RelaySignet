import assert from 'node:assert/strict'
import { test } from 'node:test'
import { attestArchive, verifyArchive } from '../scripts/archive-proof.mjs'

test('archive proof requires an independent public key fingerprint', () => {
  const sample = Buffer.from('synthetic archive content')
  const { proof, fingerprint } = attestArchive(sample, '0.1.0', 'a'.repeat(40))
  const { name } = proof.body
  assert.equal(verifyArchive(sample, name, proof, fingerprint).verified, true)
  assert.throws(() => verifyArchive(sample, name, proof, ''), { code: 'PIN_REQUIRED' })
  const other = attestArchive(sample, '0.1.0', 'a'.repeat(40))
  assert.throws(() => verifyArchive(sample, name, other.proof, fingerprint), { code: 'UNTRUSTED_SIGNER' })
  assert.throws(() => verifyArchive(sample, 'other.zip', proof, fingerprint), { code: 'BAD_RELEASE_ID' })
  assert.throws(() => verifyArchive(Buffer.from('tampered'), name, proof, fingerprint), { code: 'ARCHIVE_MISMATCH' })
  const edited = structuredClone(proof)
  edited.body.commit = 'b'.repeat(40)
  assert.throws(() => verifyArchive(sample, name, edited, fingerprint), { code: 'BAD_RELEASE_SIGNATURE' })
  assert(!JSON.stringify(proof).includes('privateKey'))
})
