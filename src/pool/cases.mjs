import { fixed, insist } from '../core/codec.mjs'

// Only names in this table can enter the wire lab. No user-supplied prompts,
// credentials, targets or executable adapters, even in the exposure controls.
export const experiments = fixed({
  ordinary: { label: '常规中转 · 宿主解析正文', mode: 'plain', retained: 'none' },
  outbound: { label: '只保护出站 · 返回仍经宿主解析', mode: 'plain', retained: 'exports' },
  'host-key': { label: '有密文，但解密钥归普通宿主', mode: 'host-key', retained: 'none' },
  'legacy-gateway': { label: '仅用户加密 · 原网关不识别', mode: 'sealed', retained: 'none', fault: 'legacy' },
  'worker-diagnostic': { label: '密文转发 · 工作进程泄露调试副本', mode: 'sealed', retained: 'none', diagnostic: true },
  'sealed-unknown': { label: '宿主只转密文 · 查不到记录', mode: 'sealed', retained: 'none' },
  'sealed-history': { label: '密文中转 · 站主能看历史', mode: 'sealed', retained: 'history' },
  'sealed-export': { label: '历史关闭 · 导出仍有副本', mode: 'sealed', retained: 'exports' },
  'sealed-admin': { label: '个人页为空 · 组织端能回看', mode: 'sealed', retained: 'admin' },
  'sealed-recovery': { label: '站主掌握找回权', mode: 'sealed', retained: 'recovery' },
  'sealed-device': { label: '站主保留另一登录设备', mode: 'sealed', retained: 'device' },
  'sealed-monitor': { label: '厂商有留存 · 站主权限不足', mode: 'sealed', retained: 'monitor' },
  'sealed-mask': { label: '本地替换后仍残留语境线索', mode: 'sealed', retained: 'exports', mask: true },
  'sealed-short': { label: '没有已知敏感格式的短句', mode: 'sealed', retained: 'none', short: true },
  'assigned-changed': { label: '发送前调换账号', mode: 'sealed', retained: 'none', fault: 'before' },
  'late-change': { label: '封装后宿主换号', mode: 'sealed', retained: 'none', fault: 'late' },
  'provider-change': { label: '上游收件后才报告异号', mode: 'sealed', retained: 'exports', fault: 'provider' },
  'slot-hidden-a': { label: '实际使用 A · 上游不报账号', mode: 'sealed', retained: 'none', fault: 'hideA' },
  'slot-hidden-b': { label: '实际使用 B · 上游不报账号', mode: 'sealed', retained: 'none', fault: 'hideB' },
  'slot-false': { label: '实际使用 B · 上游仍报 A', mode: 'sealed', retained: 'exports', fault: 'falseA' },
  'quota-exhausted': { label: '额度耗尽 · 禁止换号重放', mode: 'sealed', retained: 'none', fault: 'quota' },
  'invalid-certificate': { label: '上游证书名称不符', mode: 'sealed', retained: 'none', fault: 'certificate' },
  'error-body': { label: '上游错误回显正文', mode: 'sealed', retained: 'none', fault: 'error' },
  'unproved-node': { label: '池中混有未获准节点', mode: 'sealed', retained: 'none', fault: 'node' },
  'private-stop': { label: '真实外发策略 · 共享订阅池', mode: 'blocked', retained: 'none' }
})

export const surfaces = fixed(['history', 'exports', 'admin', 'recovery', 'device'])
export const originName = 'origin.relaysignet.invalid'
export const poolMode = 'rs-pool-synthetic.v1'
export function pickExperiment(id) {
  insist(typeof id === 'string' && Object.hasOwn(experiments, id), 'POOL_IDS_ONLY')
  return experiments[id]
}
