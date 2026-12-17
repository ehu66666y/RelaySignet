<p align="center">
  <img src="assets/relaysignet.svg" width="86" height="86" alt="RelaySignet 印章">
</p>
<h1 align="center">RelaySignet</h1>
<p align="center"><strong>AI 中转隐私检查与模型回执核验</strong></p>
<p align="center">原厂读到完整代码后，站主还能从哪里看到它？</p>
<p align="center">
  <a href="https://github.com/ehu66666y/RelaySignet/actions/workflows/ci.yml"><img src="https://github.com/ehu66666y/RelaySignet/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="docs/assets/edition.svg" alt="MIT · Node.js 24+ · 零 npm 依赖"></a>
</p>
<p align="center">
  <a href="docs/quickstart.md"><strong>快速开始</strong></a> ·
  <a href="docs/alerts.md"><strong>隐私告警</strong></a> ·
  <a href="docs/native-inference.md"><strong>原厂推理研究</strong></a> ·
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
> **采用 RelaySignet、正确部署并通过用户端独立验证的 AI 中转站，可以大幅提升你对受保护线路的信任程度。**
>
> 信任来自可核对的连接证明、账号权限、签名回执与访问记录。仅凭站方展示图标或声明接入，无法证明全站安全。

**v0.4.0 · 隐私告警研究版**　目标是用户照常聊天、写代码，原厂模型读取完整输入，站方只负责授权和结算。无需本机模型，无须预设问题。当前提供本机协议实验、签名告警接收、账号导出核对和离线证明检查，尚未建立可供私密对话的生产线路。

## 站主读取正文或导出密文，我能马上知道吗？

**已接入的独立审计源一旦报告，用户端验签后立即弹出警告。** 访问申请、操作被拒、读取正文、导出密文和导出明文分别显示。导出加密副本不等于成功解密。

![用户端收到站主导出密文的签名事件，显示常驻警告和未读计数。截图来自本机演练。](docs/assets/privacy-alert.png)

[启动客户端](#start)后，点右上角「隐私告警 → 打开模拟站主窗口」，在新窗口选择「导出密文」。用户页无需刷新，原有输入不会被清除。默认仅使用虚构记录。

**没有警告不代表没有访问。** 站主私下复制流量、磁盘，或从未接入的原厂账号直接下载，可能完全没有可观测事件。用户端会区分未接入、失联和记录缺口。没有预置任何真实中转站的信任密钥。

[告警与应对](docs/alerts.md) · [运行账号回看实测](docs/alerts.md#lab) · [接入独立审计源](docs/alerts.md#integrate) · [告警延迟实测](docs/validation.md#alerts)

## 站主拿着订阅账号，能不能照常用原厂模型？

**服务器侧已有可行原型，账号侧要单独证明。** [基于 Sub2API 的公开实现](https://github.com/SipengXie2024/confidential-llm-router)将 TLS 终点移进硬件隔离区，原厂照常处理请求。若账号持有人还能通过历史、导出或管理接口取得同一份原文，转发加密无法阻止这次读取。账号所有权本身也不足以证明每种产品都能回看每次调用。

![两条独立路径。原始请求经受验证的隔离区交给原厂，账号持有人还可能从原厂直接读回副本。](docs/assets/native-flow.svg)

[原厂端点与功能对照](docs/native-inference.md#product) · [真实中转源码](docs/relay-internals.md#native) · [用自己的虚构请求复测](docs/native-audit.md) · [核验公开 Nitro 证明](docs/nitro.md)

### 同样的请求与回复，三种不同的账号结果

在本机用 Responses、Messages、Chat Completions 三种请求格式，分别传入代码、带上文追问、带调用 ID 的工具结果。每轮都从另一条连接用同一模拟账号查实时记录和导出。

| 模拟账号权限 | 客户端与模拟上游逐字节一致 | 普通历史条数 | 生成时可读、结束后可导出 |
| --- | --- | --- | --- |
| 持有人只能查用量 | 9 / 9 | 0 | 0 / 9 |
| 持有人可以查正文 | 9 / 9 | 0 | 9 / 9 |
| 从第二轮才开启查看 | 9 / 9 | 0 | 6 / 9，含首轮代码 |

第三组尤其值得注意。第一轮没有可导出的内容，第二轮为了正常推理重新带上了第一轮。**一次检查通过，不足以保护后续的整段对话。**

以上是四进程、双段 TLS 1.3 的可复现实验。宿主网络捕获未检出测试标记。普通进程无法抵挡机器管理员读取内存。三组权限由模拟源站实现，真实订阅调用与真实推理次数均为 0。[逐轮记录](docs/data/native.json) · [测量方法](docs/native-audit.md#worlds) · [为何不能以关闭历史代替账号隔离](docs/native-inference.md#proof)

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

<a id="start"></a>

## 在本机运行

需要 [Node.js 24 或更高版本](https://nodejs.org/en/download)。无需 `npm install`、API 密钥或订阅账号。

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

打开终端给出的 `http://127.0.0.1:随机端口`。Windows 也可以双击根目录的 `RelaySignet.cmd`。选择「订阅池验证 → 原文透传与导出核对」，切换账号权限。也可用随机标记在本机检查已获授权的测试导出。用 `Ctrl+C` 停止服务。

![原生 API 对照界面，第一轮无记录，到第二轮旧代码可被账号持有人读回。](docs/assets/native-header.png)

本机已有 OpenSSL 3.x 时可以直接运行下列实验。第一条会重新建立本机 TLS 连接，第二条离线检查一份公开历史证明。

```sh
node bin/relaysignet.mjs native
node bin/relaysignet.mjs nitro test/fixtures/nitro/aws_nitro_document.base64
```

[核对导出](docs/native-audit.md#markers) · [独立本机工作台](docs/private-work.md) · [本地检查接口](docs/quickstart.md#guard) · [命令行](docs/quickstart.md#cli) · [核对发布包](docs/releases.md)

## 它检查什么

| 要弄清的问题 | 今天可以做什么 | 深入了解 |
| --- | --- | --- |
| 谁能看到正文 | 本机识别候选信息、手动遮盖、查看预览，按需加密保存 | [本地处理](docs/quickstart.md#editor) |
| 原厂能否收到原文 | 原样运送自定义请求和原生流式事件，单独检查账号能否看见副本 | [原厂推理](docs/native-inference.md) |
| 哪些额外任务可在本机独立完成 | 领取通用模板和问答，本机处理私料。使用可信离线模型进行多轮对话 | [可用路径](docs/private-work.md) |
| 站主控制订阅池会怎样 | 对照入站密文、宿主持钥、TLS 出站、工作区副本、账号回看和隐蔽换号 | [25 项号池实验](docs/subscription-pools.md) |
| 站主读取或导出后能否通知我 | 独立签名源、常驻警告、未读清单、心跳及缺口检查 | [隐私告警](docs/alerts.md) |
| 站主还能不能从原厂回看 | 分开检查账号控制权、找回、设备、组织、历史、文件、导出、日志和云任务 | [账号风险](docs/account.md) |
| 连接是否可信 | 用一次性挑战、策略签名、会话公钥绑定模拟验证，检查换节点、过期、撤销与调试环境 | [信任边界](docs/architecture.md) |
| 模型或参数是否变化 | 核对四处模型名、系统提示、消息序列、推理强度、响应分片及转换 | [回执字段](docs/protocol.md) |
| 费用能否解释 | 用现有数字在本地复算站方账单。上游订阅消耗没有独立证据时仍显示未知 | [账单复算](docs/quickstart.md#bill) · [计费示例](docs/protocol.md#billing) |
| 回答表现是否一致 | 运行 5 类固定合成题，单独报告模型标识和回答命中数 | [数据、预算与局限](docs/evaluation.md) |

**隐私优先。** 即使模型、行为和费用全部一致，只要站方仍有找回或导出权限，隐私风险就保留。关闭训练、删除对话和不显示历史都不能替代账号隔离。

## 技术与架构

![基础回执实验的离线流程。合成流程依次经过独立客户端、密文入口、模拟隔离程序与合成上游。](docs/assets/architecture.svg)

- **原生请求** · 独立测量入口和出口 TLS、流式首段、调用与结果关联、账号第二会话和逐字节完整性。公开 API 文档、真实网关实现、本机模拟结果分别归档。
- **访问告警** · 独立公钥核对 Ed25519 签名、用户通道、本次挑战和事件顺序。专用 Web Worker 只订阅本机元数据与确认已读。
- **独立客户端** · 私密工作台与编辑器主页面禁止发起数据连接。可选的公开下载器、回环检查代理与离线对话服务分别启动。公开下载器不读标准输入或会话。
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

这些项目没有作为运行依赖打包。原文转发研究尤其参考 [Confidential LLM Router](https://github.com/SipengXie2024/confidential-llm-router) 与 [AEGIS 论文](https://arxiv.org/abs/2606.16358)。具体借鉴点和未集成部分见[来源与致谢](docs/references.md)。项目代码使用 MIT，随附的[公开 Nitro 测试样本](test/fixtures/nitro/README.md)单独遵照 Apache 2.0。

## 参与项目

[贡献指南](CONTRIBUTING.md) · [安全报告](SECURITY.md) · [更新记录](CHANGELOG.md) · [MIT 许可证](LICENSE)

请使用虚构样本复现问题。公开 Issue 中请勿粘贴真实对话、账号信息、令牌、未脱敏回执或本机核对文件。
