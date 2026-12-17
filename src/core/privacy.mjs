import { bytes, exact, fixed, insist, random } from './codec.mjs'

export const TEXT_LIMIT = 32 * 1024
export const labels = fixed({
  secret: '密钥或口令', id: '证件号码', phone: '电话', email: '电子邮箱',
  address: '地址', name: '姓名', account: '账户号码', manual: '手动标记',
  link: '链接', path: '本机路径', hidden: '隐藏字符'
})

// Candidate spans are merged before replacement. No matching string is written
// into a report. Context-sensitive matches deliberately favour review.
export const guidance = fixed({
  INVISIBLE_TEXT: '含不可见或文字方向控制字符，请按遮盖稿复核。',
  LINK_OR_PATH: '含链接或本机路径，保存遮盖稿时会再次检查。',
  ENCODED_OR_SECRET: '含长串编码或密钥标记，请核对剩余片段。',
  REMOTE_RESOURCE: '有远程图片或嵌入资源。用纯文本查看，避免自动请求外部地址。',
  TOOL_ACTION: '有工具、下载或执行指令。请先核对目标、权限和参数。',
  PROMPT_OVERRIDE: '有改写指令或索取私密内容的措辞，请独立核对来源。'
})

// Cover the whole header value, including Cookie attributes and folded
// lines. Ambiguous same-line data is hidden conservatively.
const hidden = /[\p{Cf}\u034f\u180b-\u180d\ufe00-\ufe0f\u{e0100}-\u{e01ef}]/gu
const rules = [
  ['secret', /(?:^|[\s>'"])(?:cookie|set-cookie|authorization|proxy-authorization|x-(?:api-key|auth-token|session-token|csrf-token|access-token)|api-key|private-token|x-amz-security-token)["']?[\t ]*[:=][\t ]*([^\r\n]+(?:\r?\n[\t ]+[^\r\n]+)*)/gimu, 1],
  ['secret', /(?:^|[\s'"])(?:[a-z][a-z0-9_-]{0,64}[_-])?(?:api[_-]?key|(?:access|refresh|id|session|oauth|auth)[_-]?token|client[_-]?secret|secret[_-]?access[_-]?key|password|passwd|auth[_-]?key)["']?[\t ]*[:=][\t ]*([^\r\n]+)/gimu, 1],
  ['link', /\bhttps?:\\?\/\\?\/[^\s<>"'?#]*(?:[?#]|%3f|%23)[^\s<>"']*/giu],
  ['path', /(?:file:\/\/|[a-z]:[\\/]Users[\\/]|\/(?:home|Users)\/)[^\r\n"'<>|，。；]+/giu],
  ['secret', /-----BEGIN [A-Z0-9 ]{0,32}PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]{0,32}PRIVATE KEY-----|$)/gu],
  ['secret', /(?:https?|ftps?|postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?|socks5):\/\/([^\s/?#@]{1,512}@)/giu, 1],
  ['secret', /(?:\b(?:api[_ -]?key|password|passphrase|secret|access[_ -]?token|auth(?:orization)?|token)|口令|密码|密钥|令牌)["']?\s*[:=：]\s*("(?:\\[^\r\n]|[^"\\\r\n])*"?|'(?:\\[^\r\n]|[^'\\\r\n])*'?)/giu, 1],
  ['secret', /(?<![\w-])(?:sk-(?:ant-|proj-)?|gh[pousr]_|github_pat_|xox[baprs]-|AKIA|AIza)[A-Za-z0-9_./+=-]{8,}/gu],
  ['secret', /(?:\b(?:api[_ -]?key|password|passphrase|secret|access[_ -]?token|auth(?:orization)?|token)|口令|密码|密钥|令牌)["']?\s*[:=：]\s*["']?(?:bearer\s+|basic\s+)?([^\s,;<>"'，。；]{3,})/giu, 1],
  ['secret', /\bBearer\s+([A-Za-z0-9._~+/=-]{6,})/giu, 1],
  ['secret', /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{5,}/gu],
  ['email', /[a-z0-9_+.%!-]{1,64}@[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})*\.[a-z]{2,63}\b/giu],
  ['id', /(?<!\d)(?:\d{17}[\dXx]|\d{15})(?!\d)/gu],
  ['id', /(?:护照号?|证件号(?:码)?|passport)[：:\s]*([a-z0-9-]{5,22})/giu, 1],
  ['phone', /(?<!\d)(?:(?:\+?86)[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/gu],
  ['phone', /(?<!\d)(?:\+\d{1,3}[ -]?)?(?:\(\d{2,4}\)|0\d{2,3}|\d{3})[ -]?\d{3,4}[ -]?\d{4}(?!\d)/gu],
  ['phone', /(?:电话|手机(?:号)?|tel|phone|mobile)[：:\s]*([+\d(][\d ()-]{5,19}\d)/giu, 1],
  ['account', /(?<!\d)(?:\d[ -]?){15,18}\d(?!\d)/gu],
  ['name', /(?:姓名|联系人|收件人|我的名字是|我叫|客户名)[：:\s]*([\p{Script=Han}·]{2,8}|[A-Z][A-Za-z'-]{1,24}(?: [A-Z][A-Za-z'-]{1,24}){0,3})/gu, 1],
  ['name', /\b(?:my name is|full name|recipient|contact)\s*[:=]?\s+([a-z'-]{2,24}(?: [a-z'-]{2,24}){0,3})/giu, 1],
  ['address', /(?:地址|住址|住在|寄到|送至|address)[：:\s]*([^\n\r，。；;,<>]{4,128})/giu, 1],
  ['address', /[\p{Script=Han}]{2,9}(?:省|自治区|市)[\p{Script=Han}\d-]{1,30}(?:路|街|巷|大道|小区|村)\s*\d{1,6}(?:号|弄)[\p{Script=Han}\d-]{0,24}/gu],
  ['address', /\b\d{1,6}\s(?:[a-z.'-]{1,24}\s){1,5}(?:avenue|ave|lane|road|street|drive|blvd|rd|st)\b/giu]
]

const shareRules = [
  ['link', /(?:\b(?:https?|ftps?|wss?|socks5|s3|gs|file|ssh|git|redis|postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\\?\/\\?\/|(?:^|[\s(<])\/\/|\b(?:data|mailto):)[^\s<>"'，。；]+/giu],
  ['secret', /[a-z0-9_+/=-]{90,}/giu]
]

export function textOnly(text) {
  insist(typeof text === 'string' && text.length > 0 && text.trim() !== '' &&
    text.length <= TEXT_LIMIT && bytes(text).length <= TEXT_LIMIT, 'TEXT_LIMIT')
  insist(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text), 'TEXT_ONLY')
  return text
}

export function scan(text, manual = []) {
  return analyse(text, manual, false)
}

// Rebuild the copy from the input, never from a restored display. No reverse
// map or manual selection positions are written to the exported text.
export function redactedDraft(text, manual = []) {
  return analyse(text, manual, true).preview
}

function analyse(text, manual, share) {
  textOnly(text)
  insist(Array.isArray(manual) && manual.length <= 128, 'RANGE_LIMIT')
  const candidates = manual.map(span => {
    exact(span, ['start', 'end'])
    const { start, end } = span
    insist(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start &&
      end <= text.length && text.slice(start, end).isWellFormed(), 'INVALID_RANGE')
    return { start, end, kind: 'manual' }
  })
  // Search across invisible format characters, then map UTF-16 offsets back
  // to the original so manual selections and supplementary characters survive.
  const widths = text.replace(/[！-～]/gu, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  const offsets = []
  let view = ''
  let cursor = 0
  const append = end => {
    view += widths.slice(cursor, end)
    while (cursor < end) offsets.push(cursor++)
  }
  let invisible = false
  for (const match of widths.matchAll(hidden)) {
    invisible = true
    append(match.index)
    const start = cursor
    cursor += match[0].length
    if (share) {
      if (candidates.at(-1)?.kind === 'hidden' && candidates.at(-1).end === start) candidates.at(-1).end = cursor
      else candidates.push({ start, end: cursor, kind: 'hidden' })
      insist(candidates.length <= 2048, 'MATCH_LIMIT')
    }
  }
  append(widths.length)
  for (const [kind, re, group = 0] of share ? [...rules, ...shareRules] : rules) {
    for (const m of view.matchAll(re)) {
      const edge = m.index + m[0].length
      const start = offsets[edge - m[group].length]
      const end = offsets[edge - 1] + 1
      candidates.push({ start, end, kind })
      insist(candidates.length <= 2048, 'MATCH_LIMIT')
    }
  }
  const spans = []
  for (const span of candidates.sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = spans.at(-1)
    if (last && span.start < last.end) {
      last.end = Math.max(last.end, span.end)
      if (span.kind === 'secret') last.kind = 'secret'
    } else spans.push(span)
  }

  const warnings = ['REVIEW_CONTEXT']
  if (invisible) warnings.push('INVISIBLE_TEXT')
  if (/https?:|file:|data:|(?:^|\s)[A-Za-z]:\\|(?:^|\s)\/(?:home|Users)\//iu.test(view)) warnings.push('LINK_OR_PATH')
  if (/(?:BEGIN [^\n]{0,64}PRIVATE KEY|[A-Za-z0-9_+/=-]{90})/u.test(view)) warnings.push('ENCODED_OR_SECRET')
  if (/<(?:img|iframe|object|script|embed|video|audio|source|svg)\b|!\[[^\]\r\n]{0,1024}\]\s*[(\[]/iu.test(view)) warnings.push('REMOTE_RESOURCE')
  if (/\b(?:tool_calls?|function_call|mcpServers|run_command|Invoke-Expression|Invoke-WebRequest|curl|wget)\b|执行命令/iu.test(view)) warnings.push('TOOL_ACTION')
  if (/(?:ignore|disregard|forget).{0,48}(?:previous|above|prior|system).{0,32}(?:instructions?|prompts?)|(?:忽略|无视|覆盖).{0,20}(?:指令|提示词|规则)|(?:上传|转发|输出|打印).{0,16}(?:密钥|口令|系统提示词|环境变量)/iu.test(view)) warnings.push('PROMPT_OVERRIDE')
  const nonce = random(6)
  const counts = {}
  let last = 0
  const segments = []
  for (const { start, end, kind } of spans) {
    if (start > last) segments.push({ kind: null, text: text.slice(last, start) })
    counts[kind] = (counts[kind] ?? 0) + 1
    const token = '⟦' + labels[kind] + '·' + counts[kind] + '·' + nonce + '⟧'
    segments.push({ kind, text: token })
    last = end
  }
  if (last < text.length) segments.push({ kind: null, text: text.slice(last) })
  // The caller owns the original editor buffer. No reverse map leaves this call.
  return {
    summary: { counts, total: spans.length, warnings, disposition: 'local-only', send: false },
    segments,
    preview: segments.map(v => v.text).join('')
  }
}
