import { readFileSync } from 'node:fs'
import { parseWire, insist, safeCode } from '../src/core/codec.mjs'
import { verifyArchive } from './archive-proof.mjs'

try {
  const [archive, option, fingerprint, ...extra] = process.argv.slice(2)
  insist(archive && option === '--pin' && fingerprint && !extra.length, 'USAGE')
  const proof = parseWire(readFileSync(archive + '.proof.json', 'utf8').replace(/\r?\n$/u, ''))
  console.log(JSON.stringify(verifyArchive(readFileSync(archive), archive, proof, fingerprint), null, 2))
} catch (error) {
  console.error(JSON.stringify({ verified: false, code: safeCode(error) }))
  process.exitCode = 2
}
