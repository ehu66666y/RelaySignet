import { writeFile } from 'node:fs/promises'
import { auditWork } from '../src/pool/work-audit.mjs'
import { VERSION } from '../src/protocol/policy.mjs'
import { builtin } from '../src/work/builtin.mjs'
import { tasks } from '../src/work/compose.mjs'
import { publicRequest } from '../src/work/public.mjs'

const audit = await auditWork()
const evidence = { version: VERSION, measuredUtc: new Date().toISOString(), runtime: process.version, ...audit }
const serialized = JSON.stringify(evidence, null, 2) + '\n'
if (/WORK_PRIVATE_|CONTROL_RAW_|SYNTHETIC_RELAY_|PRIVATE KEY|authorization/iu.test(serialized)) {
  throw new Error('Unexpected raw test data')
}
await writeFile(new URL('../docs/data/work.json', import.meta.url), serialized)
for (const [name, data] of [['public-request', publicRequest('synthetic-public')], ['public-kit', builtin],
  ['private-quote', tasks.quote.sample]]) {
  await writeFile(new URL('../examples/' + name + '.json', import.meta.url), JSON.stringify(data, null, 2) + '\n')
}
console.log(audit.publicRequests + ' kit trials, ' + audit.uniqueRequestBodies +
  ' distinct request body, ' + audit.exportHits + ' private export hits, ' + audit.offlineReplays + ' offline replays')
