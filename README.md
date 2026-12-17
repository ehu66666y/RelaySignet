<p align="center">
  <img src="assets/relaysignet.svg" width="86" height="86" alt="RelaySignet 印章">
</p>
<h1 align="center">RelaySignet</h1>
<p align="center"><strong>AI 中转隐私检查与模型回执核验</strong></p>
<p align="center">发送前，弄清谁能读到内容。收到回答后，逐项核对模型、参数和费用。</p>
<p align="center">
  <a href="https://github.com/ehu66666y/RelaySignet/actions/workflows/ci.yml"><img src="https://github.com/ehu66666y/RelaySignet/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="docs/assets/edition.svg" alt="MIT · Node.js 24+ · 零 npm 依赖"></a>
</p>
<p align="center">
  <a href="docs/quickstart.md"><strong>快速开始</strong></a> ·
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
> **v0.1.0 仅在本地处理真实文本和手填账单。** 中转加密、模型核对和扣款模拟只使用合成数据。当前没有接通生产 TEE、MPC-TLS、第三方中转站或真实订阅账号。实验通过不会解锁外发。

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

打开终端给出的 `http://127.0.0.1:随机端口`。Windows 也可以双击 `RelaySignet.cmd`。默认显示虚构示例。选择「订阅池验证」查看全部受控实验。用 `Ctrl+C` 停止服务。

<p align="center">
  <img src="docs/assets/preflight.png" alt="发送前检查实机界面。左侧显示虚构姓名、电话、地址和邮箱的替换预览，右侧显示真实外发关闭与权限缺项。" width="100%">
</p>

[接入聊天客户端的本地检查接口](docs/quickstart.md#guard) · [纯命令行用法](docs/quickstart.md#cli) · [核对发布包](docs/releases.md)

## 它检查什么

| 要弄清的问题 | 今天可以做什么 | 深入了解 |
| --- | --- | --- |
| 谁能看到正文 | 本机识别候选信息、手动遮盖、查看预览，按需加密保存 | [本地处理](docs/quickstart.md#editor) |
| 站主控制订阅池会怎样 | 对照入站密文、宿主持钥、TLS 出站、工作区副本、账号回看和隐蔽换号 | [25 项号池实验](docs/subscription-pools.md) |
| 站主还能不能从原厂回看 | 分开检查账号控制权、找回、设备、组织、历史、文件、导出、日志和云任务 | [账号风险](docs/account.md) |
| 连接是否可信 | 用一次性挑战、策略签名、会话公钥绑定模拟验证，检查换节点、过期、撤销与调试环境 | [信任边界](docs/architecture.md) |
| 模型或参数是否变化 | 核对四处模型名、系统提示、消息序列、推理强度、响应分片及转换 | [回执字段](docs/protocol.md) |
| 费用能否解释 | 用现有数字在本地复算站方账单。上游订阅消耗没有独立证据时仍显示未知 | [账单复算](docs/quickstart.md#bill) · [计费示例](docs/protocol.md#billing) |
| 回答表现是否一致 | 运行 5 类固定合成题，单独报告模型标识和回答命中数 | [数据、预算与局限](docs/evaluation.md) |

**隐私优先。** 即使模型、行为和费用全部一致，只要站方仍有找回或导出权限，隐私风险就保留。关闭训练、删除对话和不显示历史都不能替代账号隔离。

## 技术与架构

![真实文本只在本机处理。合成流程依次经过独立客户端、密文入口、模拟隔离程序与合成上游。](docs/assets/architecture.svg)

- **独立客户端** · 浏览器本地检查和命令行共用规则。只读页面禁止网络连接，聊天客户端可单独启动带临时令牌的回环检查接口。
- **合成中转** · 使用 Web Crypto 的 Ed25519、X25519、HKDF-SHA-256 和 AES-256-GCM。宿主接口接收密文和固定计量字段。可用 `--loopback` 复现两跳 HTTP 传输。
- **订阅池实验** · 用独立进程、临时证书、回环 TLS 1.3 和模拟权限视图对照谁能看到什么。开放的是固定实验场景，不能填入外部网关或真实账号。
- **独立复核** · 结合本机留存的信任根和请求记录，离线检查策略、证明、响应与结算签名。分享摘要不包含原文、会话标识、哈希和时间。
- **生产设计** · 把所有接触明文的模块移进经验证的隔离区，再单独验证账号端权限。缺一项就停止。现阶段没有生产授权路径。

[架构详解](docs/architecture.md) · [站方接入契约](docs/operator.md) · [威胁模型](docs/threat-model.md) · [MPC-TLS 兼容性研究](docs/research.md)

## 复现实验

重新运行订阅池网络实验和全套测试需本机已有支持 `req -addext` 的 OpenSSL。Windows 标准位置的 Git for Windows 自带版本可用。查看快照、界面和基本回执实验无需 OpenSSL 命令行。

```sh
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
