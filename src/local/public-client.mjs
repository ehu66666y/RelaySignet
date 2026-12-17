import { request } from 'node:https'
import { exact, insist } from '../core/codec.mjs'
import { inspectEndpoint } from '../core/endpoint.mjs'
import { publicLookup } from './public-dns.mjs'
import { parseKit, publicRequest } from '../work/public.mjs'
import { modelPost } from './model-wire.mjs'

// Shared only by the two standalone, opt-in public clients.
export function publicOptions(origin, token) {
  insist(typeof origin === 'string' && /^https:\/\/[a-z0-9.-]+(?::[1-9]\d{0,4})?$/u.test(origin) &&
    inspectEndpoint({ endpoint: origin }).status !== 'blocked', 'HTTPS_ORIGIN_REQUIRED')
  const url = new URL(origin)
  insist(url.origin === origin && url.hostname.includes('.') &&
    !url.hostname.endsWith('.') && !url.hostname.endsWith('.localhost') &&
    !/^[\d.]+$/u.test(url.hostname), 'HTTPS_ORIGIN_REQUIRED')
  insist(typeof token === 'string' && /^[!-~]{8,4096}$/u.test(token), 'RELAY_KEY_REQUIRED')
  return {
    hostname: url.hostname, port: url.port || 443, minVersion: 'TLSv1.2', rejectUnauthorized: true,
    servername: url.hostname, lookup: publicLookup(url.hostname),
    headers: { authorization: 'Bearer ' + token }
  }
}

export async function downloadKit(options, transport = request) {
  exact(options, ['origin', 'model', 'token'], 'PUBLIC_OPTIONS')
  const { origin, model, token } = options
  const reply = await modelPost(transport, publicOptions(origin, token), publicRequest(model), 45000)
  return parseKit(reply)
}
