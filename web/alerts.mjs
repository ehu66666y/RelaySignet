import { $, element, notify } from './render.mjs'

const copy = {
  'access-requested': ['站主请求访问隐私记录', '审计源记录了一次访问申请，尚未确认正文已交付。'],
  'access-denied': ['已拒绝站主的访问请求', '这次申请被拒绝，未通过该操作交付正文。'],
  'plaintext-read': ['站主读取了隐私正文', '审计源报告正文已向站主提供。请检查该请求涉及的密钥，必要时更换并核查后续访问。'],
  'ciphertext-export': ['站主已导出密文', '审计源报告已向站主交付加密副本。尚无证据表明密文已被解开，请妥善保管解密密钥。'],
  'plaintext-export': ['站主已导出明文', '包含正文的副本已交付。请核查记录涉及的敏感信息，并撤销可能暴露的凭据。'],
  'sequence-gap': ['审计记录不连续', '事件序号或前序摘要不匹配。期间的访问情况未知，请核对独立审计记录。'],
  'source-silent': ['审计源失联', '连续 12 秒没有收到新签名事件。期间的访问和导出可能无法及时报告。'],
  offline: ['本机告警连接中断', '当前无法接收新警告。请确认本机服务仍在运行并重新连接。']
}
const time = ms => new Date(ms).toLocaleString('zh-CN', { hour12: false })
let heading = ''
let prefix = ''
export function updateTitle(name = heading) {
  heading = name
  document.title = prefix + heading + ' · RelaySignet'
}

export function initAlerts() {
  const popup = $('alerts-popup')
  const center = $('alerts-dialog')
  const desktop = $('alerts-desktop')
  let snapshot
  let connected = false
  let known = false
  let worker
  let reminders = false
  let lastNotification
  const supported = 'Notification' in window && window.isSecureContext
  function preference() {
    desktop.disabled = !supported
    desktop.textContent = reminders ? '关闭桌面提醒' : '启用桌面提醒'
    $('alerts-permission').textContent = !supported ? '此浏览器仅支持页内提醒' : reminders ?
      '标签页在后台时提醒，不显示操作详情' : '页内警告始终开启。桌面提醒仅在本页打开时生效。'
  }
  preference()
  desktop.onclick = async () => {
    if (reminders) { reminders = false; preference(); return }
    try { reminders = await Notification.requestPermission() === 'granted' } catch { reminders = false }
    preference()
    if (!reminders) $('alerts-permission').textContent = '未取得通知权限，页内警告仍然有效。'
  }

  function hide() {
    if (popup.hidePopover && popup.matches(':popover-open')) popup.hidePopover()
    popup.hidden = true
  }
  function open() {
    hide()
    if (!center.open) center.showModal()
  }
  function acknowledge() {
    if (connected && snapshot?.latest > snapshot?.seen) {
      worker.postMessage({ session: snapshot.session, through: snapshot.latest })
    }
  }
  $('alerts-open').onclick = $('alerts-status').onclick = $('alerts-review').onclick = open
  $('alerts-ack').onclick = $('alerts-all').onclick = acknowledge
  center.addEventListener('close', render)
  // A modal makes everything outside its subtree inert, even a visible
  // popover. Keep the warning actionable without losing a password or draft.
  function placePopup() {
    if (popup.hidden || center.open) return
    const host = document.querySelector('dialog[open]') ?? document.body
    if (popup.parentElement !== host) host.append(popup)
    if (popup.showPopover && !popup.matches(':popover-open')) popup.showPopover()
  }
  const modals = new MutationObserver(placePopup)
  for (const dialog of document.querySelectorAll('dialog')) {
    modals.observe(dialog, { attributes: true, attributeFilter: ['open'] })
  }

  function render() {
    if (!known) return
    const unread = snapshot ? snapshot.latest - snapshot.seen : 0
    const current = snapshot?.rows[0]
    const demo = snapshot?.demo
    const mode = !connected ? 'offline' : snapshot.state
    const status = {
      offline: '本机告警连接中断', waiting: '等待审计源', silent: '审计源失联',
      idle: '未接入真实审计', active: demo ? '本机演练中' : '已连接签名源'
    }[mode]
    const warning = !connected || snapshot?.gap || mode === 'silent'
    const text = !connected ? copy.offline[1] : snapshot.lab ?
      '原文透传实验。仅在模拟账号确实取得虚构输入或导出副本后报告。未接入真实上游。' : demo ?
      '当前仅监测本机的虚构记录。另开模拟站主窗口尝试读取或导出，回到任意页面都能收到提醒。' :
      '已固定签名源 ' + snapshot.source + '。签名可以核对事件来源，实际覆盖范围取决于这个审计源的观测权限。'
    const show = !connected || unread > 0
    const [title, detail] = !connected ? copy.offline :
      unread ? copy[current.operation] : ['', '']
    const urgent = unread > 0 || warning
    const badge = $('alerts-count')
    badge.hidden = !urgent
    badge.textContent = unread ? (unread > 99 ? '99+' : String(unread)) : '!'
    $('alerts-open').classList.toggle('alert-on', urgent)
    $('alerts-status').textContent = warning && connected && snapshot.gap ? '审计记录有缺口' : status
    $('alerts-status').classList.toggle('warn', urgent)
    $('observer-state').textContent = (demo && mode !== 'idle' && mode !== 'active' ? '演练 · ' : '') + status
    $('observer-state').classList.toggle('warn', !!warning)
    $('observer-note').textContent = text
    $('alerts-demo').hidden = !connected || !demo || snapshot.lab
    $('observer-gap').hidden = !snapshot?.gap
    $('observer-loss').hidden = !snapshot?.dropped
    $('observer-loss').textContent = snapshot?.dropped ? '另有 ' + snapshot.dropped + ' 条未读提醒已超出内存保留上限。' : ''
    for (const id of ['alerts-risks', 'observer-risks']) {
      const risks = (snapshot?.risks ?? []).filter(op => id !== 'alerts-risks' || !connected || op !== current?.operation)
      $(id).hidden = risks.length === 0
      $(id).textContent = risks.length ? '未读重要操作 · ' + risks.map(op => copy[op][0]).join('、') : ''
    }
    $('alerts-summary').textContent = '本次运行 · ' + unread + ' 条未读'
    $('alerts-all').disabled = !connected || !unread
    const list = $('alerts-list')
    list.replaceChildren()
    if (!snapshot?.rows.length) list.append(element('p', '暂无告警记录。没有记录不能证明没有访问。', 'alert-empty'))
    for (const row of snapshot?.rows ?? []) {
      const item = element('article', undefined, row.id > snapshot.seen ? 'alert-unread' : 'alert-read')
      const [headline, message] = copy[row.operation]
      item.append(element('h3', (demo ? '演练 · ' : '') + headline), element('p', message))
      const meta = [time(row.occurredAt)]
      if (row.ref) meta.push('请求 ' + row.ref, '签名已核对 #' + row.serial)
      else meta.push('本机检测')
      if (row.receivedAt - row.occurredAt >= 5000) meta.push('延迟收到')
      item.append(element('small', meta.join('　·　')))
      list.append(item)
    }
    prefix = urgent ? (demo ? '【演练提醒】' : '【隐私告警】') : ''
    updateTitle()
    if (!show) { hide(); return }
    const signature = !connected ? 'offline' : snapshot.session + ':' + snapshot.latest
    if (signature !== lastNotification && center.open) {
      list.scrollTop = 0
      list.scrollIntoView({ block: 'nearest' })
    }
    if (lastNotification !== signature && reminders && document.hidden) {
      try {
        new Notification('RelaySignet' + (demo ? ' · 演练' : ''), {
          body: '收到新的隐私提醒，请返回本机客户端查看。', tag: 'relaysignet-warning'
        })
      } catch {
        reminders = false
        preference()
      }
    }
    lastNotification = signature
    if (center.open) { hide(); return }
    $('alerts-tag').textContent = (demo ? '本机演练' : '隐私告警') + (unread ? '　/　' + unread + ' 条未读' : '')
    $('alerts-title').textContent = title
    $('alerts-detail').textContent = detail
    $('alerts-ack').hidden = !connected || unread !== 1
    popup.hidden = false
    placePopup()
  }

  function unavailable() {
    connected = false
    known = true
    render()
  }
  const timer = setTimeout(() => { if (!known) unavailable() }, 6000)
  try {
    worker = new Worker('/alerts/worker.mjs', { type: 'module', name: 'RelaySignet alerts' })
    worker.onmessage = ({ data }) => {
      if (data.type === 'ack-failed') { notify('未能确认已读，请检查本机连接。'); return }
      if (data.type === 'offline') { unavailable(); return }
      if (data.type !== 'snapshot') return
      clearTimeout(timer)
      snapshot = data.snapshot
      known = connected = true
      render()
    }
    worker.onerror = unavailable
    worker.onmessageerror = unavailable
  } catch { unavailable() }
}
