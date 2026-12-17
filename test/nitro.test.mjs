import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspectNitro } from '../src/nitro/evidence.mjs'
import { readOne } from '../src/nitro/cbor.mjs'
import { Refusal } from '../src/core/codec.mjs'

const sample = Buffer.from(readFileSync(new URL('./fixtures/nitro/aws_nitro_document.base64', import.meta.url), 'ascii'), 'base64')

test('real 2022 AWS Nitro G1/ES384 test document at signing time never authenticates a live user connection', () => {
  const result = inspectNitro(sample)
  assert.equal(result.sha256, '8ff485d8a838b3cacf80d323ef4a1588d500032a61878833ac33f525685a351b')
  assert.equal(result.signedAt, '2022-11-09T22:52:00.696Z')
  assert.equal(result.chainAtSignedTime, true)
  // OpenSSL versions may impose different supplemental X.509 checks.
  assert.equal(typeof result.strictX509AtSignedTime, 'boolean')
  assert.equal(result.signature, 'ES384')
  assert.equal(result.nonzeroImageMeasurements, true)
  assert.equal(result.noncePresent, true)
  assert.equal(result.liveSessionVerified, false)
  assert.equal(result.privateIngress, false)
  assert.equal(result.accountReadback, 'unknown')
  assert(!JSON.stringify(result).includes(readOne(readOne(sample)[2]).get('module_id')))
})

test('signature, algorithm, signed measurements, excess data and ambiguous encoding fail independently', () => {
  const edit = index => { const bytes = Buffer.from(sample); bytes[index] ^= 1; return bytes }
  const map = readOne(readOne(sample)[2])
  assert.throws(() => inspectNitro(edit(sample.length - 1)), { code: 'NITRO_SIGNATURE' })
  assert.throws(() => inspectNitro(edit(5)), { code: 'NITRO_ES384' })
  assert.throws(() => inspectNitro(edit(sample.indexOf(map.get('pcrs').get(0)))), { code: 'NITRO_SIGNATURE' })
  assert.throws(() => inspectNitro(edit(sample.indexOf(map.get('nonce')))), { code: 'NITRO_SIGNATURE' })
  assert.throws(() => inspectNitro(Buffer.concat([sample, Buffer.from('00', 'hex')])), { code: 'NITRO_CBOR' })
  for (const malformed of ['bf01ff', 'a2616101616102', 'ff', '9fffff', '1bffffffffffffffff',
    '7a00100000', '81', '8181818181818100', '61ff', '0101']) {
    assert.throws(() => readOne(Buffer.from(malformed, 'hex')), Refusal)
  }
  assert.throws(() => inspectNitro(Buffer.alloc(17000)), { code: 'NITRO_SIZE' })
  for (const i of [0, 3, 500, sample.length - 1]) assert.throws(() => inspectNitro(sample.subarray(0, i)), Refusal)
})
