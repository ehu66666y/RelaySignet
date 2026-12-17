// No imports, no DOM and no forwarding of caller-supplied text or URLs.
// The response CSP limits this worker to the two fixed local routes below.
const source = new EventSource('/alerts/events')
let stamp = performance.now()
let snapshot
let online = false
function disconnected() {
  online = false
  postMessage({ type: 'offline' })
}
source.onerror = disconnected
source.addEventListener('tick', () => {
  stamp = performance.now()
  if (!online && snapshot) {
    online = true
    postMessage({ type: 'snapshot', snapshot })
  }
})
source.onmessage = message => {
  stamp = performance.now()
  online = true
  snapshot = JSON.parse(message.data)
  postMessage({ type: 'snapshot', snapshot })
}
setInterval(() => {
  if (online && performance.now() - stamp > 11000) disconnected()
}, 1000)
self.onmessage = async event => {
  const { session, through } = event.data ?? {}
  if (!online || !snapshot || session !== snapshot.session || !Number.isSafeInteger(through) ||
    through <= snapshot.seen || through > snapshot.latest) return
  try {
    const reply = await fetch('/alerts/seen', {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session: snapshot.session, through })
    })
    if (!reply.ok) throw new Error()
  } catch { postMessage({ type: 'ack-failed' }) }
}
