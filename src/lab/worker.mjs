import { canonical, digest, exact, insist, random } from '../core/codec.mjs'
import { endpoint, signed } from '../protocol/crypto.mjs'
import { describe } from '../protocol/receipt.mjs'
import { LAB } from '../protocol/policy.mjs'
import { corpusVersion, requestFor } from './corpus.mjs'
import { convert, mockProvider, readOutbound } from './upstream.mjs'

// This closure models the boundary. It runs in the local process, not a TEE.
export async function createLabWorker({ worker, signer, evidence }, { scenario, sample }, id, quoteHash) {
  const channel = await endpoint('worker', worker, evidence)
  let used = false
  return async function exchange(frame) {
    insist(!used, 'SESSION_CONSUMED')
    used = true
    try {
      const input = await channel.open(frame)
      exact(input, ['id', 'session', 'request', 'quoteHash', 'corpusVersion'])
      const session = channel.session
      insist(input.id === id && input.session === session && input.corpusVersion === corpusVersion &&
        input.quoteHash === quoteHash && canonical(input.request) === canonical(requestFor(sample)), 'LAB_IDS_ONLY')
      const outbound = convert(input.request, scenario)
      const observed = readOutbound(outbound.body)
      const { chunks, model, usage } = mockProvider(outbound, scenario, sample)
      const receipt = await signed(signer, 'receipt', {
        mode: LAB, session, id, quoteHash,
        requestHash: scenario === 'wrong-request' ? random() : await digest(input),
        destination: outbound.endpoint, conversion: 'chat-text-to-responses.v1',
        forwarded: await describe(observed), upstreamModel: model, displayModel: input.request.model,
        responseHash: await digest({ session, id, chunks, finish: 'stop' }),
        frameCount: chunks.length, finish: 'stop', usage, completedAt: Date.now()
      })
      if (scenario === 'bad-signature') receipt.signature = random(64)
      const frames = []
      for (const text of chunks) frames.push(await channel.seal({ type: 'delta', text }))
      frames.push(await channel.seal({ type: 'end', receipt }))
      return { frames, meter: { id, session, usage, receiptHash: await digest(receipt) } }
    } finally { channel.close() }
  }
}
