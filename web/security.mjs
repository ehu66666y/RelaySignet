import guide from './security-data.mjs'
import { $, element } from './render.mjs'

export function initGuide() {
  const search = $('guide-query')
  const links = $('guide-topics')
  const panel = $('guide-body')
  const filter = $('guide-method')
  const category = $('guide-category')
  const all = guide.sections
  let active = ''
  filter.add(new Option('全部处理方式', ''))
  for (const method of guide.methods) filter.add(new Option(method, method))

  const buttons = [{ id: '', title: '全部问题' }, ...all].map(({ id, title }) => {
    category.add(new Option(title, id))
    const button = element('button')
    const count = element('span')
    button.append(element('span', title), count)
    button.onclick = () => { active = id; render() }
    links.append(button)
    return { id, button, count }
  })

  function render() {
    panel.replaceChildren()
    const query = search.value.trim().toLowerCase().split(/\s+/u)
    const counts = new Map()
    let visible = 0
    let matches = 0
    for (const { id, title, rows } of all) {
      const found = rows.filter(row => {
        if (filter.value && filter.value !== row.method) return false
        const text = (title + ' ' + Object.values(row).join(' ')).toLowerCase()
        return query.every(word => text.includes(word))
      })
      counts.set(id, found.length)
      matches += found.length
      if (!found.length || active && id !== active) continue
      visible += found.length
      const part = element('section')
      part.append(element('h2', title))
      for (const { name, risk, method, action, next } of found) {
        const item = element('details')
        const header = element('summary')
        header.append(element('span', name), element('small', method, 'method-' + guide.methods.indexOf(method)))
        item.append(header)
        const dl = element('dl')
        for (const [label, content] of [['可能影响', risk], ['当前措施', action], ['接下来', next]]) {
          dl.append(element('dt', label), element('dd', content))
        }
        item.append(dl)
        part.append(item)
      }
      panel.append(part)
    }
    counts.set('', matches)
    category.value = active
    for (const { id, button, count } of buttons) {
      count.textContent = counts.get(id)
      button.setAttribute('aria-pressed', String(id === active))
    }
    $('guide-count').textContent = '显示 ' + visible + ' / ' + guide.total + ' 项'
    if (!visible) panel.append(element('p', '本组没有匹配项。可切换到全部问题，或缩短关键词。', 'guide-empty'))
    if (visible === 1) panel.querySelector('details').open = true
  }
  function clear() {
    search.value = filter.value = active = ''
    render()
  }
  search.oninput = () => { active = ''; render() }
  filter.onchange = render
  category.onchange = () => { active = category.value; render() }
  $('guide-reset').onclick = () => { clear(); search.focus() }
  window.addEventListener('pagehide', clear)
  render()
}
