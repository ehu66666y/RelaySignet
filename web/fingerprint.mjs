import { decode, insist, parseInput, safeCode } from '../src/core/codec.mjs'
import { checkData } from '../src/fingerprint/integrity.mjs'
import { replay, ENROLL, REPEATS } from '../src/fingerprint/sample.mjs'
import { ALPHA, verifyFingerprint, verifyPair } from '../src/fingerprint/compare.mjs'
import { annotate } from '../src/fingerprint/report.mjs'
import suite from './fp-suite.mjs'
import reference from './fp-reference.mjs'
import holdout from './fp-holdout.mjs'
import { $, element, download } from './render.mjs'

const tasks = {
  'num100-random': '1–100', 'num10-random': '1–10', 'letter-random': '单字', 'word-random': '词语',
  'color-random': '颜色', 'animal-random': '动物', 'city-random': '城市', 'coin-flip': '硬币'
}
const langs = { zh: '中文', en: '英语', ru: '俄语', ar: '阿语' }
const titles = {
  different: '回答分布明显偏离', compatible: '行为接近声明模型',
  ambiguous: '证据不足，难以区分', inconclusive: '未检出显著差异'
}
const notes = {
  replay: '使用预留的公开回答模拟核对。更换两个标签，试试同一模型和换模时的差别。',
  file: '导入待核对端的 .rsfp.json 文件。先选定声明模型，再读取采样结果。',
  pair: '适合未收录的模型。使用同一组题、相同参数和两个独立来源，文件留在本机。'
}
const errors = {
  FILE_REQUIRED: '请先选取所需的采样文件。', SIZE_LIMIT: '文件超出采样文件大小限制。',
  INCOMPLETE_PROBE: '问题列表或每题回答数不完整，请重新核对采样。',
  SUITE_MISMATCH: '文件用途或题库版本不符。请分别选择参考端和待核对端的同版文件。',
  MODE_MISMATCH: '两份文件的题目规模不同，请使用相同模式采样。'
}

function fillLabels(select, value) {
  const groups = new Map()
  for (const name of Object.keys(reference.models)) {
    const group = name.split('/')[0]
    if (!groups.has(group)) {
      const option = element('optgroup')
      option.label = group
      groups.set(group, option)
      select.append(option)
    }
    groups.get(group).append(new Option(name, name))
  }
  select.value = value
}

function metric(label, value) {
  const box = element('div')
  box.append(element('small', label), element('b', value))
  return box
}

function distribution(id, baseline, sample) {
  const data = new Map()
  for (const [index, group] of [baseline, sample].entries()) {
    for (const code of group) {
      if (!data.has(code)) data.set(code, [0, 0])
      data.get(code)[index]++
    }
  }
  const rows = [...data].sort((a, b) => b[1][0] + 2 * b[1][1] - a[1][0] - 2 * a[1][1])
  const frame = element('div', undefined, 'fp-frequencies')
  const legend = element('div', undefined, 'fp-line')
  legend.append(element('b', '出现次数'), element('small', '参考 / ' + ENROLL, 'fp-ref'),
    element('small', '样本 / ' + REPEATS, 'fp-seen'))
  frame.append(legend)
  let missing = 0
  for (const [code, counts] of rows) {
    const text = code < 0 ? '库外词 ' + (++missing) : reference.dictionary[id][code]
    const row = element('div')
    row.append(element('bdi', text))
    for (const [i, count] of counts.entries()) {
      const value = element('span', undefined, i ? 'fp-seen' : 'fp-ref')
      const bar = element('meter')
      bar.min = 0
      bar.max = i ? REPEATS : ENROLL
      bar.value = count
      bar.setAttribute('aria-label', text + (i ? ' 样本' : ' 参考'))
      value.append(bar, element('b', count))
      row.append(value)
    }
    frame.append(row)
  }
  return frame
}

function showMap(report, ref, query) {
  const grid = $('fp-grid')
  const detail = $('fp-detail')
  const active = Object.keys(tasks).filter(key => Object.hasOwn(query, key + '/zh'))
  const scores = new Map(report.distances.map(row => [row.id, row.js]))
  const buttons = new Map()
  function select(id) {
    const [task, lang] = id.split('/')
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === id))
    const header = element('div', undefined, 'fp-line')
    header.append(element('b', langs[lang] + ' · ' + tasks[task]), element('bdi', suite.probes[id].user),
      element('small', 'JS ' + scores.get(id).toFixed(3)))
    detail.replaceChildren(header, distribution(id, ref[id], query[id]))
  }
  grid.className = report.mode
  grid.replaceChildren(element('span'))
  for (const key of active) grid.append(element('span', tasks[key]))
  for (const [lang, language] of Object.entries(langs)) {
    if (!scores.has(active[0] + '/' + lang)) continue
    grid.append(element('span', language))
    for (const task of active) {
      const id = task + '/' + lang
      const value = scores.get(id)
      const button = element('button', value === 0 ? '0' : value.toFixed(2).replace(/^0/u, ''))
      button.dataset.bin = String([0.05, 0.2, 0.45, 0.75].filter(t => value >= t).length)
      button.title = language + ' · ' + tasks[task] + ' · ' + value.toFixed(4)
      button.setAttribute('aria-label', button.title)
      button.onclick = () => select(id)
      buttons.set(id, button)
      grid.append(button)
    }
  }
  const best = report.distances.reduce((a, b) => a.js >= b.js ? a : b)
  select(best.id)
}

function render(report, source, ref, sample) {
  const { result, claimed, plausible } = report
  const pair = source === 'pair'
  const label = pair ? '可信参考端' : claimed.name
  $('fp-context').textContent = ({ replay: '公开回放', file: '本机导入', pair: '双端对照' })[source] +
    '   /   ' + report.probes + ' 题   /   ' + report.observations + ' 次回答'
  $('fp-title').textContent = titles[result]
  $('fp-result').dataset.result = result
  let explain = label + ' 与本批样本的差异未达到检验阈值。'
  if (result === 'different') {
    explain = '本批样本与' + (pair ? '参考端' : ' ' + label + ' ') +
      '有显著差异。复查模型日期、采样参数和路由，判断是否需要复测。'
    if (!pair && plausible === 0) explain += '本次没有找到相符的参考标签。'
    if (!pair && plausible === 1) explain += '可进一步核对 ' + report.alternatives[0].name + '。'
  } else if (result === 'compatible') {
    explain = '在当前参考库中，只有 ' + label + ' 与本批回答的分布相符。'
  } else if (result === 'ambiguous') {
    explain = plausible > 1 ? '包括 ' + label + ' 在内有 ' + plausible + ' 个标签未被排除。' :
      label + ' 的结果接近判定边界，建议换一个时段独立复测。'
  }
  $('fp-explain').textContent = explain
  $('fp-caution').hidden = report.warnings.length === 0
  $('fp-caution').textContent = report.warnings.map(code => code === 'PUBLIC_SAME_LABEL_SHIFT' ?
    '该型号在同标签公开回放中也报过偏离，建议用同期可信参考端复测。' :
    '该型号在两家服务商之间出现过显著差异，请核查部署来源。').join('')
  $('fp-values').replaceChildren(metric('平均 JS 散度', claimed.js.toFixed(4)), metric('检验 p 值', claimed.p.toFixed(4)),
    pair ? metric('参考回答', report.probes * ENROLL) : metric('未排除标签', plausible + ' / ' + suite.stats.enrolled))
  showMap(report, ref, sample.cells)
  $('fp-ranking').hidden = pair
  $('fp-candidates').replaceChildren()
  if (!pair) {
    for (const [i, row] of report.nearest.entries()) {
      const line = element('div')
      line.append(element('small', String(i + 1).padStart(2, '0')), element('bdi', row.name),
        element('small', row.p > ALPHA ? '未排除' : '偏离', row.p > ALPHA ? 'fp-retained' : ''),
        element('b', row.js.toFixed(4)))
      $('fp-candidates').append(line)
    }
    if (report.alternatives.some(alt => !report.nearest.find(n => n.name === alt.name))) {
      $('fp-candidates').append(element('p', '另有未排除标签，详见导出的本机报告。'))
    }
  }
  $('fp-message').hidden = true
  $('fp-result').hidden = false
  $('fp-save').disabled = false
}

async function readFile(input) {
  const file = input.files[0]
  insist(file, 'FILE_REQUIRED')
  insist(file.size <= 32768, 'SIZE_LIMIT')
  return parseInput(decode(await file.arrayBuffer()))
}

export async function initFingerprint() {
  await Promise.all([checkData('suite', suite), checkData('reference', reference), checkData('holdout', holdout)])
  fillLabels($('fp-claim'), 'openai/gpt-5.4')
  fillLabels($('fp-actual'), 'openai/gpt-5.4-mini')
  $('fp-library').textContent = suite.stats.enrolled + ' 个模型标签 · 4 种语言'
  let source
  let report
  let revision = 0
  function clear(message) {
    revision++
    report = undefined
    $('fp-result').hidden = true
    $('fp-message').hidden = false
    $('fp-message').textContent = message
    $('fp-save').disabled = true
    $('fp-run').disabled = false
    for (const key of ['fp-grid', 'fp-detail', 'fp-candidates', 'fp-values', 'fp-caution', 'fp-context',
      'fp-title', 'fp-explain']) $(key).replaceChildren()
    const meta = suite.meta[$('fp-claim').value]
    $('fp-origin').textContent = source === 'pair' ? '自备参考时，公开库只用于对齐题目和答案编号。' :
      '本项参考记录来自 ' + meta.providers + ' 个服务商标签。上游返回 ' +
      (meta.reported.join('、') || '未记录') + '。'
  }
  function choose(value) {
    source = value
    for (const button of document.querySelectorAll('[data-fp]')) {
      button.setAttribute('aria-pressed', String(button.dataset.fp === value))
    }
    $('fp-claim-label').hidden = value === 'pair'
    $('fp-actual-label').hidden = $('fp-mode-label').hidden = value !== 'replay'
    $('fp-base-label').hidden = value !== 'pair'
    $('fp-file-label').hidden = value === 'replay'
    $('fp-usage').textContent = notes[value]
    $('fp-file').value = $('fp-base').value = ''
    clear(notes[value])
  }
  async function run(scroll) {
    clear('正在比较回答分布…')
    const ticket = revision
    $('fp-run').disabled = true
    try {
      const label = $('fp-claim').value
      const actual = $('fp-actual').value
      const sample = source === 'replay' ? replay(suite, reference, holdout, actual, $('fp-mode').value) :
        await readFile($('fp-file'))
      const baseline = source === 'pair' ? await readFile($('fp-base')) : undefined
      if (ticket !== revision) return
      const result = baseline ? verifyPair(suite, reference, sample, baseline) :
        verifyFingerprint(suite, reference, sample, label)
      report = annotate(result, source === 'replay' ? actual : undefined)
      render(report, source, baseline?.cells ?? reference.models[label], sample)
      if (scroll && window.innerWidth < 866) $('fp-result').scrollIntoView({ block: 'start' })
    } catch (error) {
      if (ticket === revision) clear(errors[safeCode(error)] ?? '采样文件无效，请检查格式或重新采样。')
    } finally {
      if (ticket === revision) $('fp-run').disabled = false
    }
  }
  for (const button of document.querySelectorAll('[data-fp]')) button.onclick = () => choose(button.dataset.fp)
  for (const key of ['fp-file', 'fp-base', 'fp-mode', 'fp-claim', 'fp-actual']) {
    $(key).onchange = () => clear('选择已更新，点击「核对行为指纹」重新计算。')
  }
  $('fp-info').disabled = false
  $('fp-info').onclick = () => $('fp-dialog').showModal()
  $('fp-run').onclick = () => run(true)
  $('fp-save').onclick = () => { if (report) download('fingerprint-report.json', JSON.stringify(report, null, 2)) }
  window.addEventListener('pagehide', () => choose('replay'))
  choose('replay')
  await run(false)
}
