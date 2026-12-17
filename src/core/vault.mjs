import { b64, bytes, canonical, decode, exact, insist, parseWire, random, Refusal, un64 } from './codec.mjs'
import { textOnly } from './privacy.mjs'

const format = 'relaysignet.local-text.v1'
const rounds = 600000
const subtle = crypto.subtle

async function derive(password, salt) {
  insist(typeof password === 'string' && password.trim().length >= 12 &&
    bytes(password).length <= 1024, 'PASSPHRASE_LENGTH')
  const input = await subtle.importKey('raw', bytes(password), 'PBKDF2', false, ['deriveKey'])
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: un64(salt, 16), iterations: rounds },
    input, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  )
}

function parameters(header) {
  return { name: 'AES-GCM', iv: un64(header.iv, 12), additionalData: bytes(canonical(header)), tagLength: 128 }
}

export async function saveText(text, password) {
  textOnly(text)
  const header = { format, kdf: 'PBKDF2-SHA256', rounds, salt: random(16), iv: random(12) }
  const key = await derive(password, header.salt)
  const data = b64(await subtle.encrypt(parameters(header), key, bytes(text)))
  return canonical({ header, data })
}

export async function loadText(envelope, password) {
  try {
    const record = parseWire(envelope)
    exact(record, ['header', 'data'])
    const { header, data } = record
    exact(header, ['format', 'kdf', 'rounds', 'salt', 'iv'])
    insist(header.format === format && header.kdf === 'PBKDF2-SHA256' && header.rounds === rounds)
    const params = parameters(header)
    const ciphertext = un64(data)
    insist(ciphertext.length <= 32768 + 16 && ciphertext.length > 16)
    const key = await derive(password, header.salt)
    return textOnly(decode(await subtle.decrypt(params, key, ciphertext)))
  } catch {
    throw new Refusal('VAULT_OPEN_FAILED')
  }
}
