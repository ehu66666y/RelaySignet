// This is the complete vocabulary that can cross the station boundary.
// No editor, private examples, file input, conversation or runtime IDs here.
import { bytes, exact, fixed, insist, parseInput } from '../core/codec.mjs'

export const slots = fixed({
  delivery: ['NAME', 'PHONE', 'ADDRESS', 'NOTE'],
  update: ['TO', 'SUBJECT', 'WHEN', 'NEXT'],
  meeting: ['DECISIONS', 'ACTIONS', 'RISKS', 'OTHER'],
  digest: ['POINTS', 'QUESTIONS'],
  quote: ['CLIENT', 'ITEM', 'COUNT', 'PRICE', 'TOTAL'],
  trace: ['GROUPS', 'FIRST', 'TIPS']
})

// The optional local chat engine sees locally authored instructions only.
// A kit can recommend the order of reasoning steps, never supply a prompt.
export const steps = fixed({
  goal: '先确定用户想完成的事，说明必要的假设。',
  evidence: '区分材料中有依据的事实和推断，标明证据缺口。',
  options: '有多条路径时，比较可行性与代价，给出明确建议。',
  example: '给出一个可直接使用的具体例子。',
  check: '检查关键数字、边界条件与反例，指出需要复核的地方。'
})

// All questions travel together, including those the user never consults.
// A station controlling the entire account sees the list, not the selection.
export const questions = fixed([
  '请求超时 ETIMEDOUT 时，怎样区分连接慢与处理慢？',
  '出现 HTTP 429 时，怎样判断限流原因并避免重试风暴？',
  '出现 ENOENT 时，怎样排查文件路径？',
  '报价与实际扣款有差额，怎样逐项复算？',
  '交付延期时，如何告知客户并说明补救措施？',
  '会议纪要怎样区分正式决策和待确认事项？'
])

export const publicPrompt = [
  '为通用中文办公软件准备写作模板、分析顺序和常见问题的解答。没有用户资料，请勿索取示例或补写事实。',
  '仅输出一个 JSON 对象，须包含以下全部八个键。前六个值是简洁自然的中文模板，plan 和 answers 均为字符串数组。',
  '每个模板内列出的双花括号占位符都须原样出现一次。不要写其他占位符。占位符之外只用汉字、中文标点、空格和换行。禁用链接、数字、代码、额外说明。',
  'delivery 物流确认短信，含 {{NAME}} 收件人、{{PHONE}} 电话、{{ADDRESS}} 地址、{{NOTE}} 备注。',
  'update 日程变更通知，含 {{TO}} 称呼、{{SUBJECT}} 事项、{{WHEN}} 时间、{{NEXT}} 后续安排。',
  'meeting 会议纪要，含 {{DECISIONS}} 决策、{{ACTIONS}} 行动、{{RISKS}} 风险、{{OTHER}} 其他记录。各节换行。',
  'digest 文档摘要，含 {{POINTS}} 摘录和 {{QUESTIONS}} 待确认问题。各节换行。',
  'quote 人民币报价，含 {{CLIENT}} 客户、{{ITEM}} 品名、{{COUNT}} 数量、{{PRICE}} 单价和 {{TOTAL}} 合计。金额已带单位。',
  'trace 错误排查简报，含 {{GROUPS}} 分类统计、{{FIRST}} 首条线索、{{TIPS}} 复核建议。各节换行。',
  'plan 从 goal 明确目标、evidence 核实依据、options 比较选项、example 举例、check 自检中为一般问题选择三到五项并排序。使用英文代号，每项至多一次。',
  'answers 按下列顺序把六题全部答完。每个元素只写一条独立答案，给出具体可执行的建议，三十至八十字。只含汉字、中文标点及空格，不要编号、标签、换行或链接。',
  ...questions
].join('\n')

export function publicRequest(model) {
  insist(arguments.length === 1 && typeof model === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9._:/+-]{0,95}$/u.test(model), 'PUBLIC_MODEL_REQUIRED')
  return { model, stream: false, messages: [{ role: 'user', content: publicPrompt }], max_tokens: 3072 }
}

export const slotPattern = /\{\{([A-Z]+)\}\}/gu

function inertAnswer(line) {
  if (typeof line !== 'string' || line.length < 8 || line.length > 200) return false
  // Some model replies repeat the exact technical name from the question.
  // Admit only those public literals, not arbitrary identifiers or URLs.
  const text = line.replace(/ETIMEDOUT|ENOENT|HTTP ?429/gu, '')
  return /^[\p{Script=Han}，。！？、；：…—（）【】“”《》「」 ,:!?]+$/u.test(text) &&
    /\p{Script=Han}/u.test(text)
}

export function validateKit(value) {
  exact(value, [...Object.keys(slots), 'plan', 'answers'], 'KIT_SHAPE')
  const { plan, answers } = value
  insist(Array.isArray(answers) && answers.length === questions.length &&
    Array.from(answers).every(inertAnswer), 'KIT_ANSWERS')
  insist(Array.isArray(plan) && plan.length >= 3 && plan.length <= 5 &&
    new Set(plan).size === plan.length && plan.every(id => typeof id === 'string' && Object.hasOwn(steps, id)), 'KIT_PLAN')
  for (const [name, names] of Object.entries(slots)) {
    const line = value[name]
    insist(typeof line === 'string' && line.length <= 360, 'KIT_FORMAT')
    const found = Array.from(line.matchAll(slotPattern), m => m[1])
    insist(found.length === names.length && names.every(k => found.includes(k)), 'KIT_SLOTS')
    const rest = line.replace(slotPattern, '')
    // No active links, Unicode formatting, templates, commands, control
    // sequences or raw HTML. Wording itself still needs human review.
    insist(/^[\p{Script=Han}，。！？、；：…—（）【】“”《》「」 \n]+$/u.test(rest) &&
      /\p{Script=Han}/u.test(rest), 'KIT_TEXT')
  }
  return fixed(value)
}

export function parseKit(text) {
  insist(typeof text === 'string' && text.length <= 16384 && bytes(text).length <= 16384, 'KIT_SIZE')
  const trimmed = text.trim()
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]+)\r?\n```$/iu.exec(trimmed)
  return validateKit(parseInput(fenced ? fenced[1] : trimmed))
}
