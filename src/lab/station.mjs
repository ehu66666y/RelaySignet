import { exact, insist, un64 } from '../core/codec.mjs'
import { calculate, rate } from '../core/billing.mjs'
import { signed } from '../protocol/crypto.mjs'

export function validateFrame(frame, session, direction, seq) {
  exact(frame, ['session', 'direction', 'seq', 'ciphertext'])
  insist(frame.session === session && frame.direction === direction && frame.seq === seq, 'FRAME_REJECTED')
  un64(frame.ciphertext)
}

export function checkMeter(meter, id, session) {
  exact(meter, ['id', 'session', 'usage', 'receiptHash'])
  insist(meter.id === id && meter.session === session, 'METER_MISMATCH')
  un64(meter.receiptHash, 32)
  return calculate(meter.usage, rate)
}

// Ordinary host side. The relay is only passed an opaque-frame exchange
// function, a ledger signer and public session metadata. No decryption key.
export function createStation(ledger, id, session, scenario) {
  let phase = 'new'
  return {
    async reserve() {
      insist(phase === 'new', 'SESSION_CONSUMED')
      phase = 'reserved'
      return signed(ledger, 'quote', { session, id, rate })
    },
    async forward(frame, exchange) {
      insist(phase === 'reserved', 'SESSION_CONSUMED')
      phase = 'consumed'
      validateFrame(frame, session, 'request', 0)
      const { frames, meter } = await exchange(frame)
      for (const [seq, part] of frames.entries()) validateFrame(part, session, 'response', seq)
      const expected = checkMeter(meter, id, session)
      let debit = expected
      if (scenario === 'overcharge') debit += 25
      if (scenario === 'missing-debit') debit = null
      if (scenario === 'missing-usage') debit = 250
      const settlement = await signed(ledger, 'settlement', {
        session, id, receiptHash: meter.receiptHash, debit
      })
      if (scenario === 'truncated') frames.pop()
      if (scenario === 'replay') frames.splice(1, 0, frames[0])
      if (scenario === 'damaged-stream') {
        const c = frames[0].ciphertext
        frames[0].ciphertext = (c[0] === 'A' ? 'B' : 'A') + c.slice(1)
      }
      return { frames, settlement }
    }
  }
}
