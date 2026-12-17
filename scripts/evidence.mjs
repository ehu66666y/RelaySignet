// Refresh public evidence using only fixed synthetic inputs. No trace or key export.
import { mkdir, writeFile } from 'node:fs/promises'
import { runLab } from '../src/lab/run.mjs'
import { benchmark } from '../src/lab/benchmark.mjs'
import { corpusVersion, scenarios, cases } from '../src/lab/corpus.mjs'
import { VERSION } from '../src/protocol/policy.mjs'
import { publicReport } from '../src/protocol/receipt.mjs'

const root = new URL('../docs/data/', import.meta.url)
await mkdir(root, { recursive: true })
const rows = []
for (const scenario of Object.keys(scenarios)) {
  const r = await runLab({ scenario, sample: 'code' })
  const row = { scenario, sealedRequests: r.sealedRequests, result: r.ok ? 'verified' : r.code }
  if (r.ok) {
    const { model, parameters, behavior, billing } = publicReport(r.verified)
    Object.assign(row, { model, parameters, behavior, billing, changed: r.verified.changed })
  }
  rows.push(row)
}
const controls = []
for (const scenario of ['normal', 'alias', 'wrong-answer']) {
  controls.push(await benchmark({ rounds: 1, budgetMicros: 50000, scenario }))
}
const meta = { version: VERSION, corpusVersion, measuredUtc: new Date().toISOString(), runtime: process.version }
const outputs = {
  scenarios: { ...meta, sample: 'code', rows },
  controls: { ...meta, controls },
  corpus: { corpusVersion, license: 'MIT', source: 'RelaySignet contributors', cases }
}
for (const [name, value] of Object.entries(outputs)) {
  await writeFile(new URL(name + '.json', root), JSON.stringify(value, null, 2) + '\n')
}
console.log(rows.length + ' synthetic scenarios, ' + controls.length + ' controls, no external requests')
