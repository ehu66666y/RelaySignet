#!/usr/bin/env node
// No draft, input file, local server, user message, or station-provided probe.
import { open } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { canonical, insist, safeCode } from '../src/core/codec.mjs'
import { plan } from '../src/fingerprint/sample.mjs'
import { resource } from '../src/local/fingerprint-data.mjs'

async function main() {
  const { values, tokens } = parseArgs({ strict: true, allowPositionals: false, tokens: true, options: {
    'send-probes': { type: 'boolean' }, 'max-requests': { type: 'string' }, enroll: { type: 'boolean' },
    origin: { type: 'string' }, model: { type: 'string' }, mode: { type: 'string' }, out: { type: 'string' }
  } })
  insist(new Set(tokens.map(t => t.name)).size === tokens.length, 'DUPLICATE_OPTION')
  const suite = await resource('suite')
  const { origin, out, model, mode = 'quick', enroll = false } = values
  const batch = plan(suite, mode, model, enroll)
  if (!values['send-probes']) {
    insist([origin, out, values['max-requests']].every(v => v === undefined), 'PREVIEW_ONLY')
    return console.log(JSON.stringify({ preview: true, networkRequests: 0, ...batch }, null, 2))
  }
  insist(values['max-requests'] === String(batch.requests), 'CONFIRM_REQUEST_COUNT')
  insist(origin && model && out?.endsWith('.rsfp.json'), 'ORIGIN_MODEL_NEW_RSFP_REQUIRED')
  insist(!process.env.NODE_DEBUG && !process.env.NODE_DEBUG_NATIVE && !process.env.NODE_TLS_REJECT_UNAUTHORIZED &&
    !process.env.NODE_USE_ENV_PROXY && !process.env.SSLKEYLOGFILE, 'REVIEW_NODE_ENV')
  const reference = await resource('reference')
  const { collect } = await import('../src/local/fingerprint-client.mjs')
  const file = await open(out, 'wx', 0o600)
  try {
    const sample = await collect(suite, reference, {
      origin, model, mode, enroll, token: process.env.RELAYSIGNET_RELAY_KEY,
      limit: batch.requests, consent: true
    }, undefined, (n, total) => {
      if (n % 8 === 0) console.error('Public probes completed ' + n + '/' + total)
    })
    await file.writeFile(canonical(sample) + '\n')
    console.log(JSON.stringify({ ok: true, requests: batch.requests, mode, kind: sample.kind }))
  } finally { await file.close() }
}

main().catch(error => {
  const code = error?.code === 'EEXIST' ? 'OUTPUT_EXISTS' :
    error?.code?.startsWith?.('ERR_PARSE_ARGS_') ? 'USAGE' : safeCode(error)
  console.error(JSON.stringify({ ok: false, code }))
  process.exitCode = 2
})
