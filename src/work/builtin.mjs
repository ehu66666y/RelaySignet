import { validateKit } from './public.mjs'

// A complete offline option, also a reference answer to the public prompt.
export const builtin = validateKit({
  delivery: '{{NAME}}，您好！请核对收件地址与联系电话。\n地址：{{ADDRESS}}\n电话：{{PHONE}}\n备注：{{NOTE}}\n如有变动，请及时告知。',
  update: '{{TO}}，您好！\n{{SUBJECT}}的时间已调整为{{WHEN}}。\n后续安排：{{NEXT}}\n如时间不便，请告知。感谢理解。',
  meeting: '会议纪要\n\n已定事项\n{{DECISIONS}}\n\n接下来要做的事\n{{ACTIONS}}\n\n风险与疑问\n{{RISKS}}\n\n补充记录\n{{OTHER}}',
  digest: '重点摘录\n{{POINTS}}\n\n待确认\n{{QUESTIONS}}',
  quote: '{{CLIENT}}，您好！\n本次报价如下。\n品名：{{ITEM}}\n数量：{{COUNT}}\n单价：{{PRICE}}\n合计：{{TOTAL}}\n请核对品名与数量。',
  trace: '日志复核\n\n错误分布\n{{GROUPS}}\n\n首条线索\n{{FIRST}}\n\n建议核实\n{{TIPS}}',
  plan: ['goal', 'evidence', 'options', 'check'],
  answers: [
    '分开记录建立连接、请求发完、首字节返回和传输结束的时间。连接前耗时先看解析与网络，连接后才慢再对照服务处理记录。',
    '先看服务返回的等待时间和用量窗口，区分并发过高与额度不足。暂停并行重试，确认请求能安全重复后再逐步恢复。',
    '记录程序启动时的工作目录，将相对路径展开为完整路径，逐段核对目录、文件名、大小写与挂载位置。',
    '先统一币种、计价单位和精度。把已缓存的输入从普通输入中扣掉，分别乘单价再相加，最后核对折扣与舍入。',
    '先说明受影响的交付物和新时间，再提出可先交付的部分与替代方案，最后约定下次更新进度的时间。',
    '把明确通过的事项写入决策栏，记录负责人和期限。对尚有分歧或缺少授权的事项，列出待确认人和确认时间。'
  ]
})
