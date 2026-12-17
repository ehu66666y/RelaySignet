import { insist } from './codec.mjs'

// The offline guide and GitHub share one Markdown source. Only the five
// plain-text table cells under each stable anchor are exposed to the browser.
export const methods = Object.freeze(['本机防护', '本机检查', '合成实验', '部署要求'])

export function readGuide(text) {
  const blocks = text.replaceAll('\r\n', '\n').split(/^<a id="([a-z]+)"><\/a>\n\n## \d+　([^\n]+)\n/gmu)
  const sections = []
  const topics = new Set()
  for (let i = 1; i < blocks.length; i += 3) {
    const [id, title, body] = blocks.slice(i, i + 3)
    insist(!sections.some(s => s.id === id), 'GUIDE_SECTION')
    const table = body.split('\n').filter(s => s.startsWith('|'))
    insist(table[0] === '| 问题 | 可能发生什么 | 处理方式 | 当前措施 | 接下来做什么 |' &&
      table[1] === '| --- | --- | --- | --- | --- |' && table.length > 2, 'GUIDE_HEADER')
    const rows = table.slice(2).map(line => {
      const cells = line.split('|').map(s => s.trim())
      insist(cells.length === 7 && !cells[0] && !cells[6] &&
        cells.slice(1, 6).every(s => s && !/[<>\[\]`]/u.test(s)), 'GUIDE_CELLS')
      const [, name, risk, method, action, next] = cells
      insist(methods.includes(method) && !topics.has(name), 'GUIDE_TOPIC')
      topics.add(name)
      return { name, risk, method, action, next }
    })
    sections.push({ id, title, rows })
  }
  insist(sections.length && sections.length === (text.match(/^<a id=/gmu) ?? []).length, 'GUIDE_FORMAT')
  return { sections, methods, total: topics.size }
}
