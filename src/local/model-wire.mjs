import { decode, insist, MAX_BYTES, parseInput, Refusal } from '../core/codec.mjs'

// A single non-streaming POST. No cookies, redirects, proxy agents,
// automatic retries, tool execution, HTTP diagnostics or error body echo.
export function modelPost(transport, options, body, deadlineMs, openRouter = false) {
  insist(!openRouter || options.hostname === 'openrouter.ai', 'UNSUPPORTED_ORIGIN')
  const path = openRouter ? '/api/v1/chat/completions' : '/v1/chat/completions'
  const raw = Buffer.from(JSON.stringify(body))
  return new Promise((resolve, reject) => {
    let timer
    let settled = false
    const fail = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(new Refusal('MODEL_UNAVAILABLE'))
    }
    const req = transport({
      ...options, path, method: 'POST', agent: false,
      headers: { ...options.headers, 'content-type': 'application/json', 'content-length': raw.length,
        accept: 'application/json', 'accept-encoding': 'identity', connection: 'close' }
    }, res => {
      res.on('error', fail)
      if (res.statusCode !== 200 ||
        !/^application\/json(?:\s*;|$)/iu.test(res.headers['content-type'] ?? '') ||
        !['identity', undefined].includes(res.headers['content-encoding'])) {
        fail()
        res.destroy()
        return
      }
      const data = []
      let n = 0
      res.on('data', part => {
        n += part.length
        if (n > MAX_BYTES) { fail(); res.destroy(); return }
        data.push(part)
      })
      res.on('end', () => {
        if (settled) return
        try {
          insist(res.complete, 'TRUNCATED')
          const envelope = parseInput(decode(Buffer.concat(data)))
          insist(Array.isArray(envelope.choices) && envelope.choices.length === 1, 'CHOICE_COUNT')
          const { message, finish_reason: end } = envelope.choices[0]
          insist(end === 'stop' && message.role === 'assistant' && typeof message.content === 'string' &&
            message.content.trim() && !message.refusal && message.function_call == null &&
            (message.tool_calls == null || (Array.isArray(message.tool_calls) && !message.tool_calls.length)), 'MODEL_REPLY')
          settled = true
          clearTimeout(timer)
          resolve(message.content)
        } catch { fail() }
      })
    })
    req.on('error', fail)
    req.on('upgrade', (_response, socket) => { socket.destroy(); fail() })
    timer = setTimeout(() => { fail(); req.destroy() }, deadlineMs)
    req.end(raw)
  })
}
