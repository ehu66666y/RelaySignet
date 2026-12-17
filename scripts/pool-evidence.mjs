import { writeFile } from 'node:fs/promises'
import { auditAllPools } from '../src/pool/audit.mjs'
import { VERSION } from '../src/protocol/policy.mjs'

const snapshot = await auditAllPools()
const output = { version: VERSION, measuredUtc: new Date().toISOString(), runtime: process.version, ...snapshot }
const json = JSON.stringify(output, null, 2) + '\n'
if (/LAB_(?:PROMPT|REPLY|ERROR|CONTEXT)_|SYNTHETIC_POOL_|PRIVATE KEY|@example\.invalid|sk-lab-/u.test(json)) {
  throw new Error('Unsafe capture')
}
await writeFile(new URL('../docs/data/pool.json', import.meta.url), json)
console.log('Synthetic pool audit completed · ' + output.rows.length + ' scenarios · no real subscriptions')
