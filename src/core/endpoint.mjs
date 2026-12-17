// Base URLs often get copied from untrusted setup guides. The result contains
// fixed codes only. This module is shared by the offline UI and the opt-in CLI.
import { exact, fixed, insist } from './codec.mjs'

export const endpointAdvice = fixed({
  syntax: '地址格式异常。请核对协议、域名、端口和斜杠。',
  tls: '需要 HTTPS。请从可信来源取得加密入口。',
  credentials: '地址中带有登录信息。移除用户名和口令，再核查凭据是否已经外泄。',
  parameters: '查询参数或片段可能带有令牌。只填写基础地址，凭据单独配置。',
  local: '检测到本机、内部名称或 IP 直连。公网中转请使用独立核对的完整域名。',
  international: '域名包含非 ASCII 字符或国际化编码。请通过独立渠道核对完整拼写。',
  path: '路径含编码、回退或非常规字符。请核对实际 API 前缀。',
  port: '使用自定义端口，需核对服务和端口归属。',
  baseline: '对照地址本身含有异常项。请重新取得可信地址。',
  differentHost: '域名与对照地址不同。核对完整域名，包括每一级子域名。',
  differentPort: '端口与对照地址不同。请核对实际接收凭据的服务。',
  differentPath: '接口路径与对照地址不同。请核对版本、租户和路由前缀。',
  unconfirmed: '可以填入从另一可信渠道取得的地址，逐项核对。'
})

const blocked = new Set(['syntax', 'tls', 'credentials', 'parameters', 'local', 'path',
  'baseline', 'differentHost', 'differentPort', 'differentPath'])

function parse(value) {
  const issues = []
  insist(typeof value === 'string' && value.length <= 2048, 'ADDRESS_SIZE')
  const invalid = () => ({ issues: ['syntax'] })
  if (!/^https?:\/\/[^/?#]/iu.test(value) || /[\s\\\p{Cc}\p{Cf}]/u.test(value)) return invalid()
  let url
  try { url = new URL(value) } catch { return invalid() }
  const authority = value.split('/')[2].split(/[?#]/u)[0]
  if (url.protocol !== 'https:') issues.push('tls')
  if (url.username || url.password || authority.includes('@')) issues.push('credentials')
  if (/[?#]/u.test(value)) issues.push('parameters')
  const host = url.hostname
  if (/[^ -~]/u.test(authority) || /(?:^|\.)xn--/u.test(host)) issues.push('international')
  if (authority.includes('%') || authority.endsWith(':') || host.endsWith('.') || host.length > 253 ||
    (!host.startsWith('[') && host.split('.').some(s => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(s)))) {
    issues.push('syntax')
  }
  if (host.startsWith('[') || /^[\d.]+$/u.test(host) || !host.includes('.') ||
    /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa|localdomain|onion)$/u.test(host)) issues.push('local')
  const rawPath = value.slice(value.indexOf('//') + 2 + authority.length).split(/[?#]/u)[0]
  if (/[^a-z0-9_./~-]|\/\/|(?:^|\/)\.{1,2}(?:\/|$)/iu.test(rawPath)) issues.push('path')
  if (url.port) issues.push('port')
  return { issues, host, port: url.port, path: url.pathname.replace(/\/$/u, '') }
}

export function inspectEndpoint(input) {
  exact(input, Object.hasOwn(input ?? {}, 'expected') ? ['endpoint', 'expected'] : ['endpoint'], 'ADDRESS_FIELDS')
  const found = parse(input.endpoint)
  const issues = found.issues
  if (Object.hasOwn(input, 'expected')) {
    const ref = parse(input.expected)
    if (ref.issues.some(k => blocked.has(k))) issues.push('baseline')
    else if (found.host) {
      if (found.host !== ref.host) issues.push('differentHost')
      if (found.port !== ref.port) issues.push('differentPort')
      if (found.path !== ref.path) issues.push('differentPath')
    }
  } else if (found.host) issues.push('unconfirmed')
  const status = issues.some(k => blocked.has(k)) ? 'blocked' : issues.length ? 'review' : 'same'
  return { status, issues, networkRequests: 0 }
}
