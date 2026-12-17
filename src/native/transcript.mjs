import { decode, insist, parseInput, random } from '../core/codec.mjs'
import { maxBody, routes } from './transport.mjs'

// Only the harness generates inputs. The worker never imports this file as a
// request converter. A CLI caller can instead provide a whole custom JSON body.
export function checkBody(api, raw) {
  insist(Object.hasOwn(routes, api), 'NATIVE_API')
  insist(Buffer.byteLength(raw) <= maxBody, 'SIZE_LIMIT')
  const value = parseInput(raw)
  insist(value && typeof value.model === 'string' && value.model.length > 0 &&
    value.stream === true, 'NATIVE_STREAM_REQUIRED')
  if (api === 'responses') {
    insist(value.store === false && Array.isArray(value.input) && value.input.length > 0 &&
      !Object.hasOwn(value, 'previous_response_id') && !Object.hasOwn(value, 'conversation') &&
      (value.background === undefined || value.background === false), 'STATELESS_INPUT_REQUIRED')
  } else {
    insist(Array.isArray(value.messages) && value.messages.length > 0 &&
      (value.store === undefined || value.store === false),
      'STATELESS_INPUT_REQUIRED')
  }
  return value
}

const fn = 'read_result'
const schema = { type: 'object', properties: { label: { type: 'string' } },
  required: ['label'], additionalProperties: false }

export function workload(api, raw) {
  insist(Object.hasOwn(routes, api), 'NATIVE_API')
  if (raw !== undefined) {
    checkBody(api, raw)
    return { length: 1, markers: [], body: () => raw }
  }
  const [prompt, source, follow, tool] = Array.from({ length: 4 }, () => random(20))
  const history = []
  const user = content => ({ role: 'user', content })
  const model = 'synthetic-' + api
  const text = '审阅下面的代码，说明边界条件。' + prompt + '\n' +
    'function size_' + source.replaceAll('-', '_') + '(s) { return s.length } // ' + source + '\r\n' +
    'const example = "合并字形 e\u0301 𝄞";\n'
  const def = { name: fn, description: 'Synthetic trace only', parameters: schema }
  return {
    length: 3, markers: [prompt, source, follow, tool],
    body(turn, previous) {
      if (turn === 0) {
        history.length = 0
        history.push(user(text))
      }
      else if (turn === 1) {
        history.push(...previous.items, user('保留刚才的接口，给出反例和新的测试。' + follow))
      } else {
        // Preserve the actual assistant call, including id and opaque blocks.
        // No returned code, argument or suggested tool is ever executed.
        const value = JSON.stringify({ test: tool, result: '𝄞'.length })
        history.push(...previous.items)
        if (api === 'responses') {
          history.push({ type: 'function_call_output', call_id: previous.call, output: value })
        } else if (api === 'messages') {
          history.push(user([{ type: 'tool_result', tool_use_id: previous.call, content: value }]))
        } else history.push({ role: 'tool', tool_call_id: previous.call, content: value })
      }
      const system = 'Keep whitespace and Unicode intact.'
      const payload = api === 'responses' ? {
        model, instructions: system, stream: true, store: false,
        reasoning: { effort: 'high' }, input: history, tools: [{ type: 'function', ...def }]
      } : api === 'messages' ? {
        model, stream: true, system, messages: history, max_tokens: 2048,
        tools: [{ name: fn, description: def.description, input_schema: schema }]
      } : {
        model, store: false, stream: true, messages: [{ role: 'system', content: system }, ...history],
        tools: [{ type: 'function', function: def }]
      }
      return JSON.stringify(payload, null, 2) + '\n'
    }
  }
}

// The mock origin generates protocol fragments, never an answer to a task.
// A fresh seed per run gives both worlds identical, previously unseen outputs.
const data = v => 'data: ' + JSON.stringify(v) + '\n\n'
const event = v => 'event: ' + v.type + '\n' + data(v)
export function renderStream(api, seed, turn) {
  const id = seed + '_' + turn
  const arg = { label: 'trace_' + id }
  const message = '模拟输出 𝄞 ' + id
  const tool = turn === 1
  const args = JSON.stringify(arg)
  if (api === 'responses') {
    const item = tool ?
      { type: 'function_call', call_id: 'call_' + id, name: fn, arguments: args } :
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: message, annotations: [] }] }
    const output = [{ type: 'reasoning', summary: [], encrypted_content: 'synthetic_' + id }, item]
    return [event({ type: 'response.created', response: { id, status: 'in_progress' } }),
      event({ type: tool ? 'response.function_call_arguments.delta' : 'response.output_text.delta',
        delta: tool ? args : message }) +
      event({ type: 'response.completed', response: { id, status: 'completed', output } })]
  }
  if (api === 'messages') {
    const block = tool ? { type: 'tool_use', id, name: fn, input: {} } : { type: 'text', text: '' }
    const delta = tool ? { type: 'input_json_delta', partial_json: args } : { type: 'text_delta', text: message }
    return [event({ type: 'message_start', message: { id, role: 'assistant', content: [] } }),
      event({ type: 'content_block_start', index: 0, content_block: block }) +
      event({ type: 'content_block_delta', index: 0, delta }) +
      event({ type: 'content_block_stop', index: 0 }) +
      event({ type: 'message_delta', delta: { stop_reason: tool ? 'tool_use' : 'end_turn' } }) +
      event({ type: 'message_stop' })]
  }
  const chunk = (delta, finish_reason = null) =>
    data({ id, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })
  const delta = tool ? { tool_calls: [{ index: 0, id, type: 'function',
    function: { name: fn, arguments: args } }] } : { content: message }
  return [chunk({ role: 'assistant' }),
    chunk(delta) + chunk({}, tool ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n']
}

// Deliberately narrow decoder for the above fixtures. Live API streams may
// contain more events and error formats. This code never authorizes execution.
export function readStream(api, bytes) {
  const end = 'INCOMPLETE_NATIVE_STREAM'
  const raw = decode(bytes)
  insist(raw.endsWith('\n\n'), end)
  const packets = raw.split('\n').filter(line => line.startsWith('data: ')).map(line => line.slice(6))
  if (api === 'chat') insist(packets.pop() === '[DONE]' && !packets.includes('[DONE]'), end)
  const parts = packets.map(p => parseInput(p))
  const last = parts.at(-1)
  if (api === 'responses') {
    insist(parts.length === 3 && parts[0].type === 'response.created' && last.type === 'response.completed' &&
      last.response.status === 'completed' && last.response.id === parts[0].response.id, end)
    const items = last.response.output
    const item = items.at(-1)
    insist((item.arguments ?? item.content[0].text) === parts[1].delta, end)
    return { items, call: item.call_id }
  }
  if (api === 'messages') {
    insist(parts.map(p => p.type).join(',') ===
      'message_start,content_block_start,content_block_delta,content_block_stop,message_delta,message_stop', end)
    const block = parts[1].content_block
    if (block.type === 'tool_use') block.input = parseInput(parts[2].delta.partial_json)
    else block.text = parts[2].delta.text
    return { items: [{ role: 'assistant', content: [block] }], call: block.id }
  }
  insist(parts.length === 3 && parts.every(p => p.id === last.id) &&
    ['stop', 'tool_calls'].includes(last.choices[0].finish_reason), end)
  const delta = parts[1].choices[0].delta
  const call = delta.tool_calls?.[0]
  if (call) delete call.index
  return { items: [{ role: 'assistant', ...delta }], call: call?.id }
}
