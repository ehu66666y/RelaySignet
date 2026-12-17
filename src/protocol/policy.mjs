import { canonical, digest, exact, fixed, insist, integer, un64 } from '../core/codec.mjs'
import { verifySigned } from './crypto.mjs'

export const LAB = 'synthetic-only'
export const ROUTE = 'https://upstream.invalid/v1/responses'
export const VERSION = '0.6.0'
export const REVISION = 1
export const MODULES = fixed(['decrypt', 'translate-text', 'mock-upstream', 'parse-stream', 'sign-receipt'])
export const PROFILE = fixed({
  scope: 'whole-request-and-response', unknown: 'deny', logging: 'metadata-only',
  route: ROUTE, modules: MODULES, version: VERSION, mode: LAB, fallback: false,
  protocol: 'relaysignet.lab.v1', resources: { cpu: 2, memoryMiB: 512 }
})
// Archived releases can be examined offline. Old packets cannot open a session.
const archives = fixed(['0.1.0', '0.2.0', '0.3.0', '0.4.0', '0.5.0'].map(version => ({ ...PROFILE, version })))

export function inspectCapacity(machine) {
  exact(machine, ['isolation', 'attester', 'cpu', 'memoryMiB'])
  insist(machine.isolation === true && machine.attester === true, 'NO_ISOLATION')
  const { cpu, memoryMiB } = PROFILE.resources
  const count = Math.min(Math.floor(integer(machine.cpu) / cpu), Math.floor(integer(machine.memoryMiB) / memoryMiB))
  insist(count > 0, 'NO_CAPACITY')
  return { slots: count, cpuPerSlot: cpu, memoryMiBPerSlot: memoryMiB }
}

export function verifyPolicy(trust, envelope, at) {
  return checkPolicy(trust, envelope, at, PROFILE)
}

async function checkPolicy(trust, envelope, at, expected) {
  integer(at)
  exact(trust, ['kind', 'root', 'minimumRevision', 'revokedVersions', 'revokedKeys'], 'TRUST_REQUIRED')
  insist(trust.kind === 'relaysignet.lab.trust.v1', 'TRUST_REQUIRED')
  un64(trust.root, 32)
  integer(trust.minimumRevision, REVISION)
  insist(Array.isArray(trust.revokedVersions) && Array.isArray(trust.revokedKeys))
  insist(!trust.revokedKeys.includes(trust.root), 'REVOKED')
  const policy = await verifySigned(trust.root, 'policy', envelope, 'POLICY_SIGNATURE')
  exact(policy, ['profile', 'revision', 'validFrom', 'validTo', 'attester', 'ledger', 'revoked'])
  insist(canonical(policy.profile) === canonical(expected), 'POLICY_MISMATCH')
  insist(integer(policy.revision) >= trust.minimumRevision, 'POLICY_ROLLBACK')
  insist(integer(policy.validFrom) <= at && at < integer(policy.validTo) &&
    policy.validTo - policy.validFrom <= 86400000, 'POLICY_EXPIRED')
  un64(policy.attester, 32)
  un64(policy.ledger, 32)
  insist(new Set([trust.root, policy.attester, policy.ledger]).size === 3)
  insist(Array.isArray(policy.revoked) && !policy.revoked.includes(expected.version) &&
    !trust.revokedVersions.includes(expected.version) &&
    !trust.revokedKeys.includes(policy.attester) && !trust.revokedKeys.includes(policy.ledger), 'REVOKED')
  return policy
}

// The client supplies its own challenge, key and expected ephemeral server key.
// Never fill these expectations from the signed document under test.
export function verifySession(trust, release, evidence, hello, at) {
  return checkSession(trust, release, evidence, hello, at, PROFILE)
}

export function verifyReceiptSession(trust, release, evidence, hello, at) {
  const expected = archives.find(p => p.version === release?.body?.profile?.version) ?? PROFILE
  return checkSession(trust, release, evidence, hello, at, expected)
}

async function checkSession(trust, release, evidence, hello, at, expected) {
  const policy = await checkPolicy(trust, release, at, expected)
  exact(hello, ['challenge', 'clientKey', 'serverKey'])
  for (const value of Object.values(hello)) un64(value, 32)
  const body = await verifySigned(policy.attester, 'attestation', evidence, 'ATTESTATION_SIGNATURE')
  exact(body, ['mode', 'challenge', 'clientKey', 'serverKey', 'signingKey', 'measurement',
    'releaseDigest', 'debug', 'issuedAt', 'expiresAt'])
  insist(body.mode === LAB && body.debug === false, 'DEBUG_OR_WRONG_PLATFORM')
  insist(body.challenge === hello.challenge, 'CHALLENGE_MISMATCH')
  insist(body.clientKey === hello.clientKey && body.serverKey === hello.serverKey &&
    body.clientKey !== body.serverKey, 'KEY_BINDING')
  un64(body.signingKey, 32)
  insist(!trust.revokedKeys.includes(body.signingKey), 'REVOKED')
  insist(body.measurement === await digest(expected) &&
    body.releaseDigest === await digest(release), 'MEASUREMENT_MISMATCH')
  insist(integer(body.issuedAt) <= at && at < integer(body.expiresAt) &&
    body.expiresAt - body.issuedAt <= 60000 && body.issuedAt >= policy.validFrom &&
    body.expiresAt <= policy.validTo, 'ATTESTATION_EXPIRED')
  return { policy, body, session: await digest(evidence) }
}
