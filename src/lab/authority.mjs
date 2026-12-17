import { digest, random } from '../core/codec.mjs'
import { newAgreement, newSigner, publicKey, signed } from '../protocol/crypto.mjs'
import { LAB, PROFILE, REVISION, VERSION } from '../protocol/policy.mjs'

// A new in-memory trust domain is created for each synthetic exchange. The
// self-issued lab root is NOT a production trust anchor or hardware identity.
export async function issueFixture(scenario, now) {
  const root = await newSigner()
  const attester = await newSigner()
  const ledger = await newSigner()
  const signer = await newSigner()
  const worker = await newAgreement()
  const client = await newAgreement()
  const trust = {
    kind: 'relaysignet.lab.trust.v1', root: await publicKey(root), minimumRevision: REVISION,
    revokedVersions: [], revokedKeys: []
  }
  const release = await signed(root, 'policy', {
    profile: PROFILE, revision: scenario === 'old-policy' ? REVISION - 1 : REVISION,
    validFrom: now - 120000, validTo: now + 3600000,
    attester: await publicKey(attester), ledger: await publicKey(ledger),
    revoked: scenario === 'revoked' ? [VERSION] : []
  })
  const hello = {
    challenge: random(), clientKey: await publicKey(client), serverKey: await publicKey(worker)
  }
  const issuedAt = now - (scenario === 'expired' ? 65000 : 0)
  const evidence = await signed(attester, 'attestation', {
    mode: LAB, ...hello,
    challenge: scenario === 'wrong-nonce' ? random() : hello.challenge,
    serverKey: scenario === 'wrong-key' ? random() : hello.serverKey,
    signingKey: await publicKey(signer), debug: scenario === 'debug',
    measurement: await digest(scenario === 'unknown-module' ? { ...PROFILE, modules: ['extra'] } : PROFILE),
    releaseDigest: await digest(release), issuedAt, expiresAt: issuedAt + 60000
  })
  return { trust, hello, release, evidence, client, worker, signer, ledger }
}
