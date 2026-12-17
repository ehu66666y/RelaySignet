import { readFile } from 'node:fs/promises'
import { request } from 'node:http'
import { bytes, exact, insist, integer, parseInput, random } from '../core/codec.mjs'
import { textOnly, TEXT_LIMIT } from '../core/privacy.mjs'
import { builtin } from '../work/builtin.mjs'
import { steps, validateKit } from '../work/public.mjs'
import { headers, listenLocal, matchesToken, readLimited, respond } from './http.mjs'
import { modelPost } from './model-wire.mjs'

const chatId = 'relaysignet-private'
const assets = new Map([
  ['/', ['./client/index.html', 'text/html']],
  ['/chat.mjs', ['./client/chat.mjs', 'text/javascript']],
  ['/chat.css', ['./client/chat.css', 'text/css']],
  ['/style.css', ['../../web/style.css', 'text/css']],
  ['/seal.svg', ['../../assets/relaysignet.svg', 'image/svg+xml']]
])

async function showClient(req, res) {
  const [path, type] = assets.get(req.url)
  const body = await readFile(new URL(path, import.meta.url))
  // Only the separate, explicitly started private chat UI may POST to itself.
  const csp = headers['Content-Security-Policy'].replace("connect-src 'none'", "connect-src 'self'")
  res.writeHead(200, { ...headers, 'Content-Security-Policy': csp, 'Content-Type': type + '; charset=utf-8',
    'Content-Length': body.length })
  res.end(body)
}

function privateMessages(value) {
  insist(value && Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).every(k => ['model', 'messages', 'stream', 'store'].includes(k)) &&
    value.model === chatId && Array.isArray(value.messages) && value.messages.length &&
    value.messages.length <= 63 && value.messages.length % 2 === 1 &&
    (value.stream === undefined || value.stream === false) &&
    (value.store === undefined || value.store === false), 'PRIVATE_TEXT_ONLY')
  let size = 0
  for (const [i, msg] of value.messages.entries()) {
    exact(msg, ['role', 'content'])
    insist(msg.role === (i % 2 ? 'assistant' : 'user'), 'MESSAGE_SEQUENCE')
    const content = textOnly(msg.content)
    size += bytes(content).length
    insist(size <= TEXT_LIMIT, 'SIZE_LIMIT')
  }
  return value.messages
}

// There is no URL parameter, proxy agent, relay credential or fallback here.
// A loopback address does not prove the local engine is offline. Its operator
// must configure a trusted offline engine, with no cloud backend or tools.
export async function privateChat(config, { port = 0, kit = builtin, token = random() } = {}) {
  exact(config, ['enginePort', 'engineModel', 'trustEngine'])
  insist(config.trustEngine === true, 'OFFLINE_ENGINE_TRUST_REQUIRED')
  insist(!process.env.NODE_DEBUG && !process.env.NODE_DEBUG_NATIVE && !process.env.NODE_USE_ENV_PROXY,
    'REVIEW_NODE_ENV')
  const enginePort = integer(config.enginePort, 1024, 65535)
  const engineModel = config.engineModel
  insist(enginePort !== port && typeof engineModel === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:/+-]{0,95}$/u.test(engineModel) && !/cloud/iu.test(engineModel), 'LOCAL_ENGINE_REQUIRED')
  insist(typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/u.test(token), 'TOKEN_FORMAT')
  const plan = validateKit(kit).plan.map(id => steps[id])
  const system = '只依据本次本地会话提供帮助。不要使用工具、外部链接或远程服务。按需采用以下步骤。\n' +
    plan.join('\n')
  let busy = false
  const server = await listenLocal(port, async (req, res) => {
    if (req.method === 'GET' && assets.has(req.url)) return showClient(req, res)
    const site = req.headers['sec-fetch-site']
    if (!matchesToken(req, token) || (site !== undefined && site !== 'same-origin')) {
      return respond(res, 401, { error: 'AUTH_REQUIRED' })
    }
    if (req.method === 'GET' && req.url === '/info') {
      return respond(res, 200, { model: engineModel, enginePort, plan })
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      return respond(res, 200, { object: 'list', data: [{ id: chatId, object: 'model', owned_by: 'local' }] })
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return respond(res, 404, { error: 'NOT_FOUND' })
    insist(/^application\/json(?:;\s*charset=utf-8)?$/iu.test(req.headers['content-type'] ?? '') &&
      !req.headers['content-encoding'], 'TEXT_ONLY')
    const messages = privateMessages(parseInput(await readLimited(req, 3 * TEXT_LIMIT)))
    if (busy) return respond(res, 429, { error: 'BUSY' })
    busy = true
    try {
      const result = await modelPost(request, { hostname: '127.0.0.1', family: 4, port: enginePort },
        { model: engineModel, messages: [{ role: 'system', content: system }, ...messages], stream: false, store: false },
        120000)
      const content = textOnly(result)
      return respond(res, 200, { id: 'local-' + random(12), object: 'chat.completion',
        created: Math.floor(Date.now() / 1000), model: chatId,
        choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop', index: 0 }] })
    } catch { return respond(res, 502, { error: 'LOCAL_ENGINE_FAILED' }) }
    finally { busy = false }
  })
  if (server.url === 'http://127.0.0.1:' + enginePort) {
    await server.close()
    insist(false, 'CHOOSE_ANOTHER_PORT')
  }
  return { ...server, token }
}
