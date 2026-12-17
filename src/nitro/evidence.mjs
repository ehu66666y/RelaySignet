import { X509Certificate, createHash, verify } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { insist, Refusal } from '../core/codec.mjs'
import { systemOpenSSL } from '../local/openssl.mjs'
import { readOne, sign1Input } from './cbor.mjs'

// Commercial AWS partitions only. Pin DER, never a subject or a supplied CA.
// https://docs.aws.amazon.com/enclaves/latest/user/verify-root.html
const rootG1 = '641a0321a3e244efe456463195d606317ed7cdcc3c1756e09893f3c68f79bb5b'
const sha256 = raw => createHash('sha256').update(raw).digest('hex')
const octets = (v, max = 1024) => Buffer.isBuffer(v) && v.length > 0 && v.length <= max

function certificate(der) {
  insist(octets(der), 'NITRO_DER')
  let cert
  try { cert = new X509Certificate(der) } catch { throw new Refusal('NITRO_DER') }
  insist(cert.raw.equals(der), 'NITRO_DER')
  return cert
}

function checkPath(bundle, leaf, timestamp) {
  insist(Array.isArray(bundle) && bundle.length >= 2 && bundle.length <= 8 &&
    octets(bundle[0]) && sha256(bundle[0]) === rootG1, 'NITRO_ROOT')
  const ca = bundle.map(certificate)
  const chain = [...ca, leaf]
  insist(!leaf.ca && ca.every(c => c.ca) &&
    new Set(chain.map(c => c.fingerprint256)).size === chain.length, 'NITRO_CHAIN')
  for (let i = 0; i < chain.length; i++) {
    const issuer = chain[Math.max(i - 1, 0)]
    insist(chain[i].checkIssued(issuer) && chain[i].verify(issuer.publicKey), 'NITRO_CHAIN')
  }
  // Validate constraints and critical extensions using OpenSSL. -trusted
  // disables default trust stores. The only files are canonical PUBLIC certs.
  const folder = mkdtempSync(join(tmpdir(), 'rs-path-'))
  const files = []
  function file(name, certs) {
    const path = join(folder, name)
    writeFileSync(path, certs.map(c => c.toString()).join('\n'), { flag: 'wx', mode: 0o600 })
    files.push(path)
    return path
  }
  try {
    const args = ['-check_ss_sig', '-auth_level', '2',
      '-attime', String(Math.floor(timestamp / 1000)), '-trusted', file('root.crt', [ca[0]]),
      '-untrusted', file('issuers.crt', ca.slice(1)), file('leaf.crt', [leaf])]
    const check = extra => spawnSync(systemOpenSSL(), ['verify', ...extra, ...args],
      { timeout: 5000, windowsHide: true, stdio: 'ignore' }).status
    // Report the two checks separately. Some historical AWS leafs have no
    // Authority Key Identifier. Never turn an archive into a live authorization.
    insist(check([]) === 0, 'NITRO_X509')
    return check(['-x509_strict']) === 0
  } finally {
    for (const path of files) unlinkSync(path)
    rmdirSync(folder)
  }
}

const fields = ['module_id', 'digest', 'timestamp', 'pcrs', 'certificate', 'cabundle',
  'nonce', 'user_data', 'public_key']

// Archive inspection verifies the statement at its signed time. No external
// trust decisions, account claims, production root installation or network I/O.
export function inspectNitro(bytes) {
  insist(Buffer.isBuffer(bytes) && bytes.length <= 16384, 'NITRO_SIZE')
  const sign1 = readOne(bytes[0] === 0xd2 ? bytes.subarray(1) : bytes)
  insist(Array.isArray(sign1) && sign1.length === 4, 'NITRO_SIGN1')
  const [header, unprotected, payload, sig] = sign1
  insist(octets(header) && header.toString('hex') === 'a1013822' &&
    unprotected instanceof Map && unprotected.size === 0 &&
    octets(payload, 16384) && octets(sig) && sig.length === 96, 'NITRO_ES384')
  const doc = readOne(payload)
  insist(doc instanceof Map && [...doc.keys()].every(k => fields.includes(k)) &&
    doc.get('digest') === 'SHA384' && typeof doc.get('module_id') === 'string' &&
    doc.get('module_id').length > 0, 'NITRO_DOCUMENT')
  const time = doc.get('timestamp')
  const values = doc.get('pcrs')
  insist(Number.isSafeInteger(time) && time > 0 && time <= 8640000000000000 &&
    values instanceof Map && values.size > 0 && [...values].every(([i, hash]) =>
      Number.isInteger(i) && i >= 0 && i <= 31 && octets(hash) && hash.length === 48), 'NITRO_FIELDS')
  for (const key of ['nonce', 'user_data', 'public_key']) {
    const v = doc.get(key)
    insist(v == null || (Buffer.isBuffer(v) && v.length <= 1024), 'NITRO_FIELDS')
  }
  const leaf = certificate(doc.get('certificate'))
  insist(leaf.publicKey.asymmetricKeyType === 'ec' &&
    leaf.publicKey.asymmetricKeyDetails.namedCurve === 'secp384r1' &&
    verify('sha384', sign1Input(header, payload),
      { key: leaf.publicKey, dsaEncoding: 'ieee-p1363' }, sig), 'NITRO_SIGNATURE')
  const strictX509AtSignedTime = checkPath(doc.get('cabundle'), leaf, time)
  return {
    kind: 'relaysignet.nitro.archive.v1', sha256: sha256(bytes),
    signedAt: new Date(time).toISOString(), root: 'AWS Nitro Enclaves G1',
    chainAtSignedTime: true, strictX509AtSignedTime, signature: 'ES384', noncePresent: !!doc.get('nonce')?.length,
    nonzeroImageMeasurements: [0, 1, 2].every(i => values.get(i)?.some(b => b !== 0)),
    liveSessionVerified: false, accountReadback: 'unknown', privateIngress: false
  }
}
