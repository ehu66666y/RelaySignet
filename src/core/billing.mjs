import { exact, fixed, insist, integer } from './codec.mjs'

// The lab tariff is in millionths of a US dollar per token. No network charges.
export const rate = fixed({ unit: 'USD-micro', input: 2, cachedInput: 1, output: 8 })

function money(value) {
  return integer(value, 0, 1000000000000)
}

export function calculate(usage, quote) {
  if (usage === null || quote === null) return null
  exact(usage, ['input', 'cachedInput', 'output'])
  exact(quote, ['unit', 'input', 'cachedInput', 'output'])
  insist(quote.unit === 'USD-micro', 'UNSUPPORTED_UNIT')
  for (const key of ['input', 'cachedInput', 'output']) {
    if (usage[key] !== null) integer(usage[key], 0, 10000000)
    if (quote[key] !== null) integer(quote[key], 0, 1000000)
  }
  if (Object.values(usage).includes(null) || Object.values(quote).includes(null)) return null
  insist(usage.cachedInput <= usage.input, 'IMPOSSIBLE_USAGE')
  const value = (usage.input - usage.cachedInput) * quote.input +
    usage.cachedInput * quote.cachedInput + usage.output * quote.output
  return money(value)
}

export function reconcile(usage, quote, debit) {
  const expected = calculate(usage, quote)
  if (debit !== null) money(debit)
  const delta = expected === null || debit === null ? null : debit - expected
  return {
    usage, quote, expected, debit, delta,
    status: delta === null ? 'unknown' : delta === 0 ? 'match' : delta > 0 ? 'over' : 'under'
  }
}
