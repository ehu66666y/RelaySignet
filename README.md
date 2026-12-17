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

发送前，RelaySignet 帮你检查中转地址和敏感内容。收到回答后，你可以用签名回执核对模型标识、参数和费用。独立审计源报告站主读取正文或导出记录时，客户端会立即验签并提醒。

[隐私与安全指南](docs/security.md)收录 **9 类 63 项问题**。从一条报错里的 Cookie，到共享订阅账号能否回看代码，每项都有检查方法或处理建议。

<a id="start"></a>

## 先在自己的设备上试一次

需要 [Node.js 24+](https://nodejs.org/en/download)。[下载最新版](https://github.com/ehu66666y/RelaySignet/releases/latest)并解压，Windows 用户可双击 `RelaySignet.cmd`。也可以从源码启动。

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

打开终端显示的本机地址，选一个场景上手。

- **发工单前清理日志**　打开「发送前检查」，粘贴示例报错，选中要补遮的文字，点「保存遮盖稿」核对副本。[示例与操作](docs/safety-checks.md#text)
- **换一家中转站**　点「核对中转地址」，试试相似域名，再到「账号权限」核对找回、历史、文件和导出。[地址比对](docs/safety-checks.md#address) · [账号检查](docs/account.md)
- **看一次导出警告**　打开右上角「隐私告警」，在模拟站主窗口点「导出密文」，观察用户页的常驻提醒。[双窗口演练](docs/alerts.md#try)

## 一次中转，哪些地方可以核对

| 你想知道什么 | RelaySignet 提供什么 | 入口 |
| --- | --- | --- |
| 发送出去的内容里有什么 | 标出个人信息、密钥、Cookie、用户目录与签名链接，提示嵌入图片和工具指令 | [本机检查](docs/safety-checks.md) · [加密保存](docs/quickstart.md#editor) |
| 站主能从哪里读回代码 | 按权限对照实时读取、历史和导出，在本机检查授权测试文件中的随机标记 | [共享订阅池](docs/subscription-pools.md) · [复测导出](docs/native-audit.md#markers) |
| 模型、提示词或参数变了吗 | 离线验签，对照请求、上游标识和页面显示，逐项列出提示、上下文和推理参数差异 | [验签样本](examples/README.md) · [回执字段](docs/protocol.md) |
| 实际扣款与报价一致吗 | 分开列出用量、单价、缓存、倍率和实扣金额，逐项复算差额 | [账单复算](docs/quickstart.md#bill) |
| 谁申请、读取或导出了数据 | 区分申请、拒绝、明文读取、密文导出和明文导出，提示审计中断与记录缺口 | [告警接入](docs/alerts.md#integrate) · [应急步骤](docs/incident.md) |

## 工作原理

![用户在本机检查文本和地址。客户端独立验证审计源的签名事件，从本机中转实验取得回执并核对模型和费用。](docs/assets/overview.svg)

**独立客户端**用本机规则检查文本和配置，使用 AES-GCM 保存加密原稿。**签名告警**用 Ed25519 核对事件来源、用户通道与会话。**中转实验**用本机 TLS 连接重放 Responses、Messages 和 Chat Completions 请求，对比不同账号权限下的可见内容。

[架构与信任边界](docs/architecture.md) · [原生请求实验](docs/native-audit.md) · [硬件证明核验](docs/nitro.md) · [模型对照方法](docs/evaluation.md) · [测试记录](docs/validation.md)

## 深入了解与参与

- **使用者**　[基础问答](docs/faq.md) · [本机代理](docs/quickstart.md#guard) · [私密工作台](docs/private-work.md) · [风险目录](docs/security.md)
- **运营者**　[站方接入](docs/operator.md) · [独立审计](docs/alerts.md#wire) · [账号权限](docs/account.md) · [事故处置](docs/incident.md)
- **开发者**　[真实网关源码分析](docs/relay-internals.md) · [威胁模型](docs/threat-model.md) · [核对发布包](docs/releases.md) · [贡献指南](CONTRIBUTING.md)

项目参考了 [Sub2API](https://github.com/Wei-Shaw/sub2api) 的账号调度、[New API](https://github.com/QuantumNous/new-api) 的模型映射和 [LiteLLM](https://github.com/BerriAI/litellm) 的网关钩子，将相应场景整理为可复现实验。[设计来源与致谢](docs/references.md)

[更新记录](CHANGELOG.md) · [安全报告](SECURITY.md) · [MIT 许可证](LICENSE) · [测试样本许可](test/fixtures/nitro/README.md)
