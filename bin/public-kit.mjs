#!/usr/bin/env node
// A separate process. Never read stdin, draft paths, session files, private
// parameters, local engine configuration or a station-supplied prompt.
import { open } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { canonical, insist, safeCode } from '../src/core/codec.mjs'
import { publicRequest } from '../src/work/public.mjs'
import { downloadKit } from '../src/local/public-client.mjs'

async function main() {
  const { values } = parseArgs({
    allowPositionals: false, strict: true, options: {
      'send-public': { type: 'boolean' }, origin: { type: 'string' },
      model: { type: 'string' }, out: { type: 'string' }
    }
  })
  if (!values['send-public']) {
    insist(!values.out && !values.origin, 'PREVIEW_ONLY')
    return console.log(JSON.stringify(publicRequest(values.model ?? 'example-model'), null, 2))
  }
  insist(!process.env.NODE_DEBUG && !process.env.NODE_DEBUG_NATIVE && !process.env.NODE_TLS_REJECT_UNAUTHORIZED &&
    !process.env.NODE_USE_ENV_PROXY, 'REVIEW_NODE_ENV')
  insist(values.out && values.out.endsWith('.json'), 'NEW_JSON_REQUIRED')
  // Reserve the output exclusively before a possibly billable request.
  // On failure the file stays empty. Never overwrite an existing file.
  const file = await open(values.out, 'wx', 0o600)
  try {
    const kit = await downloadKit({ origin: values.origin, model: values.model, token: process.env.RELAYSIGNET_RELAY_KEY })
    await file.writeFile(canonical(kit) + '\n')
    console.log('Public kit saved. Review its wording locally. No private inputs read.')
  } finally { await file.close() }
}

main().catch(error => {
  const code = error?.code === 'EEXIST' ? 'OUTPUT_EXISTS' : safeCode(error)
  console.error(JSON.stringify({ ok: false, code }))
  process.exitCode = 2
})
