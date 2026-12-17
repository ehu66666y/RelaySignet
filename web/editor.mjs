import { bytes, decode, insist, MAX_BYTES } from '../src/core/codec.mjs'
import { labels, scan } from '../src/core/privacy.mjs'
import { saveText, loadText } from '../src/core/vault.mjs'
import { $, download, element, notify } from './render.mjs'

const draft = $('draft')
const dialog = $('vault-dialog')
const example = '请把下面的寄送信息整理成一条确认短信。\n收件人：林知夏，手机：138 0000 0000。\n地址：星河市青岚区白鹭路 17 号。\n如需改期，请联系 lin@example.invalid。'
let manual = []
let revealing = false
let valid = false
let saving = false
let vaultSequence = 0

function update() {
  const text = draft.value
  const output = $('output')
  const legend = $('legend')
  output.replaceChildren()
  legend.replaceChildren()
  $('sample-tag').hidden = text !== example
  $('undo-mask').hidden = !manual.length
  $('clear').disabled = !text
  $('fill').disabled = text === example
  $('advice').classList.remove('warn')
  $('advice').textContent = '占位符仅用于本地预览。姓名、地址和上下文可能漏检，请人工复核。'
  $('reveal').setAttribute('aria-pressed', String(revealing))
  $('reveal').querySelector('span').textContent = revealing ? '恢复遮盖' : '本地还原'
  output.classList.toggle('empty', !text.trim())
  valid = false
  try {
    const size = bytes(text).length
    $('text-size').textContent = size.toLocaleString('en-US') + ' B / 32 KiB'
    if (!text.trim()) {
      $('hits').textContent = '等待输入'
      output.textContent = '输入文字后，候选信息会在这里替换为占位符。'
    } else {
      const { summary, segments } = scan(text, manual)
      $('hits').textContent = summary.total + ' 处候选'
      const numbers = {}
      if (revealing) {
        // Restoration is rendered only as inert text from the local editor.
        output.textContent = text
      } else {
        for (const part of segments) {
          if (part.kind === null) output.append(document.createTextNode(part.text))
          else {
            const kind = part.kind
            numbers[kind] = (numbers[kind] ?? 0) + 1
            const mark = element('mark', labels[kind] + ' ' + String(numbers[kind]).padStart(2, '0'))
            mark.dataset.kind = kind
            output.append(mark)
          }
        }
      }
      for (const [kind, n] of Object.entries(summary.counts)) {
        const dot = element('mark')
        dot.dataset.kind = kind
        const label = element('span')
        label.append(dot, labels[kind] + ' × ' + n)
        legend.append(label)
      }
      if (summary.warnings.length > 1 || !summary.total || revealing) {
        $('advice').classList.add('warn')
        $('advice').textContent = revealing ? '正在本地显示原文，仅用于核对。' :
          summary.warnings.length > 1 ? '可能包含链接、路径、隐藏字符或编码数据。请逐字复核或取消处理。' :
          '没有找到已知格式。叙述和上下文仍可能暴露身份，外发保持关闭。'
      }
      valid = true
    }
  } catch {
    $('hits').textContent = '暂停检查'
    $('advice').classList.add('warn')
    $('advice').textContent = '仅支持 32 KiB 内的有效纯文本。请缩短内容或移除控制字符。'
  }
  for (const id of ['vault-save', 'mask', 'reveal']) $(id).disabled = !valid
}

function replace(text) {
  draft.value = text
  draft.scrollTop = 0
  revealing = false
  manual = []
  update()
}

function openVault(save) {
  saving = save
  $('vault-form').reset()
  $('vault-submit').disabled = false
  $('vault-error').hidden = true
  $('vault-title').textContent = save ? '本地加密保存' : '打开本地密文'
  $('vault-description').textContent = save ?
    '用口令加密当前原文，下载为 .rsafe 文件。不会保存口令和手动标记，口令丢失后无法恢复。' :
    '解密后会替换当前编辑框，重新识别候选信息。文件和口令只在本页处理。'
  $('vault-submit').textContent = save ? '加密并下载' : '解密并打开'
  $('repeat-label').hidden = !save
  $('password-repeat').required = save
  $('vault-file-label').hidden = save
  $('vault-file').required = !save
  dialog.showModal()
}

export function initEditor() {
  replace(example)
  draft.addEventListener('input', () => {
    if (manual.length) notify('原文已变化，已清除手动标记，请重新检查。')
    manual = []
    revealing = false
    update()
  })
  draft.addEventListener('drop', event => { event.preventDefault(); notify('不接收拖放文件，请粘贴纯文本。') })
  $('fill').onclick = () => {
    if (!draft.value.trim() || confirm('用虚构示例替换当前文字？')) replace(example)
  }
  $('clear').onclick = () => { replace(''); draft.focus() }
  $('reveal').onclick = () => { revealing = !revealing; update() }
  $('mask').onclick = () => {
    const { selectionStart: start, selectionEnd: end } = draft
    if (start === end) return notify('请先在原始文本中选择要遮盖的部分。')
    if (manual.length >= 128) return notify('已达到手动标记上限。')
    manual.push({ start, end })
    revealing = false
    update()
  }
  $('undo-mask').onclick = () => { manual.pop(); revealing = false; update() }
  $('vault-save').onclick = () => openVault(true)
  $('vault-open').onclick = () => openVault(false)
  dialog.addEventListener('close', () => { vaultSequence++; $('vault-form').reset() })
  $('vault-form').onsubmit = async event => {
    event.preventDefault()
    const attempt = ++vaultSequence
    const save = saving
    const password = $('password').value
    $('vault-submit').disabled = true
    try {
      let result
      if (save) {
        insist(valid && password === $('password-repeat').value, 'PASSWORD_MISMATCH')
        result = await saveText(draft.value, password)
      } else {
        const file = $('vault-file').files[0]
        insist(file && file.size <= MAX_BYTES, 'SIZE_LIMIT')
        result = await loadText(decode(await file.arrayBuffer()), password)
      }
      if (!dialog.open || attempt !== vaultSequence) return
      if (save) download('local-text.rsafe', result)
      else replace(result)
      dialog.close()
      notify(save ? '已生成本地加密文件。' : '已在本机解密并重新检查。')
    } catch (error) {
      if (attempt !== vaultSequence) return
      $('vault-error').hidden = false
      $('vault-error').textContent = error.code === 'PASSWORD_MISMATCH' ? '两次口令不一致。' :
        save ? '未保存。请检查口令长度与文本格式。' : '无法打开。请核对口令和文件是否完整。'
    } finally {
      if (attempt === vaultSequence) $('vault-submit').disabled = false
    }
  }
  window.addEventListener('pagehide', () => {
    vaultSequence++
    $('vault-form').reset()
    if (dialog.open) dialog.close()
    replace('')
  })
}
