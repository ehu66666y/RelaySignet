import { writeFile } from 'node:fs/promises'
import { compareNative, negativeControl } from '../src/native/compare.mjs'
import { insist } from '../src/core/codec.mjs'

const result = await compareNative()
result.controls = {}
for (const name of ['ingress-key', 'egress-key', 'short', 'redirect', 'echo-error']) {
  const row = await negativeControl(name)
  insist(row.failure && row.accepted === 0, 'CONTROL_FAILED')
  result.controls[name] = row
}
await writeFile(new URL('../docs/data/native.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
