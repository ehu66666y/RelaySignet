#!/usr/bin/env node
import { createReadStream } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { spawn } from 'node:child_process'
import { canonical, insist, integer, MAX_BYTES, parseInput, parseWire, safeCode } from '../src/core/codec.mjs'
import { preflight } from '../src/core/account.mjs'
import { inspectEndpoint } from '../src/core/endpoint.mjs'
import { auditStatement } from '../src/core/statement.mjs'
import { scan, TEXT_LIMIT } from '../src/core/privacy.mjs'
import { guard, readLimited, serve } from '../src/local/http.mjs'
import { loopbackLab } from '../src/local/loopback.mjs'
import { probeHost } from '../src/local/probe.mjs'
import { scenarios, cases } from '../src/lab/corpus.mjs'
import { benchmark } from '../src/lab/benchmark.mjs'
import { runLab } from '../src/lab/run.mjs'
import { publicReport, verifyBundle } from '../src/protocol/receipt.mjs'
import { VERSION } from '../src/protocol/policy.mjs'
import { experiments } from '../src/pool/cases.mjs'
import { compose, tasks } from '../src/work/compose.mjs'
import { parseKit } from '../src/work/public.mjs'
import { consult } from '../src/work/reference.mjs'

const help = 'RelaySignet ' + VERSION + ' · local workspace / synthetic lab\n' + [
  'serve   [--port 0] [--open] [--alert-trust FILE]    Loopback UI with signed access alerts',
  'guard   [--port 0]                      Local /v1/chat/completions privacy check',
  'work    --task delivery [--kit FILE] --show    Local JSON fields on stdin. Prints private result',
  'work-test                               Compare full synthetic station transcripts on loopback TLS',
  'consult --show                          Search pasted reference JSON locally. Prints excerpts',
  'chat    --engine-port PORT --engine-model NAME --trust-engine [--kit FILE] [--port 0]',
  '                                        Chat only with your trusted offline loopback engine',
  'node bin/public-kit.mjs                  Preview the fixed public request in a separate process',
  'scan    [--preview]                     Plain UTF-8 text on stdin, counts by default',
  'endpoint                                Offline base URL comparison, JSON on stdin',
  'account                                 Account JSON on stdin, no credentials',
  'bill                                    Manual tariff and usage JSON on stdin',
  'probe                                   Read-only host capability hints',
  'native  [--api responses|messages|chat] [--stdin]   Compare native payloads on loopback TLS',
  'nitro   FILE                            Inspect a historical .cbor or .base64 AWS document offline',
  'pool    [--scenario sealed-export]        Synthetic subscription pool, local TLS wire audit',
  'demo    [--scenario normal] [--sample code] [--loopback] [--out NEW_DIR]',
  'verify  FILE --trust CHECKPOINT         Offline verification with a separate local anchor',
  'share   FILE --trust CHECKPOINT         Redacted summary, no IDs or answer',
  'bench   [--rounds 1] [--budget 50000] [--scenario normal]',
  'fingerprint --list | --claim LABEL --replay LABEL [--mode quick|full]',
  'fingerprint --sample FILE (--claim LABEL | --baseline FILE)   Offline behavior test',
  'node bin/fingerprint-probe.mjs           Preview fixed public probes, never sends by default',
  'list                                    Available lab scenarios and samples'
].join('\n')
const allowed = {
  serve: ['port', 'open', 'alert-trust'], guard: ['port'], account: [], bill: [], probe: [], list: [], scan: ['preview'], endpoint: [],
  work: ['task', 'kit', 'show'], 'work-test': [], consult: ['show'],
  chat: ['port', 'engine-port', 'engine-model', 'trust-engine', 'kit'],
  demo: ['scenario', 'sample', 'out', 'loopback'], verify: ['trust'], share: ['trust'],
  bench: ['rounds', 'budget', 'scenario'], pool: ['scenario'], native: ['api', 'stdin'], nitro: [],
  fingerprint: ['claim', 'sample', 'replay', 'mode', 'list', 'baseline']
}
function print(data) { process.stdout.write(JSON.stringify(data, null, 2) + '\n') }

function number(str, defaultValue) {
  if (str === undefined) return defaultValue
  insist(/^(0|[1-9][0-9]{0,8})$/u.test(str), 'INVALID_NUMBER')
  return integer(Number(str))
}

async function load(path) {
  const raw = await readLimited(createReadStream(path), MAX_BYTES)
  return parseWire(raw.replace(/\r?\n$/u, ''))
}

async function kitFile(path) {
  return path === undefined ? undefined : parseKit(await readLimited(createReadStream(path), 16384))
}

async function startChat(options) {
  const token = process.env.RELAYSIGNET_LOCAL_TOKEN
  insist(token || process.stdout.isTTY, 'TTY_OR_LOCAL_TOKEN_REQUIRED')
  const { privateChat } = await import('../src/local/private-chat.mjs')
  const server = await privateChat({
    engineModel: options['engine-model'], enginePort: number(options['engine-port'], 0),
    trustEngine: options['trust-engine']
  }, { token, port: number(options.port, 0), kit: await kitFile(options.kit) })
  console.log('RelaySignet · ' + server.url)
  console.log('Offline engine only · Keep the local token private · Ctrl+C to stop')
  if (!token) console.log('Temporary local token (shown once) = ' + server.token)
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close())
}

async function start(command, options) {
  const port = number(options.port, 0)
  const localToken = process.env.RELAYSIGNET_LOCAL_TOKEN
  if (command === 'guard') insist(localToken || process.stdout.isTTY, 'TTY_OR_LOCAL_TOKEN_REQUIRED')
  const trust = options['alert-trust'] === undefined ? undefined :
    parseInput(await readLimited(createReadStream(options['alert-trust']), 2048))
  const server = command === 'guard' ? await guard(port, localToken) : await serve(port, trust)
  console.log('RelaySignet · ' + (command === 'guard' ? server.url + '/v1' : server.url))
  if (command === 'guard') {
    console.log('Local scan only · model = relaysignet-local')
    if (!localToken) console.log('Temporary local bearer (shown once) = ' + server.token)
  }
  if (command === 'serve') {
    console.log(trust ? 'Pinned observer · Waiting for signed events from a local adapter' :
      'No observer configured · Open Alerts in the client to run the operator drill')
  }
  console.log('No upstream · Ctrl+C to stop')
  if (options.open) {
    const opener = process.platform === 'win32' ? join(process.env.SystemRoot, 'explorer.exe') :
      process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open'
    const child = spawn(opener, [server.url], { windowsHide: true, stdio: 'ignore' })
    child.on('error', () => console.log('Open the loopback URL above in your browser.'))
    child.unref()
  }
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => server.close())
}

async function main() {
  const [command = 'help', ...args] = process.argv.slice(2)
  if (['--help', '-h', 'help'].includes(command)) return console.log(help)
  if (command === '--version') return console.log(VERSION)
  insist(Object.hasOwn(allowed, command), 'USAGE')
  const definitions = Object.fromEntries(allowed[command].map(key =>
    [key, { type: ['preview', 'loopback', 'open', 'trust-engine', 'show', 'stdin', 'list'].includes(key) ? 'boolean' : 'string' }]))
  const { positionals, values: opts } = parseArgs({ args, options: definitions, allowPositionals: true })
  const needsFile = ['verify', 'share', 'nitro'].includes(command)
  insist(positionals.length === (needsFile ? 1 : 0), 'USAGE')
  if (command === 'serve' || command === 'guard') return start(command, opts)
  if (command === 'endpoint') return print(inspectEndpoint(parseInput(await readLimited(process.stdin, 16384))))
  if (command === 'fingerprint') {
    const { resource } = await import('../src/local/fingerprint-data.mjs')
    const suite = await resource('suite')
    if (opts.list) {
      insist(Object.keys(opts).length === 1, 'USAGE')
      return print({ source: suite.stats.source, labels: Object.keys(suite.meta), excluded: suite.excluded })
    }
    const { verifyFingerprint, verifyPair } = await import('../src/fingerprint/compare.mjs')
    const { annotate } = await import('../src/fingerprint/report.mjs')
    const { replay } = await import('../src/fingerprint/sample.mjs')
    const reference = await resource('reference')
    const readSample = async file => parseInput(await readLimited(createReadStream(file), 32768))
    if (opts.replay !== undefined) {
      insist(opts.claim && !Object.hasOwn(opts, 'sample') && !Object.hasOwn(opts, 'baseline'), 'USAGE')
      const sample = replay(suite, reference, await resource('holdout'), opts.replay, opts.mode ?? 'full')
      return print(annotate(verifyFingerprint(suite, reference, sample, opts.claim), opts.replay))
    }
    insist(opts.sample && opts.mode === undefined &&
      (Object.hasOwn(opts, 'claim') !== Object.hasOwn(opts, 'baseline')), 'USAGE')
    const sample = await readSample(opts.sample)
    const result = opts.baseline !== undefined
      ? verifyPair(suite, reference, sample, await readSample(opts.baseline))
      : verifyFingerprint(suite, reference, sample, opts.claim)
    return print(annotate(result))
  }
  if (command === 'chat') return startChat(opts)
  if (command === 'nitro') {
    const { inspectNitro } = await import('../src/nitro/evidence.mjs')
    const path = positionals[0]
    const chunks = []
    let length = 0
    for await (const part of createReadStream(path, { highWaterMark: 24576 })) {
      length += part.length
      insist(length <= 24576, 'NITRO_SIZE')
      chunks.push(part)
    }
    const raw = Buffer.concat(chunks)
    if (path.endsWith('.base64')) {
      const encoded = raw.toString('utf8').replace(/\r?\n/gu, '')
      const bytes = Buffer.from(encoded, 'base64')
      insist(bytes.toString('base64') === encoded, 'NITRO_BASE64')
      return print(inspectNitro(bytes))
    }
    return print(inspectNitro(raw))
  }
  if (command === 'native') {
    const { compareNative } = await import('../src/native/compare.mjs')
    return print(await compareNative(opts.api, opts.stdin ? await readLimited(process.stdin, MAX_BYTES) : undefined))
  }
  if (command === 'consult') {
    insist(opts.show, 'EXPLICIT_DISPLAY_REQUIRED')
    return print(consult(parseInput(await readLimited(process.stdin, 4 * TEXT_LIMIT))))
  }
  if (command === 'work-test') {
    const { auditWork } = await import('../src/pool/work-audit.mjs')
    return print(await auditWork())
  }
  if (command === 'work') {
    insist(opts.show && opts.task, 'EXPLICIT_DISPLAY_REQUIRED')
    const contents = parseInput(await readLimited(process.stdin, 3 * TEXT_LIMIT))
    const answer = compose(opts.task, contents, await kitFile(opts.kit))
    return print({ route: 'device-only', externalCalls: 0, answer })
  }
  if (command === 'probe') return print(probeHost())
  if (command === 'list') return print({ scenarios, samples: Object.keys(cases), work: Object.keys(tasks),
    pool: Object.fromEntries(Object.entries(experiments).map(([key, item]) => [key, item.label])) })
  if (command === 'pool') {
    const { auditAllPools, auditPool } = await import('../src/pool/audit.mjs')
    return print(opts.scenario === undefined ? await auditAllPools() : await auditPool(opts.scenario))
  }
  if (command === 'account') return print(preflight(parseInput(await readLimited(process.stdin, 8192))))
  if (command === 'bill') return print(auditStatement(parseInput(await readLimited(process.stdin, 8192))))
  if (command === 'scan') {
    const data = scan(await readLimited(process.stdin, TEXT_LIMIT))
    return print(opts.preview ? { ...data.summary, preview: data.preview } : data.summary)
  }
  if (command === 'bench') {
    return print(await benchmark({
      rounds: number(opts.rounds, 1), budgetMicros: number(opts.budget, 50000),
      scenario: opts.scenario ?? 'normal'
    }))
  }
  if (command === 'demo') {
    const selection = { scenario: opts.scenario ?? 'normal', sample: opts.sample ?? 'code' }
    const result = await (opts.loopback ? loopbackLab(selection) : runLab(selection))
    if (!result.ok) {
      process.exitCode = 2
      return print(result)
    }
    if (opts.out !== undefined) {
      insist(opts.out.trim().length > 0, 'USAGE')
      await mkdir(opts.out, { mode: 0o700 })
      for (const [name, value] of [['local.trust.json', result.checkpoint], ['lab.receipt.json', result.bundle]]) {
        await writeFile(join(opts.out, name), canonical(value) + '\n', { mode: 0o600, flag: 'wx' })
      }
    }
    return print({ ...result.verified, transport: opts.loopback ? 'loopback' : 'memory' })
  }
  insist(opts.trust && opts.trust !== positionals[0], 'TRUST_REQUIRED')
  const report = await verifyBundle(await load(positionals[0]), await load(opts.trust))
  print(command === 'share' ? publicReport(report) : report)
}

main().catch(error => {
  const code = error?.code === 'EEXIST' ? 'OUTPUT_EXISTS' :
    error?.code === 'EADDRINUSE' ? 'PORT_BUSY' :
    error?.code === 'ENOENT' ? 'FILE_NOT_FOUND' :
    error?.code?.startsWith?.('ERR_PARSE_ARGS_') ? 'USAGE' : safeCode(error)
  process.stderr.write(JSON.stringify({ ok: false, code }) + '\n')
  process.exitCode = 2
})
