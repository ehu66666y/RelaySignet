import { randomInt } from 'node:crypto'
import { request } from 'node:https'
import { exact, insist } from '../core/codec.mjs'
import { encodeSample, normalize, plan } from '../fingerprint/sample.mjs'
import { checkData } from '../fingerprint/integrity.mjs'
import { publicOptions } from './public-client.mjs'
import { modelPost } from './model-wire.mjs'

// Neither the offline verifier nor the browser imports this module. The only
// request bodies it can construct are public, pinned probes, one at a time.
export async function collect(suite, reference, options, transport = request, progress = () => {}) {
  exact(options, ['origin', 'model', 'token', 'mode', 'enroll', 'limit', 'consent'], 'PROBE_OPTIONS')
  const { origin, model, token, mode, enroll, limit, consent } = options
  insist(consent === true && typeof enroll === 'boolean' && typeof model === 'string', 'PROBE_CONSENT')
  await checkData('suite', suite)
  await checkData('reference', reference)
  const target = publicOptions(origin, token)
  insist(!target.hostname.split('.').some(label => label.startsWith('xn--')), 'CHECK_HOSTNAME')
  const batch = plan(suite, mode, model, enroll)
  insist(Number.isSafeInteger(limit) && limit === batch.requests, 'CONFIRM_REQUEST_COUNT')
  const queue = Array.from({ length: batch.repeats }, () => batch.probes).flat()
  for (let i = queue.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const temp = queue[j]
    queue[j] = queue[i]
    queue[i] = temp
  }
  const answers = Object.fromEntries(batch.probes.map(({ id }) => [id, []]))
  for (const [index, { id, body }] of queue.entries()) {
    const answer = await modelPost(transport, target, body, 90000, origin === 'https://openrouter.ai')
    insist(normalize(answer), 'INVALID_PROBE_ANSWER')
    answers[id].push(answer)
    progress(index + 1, batch.requests)
  }
  return encodeSample(suite, reference, mode, answers, enroll)
}
