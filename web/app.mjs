import { canonical, decode, insist, MAX_BYTES, parseWire, safeCode } from '../src/core/codec.mjs'
import { auditStatement } from '../src/core/statement.mjs'
import { axes, choices, owners, preflight, products, sources } from '../src/core/account.mjs'
import { initPool } from './pool.mjs'
import { initNative } from './native.mjs'
import { initAlerts, updateTitle } from './alerts.mjs'
import { initGuide } from './security.mjs'
import { publicReport, verifyBundle } from '../src/protocol/receipt.mjs'
import { VERSION } from '../src/protocol/policy.mjs'
import { benchmark } from '../src/lab/benchmark.mjs'
import { cases, scenarios } from '../src/lab/corpus.mjs'
import { runLab } from '../src/lab/run.mjs'
import { initEditor } from './editor.mjs'
import { initWork } from './work.mjs'
import { $, blank, download, element, fillSelect, list, notify, refusal, renderBenchmark, renderReceipt } from './render.mjs'

let fingerprintPage
function navigate() {
  const pages = ['check', 'work', 'pool', 'account', 'lab', 'verify', 'native', 'fingerprint', 'security']
  const hash = location.hash.slice(1)
  const current = pages.includes(hash) ? hash : 'check'
  for (const key of pages) {
    $(key).hidden = current !== key
    if (key === 'native') continue
    const link = document.querySelector('nav a[href="#' + key + '"]')
    if (current === key || (current === 'native' && key === 'pool')) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  updateTitle($(current).querySelector('h1').textContent)
  if (current === 'fingerprint') {
    fingerprintPage ??= import('./fingerprint.mjs').then(page => page.initFingerprint()).catch(() => {
      $('fp-run').disabled = true
      $('fp-info').disabled = true
      $('fp-message').textContent = '本地指纹库未通过完整性检查，请核对发布包后重新载入。'
    })
  }
  window.scrollTo(0, 0)
}

function updateAccount() {
  const owner = $('owner').value
  const product = $('product').value
  const access = Object.fromEntries(Object.keys(axes).map(k => [k, $('access-' + k).value]))
  const source = $('source').value
  const { account, provenance, privacy } = preflight({ owner, product, access, source })
  const riskySource = provenance.risk === 'risk'
  const risk = { risk: '存在回看风险', unknown: '权限尚未确认', unverified: '仅有自查结论' }[account.risk]
  const reason = {
    risk: '站方控制账号或具有访问权限。即使网关隔离成功，仍可能从上游回看。',
    unknown: '上游产品、账号归属和访问范围都需核实。证据不足时，无法排除站方回看。',
    unverified: '未发现站方权限，仍缺少可独立核验的证据。优先考虑使用自己控制的官方客户端。'
  }[account.risk]
  $('product-note').textContent = products[product].note
  $('account-status').textContent = riskySource ? '额度来源存在风险' : risk
  $('account-status').className = 'big' + (privacy === 'risk' ? ' warn' : '')
  $('account-reason').textContent = reason
  $('source-reason').textContent = riskySource ?
    '即使上游能返回回答，也不能证明订阅获准转接，或证明真实扣费账号与承诺相同。' :
    '所选来源属于用户自述，未独立验证上游授权。'
  list($('access-details'), [
    ['额度来源', sources[source], riskySource],
    ['转接授权', source === 'unauthorized' ? '自报未获授权' : '未独立验证', riskySource],
    ['站方可访问', account.exposed.length + ' 项', account.exposed.length > 0],
    ['无法确认', account.unknown.length + ' 项'],
    ['自查未发现', account.declared.length + ' 项'],
    ['独立证明', '无'], ['私密外发', '关闭']
  ])
  list($('account-glance'), [
    ['额度来源', sources[source], riskySource],
    ['上游账号', owners[owner], owner === 'station'],
    ['账号回看', risk, account.risk !== 'unverified'],
    ['节点隔离', '未验证']
  ])
  $('risk-note').textContent = riskySource ? $('source-reason').textContent : reason
}

function initAccounts() {
  fillSelect($('owner'), owners)
  fillSelect($('source'), sources)
  fillSelect($('product'), products)
  for (const [key, text] of Object.entries(axes)) {
    const label = element('label', text)
    const select = element('select')
    select.id = 'access-' + key
    fillSelect(select, choices)
    label.append(select)
    $('rights').append(label)
  }
  const resetRights = () => {
    for (const key of Object.keys(axes)) $('access-' + key).value = 'unknown'
  }
  $('reset-account').onclick = () => {
    $('owner').value = 'unknown'
    $('source').value = 'unknown'
    $('product').value = 'unknown'
    resetRights()
    updateAccount()
  }
  $('account').onchange = event => {
    if (['owner', 'product', 'source'].includes(event.target.id)) resetRights()
    updateAccount()
  }
  $('reset-account').click()
}

function initLab() {
  const target = $('lab-result')
  let previous
  const reset = () => {
    previous = undefined
    $('downloads').hidden = true
    blank(target, '等待合成回执', '选择中转场景运行实验。可从“展示同名，上游换模”开始，观察四个模型标识的差异。')
  }
  fillSelect($('scenario'), scenarios)
  fillSelect($('sample'), cases)
  $('scenario').value = 'alias'
  const ids = ['scenario', 'sample', 'control', 'budget', 'bench', 'run']
  for (const id of ids.slice(0, 4)) $(id).oninput = reset
  reset()
  const execute = async batch => {
    reset()
    for (const id of ids) $(id).disabled = true
    try {
      if (batch) {
        const input = $('budget')
        if (!input.value || !input.checkValidity()) return notify('请输入 0 到 10000000 的整数预算。')
        const result = await benchmark({ rounds: 1, budgetMicros: input.valueAsNumber, scenario: $('control').value })
        renderBenchmark(target, result)
      } else {
        const scenario = $('scenario').value
        previous = await runLab({ scenario, sample: $('sample').value })
        if (!previous.ok) return refusal(target, previous.code, previous.sealedRequests)
        renderReceipt(target, previous.verified, scenario)
        $('downloads').hidden = false
      }
    } catch (error) {
      refusal(target, safeCode(error))
    } finally {
      for (const id of ids) $(id).disabled = false
      if (window.innerWidth < 601) target.scrollIntoView({ block: 'start' })
    }
  }
  $('run').onclick = () => execute(false)
  $('bench').onclick = () => execute(true)
  $('save-receipt').onclick = () => download('lab.receipt.json', canonical(previous.bundle))
  $('save-trust').onclick = () => download('local.trust.json', canonical(previous.checkpoint))
  $('save-report').onclick = () => download('summary.json', canonical(publicReport(previous.verified)))
}

function initStatement() {
  const dialog = $('bill-dialog')
  const form = $('bill-fields')
  const target = $('bill-audit')
  const fields = ['input', 'cachedInput', 'output']
  const read = id => $(id).value.trim() || null
  const quantities = () => Object.fromEntries(fields.map(key => {
    const raw = read('qty-' + key)
    insist(raw === null || /^(0|[1-9][0-9]{0,11})$/u.test(raw), 'INVALID_NUMBER')
    return [key, raw === null ? null : Number(raw)]
  }))
  function update() {
    try {
      const report = auditStatement({
        tokens: quantities(), prices: Object.fromEntries(fields.map(key => [key, read('price-' + key)])),
        currency: $('bill-currency').value, digits: Number($('bill-digits').value), debit: read('bill-debit')
      })
      const state = { match: '扣款与推算相同', unknown: '证据不全，暂不能比较', over: '扣款高于推算', under: '扣款低于推算' }
      const warn = ['over', 'under'].includes(report.status)
      const display = n => n === null ? '未知' : n + ' ' + report.currency
      const rows = [['报价推算', display(report.expected)], ['扣款减推算', display(report.delta), warn],
        ['上游订阅额度消耗', '未知']]
      if (report.lines) rows.unshift(['普通输入 / 缓存 / 输出',
        [report.lines.regular, report.lines.cached, report.lines.output].join(' / ')])
      target.replaceChildren(element('h3', state[report.status], warn ? 'warn' : ''), list(element('dl'), rows))
    } catch (e) {
      const message = e.code === 'IMPOSSIBLE_USAGE' ? '缓存输入不能大于总输入。' :
        '检查非负整数用量和小数格式。单价最多 6 位小数，扣款最多 12 位。'
      target.replaceChildren(element('p', message, 'warn'))
    }
  }
  form.onsubmit = event => event.preventDefault()
  form.oninput = update
  for (const box of form.querySelectorAll('input')) box.maxLength = 25
  $('bill-open').onclick = () => { update(); dialog.showModal() }
  $('bill-fill').onclick = () => {
    if (Array.from(form.querySelectorAll('input')).some(input => input.value) &&
        !confirm('用虚构账单覆盖当前数字？')) return
    form.reset()
    fields.forEach((key, i) => {
      $('qty-' + key).value = ['100000', '20000', '2000'][i]
      $('price-' + key).value = ['2.5', '0.25', '8'][i]
    })
    $('bill-debit').value = '0.241'
    update()
  }
  $('bill-clear').onclick = () => { form.reset(); update() }
  dialog.onclose = () => { form.reset(); target.replaceChildren() }
  window.addEventListener('pagehide', () => { form.reset(); dialog.close(); target.replaceChildren() })
}

async function readJson(file) {
  insist(file, 'MISSING_FILES')
  insist(file.size <= MAX_BYTES, 'SIZE_LIMIT')
  return parseWire(decode(await file.arrayBuffer()).replace(/\r?\n$/u, ''))
}

function initVerifier() {
  const result = $('verify-result')
  const controls = ['receipt-file', 'trust-file', 'verify-run']
  let report
  const clear = () => {
    report = undefined
    $('share-report').hidden = true
    blank(result, '等待离线复核', '从实验室保存合成回执和本机核对文件，再在这里逐项验证。文件不会上传。')
  }
  clear()
  for (const id of controls.slice(0, 2)) $(id).onchange = clear
  $('verify-run').onclick = async () => {
    clear()
    for (const id of controls) $(id).disabled = true
    try {
      const bundle = await readJson($('receipt-file').files[0])
      const checkpoint = await readJson($('trust-file').files[0])
      report = await verifyBundle(bundle, checkpoint)
      renderReceipt(result, report)
      $('share-report').hidden = false
    } catch (error) { refusal(result, safeCode(error)) }
    finally {
      for (const id of controls) $(id).disabled = false
      if (window.innerWidth < 601) result.scrollIntoView({ block: 'start' })
    }
  }
  $('share-report').onclick = () => download('summary.json', canonical(publicReport(report)))
}

$('version').textContent = 'v' + VERSION
$('help-open').onclick = () => $('help-dialog').showModal()
for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => button.closest('dialog').close()
window.addEventListener('hashchange', navigate)
navigate()
initAlerts()
initGuide()
initEditor()
initWork()
initPool()
initNative()
initAccounts()
initLab()
initStatement()
initVerifier()
try {
  await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])
  await crypto.subtle.generateKey('X25519', false, ['deriveBits'])
} catch {
  $('incompatible').hidden = false
  for (const id of ['run', 'bench', 'verify-run']) $(id).disabled = true
}
