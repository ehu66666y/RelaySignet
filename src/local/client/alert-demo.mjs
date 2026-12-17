const note = document.getElementById('drill-result')
const buttons = document.querySelectorAll('[data-op]')
for (const button of buttons) {
  button.onclick = async () => {
    for (const item of buttons) item.disabled = true
    try {
      const action = button.dataset.op
      const response = await fetch('/alerts/act', {
        method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      })
      if (response.status === 403 && action === 'access-denied') {
        note.textContent = '访问被拒绝，未取得正文。'
        return
      }
      if (!response.ok) throw new Error()
      const body = await response.json()
      if (action.endsWith('-export')) {
        const link = document.createElement('a')
        const url = URL.createObjectURL(new Blob([JSON.stringify(body)], { type: 'application/json' }))
        link.download = 'drill-' + action + '.json'
        link.href = url
        link.click()
        setTimeout(() => URL.revokeObjectURL(url), 3000)
        note.textContent = '已交付演练副本，请检查用户端的警告。'
      } else if (action === 'plaintext-read') note.textContent = body.sample
      else if (action === 'pause') note.textContent = '签名心跳已暂停，12 秒后检查用户端。'
      else if (action === 'resume') note.textContent = '已恢复发送签名心跳。'
      else note.textContent = '已提交访问申请，未读取正文。'
    } catch { note.textContent = '操作失败，请检查本机演练服务。' }
    finally { for (const item of buttons) item.disabled = false }
  }
}
