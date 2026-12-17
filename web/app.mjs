import { canonical, decode, insist, MAX_BYTES, parseWire, safeCode } from '../src/core/codec.mjs'
import { axes, choices, owners, preflight, products } from '../src/core/account.mjs'
import { publicReport, verifyBundle } from '../src/protocol/receipt.mjs'
import { VERSION } from '../src/protocol/policy.mjs'
import { benchmark } from '../src/lab/benchmark.mjs'
import { cases, scenarios } from '../src/lab/corpus.mjs'
import { runLab } from '../src/lab/run.mjs'
import { initEditor } from './editor.mjs'
import { $, blank, download, element, fillSelect, list, notify, refusal, renderBenchmark, renderReceipt } from './render.mjs'

function navigate() {
  const pages = ['check', 'account', 'lab', 'verify']
  const hash = location.hash.slice(1)
  const current = pages.includes(hash) ? hash : 'check'
  for (const key of pages) {
    $(key).hidden = current !== key
    const link = document.querySelector('nav a[href="#' + key + '"]')
    if (current === key) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  document.title = $(current).querySelector('h1').textContent + ' · RelaySignet'
  window.scrollTo(0, 0)
}

function updateAccount() {
  const owner = $('owner').value
  const product = $('product').value
  const access = Object.fromEntries(Object.keys(axes).map(k => [k, $('access-' + k).value]))
  const { account } = preflight({ owner, product, access })
  const risk = { risk: '存在回看风险', unknown: '权限尚未确认', unverified: '仅有自查结论' }[account.risk]
  const reason = {
    risk: '站方控制账号或具有访问权限。即使网关隔离成功，仍可能从上游回看。',
    unknown: '上游产品、账号归属和访问范围都需核实。证据不足时，无法排除站方回看。',
    unverified: '未发现站方权限，仍缺少可独立核验的证据。优先考虑使用自己控制的官方客户端。'
  }[account.risk]
  $('product-note').textContent = products[product].note
  $('account-status').textContent = risk
  $('account-status').className = 'big' + (account.risk === 'risk' ? ' warn' : '')
  $('account-reason').textContent = reason
  list($('access-details'), [
    ['站方可访问', account.exposed.length + ' 项', account.exposed.length > 0],
    ['无法确认', account.unknown.length + ' 项'],
    ['自查未发现', account.declared.length + ' 项'],
    ['独立证明', '无'], ['私密外发', '关闭']
  ])
  list($('account-glance'), [
    ['上游账号', owners[owner], owner === 'station'],
    ['账号回看', risk, account.risk !== 'unverified'],
    ['节点隔离', '未验证']
  ])
  $('risk-note').textContent = reason
}

function initAccounts() {
  fillSelect($('owner'), owners)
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
    $('product').value = 'unknown'
    resetRights()
    updateAccount()
  }
  $('account').onchange = event => {
    if (['owner', 'product'].includes(event.target.id)) resetRights()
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
initEditor()
initAccounts()
initLab()
initVerifier()
try {
  await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])
  await crypto.subtle.generateKey('X25519', false, ['deriveBits'])
} catch {
  $('incompatible').hidden = false
  for (const id of ['run', 'bench', 'verify-run']) $(id).disabled = true
}
