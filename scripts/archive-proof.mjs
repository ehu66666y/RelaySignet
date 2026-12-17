// Offline distribution proof. A signed archive conveys no production attestation.
import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from 'node:crypto'
import { basename } from 'node:path'
import { canonical, exact, insist, un64 } from '../src/core/codec.mjs'

const kind = 'relaysignet.source-archive.v1'
const bytesFor = body => Buffer.from(kind + '\n' + canonical(body))
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

export function attestArchive(data, version, commit) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const key = publicKey.export({ format: 'der', type: 'spki' })
  const body = {
    kind, version, commit, name: 'RelaySignet-' + version + '.zip', sha256: sha256(data),
    publicKey: key.toString('base64url')
  }
  const signature = sign(null, bytesFor(body), privateKey).toString('base64url')
  return { proof: { body, signature }, fingerprint: sha256(key) }
}

export function verifyArchive(data, filename, proof, fingerprint) {
  exact(proof, ['body', 'signature'])
  const { body } = proof
  exact(body, ['kind', 'version', 'commit', 'name', 'sha256', 'publicKey'])
  insist(typeof fingerprint === 'string' && /^[0-9a-f]{64}$/u.test(fingerprint), 'PIN_REQUIRED')
  const key = un64(body.publicKey, 44)
  insist(sha256(key) === fingerprint, 'UNTRUSTED_SIGNER')
  const publicKey = createPublicKey({ key, format: 'der', type: 'spki' })
  insist(publicKey.asymmetricKeyType === 'ed25519' &&
    verify(null, bytesFor(body), publicKey, un64(proof.signature, 64)), 'BAD_RELEASE_SIGNATURE')
  insist(body.kind === kind && typeof body.version === 'string' && /^\d+\.\d+\.\d+$/u.test(body.version) &&
    typeof body.commit === 'string' && /^[0-9a-f]{40}$/u.test(body.commit) &&
    body.name === 'RelaySignet-' + body.version + '.zip' && basename(filename) === body.name, 'BAD_RELEASE_ID')
  insist(sha256(data) === body.sha256, 'ARCHIVE_MISMATCH')
  return { verified: true, version: body.version, commit: body.commit, sha256: body.sha256 }
}
