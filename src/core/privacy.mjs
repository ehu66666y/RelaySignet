import { bytes, exact, fixed, insist, random } from './codec.mjs'

export const TEXT_LIMIT = 32 * 1024
export const labels = fixed({
  secret: '密钥或口令', id: '证件号码', phone: '电话', email: '电子邮箱',
  address: '地址', name: '姓名', account: '账户号码', manual: '手动标记'
})

// Candidate spans are merged before replacement. No matching string is written
// into a report. Context-sensitive matches deliberately favour review.
const rules = [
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

export function textOnly(text) {
  insist(typeof text === 'string' && text.length > 0 && text.trim() !== '' &&
    text.length <= TEXT_LIMIT && bytes(text).length <= TEXT_LIMIT, 'TEXT_LIMIT')
  insist(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text), 'TEXT_ONLY')
  return text
}

export function scan(text, manual = []) {
  textOnly(text)
  insist(Array.isArray(manual) && manual.length <= 128, 'RANGE_LIMIT')
  const candidates = manual.map(span => {
    exact(span, ['start', 'end'])
    const { start, end } = span
    insist(Number.isInteger(start) && Number.isInteger(end) && start >= 0 && end > start &&
      end <= text.length && text.slice(start, end).isWellFormed(), 'INVALID_RANGE')
    return { start, end, kind: 'manual' }
  })
  // Full-width ASCII has a one-to-one UTF-16 index mapping. Do not normalise
  // other characters if it could invalidate the source offsets.
  const view = text.replace(/[！-～]/gu, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  for (const [kind, re, group = 0] of rules) {
    for (const m of view.matchAll(re)) {
      const end = m.index + m[0].length
      candidates.push({ start: end - m[group].length, end, kind })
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
  if (/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/u.test(text)) warnings.push('INVISIBLE_TEXT')
  if (/https?:\/\/|data:|(?:^|\s)[A-Za-z]:\\|(?:^|\s)\/(?:home|Users)\//iu.test(text)) warnings.push('LINK_OR_PATH')
  if (/(?:BEGIN .*PRIVATE KEY|[A-Za-z0-9_+/=-]{90})/u.test(text)) warnings.push('ENCODED_OR_SECRET')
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
