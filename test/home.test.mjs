import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { checkHome, checkRewrite } from '../scripts/review-home.mjs'
import { readGuide } from '../src/core/guide.mjs'

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8')

test('a release needs revised body copy, not just additions, rearrangement or badge changes', () => {
  const banner = '<p>RelaySignet</p>\n> **Opening statement**\n'
  const a = 'Compare a signed receipt in the local client. [Details](docs/protocol.md)\n'
  const b = '用合成账号做三轮对照，比较上游使用的参数。\n'
  const old = banner + a + b
  for (const next of [old, old + 'New section', banner + '发布变更\n' + a + b,
    banner + a + 'More text.\n' + b, banner + b + a, old.replace('Details](', 'Details](new-'),
    old.replace('RelaySignet', 'Release'), banner + a, old.replace('三轮', '三轮！')]) {
    assert.throws(() => checkRewrite(old, next, 'README.md'), /revise existing/u)
  }
  checkRewrite(old, banner + a + '核查模型标识、系统提示、推理强度和实际扣款。', 'README.md')
})

test('GitHub and the offline guide share topics and counts, including the four scopes', () => {
  const src = read('docs/security.md')
  const guide = readGuide(src)
  assert.deepEqual(new Set(guide.sections.flatMap(g => g.rows.map(r => r.method))), new Set(guide.methods))
  for (const name of ['README.md', 'README.en.md']) checkHome(name, read(name), guide)
  assert.throws(() => checkHome('README.md', '1 类 1000 项问题\n' + read('README.md'), guide))
  for (const bad of [src.replace('| 本机防护 |', '| 虚假承诺 |'), src.replace('| 可能发生什么 |', '| 问题 |'),
    src.replace('相似域名与错误 Base URL', '<a>'), src.replace('相似域名与错误 Base URL', '明文入口与证书')]) {
    assert.throws(() => readGuide(bad))
  }
})
