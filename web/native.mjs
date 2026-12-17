import evidence from './native-data.mjs'
import { parseInput } from '../src/core/codec.mjs'
import { newMarkers, validateMarkers, inspectCopies } from '../src/core/markers.mjs'
import { $, element, download, list } from './render.mjs'

const states = {
  meter: ['只给用量', '账号只看到用量', '模拟上游保留了内部记录，账号持有人无权调阅。原厂留存和站主能否读取要分别核对。'],
  copy: ['一直可导出', '首轮生成中就可读', '普通历史没有记录，但站主使用同一账号，在首段流式响应返回后就能看到请求。删聊无法撤回这份副本。'],
  switch: ['中途开启导出', '第二轮带回了首轮代码', '首轮结束时没有可导出的正文。第二轮为了继续推理，客户端带上完整上文。此时账号权限已变，前一轮也暴露了。']
}
const labels = { prompt: '提问', code: '代码', tool: '工具结果' }

function display(api, world) {
  const path = evidence.paths.find(p => p.api === api)
  const row = path.worlds.find(r => r.world === world)
  $('native-path').textContent = 'POST ' + path.path
  $('native-run').textContent = 'node bin/relaysignet.mjs native --api ' + api
  document.querySelectorAll('[data-api]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.api === api))
    button.onclick = () => display(button.dataset.api, world)
  })
  const header = element('div')
  for (const t of ['账号权限', '首轮代码', '带上文追问', '工具结果']) header.append(element('span', t))
  const table = $('native-table')
  table.replaceChildren(header)
  for (const item of path.worlds) {
    const button = element('button')
    button.dataset.world = item.world
    button.append(element('span', states[item.world][0]))
    for (const turn of item.turns) button.append(turn.live && turn.exported
      ? element('span', '可读', 'native-hit') : element('span', '未读到'))
    button.setAttribute('aria-pressed', String(item.world === world))
    button.onclick = () => {
      display(api, item.world)
      table.querySelector('[aria-pressed="true"]').focus({ preventScroll: true })
    }
    table.append(button)
  }
  $('native-world').textContent = '账号权限　/　' + states[world][0]
  $('native-title').textContent = states[world][1]
  $('native-detail').textContent = states[world][2]
  list($('native-counts'), [
    ['逐字节一致的问答', row.matchedRequestAndResponse + ' / ' + path.rounds],
    ['宿主链路标记命中', row.stationHits + ' 项'],
    ['站主可导出的完整问答', row.ownerFullExports + ' / ' + row.ownerUsage, row.ownerFullExports > 0]
  ])
}

function markerTool() {
  let markers
  const status = $('marker-status')
  const file = $('marker-file')
  const copies = $('marker-copies')
  function reset(value, message) {
    markers = validateMarkers(value)
    const target = $('marker-list')
    target.replaceChildren()
    for (const [key, label] of Object.entries(labels)) {
      const line = element('div')
      line.append(element('span', label), element('code', markers.roles[key]))
      target.append(line)
    }
    status.className = ''
    status.textContent = message
  }
  function busy(state) {
    for (const id of ['marker-new', 'marker-restore', 'marker-save', 'marker-choose']) $(id).disabled = state
  }
  $('marker-save').onclick = () => download('markers.private.json', JSON.stringify(markers))
  $('marker-new').onclick = () => reset(newMarkers(), '已生成新标记。旧导出请使用测试时保存的那一组。')
  $('marker-restore').onclick = () => file.click()
  file.onchange = async () => {
    const input = file.files[0]
    if (!input) return
    busy(true)
    try {
      if (input.size > 2048) throw new Error()
      reset(parseInput(await input.text()), '已载入标记。请选择要核对的导出文件。')
    } catch {
      status.textContent = '无法载入，当前标记未改变。'
    } finally { busy(false); file.value = '' }
  }
  $('marker-choose').onclick = () => copies.click()
  copies.onchange = async () => {
    if (!copies.files.length) return
    busy(true)
    status.textContent = '正在本机核对…'
    status.className = ''
    try {
      const inputs = [...copies.files]
      if (inputs.length > 64 || inputs.reduce((n, item) => n + item.size, 0) > 256 * 1024 * 1024) throw new Error()
      const result = await inspectCopies(markers, inputs.map(item => item.stream()))
      if (result.status === 'contaminated') {
        status.textContent = '文件含未发送的对照标记，样本可能混入本机资料。请单独核查来源。'
      } else if (result.status === 'observed') {
        status.textContent = '发现' + result.found.map(k => labels[k]).join('、') + '标记。请核实这份副本的来源和读取权限。'
      } else status.textContent = '未命中。覆盖范围与其他副本仍未知，不能据此证明保密。'
      if (result.status !== 'unknown') status.className = 'warn'
    } catch {
      status.textContent = '未能完整核对。请先解压，使用不超限的 UTF-8 文本文件。'
    } finally { busy(false); copies.value = '' }
  }
  reset(newMarkers(), '等待选择文件。不会显示或上传导出原文。')
}

export function initNative() {
  display('responses', 'switch')
  markerTool()
}
