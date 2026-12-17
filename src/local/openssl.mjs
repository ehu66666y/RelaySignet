import { existsSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { insist } from '../core/codec.mjs'

// Never run a binary found by searching the working directory or PATH.
export function systemOpenSSL() {
  const candidates = process.platform === 'win32' ?
    [join(process.env.ProgramFiles || 'C:\\Program Files', 'Git', 'usr', 'bin', 'openssl.exe'),
      join(process.env.ProgramFiles || 'C:\\Program Files', 'OpenSSL-Win64', 'bin', 'openssl.exe')] :
    ['/usr/bin/openssl', '/usr/local/bin/openssl', '/opt/homebrew/bin/openssl']
  const executable = candidates.find(file => isAbsolute(file) && existsSync(file))
  insist(executable, 'OPENSSL_REQUIRED')
  return executable
}
