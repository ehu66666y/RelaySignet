import { bytes, exact, insist } from '../core/codec.mjs'
import { textOnly } from '../core/privacy.mjs'
import { questions, validateKit } from './public.mjs'

export function referenceFromKit(kit) {
  const { answers } = validateKit(kit)
  return questions.map((q, index) => q + ' ' + answers[index]).join('\n')
}

// Retrieve verbatim excerpts from pasted reference material. Never create
// embeddings, a query digest, a generated answer or a link to an external host.
const stop = new Set(('我们 我的 你们 如何 应该 哪些 什么 可能 这个 怎么 可以 需要 问题 帮我 请问 一下 已经 时候 为什么 ' +
  'the which and this how that what when who with can for does should please').split(' '))

function splitTokens(input) {
  const out = new Set()
  for (const word of input.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9][a-z0-9_+-]*/gu) ?? []) {
    if (/\p{Script=Han}/u.test(word)) {
      const chars = Array.from(word)
      for (let i = 1; i < chars.length; i++) {
        const pair = chars[i - 1] + chars[i]
        if (!stop.has(pair)) out.add(pair)
      }
    } else if (word.length >= 2 && !stop.has(word)) out.add(word)
  }
  return out
}

function passages(text) {
  const rows = []
  const lines = text.split(/\r\n?|\n/u)
  for (const [index, line] of lines.entries()) {
    const parts = Array.from(line.trim())
    // Bound the size of very long single-line documents. A small overlap
    // keeps technical words near chunk boundaries searchable.
    for (let start = 0; start < parts.length; start += 304) {
      const excerpt = parts.slice(start, start + 336).join('')
      const tokens = splitTokens(excerpt)
      if (tokens.size) rows.push({ line: index + 1, excerpt, tokens })
      if (start + 336 >= parts.length) break
    }
  }
  return rows
}

export function consult(data) {
  exact(data, ['question', 'reference'], 'REFERENCE_ONLY')
  const query = textOnly(data.question)
  insist(bytes(query).length <= 4096, 'QUESTION_SIZE')
  const rows = passages(textOnly(data.reference))
  const words = splitTokens(query)
  const frequencies = new Map()
  let total = 0
  for (const row of rows) {
    total += row.tokens.size
    for (const term of row.tokens) frequencies.set(term, (frequencies.get(term) ?? 0) + 1)
  }
  const mean = total / Math.max(1, rows.length)
  const hits = []
  for (const { line, excerpt, tokens } of rows) {
    let score = 0
    for (const term of tokens) {
      if (!words.has(term)) continue
      const idf = Math.log((1 + rows.length) / (0.5 + frequencies.get(term)))
      score += idf * (/^[a-z0-9_+-]{3,}$/u.test(term) ? 3 : 1)
    }
    if (score > 0) hits.push({ line, excerpt, score: score / (0.7 + 0.3 * tokens.size / mean) })
  }
  const selected = []
  const used = new Set()
  for (const hit of hits.sort((a, b) => b.score - a.score || a.line - b.line)) {
    if (used.has(hit.excerpt)) continue
    used.add(hit.excerpt)
    selected.push({ line: hit.line, excerpt: hit.excerpt })
    if (selected.length === 3) break
  }
  return { kind: 'verbatim-excerpts', route: 'device-only', externalCalls: 0, matches: selected }
}
