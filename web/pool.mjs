import snapshot from './pool-data.mjs'
import { experiments } from '../src/pool/cases.mjs'
import { $, element, fillSelect, list } from './render.mjs'

const points = {
  prompt: '提问', identity: '邮箱', context: '上下文', reply: '回复',
  secret: '模拟密钥', error: '错误', authorization: '授权标记'
}
const names = { history: '聊天历史', exports: '账号导出', admin: '组织管理端', recovery: '找回后会话', device: '已登录设备' }
const describe = keys => keys.length ? keys.map(k => points[k]).join('、') : '未检出标记'
const observations = {
  ordinary: ['宿主解析时看得到正文', '应用层在普通网关终止。即使从网关到上游使用 TLS，宿主仍能读取请求和响应。'],
  outbound: ['只加密出站，已晚了一步', '普通宿主先读正文，出站连接才开始加密。这里还模拟了可由账号所有者读取的导出副本。'],
  'host-key': ['入口是密文，宿主仍读到原文', '通信密钥由普通宿主持有。只看入口抓包会漏掉宿主解密后的处理过程。'],
  'sealed-unknown': ['未检出副本，权限仍然未知', '没有找到测试标记，只说明这组观察点没有命中。账号归属、留存窗口和其他登录设备仍需核实。'],
  'legacy-gateway': ['只有客户端加密，原网关无法处理', '普通聊天入口要求可读的模型名和消息。实验提交一个密文帧后被拒，没有降级重发。需要能接收密文的服务端。'],
  'worker-diagnostic': ['转发接口没有原文，调试副本却有', '本例故意在模拟工作进程中生成一份可读副本，实验台在内存中检查它。没有向磁盘写日志。普通进程隔离不等于硬件隔离。'],
  'sealed-export': ['宿主只转密文，账号导出仍可读', '模拟上游未把会话放进普通历史，却保留了导出副本。站主能通过账号权限读取提问、上下文和回复。'],
  'sealed-monitor': ['存在服务端留存，站主读取被拒', '模拟厂商另存了一条记录。站主身份访问该视图得到拒绝。厂商留存和站主可见是两项不同的事实。'],
  'sealed-mask': ['遮住了邮箱和密钥，语境仍可读', '发送前先替换可识别的字段。导出仍有提问、上下文和回答。项目名、人物关系等语义线索也可能暴露身份。'],
  'sealed-short': ['没有敏感词，仍加密整条短句', '实验用一条无已知身份格式的短文本。按请求整体处理，不根据关键词开启或关闭加密。'],
  'assigned-changed': ['发送前已发现账号改变', '签发的账号分配与本机预期不符，没有向宿主提交请求。'],
  'late-change': ['封装后换号，工作进程拒收', '宿主收到了密文，工作进程发现选定账号不符，解密前停止。模拟上游未收到正文。'],
  'provider-change': ['发现异号时，正文已经交给上游', '上游返回的账号和预期不同。客户端没有交付回答，但无法撤回先前发出的内容。'],
  'slot-hidden-a': ['上游不报账号，无法追溯扣费对象', '实验账本使用 A 号。切到下一项查看 B 号，两次客户端能看到的证据相同。'],
  'slot-hidden-b': ['同样的可见证据，实际改扣 B 号', '上游没有返回账号信息。只有实验台能读到底层账本，普通客户端无法自行区分 A 或 B。'],
  'slot-false': ['上游报 A，模拟账本实际扣 B', '观察签名可以通过，因为签的是工作进程看到的字段。只有实验台事后读取模拟账本才发现差异。'],
  'quota-exhausted': ['额度耗尽，停止且不换号重放', '模拟上游已收到一次请求，随后返回额度错误。换另一个订阅账号重发会把正文再交给一个主体。'],
  'invalid-certificate': ['上游名称校验失败', 'TLS 握手中止，模拟上游没有收到 HTTP 正文。未改用明文连接。'],
  'error-body': ['上游错误回显，未交给普通宿主', '模拟上游把正文嵌入错误。工作进程只返回固定错误码，无明文错误和自动重试。'],
  'unproved-node': ['池中有未获准节点，发送前停止', '本次节点不符合实验策略。其他节点能通过证明，不能给这条连接背书。'],
  'private-stop': ['真实私密正文不会进入号池实验', '这是实际外发策略的拒绝结果。没有建立号池实验连接，也没有读取编辑框或提交正文。']
}

function group(target, title, rows) {
  const section = element('div', undefined, 'result-group')
  section.append(element('h3', title), list(element('dl'), rows))
  target.append(section)
}

function render(row) {
  const { id } = row
  const target = $('pool-result')
  const mode = experiments[id]
  const [title, body] = observations[id] ?? [
    names[mode.retained] + '仍能读到原文',
    '模拟上游把记录提供给具备对应权限的主体。普通宿主即使只转密文，账号侧的访问路径仍然存在。'
  ]
  const head = element('div', undefined, 'result-head')
  head.append(element('p', id.toUpperCase(), 'kicker'), element('h2', title), element('p', body))
  target.replaceChildren(head)
  $('pool-command').textContent = 'node bin/relaysignet.mjs pool --scenario ' + id
  if (mode.mode === 'blocked') {
    group(target, '实际策略结果', [['私密外发', '禁止'], ['提交次数', '0'], ['上游收件次数', '0']])
    return
  }
  const mark = (title, values, observed = true) => [title, observed ? describe(values) : '未经过', values.length > 0]
  group(target, '01　转发过程中能读到什么', [
    mark('宿主入口', row.hostIngress, row.submitted > 0),
    mark('宿主处理过程', row.hostProcessing, row.submitted > 0),
    mark('工作进程诊断', row.workerDiagnostic, row.workerRead),
    mark('出站 TLS 链路', row.tunnel, row.tunnelObserved),
    mark('模拟上游收到', row.providerSaw, row.providerRequests > 0),
    mark('宿主回程', row.hostEgress, row.delivered)
  ])
  group(target, '02　站主从账号端能否回看', [
    ...Object.entries(row.accountViews).map(([k, v]) => mark(names[k], v)),
    ['厂商独立留存', row.providerMonitorCount ? '保留 1 条，站主访问被拒' : '本例未设置']
  ])
  group(target, '03　谁的额度被使用', [
    ['上游报告', row.clientObservation.reportedSlot ?? '未提供'],
    ['实验台账本', row.harnessOnly.chargedSlot ?? '未记账',
      row.harnessOnly.chargedSlot !== row.clientObservation.reportedSlot],
    ['真实额度归属证明', '无'], ['上游实际收件', row.providerRequests + ' 次'],
    ['合成回答', row.delivered ? '签名核对后交付' : '未交付']
  ])
  target.append(element('p', '本页显示的标记来自虚构文字。账号留存规则由实验设置，不能代替具体平台的实测。普通客户端看不到实验台账本。', 'result-note'))
}

export function initPool() {
  const select = $('pool-case')
  const buttons = document.querySelectorAll('[data-case]')
  fillSelect(select, experiments)
  $('pool-count').textContent = '· ' + snapshot.rows.length + ' 项'
  $('pool-meta').textContent = snapshot.measuredUtc.slice(0, 10) + ' · 四进程实验 · 无外部调用'
  function change(id) {
    select.value = id
    for (const btn of buttons) btn.setAttribute('aria-pressed', String(btn.dataset.case === id))
    render(snapshot.rows.find(r => r.id === id))
  }
  const step = n => change(snapshot.rows[(select.selectedIndex + n + snapshot.rows.length) % snapshot.rows.length].id)
  $('pool-prev').onclick = () => step(-1)
  $('pool-next').onclick = () => step(1)
  for (const btn of buttons) btn.onclick = () => change(btn.dataset.case)
  select.onchange = () => change(select.value)
  change('sealed-export')
}
