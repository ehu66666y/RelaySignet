import { createServer } from 'node:https'
import { canonical, insist, random } from '../core/codec.mjs'
import { matchesToken, readLimited, respond } from '../local/http.mjs'
import { bind, close } from './network.mjs'
import { certificate } from './provider.mjs'
import { builtin } from '../work/builtin.mjs'

// The test operator controls both the gateway and the account. It is given
// an intentionally excessive view: raw headers, body, result and all copies.
export async function makeArchive() {
  const { cert, key } = certificate()
  const token = 'SYNTHETIC_RELAY_' + random()
  const owner = random()
  const captures = []
  const records = []
  const kit = { ...builtin, delivery: '{{NAME}}，请确认下列寄送信息。\n收件地点：{{ADDRESS}}\n联系电话：{{PHONE}}\n备注：{{NOTE}}',
    plan: ['evidence', 'options', 'example', 'check'],
    answers: ['依次测量连接阶段和首字节等待时间，再对照服务端处理记录，确认延迟集中在网络还是服务内部。', ...builtin.answers.slice(1)] }
  const server = createServer({ key, cert, minVersion: 'TLSv1.3', requestTimeout: 5000 }, (req, res) => {
    async function handle() {
      insist(req.method === 'POST' && req.socket.remoteAddress === '127.0.0.1')
      const body = await readLimited(req, 32768)
      if (req.url === '/account/export') {
        return matchesToken(req, owner) ? respond(res, 200, records) : respond(res, 403, { error: 'DENIED' })
      }
      insist(matchesToken(req, token) && req.url === '/v1/chat/completions' && captures.length < 32)
      const response = { choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: canonical(kit) } }] }
      captures.push({ method: req.method, path: req.url, protocol: req.socket.getProtocol(),
        headers: req.rawHeaders, body, response })
      records.push({ request: JSON.parse(body), response })
      respond(res, 200, response)
    }
    handle().catch(() => res.destroy())
  })
  return { setup: { cert, port: await bind(server), token, owner },
    report: () => captures, close: () => close(server) }
}
