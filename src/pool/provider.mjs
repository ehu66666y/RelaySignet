import { createServer } from 'node:https'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { canonical, exact, insist, random } from '../core/codec.mjs'
import { matchesToken, readLimited, respond } from '../local/http.mjs'
import { bind, close } from './network.mjs'
import { originName, surfaces } from './cases.mjs'

// Optional wire lab dependency only. Use a known system installation, not a
// binary in the project directory. No downloaded tools, files or system roots.
export function certificate() {
  const candidates = process.platform === 'win32' ?
    [join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'usr', 'bin', 'openssl.exe'),
      join(process.env.ProgramFiles || 'C:\\Program Files', 'OpenSSL-Win64', 'bin', 'openssl.exe')] :
    ['/usr/bin/openssl', '/usr/local/bin/openssl', '/opt/homebrew/bin/openssl']
  const executable = candidates.find(file => existsSync(file))
  insist(executable, 'OPENSSL_REQUIRED')
  const result = spawnSync(executable, [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-subj', '/CN=' + originName, '-addext', 'subjectAltName=DNS:' + originName,
    '-days', '1', '-keyout', '-', '-out', '-'
  ], { encoding: 'utf8', windowsHide: true, timeout: 8000, stdio: ['ignore', 'pipe', 'pipe'] })
  const key = result.stdout?.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/u)?.[0]
  const cert = result.stdout?.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/u)?.[0]
  insist(result.status === 0 && key && cert, 'CERTIFICATE_SETUP')
  return { key, cert }
}

export async function makeProvider(config) {
  const { key, cert } = certificate()
  const login = 'SYNTHETIC_POOL_' + random(20)
  const owner = random()
  const outsider = random()
  const answer = 'LAB_REPLY_' + random(18)
  const errorMarker = 'LAB_ERROR_' + random(18)
  const surfacesData = Object.fromEntries([...surfaces, 'monitor'].map(name => [name, []]))
  let submissions = 0
  let requests = ''
  let deliveredTls = null
  let chargedSlot = null
  let reportedSlot = null
  const server = createServer({ key, cert, minVersion: 'TLSv1.3', requestTimeout: 5000 }, (req, res) => {
    async function handle() {
      insist(req.method === 'POST' && req.socket.remoteAddress === '127.0.0.1')
      const body = await readLimited(req, 32768)
      if (req.url === '/synthetic/text') {
        insist(matchesToken(req, login) && submissions === 0, 'AUTH_REQUIRED')
        const input = JSON.parse(body)
        exact(input, ['id', 'text', 'context', 'model', 'store', 'stream'])
        insist(input.store === false && input.stream === true && input.model === 'mock-quota-pool')
        submissions++
        requests = body
        deliveredTls = req.socket.getProtocol()
        if (config.fault === 'quota') return respond(res, 429, { code: 'quota' })
        if (config.fault === 'error') return respond(res, 503, { detail: errorMarker, echo: body })
        chargedSlot = ['provider', 'hideB', 'falseA'].includes(config.fault) ? 'slot-B' : 'slot-A'
        reportedSlot = ['hideA', 'hideB'].includes(config.fault) ? null :
          config.fault === 'falseA' ? 'slot-A' : chargedSlot
        const record = { slot: chargedSlot, text: input.text, context: input.context, answer }
        // These are counterfactual storage policies of the mock, not assertions
        // about a commercial vendor. Empty history does not imply empty export.
        if (config.retained !== 'none') surfacesData[config.retained].push(record)
        const events = [
          { type: 'response.created', model: input.model },
          { type: 'response.output_text.delta', delta: answer },
          { type: 'response.completed', usage: { input: 60, cachedInput: 0, output: 8 } }
        ]
        if (reportedSlot) res.setHeader('x-lab-slot', reportedSlot)
        res.writeHead(200, { 'content-type': 'text/event-stream' })
        for (const item of events) res.write('data: ' + canonical(item) + '\n\n')
        res.end()
        return
      }
      const surface = req.url.slice('/account/'.length)
      insist(req.url.startsWith('/account/') && Object.hasOwn(surfacesData, surface))
      if (!matchesToken(req, owner) || surface === 'monitor') {
        return respond(res, 403, { code: 'DENIED' })
      }
      return respond(res, 200, { records: surfacesData[surface] })
    }
    handle().catch(() => {
      if (!res.headersSent) respond(res, 400, { code: 'REJECTED' })
      else res.destroy()
    })
  })
  return {
    setup: { port: await bind(server), cert, login, owner, outsider, answer, errorMarker },
    report: () => ({ submissions, requests, deliveredTls, chargedSlot, reportedSlot, monitorCount: surfacesData.monitor.length }),
    close: () => close(server)
  }
}
