const $ = id => document.getElementById(id)
const input = $('prompt')
let key
let turns = []
let generation = 0
let pending
const size = text => new TextEncoder().encode(text).length

function status(text = '') {
  $('state').textContent = text
  $('state').hidden = !text
}

function update() {
  const used = turns.reduce((sum, m) => sum + size(m.content), size(input.value))
  $('counter').textContent = used + ' / 32768 B'
  $('send').disabled = !!pending || !$('confirm').checked || !input.value.trim() || used > 32768 || turns.length >= 63
  if (used > 32768 || turns.length >= 63) status('会话超过本机限制。请精简输入或开始新对话，不会自动截断。')
  else if (!pending) status()
}

async function local(path, data) {
  const controller = new AbortController()
  pending = controller
  const response = await fetch(path, {
    method: data ? 'POST' : 'GET', credentials: 'omit', mode: 'same-origin',
    redirect: 'error', cache: 'no-store', signal: controller.signal,
    headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined
  })
  if (!response.ok) throw new Error('LOCAL_FAILURE')
  return response.json()
}

function reset(lock = true) {
  generation++
  pending?.abort()
  pending = undefined
  turns = []
  $('turns').replaceChildren()
  $('token').value = ''
  input.value = ''
  input.disabled = false
  $('login').querySelector('button').disabled = false
  if (lock) {
    key = undefined
    $('login').hidden = false
    $('active').hidden = true
    $('engine').textContent = ''
    $('destination').textContent = '尚未连接'
    $('confirm').checked = false
    $('steps').replaceChildren()
    $('plan-info').hidden = false
  }
  update()
}

$('login').onsubmit = async event => {
  event.preventDefault()
  if (pending) return
  const current = ++generation
  key = $('token').value
  $('token').value = ''
  $('login').querySelector('button').disabled = true
  try {
    const info = await local('/info')
    if (current !== generation) return
    $('engine').textContent = info.model
    $('destination').textContent = '127.0.0.1:' + info.enginePort
    $('plan-info').hidden = true
    $('steps').replaceChildren(...info.plan.map(text => {
      const li = document.createElement('li')
      li.textContent = text
      return li
    }))
    $('login').hidden = true
    $('active').hidden = false
    pending = undefined
    update()
  } catch {
    if (current !== generation) return
    reset()
    status('无法连接本机服务，请核对临时令牌。')
  }
}

function addMessage(message) {
  const article = document.createElement('article')
  article.className = 'turn ' + message.role
  const label = document.createElement('small')
  label.textContent = message.role === 'user' ? '我' : '本机模型'
  const text = document.createElement('p')
  text.textContent = message.content
  article.append(label, text)
  $('turns').append(article)
  $('turns').scrollTop = $('turns').scrollHeight
}

$('dialogue').onsubmit = async event => {
  event.preventDefault()
  update()
  if ($('send').disabled || !key) return
  const current = ++generation
  const user = { role: 'user', content: input.value }
  $('send').disabled = true
  input.disabled = true
  status('等待本机模型完成本轮推理…')
  try {
    const data = await local('/v1/chat/completions', {
      model: 'relaysignet-private', messages: [...turns, user], stream: false, store: false
    })
    if (current !== generation) return
    const answer = data.choices[0].message
    turns.push(user, answer)
    addMessage(user)
    addMessage(answer)
    input.value = ''
    pending = undefined
    input.disabled = false
    update()
    input.focus()
  } catch {
    if (current !== generation) return
    pending = undefined
    input.disabled = false
    update()
    status('未取得完整的本机回答。草稿已保留，未改用中转站。请检查离线引擎与会话长度。')
  }
}

input.oninput = update
input.onkeydown = event => {
  if (event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    $('dialogue').requestSubmit()
  }
}
$('confirm').onchange = update
$('clear').onclick = () => { reset(false); input.focus() }
$('lock').onclick = () => reset()
window.addEventListener('pagehide', () => reset())
reset()
