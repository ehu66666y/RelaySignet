[首页](../README.md) / [完整文档](README.md) / 使用指南

# 三分钟上手

需要 Node.js 24+。用 `node -v` 检查版本。内置任务只需 Node.js 和浏览器，无需注册、遥测或 API 密钥。可选的公开模板下载器与离线模型对话另有前提。

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

也可以从 [GitHub Releases](https://github.com/ehu66666y/RelaySignet/releases) 下载源码压缩包，按[发布说明](releases.md)复核，解压后在包含 `package.json` 的目录运行最后一条命令。

打开终端显示的本机 HTTP 地址。默认端口随机分配，服务只监听 `127.0.0.1`。停止时在终端按 `Ctrl+C`。Windows 也可双击根目录的 `RelaySignet.cmd`，它会查找本机 Node.js 并尝试打开默认浏览器。不要把本机服务放到公网反向代理后，也不要从站主提供的同名网页输入私人内容。

## 核对一次模型指纹

打开「模型指纹」，默认对比 GPT-5.4 的参考分布和 GPT-5.4 mini 的公开留出回答。点任意色格，查看两组回答的出现次数。把下方公开样本标签换成与声明相同的版本，再点击「核对行为指纹」。公开回放免费、离线。

也可以从「回执实验室」或「离线验签」进入。回执说明一次中转中观察到的标识，指纹检查另一批公开题。实测自己的线路时，先阅读[采样与计费说明](fingerprint.md#sample)。[查看完整结果与误判](fingerprint.md#results)

## 查看安全指南，检查中转地址与排障日志

在「发送前检查」点「隐私与安全指南」。可搜索 Cookie、账号回看、工具调用等问题，点每一行看影响、现有措施和操作建议。桌面侧栏或手机下拉菜单可按主题筛选。

在右侧点「核对中转地址 → 试试相似域名」，比较域名、有效端口和路径。回到编辑器，粘贴一份虚构日志，补遮后选「保存遮盖稿」。核对要保存的内容，再下载纯文本。需要原稿时请使用「加密保存」。[详细示例](safety-checks.md) · [问题目录](security.md)

## 先试一次导出警告

1. 点击顶部铃铛「隐私告警」，再打开「模拟站主窗口」。两个窗口并排放好，用户页可以关掉告警中心继续编辑。
2. 在模拟站主窗口点「导出密文」。浏览器会下载一条随机生成的加密记录，用户页应立即显示红色警告。点「查看详情」可核对时间、短编号和未读状态。
3. 再点「暂停心跳」，约 12 秒后应看到「审计源失联」。点「恢复心跳」后原有记录仍在。

页面默认只监测虚构记录。真实接入需要[独立审计源和本机公钥配置](alerts.md#integrate)。若要看同一模拟订阅账号如何读取完整对话，请运行[账号访问演练](alerts.md#lab)。

## 先看完整对话经过网关会发生什么

选择「查看原文透传实验」，切换三种接口和三种账号状态。注意第一轮无法读回时，第二轮的上下文仍可能带回第一轮的代码。下方可在本机用随机标记检查已获授权的测试导出。只显示匹配类型，未命中保留未知。

本机已有 OpenSSL 3.x 时可以用 `node bin/relaysignet.mjs native` 复测。也可[直接传入自己写的虚构请求](native-audit.md)。这个实验无需本机模型，模拟上游只发协议事件。[实际目标与边界](native-inference.md)

## 可选的独立工作台

选「私密工作台」用虚构数据试写通知、整理会议、重点摘录、核对报价或分析日志。「查阅问答」可在本机选择一份通用答案，或在其他公开回答里查找相关原句。先试内置资料，不需要网关。想使用中转模型，可单独取回整套通用答案。[操作步骤及边界](private-work.md#start)

任意私密问题需要可信离线引擎时，使用[独立对话服务](private-work.md#chat)。它和只输出检查统计的 `guard` 分开运行。不要把真实中转地址填成离线引擎。

<a id="editor"></a>

## 1. 检查一段文字

1. 保留默认示例，核对姓名、手机、地址和邮箱四个标记。切换「本地还原」观察原文，页面不会生成链接或运行工具。
2. 选中一段没被识别的项目名，点击「遮盖选中文字」。可以撤销最后一次手动标记。原文编辑后旧范围会清除，请重新复核。
3. 在「账号权限」选择额度来源、真实产品和账号控制者，分别填写八项站方权限。更换来源、产品或归属时，八项答案全部重置。
4. 如需留存，选「加密保存」。使用至少 12 个字符的独立长口令，下载 `.rsafe` 文件。它只包含加密原文，不包含口令、自查结果和手动标记。丢失口令无法恢复。用「打开密文」可以在本机恢复并重新检查。

只支持单段最多 32 KiB 的纯文本，按 UTF-8 字节计算。内置规则可能漏掉叙事中的人物、方言、谐音、拆分字符和多个字段拼成的身份线索。优先用私密工作台在本机处理，勿将替换预览当作安全的外发稿。

![检查窗口中的虚构资料](assets/preflight.png)

## 2. 观察一次中转差异

先打开「订阅池验证」，在“宿主持钥”“密文与导出”“上游报错账号”之间切换。这里可以看到网络传输、解密位置、上游留存和实际扣费对象的区别。快照来自[本机四进程实验](subscription-pools.md)，不依赖真实平台。若已安装 OpenSSL，可以用以下命令复测其中一项：

```sh
node bin/relaysignet.mjs pool --scenario sealed-export
```

打开「回执实验室」，选择“展示同名，上游换模”和“代码”，点击「生成并核对回执」。先看模型四个标识，再看回答、费用和签名，三者不会相互抵消。换用“调试环境”，页面应在发送前停止，下载选项消失。

成功后可另存合成回执和本机核对文件。在「离线验签」分别选择这两份文件。分享时请用「脱敏摘要」，它只保留固定枚举，不能代替签名证据。也可以下载仓库中的[公开样本](../examples/README.md)练习。

<a id="guard"></a>

## 3. 让聊天客户端只做本地检查

在另一个交互式终端启动独立进程：

```sh
node bin/relaysignet.mjs guard
```

| 客户端设置 | 填写内容 |
| --- | --- |
| Base URL | 终端打印的 `http://127.0.0.1:端口/v1` |
| API key | 本次终端显示的临时本地令牌。不要填真实上游密钥 |
| 模型 | `relaysignet-local` |
| 响应 | 关闭流式、工具、联网、文件、自动标题与失败后切换服务 |

接口只接受带 Bearer 的本地非浏览器客户端。`GET /v1/models` 只列出本地检查器。`POST /v1/chat/completions` 使用以下子集：

```json
{
  "model": "relaysignet-local",
  "messages": [{"role": "user", "content": "联系人：林小满，邮箱 demo@example.invalid。"}],
  "stream": false,
  "store": false
}
```

返回一条本地统计，例如“发现 2 处候选信息”。没有模型回答。`stream` 和 `store` 可省略，出现时只能为 `false`。消息最多 64 条，角色限 `system/developer/user/assistant`，内容只能为非空字符串。合并文本最多 32 KiB，请求体最多 64 KiB。附件、工具结果、其他模型和未支持字段整条拒绝。客户端若强制额外参数，会收到错误。

自动化启动时可通过已有的本地秘密管理方式把 32–128 位随机 Base64URL 字符串放入进程环境变量 `RELAYSIGNET_LOCAL_TOKEN`，此时不会打印令牌。没有交互式终端又未提供令牌时拒绝启动。不要把令牌写进仓库、URL 或命令历史。

**边界**　RelaySignet 只能约束发给它的调用。聊天软件自己的遥测、云同步、历史和备用线路仍需单独检查。如需最少的参与者，直接使用本地界面。

<a id="bill"></a>

## 4. 复算已有的站方账单

在「回执实验室」右上角打开「复算已有账单」，只输入数字。关闭窗口会清空表单。可以用[虚构账单](../examples/statement.json)练习。

| 项目 | 口径 |
| --- | --- |
| 用量 | 总输入含缓存输入。输出为单列，三项均用非负整数。没有缓存时把缓存用量和缓存价格都填 0 |
| 单价 | 同币种每百万 token 的价格，最多 6 位小数。支持 USD 和 CNY，不换汇 |
| 扣款 | 站方报告实际扣除的金额，最多 12 位小数 |
| 舍入 | 默认保留精确值，或按已知规则将总价一次四舍五入到 2、4、6、8 位 |
| 缺项 | 界面留空，JSON 填 `null`。不能把未知量默认补成 0 |

样本的普通输入是 100,000 − 20,000 = 80,000。普通输入、缓存和输出三项金额分别为 0.2、0.005、0.016 美元。合计 0.221 美元，站方报告扣款 0.241 美元，相差 0.02 美元。

支持从标准输入复算。PowerShell 7 示例：

```powershell
Get-Content -Raw -Encoding utf8 examples/statement.json | node bin/relaysignet.mjs bill
```

POSIX shell 示例：

```sh
node bin/relaysignet.mjs bill < examples/statement.json
```

价格与扣款使用十进制字符串。内部按 10 的负 12 次方货币单位做整数运算，不在每一行提前舍入。结果只说明给定数字是否一致。若有额外服务费、阶梯价、汇率、缓存写入、不同订阅倍率或最低消费，先确认口径。**站方售出的 token 金额不能倒推出订阅池月费、上游实际消耗或授权。**

<a id="cli"></a>

## 5. 命令行和脚本

```sh
node bin/relaysignet.mjs --help
node bin/relaysignet.mjs probe
node bin/relaysignet.mjs list
node bin/public-kit.mjs
node bin/relaysignet.mjs work-test
node bin/relaysignet.mjs demo --scenario overcharge --sample chinese --out my-ledger
node bin/relaysignet.mjs verify my-ledger/lab.receipt.json --trust my-ledger/local.trust.json
node bin/relaysignet.mjs share my-ledger/lab.receipt.json --trust my-ledger/local.trust.json
node bin/relaysignet.mjs bench --rounds 1 --budget 50000
```

`--out` 创建新目录，已有路径拒绝覆盖。`--loopback` 让合成请求实际走两跳回环 HTTP，默认只在进程内交换。`serve` 和 `guard` 支持 `--port`，端口占用时停止。

用 PowerShell 7 读取本地文件，例子只用公开样本：

```powershell
Get-Content -Raw -Encoding utf8 examples/text.txt | node bin/relaysignet.mjs scan
Get-Content -Raw -Encoding utf8 examples/private-quote.json | node bin/relaysignet.mjs work --task quote --kit examples/public-kit.json --show
Get-Content -Raw -Encoding utf8 examples/account.json | node bin/relaysignet.mjs account
```

在 POSIX shell 中使用标准输入：

```sh
node bin/relaysignet.mjs scan < examples/text.txt
node bin/relaysignet.mjs account < examples/account.json
```

默认 `scan` 只返回候选计数和警告。`--preview` 会输出未被遮盖的原始片段，`work --show` 输出成稿，`consult --show` 从包含 `question` 和 `reference` 字符串的 JSON 中返回匹配原句。仅在自己控制的终端使用。真实文本不要写进命令行参数或共享终端日志。

退出码 `0` 表示完成检查，`2` 表示输入拒绝、核验失败或启动错误。成功完成核验仍可能发现模型不符或多扣费用，自动化必须分别读取 `model`、`parameters`、`billing.status` 和 `behavior`。

## 常见故障

| 现象 | 处理 |
| --- | --- |
| 浏览器缺少 Ed25519 或 X25519 | 使用近期浏览器打开服务打印的回环地址，或使用 Node.js 24+ 命令行 |
| Windows 中 npm 脚本提示找不到 node | 在 PowerShell 直接使用 `node bin/relaysignet.mjs serve`、`node --test` 和 `node scripts/check.mjs`，不用修改全局 PATH |
| `OUTPUT_EXISTS` | 为新实验换一个空闲目录名。旧回执会保留 |
| `POLICY_SIGNATURE` | 核对本机检查文件是否与这次实验配对，禁止直接接受陌生公钥 |
| `NON_CANONICAL_JSON` | 使用原始下载文件。格式化和二次序列化可能改变编码 |
| `CLOCK_MISMATCH` | 检查系统时间和文件来源，不要关闭时间校验 |
| `AUTH_REQUIRED` | 检查临时令牌与当前 guard 进程是否匹配。浏览器请求不能访问该接口 |

继续阅读 [基础问答](faq.md) · [权限字段](account.md) · [协议细节](protocol.md)
