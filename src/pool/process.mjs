import { fork } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { insist, Refusal } from '../core/codec.mjs'

// Pass no provider settings, Git credentials, TLS override or proxy variables
// from the user's environment. All secrets below are one-use synthetic data.
export function startPeer() {
  const env = {}
  for (const key of ['SystemRoot', 'ProgramFiles', 'WINDIR', 'SystemDrive']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  const child = fork(fileURLToPath(new URL('./peer-child.mjs', import.meta.url)), [], {
    env, execArgv: [], serialization: 'advanced', windowsHide: true,
    stdio: ['ignore', 'ignore', 'ignore', 'ipc']
  })
  let busy = false
  function call(command, data = {}) {
    insist(!busy && child.connected, 'PEER_UNAVAILABLE')
    busy = true
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail('PEER_TIMEOUT'), 14000)
      const clear = () => {
        busy = false
        clearTimeout(timer)
        child.off('message', receive)
        child.off('exit', fail)
        child.off('error', fail)
      }
      const fail = code => {
        clear()
        reject(new Refusal(code === 'PEER_TIMEOUT' ? code : 'PEER_UNAVAILABLE'))
      }
      const receive = reply => {
        clear()
        if (reply.ok) resolve(reply.result)
        else reject(new Refusal(reply.code))
      }
      child.once('exit', fail)
      child.once('error', fail)
      child.once('message', receive)
      child.send({ command, data }, err => { if (err) fail() })
    })
  }
  return {
    call,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      const done = once(child, 'exit')
      try {
        if (child.connected && !busy) await call('close')
      } finally {
        if (child.connected) child.disconnect()
        const timer = setTimeout(() => child.kill(), 1000)
        try { await done } finally { clearTimeout(timer) }
      }
    }
  }
}
