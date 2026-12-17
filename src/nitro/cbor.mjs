// The subset used by NSM COSE_Sign1: definite lengths, bounded containers,
// integer or text keys, byte/text values, null. No general object conversion.
import { decode, insist } from '../core/codec.mjs'

export function readOne(data) {
  const bad = 'NITRO_CBOR'
  insist(Buffer.isBuffer(data) && data.length > 0 && data.length <= 16384, bad)
  let offset = 0
  let budget = 320
  function take(n) {
    insist(n <= data.length - offset, bad)
    offset += n
    return data.subarray(offset - n, offset)
  }
  function size(n) {
    if (n < 24) return n
    insist(n <= 27, bad)
    const width = 2 ** (n - 24)
    const bytes = take(width)
    const length = width === 8 ? Number(bytes.readBigUInt64BE()) : bytes.readUIntBE(0, width)
    insist(Number.isSafeInteger(length), bad)
    return length
  }
  function read(level) {
    insist(level <= 5 && --budget >= 0, bad)
    const header = take(1)[0]
    if (header === 0xf6) return null
    const type = header >> 5
    const n = size(header & 31)
    if (type === 0) return n
    if (type === 2) return take(n)
    if (type === 3) return decode(take(n))
    insist(n <= 32 && (type === 4 || type === 5), bad)
    if (type === 4) return Array.from({ length: n }, () => read(level + 1))
    const map = new Map()
    for (let i = 0; i < n; i++) {
      const key = read(level + 1)
      insist((typeof key === 'string' || Number.isSafeInteger(key)) && !map.has(key), bad)
      map.set(key, read(level + 1))
    }
    return map
  }
  const item = read(0)
  insist(offset === data.length, bad)
  return item
}

function bstr(bytes) {
  const n = bytes.length
  insist(n < 65536, 'NITRO_SIZE')
  if (n < 24) return Buffer.concat([Buffer.from([0x40 + n]), bytes])
  const header = n < 256 ? [0x58, n] : [0x59, n >> 8, n & 255]
  return Buffer.concat([Buffer.from(header), bytes])
}

export function sign1Input(protectedBytes, payload) {
  // RFC 9052 section 4.4. Preserve the signed payload and protected bytes verbatim.
  return Buffer.concat([Buffer.from([0x84, 0x6a]), Buffer.from('Signature1'),
    bstr(protectedBytes), Buffer.from([0x40]), bstr(payload)])
}
