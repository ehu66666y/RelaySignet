import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonical, insist } from '../src/core/codec.mjs'
import { attestArchive, sha256, verifyArchive } from './archive-proof.mjs'
import { reviewRelease } from './review-home.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', windowsHide: true }).trim()
insist(!git('status', '--porcelain'), 'DIRTY_TREE')
reviewRelease()
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
insist(/^\d+\.\d+\.\d+$/u.test(version), 'BAD_VERSION')
const commit = git('rev-parse', 'HEAD')
const folder = 'RelaySignet-' + version
const filename = folder + '.zip'
const out = join('dist', folder)
mkdirSync('dist', { recursive: true })
mkdirSync(out)
const zip = join(out, filename)
git('archive', '--format=zip', '--prefix=' + folder + '/', '--output=' + zip, commit)
const raw = readFileSync(zip)
const { proof, fingerprint } = attestArchive(raw, version, commit)
const result = verifyArchive(raw, zip, proof, fingerprint)
const name = filename + '.proof.json'
const json = canonical(proof) + '\n'
writeFileSync(join(out, name), json, { flag: 'wx' })
writeFileSync(join(out, 'SHA256SUMS'), result.sha256 + '  ' + filename + '\n' + sha256(json) + '  ' + name + '\n', { flag: 'wx' })
console.log(JSON.stringify({ ...result, fingerprint, directory: out }, null, 2))
