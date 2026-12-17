import { history } from './history.mjs'

// Keep incident notes out of the comparison engine. An observation about
// the public trial is not evidence about a new customer's live endpoint.
export function annotate(report, replayed) {
  const warnings = []
  if (report.source !== 'local-baseline') {
    const records = history[report.mode]
    if (records.sameLabel.includes(report.claimed.name)) warnings.push('PUBLIC_SAME_LABEL_SHIFT')
    if (records.provider.includes(report.claimed.name)) warnings.push('PUBLIC_CROSS_PROVIDER_SHIFT')
  }
  const source = replayed ? { input: 'public-holdout', replay: replayed } : { input: 'local-file' }
  return { ...source, ...report, warnings }
}
