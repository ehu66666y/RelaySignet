import { bytes, exact, fixed, insist } from '../core/codec.mjs'
import { textOnly, TEXT_LIMIT } from '../core/privacy.mjs'
import { builtin } from './builtin.mjs'
import { slotPattern, validateKit } from './public.mjs'

// Every example and all user-specific transformations live on this side
// of the boundary. None is imported by the optional public kit downloader.
export const tasks = fixed({
  delivery: { label: '寄送确认', fields: { name: '收件人', phone: '联系电话', address: '完整地址', note: '备注' },
    sample: { name: '林知夏', phone: '138 0000 0000', address: '星河市青岚区白鹭路 17 号', note: '如需改期，请联系 lin@example.invalid。' },
    note: '核对收件信息后，在本机填入短信。' },
  update: { label: '日程变更', fields: { to: '称呼', subject: '事项', when: '新时间', next: '后续安排' },
    sample: { to: '周老师', subject: '春季读书会', when: '周六下午三点', next: '地点仍在二层阅览室，请带上借书卡。' },
    note: '中转只提供通用写法，姓名、日程和地点留在本机。' },
  meeting: { label: '会议纪要', fields: { text: '会议记录，每行一件事' },
    sample: { text: '决定沿用原定上线日期。\n小林负责周五前完成回归测试。\n风险：部分旧设备还没有适配。\n会议地点为青岚楼二层。' },
    note: '按关键词分组，保留全部非空行。含多个主题的行需人工复核。' },
  digest: { label: '重点摘录', fields: { text: '待整理的文档', focus: '关注词，选填，以空格或逗号分隔' },
    sample: { text: '周报。周一完成了两处文案修订。仓库盘点发现五件包裹未发出。物流同事已核对地址，五件包裹均在西库。今天下午将集中发出。能否在周五前收到？另有两名新同事到岗。', focus: '包裹 物流' },
    note: '按关注词和重复词组选择至多四句原文，并单列问题。保留原句顺序和段内语义。' },
  quote: { label: '报价核算', fields: { client: '客户称呼', item: '品名', count: '数量（正整数）', price: '单价（元，最多两位小数）' },
    sample: { client: '青岚书店', item: '棉麻书袋', count: '36', price: '12.80' },
    note: '按分精确计算，合计为数量乘单价。未计运费、折扣或税费。' },
  trace: { label: '日志排查', fields: { text: '粘贴纯文本日志' },
    sample: { text: '09:01 INFO job started\n09:04 ERROR connect ETIMEDOUT orders.internal\n09:06 ERROR connect ETIMEDOUT orders.internal\n09:12 WARN retry returned HTTP 503' },
    note: '按常见错误信号统计行数，只输出首条原始线索与本地排查建议。不会连接日志中的地址。' }
})

const bullets = (items, empty = '未提及') => items.length ? items.map(x => '• ' + x).join('\n') : empty
const lines = text => text.split(/\r\n?|\n/u).map(v => v.trim()).filter(Boolean)
const question = /[？?]|待确认|尚未确定|是否|仍需确认|有待核实/u

function minutes(text) {
  const groups = { DECISIONS: [], ACTIONS: [], RISKS: [], OTHER: [] }
  for (const line of lines(text)) {
    const category = question.test(line) || /风险|阻[碍塞]|疑问|隐患|延期|困难|尚未|未定|卡点|担心|risk|blocker/iu.test(line) ? 'RISKS' :
      /负责|跟进|待办|截止|提交|最迟|安排|分配|完成|落实|行动项|todo|action item/iu.test(line) ? 'ACTIONS' :
      /决定|决策|同意|确定|结论|通过|敲定|确认|采纳|decision|agreed/iu.test(line) ? 'DECISIONS' : 'OTHER'
    groups[category].push(line)
  }
  return Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, bullets(v)]))
}

function terms(line) {
  const result = new Set()
  for (const word of line.toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9_-]{2,}/gu) ?? []) {
    if (/^[a-z0-9_-]/u.test(word)) result.add(word)
    else {
      const chars = Array.from(word)
      for (let i = 1; i < chars.length; i++) result.add(chars[i - 1] + chars[i])
    }
  }
  return result
}

function digest(text, focus) {
  const keys = [...new Set(focus.toLowerCase().split(/[\s，,、]+/u).filter(Boolean))]
  insist(keys.length <= 12 && focus.length <= 200, 'FOCUS_LIMIT')
  const sentences = text.split(/(?<=[。？！!?])|(?<=\.)\s+|[\r\n]+/u).map(s => s.trim()).filter(Boolean)
  const rows = []
  const questions = []
  const counts = new Map()
  for (const [i, line] of [...new Set(sentences)].entries()) {
    if (question.test(line)) { questions.push(line); continue }
    const words = terms(line)
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1)
    rows.push({ i, line, words })
  }
  for (const row of rows) {
    const lower = row.line.toLowerCase()
    const hits = keys.filter(k => lower.includes(k)).length
    let weight = 0
    for (const t of row.words) weight += Math.log(counts.get(t))
    const relevance = weight / Math.max(1, row.words.size) ** 0.7
    row.score = hits * 1000 + relevance + 1 / (1 + row.i)
  }
  const top = rows.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, 4).sort((a, b) => a.i - b.i)
  return { POINTS: bullets(top.map(r => r.line), '未找到陈述句'), QUESTIONS: bullets(questions, '未找到明确问题') }
}

function quote({ client, item, count, price }) {
  insist(/^[1-9]\d{0,8}$/u.test(count) && /^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/u.test(price), 'QUOTE_AMOUNT')
  const [whole, part = ''] = price.split('.')
  const cents = BigInt(whole + part.padEnd(2, '0'))
  const money = n => (n / 100n).toString() + '.' + (n % 100n).toString().padStart(2, '0') + ' 元'
  return { CLIENT: client, ITEM: item, COUNT: count, PRICE: money(cents), TOTAL: money(BigInt(count) * cents) }
}

const signals = [
  [/ETIMEDOUT|timeout|timed out|超时/iu, '超时', '区分连接、读取和处理阶段的超时，对照各阶段耗时。'],
  [/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|连接失败/iu, '连接失败', '核对本地的域名配置、监听端口和错误时间。'],
  [/out of memory|heap limit|内存不足|\bOOM\b/iu, '内存不足', '检查受影响进程的内存峰值、资源限制与批次大小。'],
  [/ENOENT|no such file|file not found|文件不存在/iu, '文件缺失', '核对工作目录、文件名及启动配置。'],
  [/\b429\b|rate limit|限流/iu, '请求限流', '核实用量窗口和服务方提供的重试时间。'],
  [/\b5\d\d\b|服务不可用/iu, '服务端错误', '对照服务端状态和同一时段的部署记录。'],
  [/\b(?:ERROR|FATAL|FAIL(?:ED)?|WARN(?:ING)?)\b|Exception|Traceback|报错|异常|错误/iu, '其他异常', '从首条异常向前核对输入与环境变化。']
]

function trace(text) {
  const counts = new Map()
  const advice = new Set()
  let first = ''
  for (const line of lines(text)) {
    const signal = signals.find(([pattern]) => pattern.test(line))
    if (!signal) continue
    const [, group, tip] = signal
    counts.set(group, 1 + (counts.get(group) ?? 0))
    advice.add(tip)
    if (!first) first = line
  }
  return { GROUPS: bullets([...counts].map(([k, n]) => k + ' ' + n + ' 行'), '未匹配到内置错误信号'),
    FIRST: first || '无匹配行', TIPS: bullets([...advice], '请核对发生时间及原始上下文，未匹配不代表没有错误。') }
}

function fill(kind, data) {
  switch (kind) {
    case 'meeting': return minutes(data.text)
    case 'digest': return digest(data.text, data.focus)
    case 'quote': return quote(data)
    case 'trace': return trace(data.text)
    default: return Object.fromEntries(Object.entries(data).map(([k, v]) => [k.toUpperCase(), v || '无']))
  }
}

export function compose(kind, form, kit = builtin) {
  insist(typeof kind === 'string' && Object.hasOwn(tasks, kind), 'TASK_UNKNOWN')
  const keys = Object.keys(tasks[kind].fields)
  exact(form, keys, 'TASK_FIELDS')
  const data = {}
  let size = 0
  for (const k of keys) {
    const value = form[k]
    if (value !== '' || !['focus', 'note'].includes(k)) textOnly(value)
    size += bytes(value).length
    insist(size <= TEXT_LIMIT, 'SIZE_LIMIT')
    data[k] = value.trim()
  }
  const template = validateKit(kit)[kind]
  const fields = fill(kind, data)
  // Never interpret placeholders, dollar escapes, HTML or links in user data.
  // No repeated replacement, no expansion in a field inserted by another slot.
  return template.replace(slotPattern, (_, key) => {
    insist(Object.hasOwn(fields, key) && typeof fields[key] === 'string', 'KIT_SLOTS')
    return fields[key]
  })
}
