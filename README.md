<p align="center">
  <img src="assets/relaysignet.svg" width="86" height="86" alt="RelaySignet 印章">
</p>
<h1 align="center">RelaySignet</h1>
<p align="center"><strong>AI 中转隐私检查与模型回执核验</strong></p>
<p align="center">中转站提供公开回答，个人资料和私密追问留在本机。</p>
<p align="center">
  <a href="https://github.com/ehu66666y/RelaySignet/actions/workflows/ci.yml"><img src="https://github.com/ehu66666y/RelaySignet/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="docs/assets/edition.svg" alt="MIT · Node.js 24+ · 零 npm 依赖"></a>
</p>
<p align="center">
  <a href="docs/quickstart.md"><strong>快速开始</strong></a> ·
  <a href="docs/private-work.md"><strong>私密工作台</strong></a> ·
  <a href="https://github.com/ehu66666y/RelaySignet/releases/latest">下载</a> ·
  <a href="docs/subscription-pools.md"><strong>订阅池实测</strong></a> ·
  <a href="docs/README.md">完整文档</a> ·
  <a href="docs/faq.md">基础问答</a> ·
  <a href="docs/relay-internals.md">真实网关源码</a> ·
  <a href="docs/protocol.md">协议</a> ·
  <a href="docs/roadmap.md">路线图</a> ·
  <a href="README.en.md">English</a>
</p>

> [!IMPORTANT]
> **v0.2.0 可在站主掌握整个订阅账号时继续处理任务。** 独立工具可按用户明确选择发送一组固定的公开问题。私密正文不进入中转。需要理解任意私密上下文的自由对话依赖用户自己信任的离线模型。

## 站主能够下载全部记录，怎样继续用？

举例来说，你想知道内部订单系统为什么一直出现 `ETIMEDOUT`，但日志里有客户名、服务地址和项目代号。先让中转一次回答一组公开问题。在本机用日志选出对应解释、统计错误并生成排查简报。站主可以知道你取过整组资料，但从这份请求看不出你选了哪一题。

![公开问题先交给中转，收回全部答案，再在本机加入私人资料。](docs/assets/private-work.svg)

| 用法 | 中转站能看到 | 留在本机 |
| --- | --- | --- |
| 写通知、整理会议、摘录、报价、排查日志 | 全套固定问题与通用模板 | 姓名、原文、数字、日志、最终成稿 |
| 查阅整组问答 | 所有问题和所有答案 | 实际选择、追问与匹配结果 |
| 带回其他公开回答 | 你自行在站点问过的公开话题 | 后续的私人检索词和原句选择 |
| 私密自由对话 | 无需联系站点，可选用预取的通用步骤顺序 | 上下文和回答交给可信离线引擎 |

**本机对照实验** · 12 份不同私料，站点只观测到一种公开请求体。账号导出对 12 个私密标记均为零命中。普通直发对照能读到原文。关闭模拟站点后，12 份成稿和 6 个问答选择都能在本机完成。[实验过程与限制](docs/private-work.md#evidence) · [原始统计](docs/data/work.json) · [查看公开问题](examples/public-request.json)

如果必须让原厂模型阅读完整私料，而站主又能导出同一条记录，无法保证站主看不到原文。工作台不向远端提交脱敏草稿、可逆编码、原文哈希或私密追问。模板与本地检索能力有限，无法等价替代远端对任意原文的推理。

## 站主控制订阅池，给中转加密还有用吗？

**加密可以保护指定的转发过程，但站主可能从另一条路径读回原文。** RelaySignet 优先研究来源不透明、可能未获授权的订阅额度池。我们把客户端、普通宿主、工作程序和模拟上游分到四个本机进程，追踪提问、上下文、邮箱、模拟密钥和回复五类标记。

| 本机实验 | 实际观察 |
| --- | --- |
| 只加密出站，或密钥由普通宿主持有 | 出站 TLS 链路未检出标记，普通宿主处理过程中读到全部 5 类 |
| 只有用户端加密，原网关没有密文入口 | 原聊天接口拒绝密文，上游收到 0 次。程序没有降级重发 |
| 普通宿主只转密文，模拟上游关闭历史但保留导出 | 宿主接口未检出标记，站主从账号导出读到全部 5 类 |
| 在本机先替换邮箱和密钥 | 导出仍有提问、上下文和回复，语境仍可能暴露身份 |
| 模拟上游报 A 号，实际扣 B 号 | 观察签名仍有效。只有实验台事后查看模拟账本才发现差异 |

**25 个受控场景，0 次真实订阅调用。** 这些结果说明风险如何产生，不能证明任何真实号池可用、获准转售或足够保密。普通进程也无法抵御整机管理员读取内存。

[完整实验与复测方法](docs/subscription-pools.md) · [机器可读记录](docs/data/pool.json) · [订阅池调度源码](docs/relay-internals.md#pool-routing) · [账号端风险](docs/account.md)

## 模型名相同，回答也正确，还需要核对什么？

用户请求 `rs-text-1`，聊天窗口也显示 `rs-text-1`，回答与参考答案完全相同。怎么知道中间有没有换过模型？

在「回执实验室」选 **展示同名，上游换模**。这条合成回执的签名有效，但在上游请求和原始返回中，模型名都变了。

| 用户请求 | 发往模拟上游 | 上游原始返回 | 界面显示 | 结论 |
| --- | --- | --- | --- | --- |
| `rs-text-1` | `rs-text-small` | `rs-text-small` | `rs-text-1` | **标识不同**，行为对照仍一致 |

[查看模型名回写的真实代码](docs/relay-internals.md) · [离线复核这份样本](examples/README.md) · [模型标识为什么不能证明权重](docs/faq.md#model)

## 在本机运行

需要 [Node.js 24 或更高版本](https://nodejs.org/en/download)。无需 `npm install`、API 密钥或订阅账号。

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

打开终端给出的 `http://127.0.0.1:随机端口`。Windows 也可以双击 `RelaySignet.cmd`。选择「私密工作台」，先试内置示例，再用「导入中转回答」试用模拟回答。选择「订阅池验证」查看受控实验。用 `Ctrl+C` 停止服务。

<p align="center">
  <img src="docs/assets/work.png" alt="私密工作台。左侧填写虚构资料，右侧仅在本机生成寄送确认短信。" width="100%">
</p>

[在工作台使用中转回答](docs/private-work.md#start) · [私密自由对话](docs/private-work.md#chat) · [本地检查接口](docs/quickstart.md#guard) · [命令行](docs/quickstart.md#cli) · [核对发布包](docs/releases.md)

## 它检查什么

| 要弄清的问题 | 今天可以做什么 | 深入了解 |
| --- | --- | --- |
| 谁能看到正文 | 本机识别候选信息、手动遮盖、查看预览，按需加密保存 | [本地处理](docs/quickstart.md#editor) |
| 账号回看有风险时还能怎么用 | 领取通用模板和问答，本机处理私料。使用可信离线模型进行多轮对话 | [可用路径](docs/private-work.md) |
| 站主控制订阅池会怎样 | 对照入站密文、宿主持钥、TLS 出站、工作区副本、账号回看和隐蔽换号 | [25 项号池实验](docs/subscription-pools.md) |
| 站主还能不能从原厂回看 | 分开检查账号控制权、找回、设备、组织、历史、文件、导出、日志和云任务 | [账号风险](docs/account.md) |
| 连接是否可信 | 用一次性挑战、策略签名、会话公钥绑定模拟验证，检查换节点、过期、撤销与调试环境 | [信任边界](docs/architecture.md) |
| 模型或参数是否变化 | 核对四处模型名、系统提示、消息序列、推理强度、响应分片及转换 | [回执字段](docs/protocol.md) |
| 费用能否解释 | 用现有数字在本地复算站方账单。上游订阅消耗没有独立证据时仍显示未知 | [账单复算](docs/quickstart.md#bill) · [计费示例](docs/protocol.md#billing) |
| 回答表现是否一致 | 运行 5 类固定合成题，单独报告模型标识和回答命中数 | [数据、预算与局限](docs/evaluation.md) |

**隐私优先。** 即使模型、行为和费用全部一致，只要站方仍有找回或导出权限，隐私风险就保留。关闭训练、删除对话和不显示历史都不能替代账号隔离。

## 技术与架构

![真实文本只在本机处理。合成流程依次经过独立客户端、密文入口、模拟隔离程序与合成上游。](docs/assets/architecture.svg)

- **独立客户端** · 私密工作台与编辑器禁止页面发起数据连接。可选的公开下载器、回环检查代理与离线对话服务分别启动。公开下载器不读标准输入或会话。
- **合成中转** · 使用 Web Crypto 的 Ed25519、X25519、HKDF-SHA-256 和 AES-256-GCM。宿主接口接收密文和固定计量字段。可用 `--loopback` 复现两跳 HTTP 传输。
- **订阅池实验** · 用独立进程、临时证书、回环 TLS 1.3 和模拟权限视图对照谁能看到什么。开放的是固定实验场景，不能填入外部网关或真实账号。
- **独立复核** · 结合本机留存的信任根和请求记录，离线检查策略、证明、响应与结算签名。分享摘要不包含原文、会话标识、哈希和时间。
- **生产设计** · 未启用向真实站点转发私密原文的路径。生产 TEE、MPC-TLS、真实模型来源及账号隔离仍待独立验证。回执实验只用合成数据。

[架构详解](docs/architecture.md) · [站方接入契约](docs/operator.md) · [威胁模型](docs/threat-model.md) · [MPC-TLS 兼容性研究](docs/research.md)

## 复现实验

重新运行订阅池网络实验和全套测试需本机已有支持 `req -addext` 的 OpenSSL。Windows 标准位置的 Git for Windows 自带版本可用。查看快照、界面和基本回执实验无需 OpenSSL 命令行。

```sh
node bin/relaysignet.mjs work-test
node bin/relaysignet.mjs pool --scenario sealed-export
node bin/relaysignet.mjs pool --scenario slot-false
node bin/relaysignet.mjs demo --scenario alias --loopback --out my-run
node bin/relaysignet.mjs verify my-run/lab.receipt.json --trust my-run/local.trust.json
node bin/relaysignet.mjs share my-run/lab.receipt.json --trust my-run/local.trust.json
node --test
```

`my-run` 必须是新目录。请单独保管本机核对文件。若两份文件均来自同一不可信来源，验签只能说明二者一致。

| 试验场景 | 预期结果 |
| --- | --- |
| `debug`、`revoked`、`wrong-key`、`node-switch` | 发送前停止，请求密文计数为零 |
| `inject`、`shorten`、`downgrade` | 指明系统提示、上下文或推理强度的变化 |
| `overcharge`、`missing-usage` | 显示扣款差额，或标明证据不足 |
| `truncated`、`replay`、`bad-signature` | 拒绝交付回答，不自动重试 |

[25 个订阅池场景](docs/subscription-pools.md) · [29 个协议场景](docs/validation.md) · [公开样本](examples/README.md) · [版本清单](releases/catalog.json)

## 设计来源与整合

我们参考了 [Sub2API](https://github.com/Wei-Shaw/sub2api)、[New API](https://github.com/QuantumNous/new-api)、[CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) 和 [LiteLLM](https://github.com/BerriAI/litellm) 的实际请求链路，把模型映射、流式转换、账号调度与结算问题整理成可复现的实验。证明与验签设计借鉴了 [Trustee](https://github.com/confidential-containers/trustee)、[proof-of-observation](https://github.com/focuxdot/proof-of-observation) 和 [Cosign](https://github.com/sigstore/cosign)。

这些项目没有作为运行依赖打包。具体借鉴点、未集成部分和原始链接见[来源与致谢](docs/references.md)。

## 参与项目

[贡献指南](CONTRIBUTING.md) · [安全报告](SECURITY.md) · [更新记录](CHANGELOG.md) · [MIT 许可证](LICENSE)

请使用虚构样本复现问题。公开 Issue 中请勿粘贴真实对话、账号信息、令牌、未脱敏回执或本机核对文件。
