// Local operator fixture. Only a throwaway encrypted sample ever enters this
// module. Production observation mode does not create a demo signer or panel.
import { createCipheriv, createDecipheriv, generateKeyPairSync, randomBytes } from 'node:crypto'
import { insist, random } from '../core/codec.mjs'
import { monitor } from './monitor.mjs'
import { issuer, pin, pulseInterval } from './protocol.mjs'

export function makeDrill() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const trust = pin(publicKey, random(16))
  const inbox = monitor(trust, { demo: true })
  const issue = issuer(privateKey, trust.channel, inbox.session)
  const request = random(16)
  const key = randomBytes(32)
  const iv = randomBytes(12)
  const box = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([box.update('虚构测试记录 · ' + random(20), 'utf8'), box.final()])
  const tag = box.getAuthTag()
  const archive = { algorithm: 'A256GCM', iv: iv.toString('base64url'),
    ciphertext: ciphertext.toString('base64url'), tag: tag.toString('base64url') }
  function plaintext() {
    const stream = createDecipheriv('aes-256-gcm', key, iv)
    stream.setAuthTag(tag)
    return Buffer.concat([stream.update(ciphertext), stream.final()]).toString()
  }
  let timer
  const pulse = () => inbox.accept(issue('pulse'))
  function start() {
    if (timer) return
    pulse()
    timer = setInterval(pulse, pulseInterval)
    timer.unref()
  }
  function pause() {
    clearInterval(timer)
    timer = undefined
  }
  function act(action) {
    insist(['access-requested', 'access-denied', 'ciphertext-export',
      'plaintext-read', 'plaintext-export', 'pause', 'resume'].includes(action), 'INVALID_ACTION')
    start()
    if (action === 'pause') { pause(); return { paused: true } }
    if (action === 'resume') return { paused: false }
    let payload = { allowed: false, action }
    if (action === 'plaintext-read' || action === 'plaintext-export') payload = { sample: plaintext() }
    if (action === 'ciphertext-export') payload = archive
    // Publish at the audited release point. A successful release does not
    // attest that a human looked at the data or saved a downloaded file.
    inbox.accept(issue(action, request))
    return payload
  }
  return { inbox, act, close() { pause(); key.fill(0) } }
}
