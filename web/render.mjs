import { cases, scenarios } from '../src/lab/corpus.mjs'

export const $ = id => document.getElementById(id)

export function element(tag, text, cls) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (cls) node.className = cls
  return node
}

export function fillSelect(select, entries) {
  for (const [key, value] of Object.entries(entries)) select.add(new Option(value.label ?? value, key))
}

export function list(dl, rows) {
  dl.replaceChildren()
  for (const [title, value, warn] of rows) {
    const row = element('div')
    row.append(element('dt', title), element('dd', value ?? '未知', warn ? 'warn' : ''))
    dl.append(row)
  }
  return dl
}

let toastTimer
export function notify(message) {
  const tip = $('toast')
  tip.textContent = message
  tip.hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { tip.hidden = true }, 3400)
}

export function download(name, content) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }))
  const link = element('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function blank(target, title, detail) {
  const body = element('div', undefined, 'empty-state')
  const logo = element('img')
  logo.src = '/assets/relaysignet.svg'
  logo.alt = ''
  body.append(logo, element('h2', title), element('p', detail))
  target.replaceChildren(body)
}

function heading(target, tag, title, detail, alert = false) {
  const head = element('div', undefined, 'result-head')
  head.append(element('p', tag, 'kicker'), element('h2', title, alert ? 'warn' : ''), element('p', detail))
  target.replaceChildren(head)
}

function group(target, title, rows) {
  const block = element('div', undefined, 'result-group')
  block.append(element('h3', title), list(element('dl'), rows))
  target.append(block)
}

const errors = {
  NO_ISOLATION: '节点不具备所需的隔离或证明能力',
  NO_CAPACITY: '隔离资源不足，不切换到普通节点',
  DEBUG_OR_WRONG_PLATFORM: '调试环境或平台类型不符合要求',
  ATTESTATION_EXPIRED: '本次连接证明不在有效期内',
  REVOKED: '版本或密钥已被撤销',
  POLICY_ROLLBACK: '策略版本低于本机最低要求',
  KEY_BINDING: '握手公钥与证明绑定不符',
  CHALLENGE_MISMATCH: '本次随机挑战与证明不一致',
  MEASUREMENT_MISMATCH: '模块或配置不在核准清单中',
  UNSUPPORTED_FIELD: '发现未支持的字段，拒绝处理整条请求',
  UPSTREAM_REJECTED: '上游含不支持的事件，已丢弃错误或工具内容',
  FRAME_REJECTED: '分片的认证、顺序或会话绑定失败',
  STREAM_INCOMPLETE: '未收到完整的结束事件和回执',
  RECEIPT_SIGNATURE: '回执签名无效',
  REQUEST_MISMATCH: '回执未绑定本次请求或报价',
  RESPONSE_MISMATCH: '回答与本机记录或签名摘要不同',
  SESSION_MISMATCH: '回执不属于本机会话',
  POLICY_SIGNATURE: '策略签名与本机信任根不符',
  ATTESTATION_SIGNATURE: '模拟证明签名无效',
  ROUTE_MISMATCH: '目标不符合本机策略，未访问该地址',
  TRUST_REQUIRED: '缺少独立的本机核对文件',
  SIZE_LIMIT: '文件超出大小限制',
  INVALID_JSON: '文件内容无法解析',
  NON_CANONICAL_JSON: '回执文件不是规范编码，不能通过复核',
  MISSING_FILES: '请选择完整的回执和本机核对文件',
  CLOCK_MISMATCH: '本机时间与接收记录不符'
}

export function refusal(target, code, count) {
  const detail = count === undefined ? '没有输出未经验证的回答。检查文件来源及配对关系。' :
    count === 0 ? '在发送前停止。未生成请求密文。' : '已传送一次合成密文，未交付回答，也未重试。'
  heading(target, code, errors[code] ?? '核对失败，处理已停止', detail, true)
  target.append(element('p', '真实文本外发保持关闭。', 'result-note'))
}

const statuses = { match: '一致', different: '有差异', unknown: '证据不足', over: '高于报价', under: '低于报价' }
const params = { system: '系统提示变化', shortened: '消息减少', context: '上下文变化',
  reasoning: '推理强度变化', model: '模型变化', store: '存储策略变化', stream: '流模式变化', maxOutput: '输出上限变化' }
const amount = value => value === null ? '未知' : value + ' µUSD'

function verdict(result) {
  if (result.model === 'different') {
    return result.models.displayed === result.models.requested ? '展示同名，上游模型标识不同' : '模型标识出现差异'
  }
  if (result.changed.includes('shortened')) return '转发时减少了上下文消息'
  if (result.changed.includes('system')) return '系统提示发生变化'
  if (result.changed.includes('reasoning')) return '请求与上游的推理强度不同'
  if (result.parameters !== 'match') return '转发参数出现差异'
  if (result.billing.status === 'over') return '站方模拟扣款高于报价'
  if (result.billing.status === 'under') return '站方模拟扣款低于报价'
  if (result.billing.status === 'unknown') return '缺少用量或扣款证据'
  if (result.model === 'unknown') return '上游模型标识证据不足'
  if (result.behavior !== 'match') return '回答与参考答案不同'
  return '合成回执通过核对'
}

export function renderReceipt(target, result, experiment) {
  const { models, model, parameters, changed, behavior, billing } = result
  const diff = [model, parameters, behavior, billing.status].some(s => s !== 'match')
  heading(target, 'SYNTHETIC  /  ' + result.id.slice(0, 8),
    verdict(result),
    (experiment ? scenarios[experiment] + ' · ' : '') + cases[result.sample].label +
    '样本 · 本地软件签名，只代表模拟网关观察到的事实。', diff)
  group(target, '隐私与来源', [
    ['隐私隔离', '真实外发关闭'], ['签名', '本地模拟签名有效'], ['来源', '模拟上游 · 无原厂签名'],
    ['目标', result.destination], ['接收时间', new Date(result.verifiedAt).toLocaleString('zh-CN', { hour12: false })]
  ])
  group(target, '模型与参数', [
    ['模型标识', statuses[model], model !== 'match'],
    ['用户请求 → 上游请求', models.requested + ' → ' + (models.sent ?? '未知')],
    ['上游返回 → 界面展示', (models.upstream ?? '未知') + ' → ' + (models.displayed ?? '未知'), model !== 'match'],
    ['参数核查', changed.length ? changed.map(k => params[k]).join('、') : '一致', parameters !== 'match'],
    ['推理强度', result.reasoning.requested + ' → ' + (result.reasoning.sent ?? '未知')],
    ['上下文消息数', result.context.requested + ' → ' + result.context.sent],
    ['协议转换', result.conversion], ['流式完整性', result.chunks + ' 个分片 · 完整'],
    ['行为对照', statuses[behavior] + ' · 固定参考答案', behavior !== 'match']
  ])
  const u = billing.usage
  group(target, '费用核对 · 模拟微美元', [
    ['用量（输入 / 缓存 / 输出）', u ? [u.input, u.cachedInput, u.output].map(n => n ?? '未知').join(' / ') : '未知', !u],
    ['单价（每 token）', [billing.quote.input, billing.quote.cachedInput, billing.quote.output].join(' / ')],
    ['报价推算', amount(billing.expected)], ['站方模拟扣款', amount(billing.debit)],
    ['差额', amount(billing.delta) + ' · ' + statuses[billing.status], billing.status !== 'match']
  ])
  target.append(element('p', '合成回答 · ' + result.answer, 'result-note'))
}

export function renderBenchmark(target, result) {
  heading(target, 'CONTROL  /  ' + result.corpusVersion, result.stoppedForBudget ? '预算不足，已停止' : '五项对照已完成',
    '已执行 ' + result.completed + ' / ' + result.planned + '。本次只检查固定样本与协议流程，无法识别真实模型权重。')
  group(target, '逐题结果', result.results.map(r => [cases[r.sample].label,
    '答案' + statuses[r.behavior] + ' · 标识' + statuses[r.model] + ' · ' + r.elapsedMs + ' ms',
    r.model !== 'match' || r.behavior !== 'match']))
  group(target, '样本与费用', [
    ['模型标识一致', result.modelMatches + ' / ' + result.completed],
    ['答案一致', result.answerMatches + ' / ' + result.completed],
    ['模拟费用 / 预算', result.simulatedMicros + ' / ' + result.budgetMicros + ' µUSD'],
    ['真实费用', '0 · 未调用上游'],
    ['本地总耗时 p50 / p95', result.completed ? result.durationMs.p50 + ' / ' + result.durationMs.p95 + ' ms' : '无样本']
  ])
  target.append(element('p', '耗时包含本机生成密钥、加密和核对回执，不代表模型首字延迟。', 'result-note'))
}
