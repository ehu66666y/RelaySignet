import { exact, insist, integer } from './codec.mjs'

// Prices are decimal strings per million tokens. With at most six decimal
// places in each price, every line item is an exact integer in 10^-12 units.
const scale = 10n ** 12n
const categories = ['input', 'cachedInput', 'output']
const terms = ['currency', 'digits', 'debit', 'tokens', 'prices']

function decimal(value, places) {
  insist(typeof value === 'string' && /^(0|[1-9][0-9]{0,11})(?:\.[0-9]{1,12})?$/u.test(value), 'INVALID_DECIMAL')
  const [whole, fraction = ''] = value.split('.')
  insist(fraction.length <= places, 'INVALID_DECIMAL')
  return BigInt(whole + fraction.padEnd(places, '0'))
}

function format(value) {
  if (value === null) return null
  const magnitude = value < 0n ? -value : value
  const fraction = (magnitude % scale).toString().padStart(12, '0').replace(/0+$/u, '')
  return (value < 0n ? '-' : '') + (magnitude / scale).toString() + (fraction ? '.' + fraction : '')
}

export function auditStatement(data) {
  exact(data, terms)
  exact(data.tokens, categories)
  exact(data.prices, categories)
  insist(['USD', 'CNY'].includes(data.currency) && [2, 4, 6, 8, 12].includes(data.digits), 'INVALID_TERMS')
  const missing = []
  const prices = {}
  for (const key of categories) {
    if (data.tokens[key] === null) missing.push('tokens.' + key)
    else integer(data.tokens[key], 0, 999999999999)
    if (data.prices[key] === null) missing.push('prices.' + key)
    else prices[key] = decimal(data.prices[key], 6)
  }
  const { input, cachedInput, output } = data.tokens
  insist(input === null || cachedInput === null || cachedInput <= input, 'IMPOSSIBLE_USAGE')
  const debit = data.debit === null ? null : decimal(data.debit, 12)
  let total = null
  let expected = null
  let lines = null
  if (!missing.length) {
    const regular = BigInt(input - cachedInput) * prices.input
    const cached = BigInt(cachedInput) * prices.cachedInput
    const generated = BigInt(output) * prices.output
    total = regular + cached + generated
    lines = { regular: format(regular), cached: format(cached), output: format(generated) }
    const unit = 10n ** BigInt(12 - data.digits)
    expected = ((total + unit / 2n) / unit) * unit
  }
  if (debit === null) missing.push('debit')
  const delta = debit === null || expected === null ? null : debit - expected
  return {
    basis: 'manual-unverified', currency: data.currency, lines, digits: data.digits, missing,
    exactTotal: format(total), expected: format(expected), debit: format(debit), delta: format(delta),
    status: delta === null ? 'unknown' : delta === 0n ? 'match' : delta > 0n ? 'over' : 'under',
    upstreamQuotaCost: 'unknown', authorization: 'unverified'
  }
}
