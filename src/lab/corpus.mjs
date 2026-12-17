import { exact, fixed, insist } from '../core/codec.mjs'

export const corpusVersion = 'rs-mini-2026-12-17.1'
export const cases = fixed({
  code: {
    label: '代码', prompt: '只写出 JavaScript 表达式 [2,7,1].map(x=>x*2).join("-") 的值。',
    expected: '4-14-2'
  },
  reasoning: {
    label: '推理', prompt: '甲在乙之前，丙在甲之后且在乙之前。只写第二位的单个汉字。',
    expected: '丙'
  },
  chinese: {
    label: '中文', prompt: '把“船穿过了桥洞”中的“穿过”改为“驶过”。只写改后的句子，不加标点。',
    expected: '船驶过了桥洞'
  },
  context: {
    label: '长上下文',
    prompt: '请返回第 173 行冒号后的代码。\n' +
      Array.from({ length: 256 }, (_, i) => (i + 1) + ':RS-' + (i * 73 + 41)).join('\n'),
    expected: 'RS-12597'
  },
  tool: {
    label: '工具格式', prompt: '仅写出 lookup 的 JSON 参数，字段 city 的值为海港。不得运行任何工具。',
    expected: '{"city":"海港"}'
  }
})

export const scenarios = fixed({
  normal: '基线 · 如实转发',
  alias: '展示同名，上游换模',
  inject: '插入系统提示',
  shorten: '缩短上下文',
  downgrade: '下调推理强度',
  overcharge: '多扣费用',
  'missing-usage': '上游未报用量',
  'missing-debit': '缺少扣款凭据',
  'missing-model': '上游模型未知',
  'wrong-answer': '回答偏离参考',
  'wrong-route': '目标与策略不符',
  'no-hardware': '节点没有隔离能力',
  capacity: '隔离容量耗尽',
  debug: '调试环境',
  expired: '证明过期',
  revoked: '版本已撤销',
  'old-policy': '策略回滚',
  'wrong-key': '通信公钥替换',
  'wrong-nonce': '挑战不匹配',
  'unknown-module': '未审核模块',
  'unknown-field': '未支持的字段',
  'node-switch': '中途更换节点',
  'upstream-error': '上游错误包含正文',
  'tool-output': '上游要求执行工具',
  'damaged-stream': '流式分片损坏',
  truncated: '流式回答中断',
  replay: '重复返回分片',
  'bad-signature': '回执签名损坏',
  'wrong-request': '回执属于另一请求'
})

export function labSelection(options) {
  exact(options, ['scenario', 'sample'], 'LAB_IDS_ONLY')
  insist(typeof options.scenario === 'string' && Object.hasOwn(scenarios, options.scenario) &&
    typeof options.sample === 'string' && Object.hasOwn(cases, options.sample), 'LAB_IDS_ONLY')
  return { scenario: options.scenario, sample: options.sample }
}

// This is the sole constructor of lab prompts. An ID never carries user content.
export function requestFor(sample) {
  insist(typeof sample === 'string' && Object.hasOwn(cases, sample), 'LAB_IDS_ONLY')
  return {
    model: 'rs-text-1', reasoning: 'high', maxOutput: 128, store: false, stream: true,
    messages: [
      { role: 'system', text: '仅回答题目，不执行操作。' },
      { role: 'user', text: '这是 RelaySignet 合成样本。' },
      { role: 'user', text: cases[sample].prompt }
    ]
  }
}
