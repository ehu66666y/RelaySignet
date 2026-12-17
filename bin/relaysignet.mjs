#!/usr/bin/env node
import { createReadStream } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { spawn } from 'node:child_process'
import { canonical, insist, integer, MAX_BYTES, parseInput, parseWire, safeCode } from '../src/core/codec.mjs'
import { preflight } from '../src/core/account.mjs'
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

const help = 'RelaySignet ' + VERSION + ' · local-only / synthetic lab\n' + [
  'serve   [--port 0] [--open]             Local UI, 127.0.0.1 only',
  'guard   [--port 0]                      Local /v1/chat/completions privacy check',
  'scan    [--preview]                     Plain UTF-8 text on stdin, counts by default',
  'account                                 Account JSON on stdin, no credentials',
  'bill                                    Manual tariff and usage JSON on stdin',
  'probe                                   Read-only host capability hints',
  'pool    [--scenario sealed-export]        Synthetic subscription pool, local TLS wire audit',
  'demo    [--scenario normal] [--sample code] [--loopback] [--out NEW_DIR]',
  'verify  FILE --trust CHECKPOINT         Offline verification with a separate local anchor',
  'share   FILE --trust CHECKPOINT         Redacted summary, no IDs or answer',
  'bench   [--rounds 1] [--budget 50000] [--scenario normal]',
  'list                                    Available lab scenarios and samples'
].join('\n')
const allowed = {
  serve: ['port', 'open'], guard: ['port'], account: [], bill: [], probe: [], list: [], scan: ['preview'],
  demo: ['scenario', 'sample', 'out', 'loopback'], verify: ['trust'], share: ['trust'],
  bench: ['rounds', 'budget', 'scenario'], pool: ['scenario']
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

async function start(command, options) {
  const port = number(options.port, 0)
  const localToken = process.env.RELAYSIGNET_LOCAL_TOKEN
  if (command === 'guard') insist(localToken || process.stdout.isTTY, 'TTY_OR_LOCAL_TOKEN_REQUIRED')
  const server = command === 'guard' ? await guard(port, localToken) : await serve(port)
  console.log('RelaySignet · ' + (command === 'guard' ? server.url + '/v1' : server.url))
  if (command === 'guard') {
    console.log('Local scan only · model = relaysignet-local')
    if (!localToken) console.log('Temporary local bearer (shown once) = ' + server.token)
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
    [key, { type: ['preview', 'loopback', 'open'].includes(key) ? 'boolean' : 'string' }]))
  const { positionals, values: opts } = parseArgs({ args, options: definitions, allowPositionals: true })
  const needsFile = ['verify', 'share'].includes(command)
  insist(positionals.length === (needsFile ? 1 : 0), 'USAGE')
  if (command === 'serve' || command === 'guard') return start(command, opts)
  if (command === 'probe') return print(probeHost())
  if (command === 'list') return print({ scenarios, samples: Object.keys(cases),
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
