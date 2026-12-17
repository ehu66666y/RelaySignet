import { exact, insist, integer } from '../core/codec.mjs'
import { cases, corpusVersion } from './corpus.mjs'
import { runLab } from './run.mjs'

const worstCaseMicros = 8192

export async function benchmark(options = { rounds: 1, budgetMicros: 50000, scenario: 'normal' }) {
  exact(options, ['rounds', 'budgetMicros', 'scenario'])
  const { rounds, budgetMicros, scenario } = options
  integer(rounds, 1, 20)
  integer(budgetMicros, 0, 10000000)
  insist(scenario === 'normal' || scenario === 'wrong-answer' || scenario === 'alias', 'INVALID_CONTROL')
  const started = Date.now()
  let spent = 0
  const results = []
  const ids = Object.keys(cases)
  for (let i = 0; i < rounds * ids.length; i++) {
    if (spent + worstCaseMicros > budgetMicros) break
    const sample = ids[i % ids.length]
    const start = performance.now()
    const result = await runLab({ scenario, sample })
    insist(result.ok, 'BENCH_REFUSED')
    const { billing, model, behavior } = result.verified
    insist(billing.status === 'match' && billing.debit <= worstCaseMicros, 'BUDGET_UNVERIFIED')
    spent += billing.debit
    results.push({ sample, round: Math.floor(i / ids.length) + 1, model, behavior,
      simulationMicros: billing.debit, elapsedMs: Math.round(performance.now() - start) })
  }
  const durations = results.map(r => r.elapsedMs).sort((a, b) => a - b)
  const percentile = p => durations.length ? durations[Math.ceil(p * durations.length) - 1] : null
  return {
    kind: 'relaysignet.synthetic-check.v1', corpusVersion, scenario, started,
    comparison: 'fixed-exact-reference', actualCostMicros: 0, networkCalls: 0,
    budgetMicros, reservedPerAttempt: worstCaseMicros, simulatedMicros: spent,
    planned: rounds * ids.length, completed: results.length,
    stoppedForBudget: results.length < rounds * ids.length, uniquePrompts: new Set(results.map(r => r.sample)).size,
    answerMatches: results.filter(r => r.behavior === 'match').length,
    modelMatches: results.filter(r => r.model === 'match').length,
    durationMs: { p50: percentile(0.5), p95: percentile(0.95) }, results
  }
}
