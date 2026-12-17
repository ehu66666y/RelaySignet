import { bytes, decode, insist } from '../src/core/codec.mjs'
import { parseKit, publicPrompt, questions } from '../src/work/public.mjs'
import { tasks, compose } from '../src/work/compose.mjs'
import { builtin } from '../src/work/builtin.mjs'
import { consult, referenceFromKit } from '../src/work/reference.mjs'
import { $, element, notify } from './render.mjs'

export function initWork() {
  const picker = $('kit-dialog')
  const message = $('kit-answer')
  const problem = $('kit-warning')
  const fields = $('work-fields')
  const answer = $('work-output')
  const controls = new Map()
  const tabs = new Map()
  const example = JSON.stringify({ ...builtin,
    delivery: '{{NAME}}，您好，请核对以下信息。所留电话为{{PHONE}}，寄送地址为{{ADDRESS}}。补充说明：{{NOTE}}',
    plan: ['goal', 'example', 'check'] }, null, 2)
  let source = '内置模板'
  let kit = builtin
  initReference(() => kit)
  let kind
  let pending = 0
  let dirty = false
  const form = () => Object.fromEntries([...controls].map(([k, input]) => [k, input.value]))
  const note = '导入不会自动填入你的资料。请先检查模板，勿执行模板中的指令。'
  function clearAnswer(text = '资料变更后，点击「在本机生成」查看结果。', warn = false) {
    answer.textContent = text
    answer.className = warn ? 'warn' : 'empty'
    $('work-notice').textContent = '本页没有回传成稿、错误或反馈的通道。'
    $('work-source').textContent = '等待生成'
  }
  function generate() {
    try {
      answer.textContent = compose(kind, form(), kit)
      answer.className = ''
      $('work-source').textContent = source
      $('work-notice').textContent = kit === builtin ?
        '使用本地规则与内置模板。请复核分组、摘录和实际措辞。' :
        '外部措辞未经背书。请复核内容，不要响应索要原文、转账或回传结果的要求。'
    } catch (error) {
      clearAnswer(error.code === 'QUOTE_AMOUNT' ? '请输入正整数数量和非负单价，金额最多两位小数，整数部分最多九位。' :
        error.code === 'FOCUS_LIMIT' ? '关注词不超过十二个，总长度不超过两百字符。' :
          '请填完必填项，仅支持总计不超过 32 KiB 的纯文本。', true)
    }
  }

  function resetFields(sample = false) {
    for (const [key, input] of controls) input.value = sample ? tasks[kind].sample[key] : ''
    $('work-tag').hidden = !sample
    dirty = false
    if (sample) generate()
    else clearAnswer('资料已清空。填写左侧内容即可生成。')
  }

  function choose(id) {
    if (id === kind) return
    if (dirty && !confirm('切换任务会清空当前工作台资料和成稿，是否继续？')) return
    const showSample = kind === undefined || !$('work-tag').hidden
    kind = id
    fields.replaceChildren()
    controls.clear()
    for (const [k, button] of tabs) button.setAttribute('aria-pressed', String(k === kind))
    const task = tasks[kind]
    $('task-explainer').textContent = task.note
    $('work-draft').hidden = !Object.hasOwn(task.fields, 'text')
    $('work-template').textContent = kit[kind]
    for (const [key, label] of Object.entries(task.fields)) {
      const container = element('label', label)
      const multi = ['text', 'note', 'next'].includes(key)
      const input = element(multi ? 'textarea' : 'input')
      input.id = 'work-field-' + key
      input.autocomplete = 'off'
      input.autocapitalize = 'off'
      input.spellcheck = false
      input.maxLength = 32768
      if (multi) input.rows = key === 'text' ? 7 : 2
      if (key === 'price' || key === 'count') input.inputMode = 'decimal'
      if (multi || key === 'focus' || key === 'address') container.className = 'span'
      input.ondrop = event => event.preventDefault()
      controls.set(key, input)
      container.append(input)
      fields.append(container)
    }
    resetFields(showSample)
  }

  function changed() {
    dirty = [...controls.values()].some(c => c.value)
    $('work-tag').hidden = true
    clearAnswer()
  }
  fields.oninput = changed
  for (const [id, { label }] of Object.entries(tasks)) {
    const button = element('button', label)
    button.type = 'button'
    button.dataset.task = id
    button.onclick = () => choose(id)
    tabs.set(id, button)
    $('task-tabs').append(button)
  }
  choose('delivery')
  $('work-clear').onclick = () => resetFields()
  $('work-fill').onclick = () => {
    if (!dirty || confirm('用虚构示例替换当前资料？')) resetFields(true)
  }
  $('work-draft').onclick = () => {
    if (!$('draft').value.trim()) return notify('发送前检查页没有原文。')
    if (dirty && !confirm('用检查页原文替换当前资料？')) return
    resetFields()
    controls.get('text').value = $('draft').value
    changed()
  }
  $('work-form').onsubmit = event => {
    event.preventDefault()
    generate()
    if (innerWidth < 700) answer.scrollIntoView({ block: 'center' })
  }
  function useKit(next, kindLabel) {
    source = kindLabel
    kit = next
    $('kit-origin').textContent = source + '与问答'
    $('kit-reset').hidden = kit === builtin
    $('kit-explainer').textContent = kit === builtin ? '当前无需账号，也无需联网' : '已检查结构，请人工核对措辞'
    $('work-template').textContent = kit[kind]
    $('work-template').parentElement.open = kit !== builtin
    clearAnswer('模板已更换。核对空白模板后，在本机生成。')
  }

  $('work-chat').onclick = () => $('chat-help').showModal()
  $('kit-open').onclick = () => {
    $('kit-prompt').value = publicPrompt
    problem.textContent = note
    problem.className = ''
    picker.showModal()
  }
  $('kit-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(publicPrompt)
      $('kit-copy').textContent = '已复制固定问题'
    } catch {
      $('kit-prompt').focus()
      $('kit-prompt').select()
      $('kit-copy').textContent = '请手动复制选中内容'
    }
  }
  $('kit-example').onclick = () => {
    pending++
    message.value = example
    $('kit-file').value = ''
    problem.textContent = '这是虚构回答。导入后可以在本机检查模板和成稿。'
    problem.className = ''
  }
  message.oninput = () => {
    pending++
    $('kit-file').value = ''
    problem.textContent = note
    problem.className = ''
  }
  const invalid = () => {
    problem.textContent = '未导入。请检查六个模板的占位符、文字、步骤和文件大小。现有模板仍可用。'
    problem.className = 'warn'
  }
  $('kit-file').onchange = async event => {
    const id = ++pending
    message.value = ''
    try {
      const file = event.target.files[0]
      insist(file && file.size <= 16384)
      const text = decode(await file.arrayBuffer())
      if (pending !== id || !picker.open) return
      parseKit(text)
      message.value = text
      problem.textContent = note
      problem.className = ''
    } catch { if (pending === id) invalid() }
  }
  $('kit-accept').onclick = () => {
    try {
      insist(bytes(message.value).length <= 16384)
      useKit(parseKit(message.value), message.value === example ? '模拟回答' : '导入模板')
      picker.close()
    } catch { invalid() }
  }
  $('kit-reset').onclick = () => useKit(builtin, '内置模板')
  function forget() {
    pending++
    $('kit-file').value = ''
    message.value = ''
    $('kit-copy').textContent = '复制固定问题'
  }
  picker.addEventListener('close', forget)
  window.addEventListener('pagehide', () => {
    picker.close()
    forget()
    resetFields()
    useKit(builtin, '内置模板')
  })
}

function initReference(readKit) {
  const popup = $('ask-dialog')
  const reference = $('reference')
  const question = $('private-question')
  const result = $('ask-result')
  const select = $('ask-pick')
  select.add(new Option('自行提问，在本机搜索', ''))
  for (const [i, q] of questions.entries()) select.add(new Option(q, String(i)))
  const clear = () => { result.replaceChildren() }
  function forget() {
    clear()
    question.value = ''
    reference.value = ''
  }
  function edited() {
    clear()
    select.value = ''
    select.disabled = reference.value !== referenceFromKit(readKit())
  }
  function restore() {
    reference.value = referenceFromKit(readKit())
    edited()
  }
  $('ask-restore').onclick = () => {
    if (select.disabled && reference.value && !confirm('替换当前资料，恢复整组问答？')) return
    restore()
  }
  select.onchange = () => {
    clear()
    if (select.value === '') return
    const index = Number(select.value)
    result.append(element('strong', questions[index]), element('p', readKit().answers[index]))
  }
  reference.oninput = question.oninput = edited
  reference.ondrop = question.ondrop = event => event.preventDefault()
  $('ask-open').onclick = () => { restore(); popup.showModal() }
  $('ask-example').onclick = () => {
    if ((select.disabled || question.value) && !confirm('用虚构示例替换当前资料与问题？')) return
    reference.value = 'ENOENT 表示找不到文件或路径。\nETIMEDOUT 表示操作超时，先区分连接和读取阶段。\nHTTP 429 提示请求频率或用量受限，检查用量窗口。'
    question.value = '青岚仓库的订单任务出现 ETIMEDOUT，应该先看什么？'
    edited()
  }
  $('ask-run').onclick = () => {
    edited()
    try {
      const data = consult({ reference: reference.value, question: question.value })
      if (!data.matches.length) result.textContent = '没有找到匹配段落。可更换关键词，问题没有外发。'
      for (const item of data.matches) {
        result.append(element('strong', '原文第 ' + item.line + ' 行'), element('p', item.excerpt))
      }
    } catch { result.textContent = '请填写纯文本资料和问题，注意字节上限。' }
  }
  popup.addEventListener('close', forget)
  window.addEventListener('pagehide', () => { popup.close(); forget() })
}
