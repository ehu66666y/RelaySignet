import { exact, fixed, insist } from './codec.mjs'

// These are user observations, never authenticated account evidence.
export const axes = fixed({
  recovery: '账号找回与邮箱', sessions: '其他登录设备', admin: '组织管理员',
  history: '聊天历史与回复', files: '文件与附件', exports: '数据导出',
  logs: '日志与合规记录', cloud: '云任务与远程同步'
})

export const products = fixed({
  chatgpt: { label: 'ChatGPT 网页', note: '临时聊天、普通历史和文件库分别核查。关闭训练不等于清除记录。' },
  codex: { label: 'Codex 本地', note: '需分别核查设备、应用授权、响应存储及组织合规记录。' },
  'codex-cloud': { label: 'Codex 云任务', note: '云端执行环境、任务记录和组织权限需另行核查。' },
  claude: { label: 'Claude 网页', note: '团队与企业的无痕聊天仍可能出现在组织导出中。' },
  'claude-code': { label: 'Claude Code', note: '本机转录、远程会话、组织合规功能按实际启用情况检查。' },
  api: { label: '标准商业 API', note: '响应对象存储、服务商监控日志、组织读取权限分别判断。' },
  unknown: { label: '来源未确认', note: '先确认实际产品与上游账号，站内模型名不能证明来源。' }
})

export const owners = fixed({ station: '站主或共享号池', user: '用户自有', unknown: '归属不明' })
export const choices = fixed({ unknown: '无法确认', exposed: '站方可访问', declared: '自查未发现' })

export const sources = fixed({
  unknown: '额度来源无法核实', pool: '共享订阅额度池', unauthorized: '已知未获授权的转接',
  own: '本人订阅与本人授权', api: '商业 API 或获授权网关'
})

export function newAccount(product = 'unknown', owner = 'unknown', source = 'unknown') {
  return { product, owner, source, access: Object.fromEntries(Object.keys(axes).map(key => [key, 'unknown'])) }
}

// This is a self-report, never a legal or technical certification of the route.
export function assessSource(source) {
  insist(typeof source === 'string' && Object.hasOwn(sources, source), 'BAD_SOURCE')
  return {
    source, evidence: 'self-report-only', realPoolTest: 'not-performed',
    permission: source === 'unauthorized' ? 'reported-unauthorized' : 'unverified',
    risk: ['unauthorized', 'pool'].includes(source) ? 'risk' : 'unknown',
    privateSend: false
  }
}

export function assessAccount(account) {
  const hasSource = !!account && Object.hasOwn(account, 'source')
  exact(account, hasSource ? ['product', 'owner', 'source', 'access'] : ['product', 'owner', 'access'])
  if (hasSource) assessSource(account.source)
  const { product, owner, access } = account
  insist(typeof product === 'string' && typeof owner === 'string' &&
    Object.hasOwn(products, product) && Object.hasOwn(owners, owner), 'BAD_ACCOUNT')
  exact(access, Object.keys(axes))
  const exposed = []
  const unknown = []
  const declared = []
  for (const key of Object.keys(axes)) {
    const value = access[key]
    insist(typeof value === 'string' && Object.hasOwn(choices, value), 'BAD_ACCOUNT')
    if (value === 'exposed') exposed.push(key)
    else if (value === 'unknown') unknown.push(key)
    else declared.push(key)
  }
  const risk = owner === 'station' || exposed.length ? 'risk' :
    owner === 'unknown' || product === 'unknown' || unknown.length ? 'unknown' : 'unverified'
  return {
    product, owner, risk, exposed, unknown, declared,
    proof: 'none', privateSend: false,
    reason: risk === 'risk' ? 'ACCOUNT_RISK' : risk === 'unknown' ? 'ACCOUNT_UNKNOWN' : 'SELF_REPORT_ONLY',
    route: 'device-only', alternative: owner === 'user' ? 'review-direct' : 'public-kit-local-work'
  }
}

// No caller-supplied flag can enable a real data plane in this release.
export function preflight(account) {
  const result = assessAccount(account)
  const provenance = assessSource(account.source ?? 'unknown')
  return {
    account: result, provenance, destination: 'device-only', network: 'disabled',
    privacy: result.risk === 'risk' || provenance.risk === 'risk' ? 'risk' : 'unverified',
    isolation: 'no-production-trust', allowPrivate: false,
    continuation: { localTasks: true, localReferenceSearch: true, publicQuestion: 'fixed-separate-opt-in',
      privateChat: 'trusted-offline-engine-required', uploadPrivateText: false },
    reasons: [result.reason, provenance.risk === 'risk' ? 'UNTRUSTED_SOURCE' : 'SOURCE_UNVERIFIED',
      'NO_PRODUCTION_ATTESTATION'],
    metadataIfRelayed: ['account', 'ip', 'time', 'traffic-size', 'usage']
  }
}
