import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspectCopies, newMarkers, validateMarkers } from '../src/core/markers.mjs'

const stream = text => new Blob([text]).stream()

test('a local data match is reported without plaintext, absence never gives a pass', async () => {
  const marks = newMarkers()
  assert.notDeepEqual(marks, newMarkers())
  const hidden = 'NO-EXPORT-TEXT-IN-REPORT'
  const input = [stream(hidden + marks.roles.code), stream(JSON.stringify({ value: marks.roles.tool }))]
  const report = await inspectCopies(marks, input)
  assert.deepEqual(report, { status: 'observed', found: ['code', 'tool'], documents: 2,
    accountProtectionVerified: false })
  assert.equal((await inspectCopies(marks, [stream('nothing')])).status, 'unknown')
  assert.equal((await inspectCopies(marks, [stream(JSON.stringify(marks))])).status, 'contaminated')
})

test('match JSON escapes split across chunks, never join two separate files', async () => {
  const marks = newMarkers()
  const raw = '🍀' + [...marks.roles.prompt].map(c => '\\u00' + c.charCodeAt(0).toString(16)).join('')
  const bytes = [...Buffer.from(raw)].map(n => Uint8Array.of(n))
  assert.deepEqual((await inspectCopies(marks, [bytes])).found, ['prompt'])
  const pieces = [stream(raw.slice(0, 22)), stream(raw.slice(22))]
  assert.equal((await inspectCopies(marks, pieces)).status, 'unknown')
})

test('malformed control sets, ZIP archives, broken UTF-8 and incomplete input are never a clean result', async () => {
  const marks = newMarkers()
  const invalid = structuredClone(marks)
  invalid.roles.prompt = invalid.roles.hold
  assert.throws(() => validateMarkers(invalid))
  assert.throws(() => validateMarkers({ ...marks, raw: 'external' }))
  await assert.rejects(inspectCopies(marks, []), { code: 'COPY_COUNT' })
  await assert.rejects(inspectCopies(marks, [stream('PK\u0003\u0004')]), { code: 'UNPACK_FIRST' })
  await assert.rejects(inspectCopies(marks, [stream(marks.roles.tool), [Buffer.from([0xff])]]))
})
