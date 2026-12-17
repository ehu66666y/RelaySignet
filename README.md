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

**中转站说用的是 GPT-5.4，回答也像它吗？** RelaySignet 把模型名、参数和收费写在一份核对报告里，再用独立的回答样本检查行为。你还可以在本机检查地址、清理日志、查看账号权限，接收经过验签的访问与导出提醒。

[模型指纹与实测](docs/fingerprint.md) · [隐私与安全指南](docs/security.md) · [费用复算](docs/quickstart.md#bill) · [收到告警后怎么办](docs/incident.md)

<a id="start"></a>

## 先试一次换模对照

准备 [Node.js 24+](https://nodejs.org/en/download)，[下载最新版](https://github.com/ehu66666y/RelaySignet/releases/latest)并解压。Windows 用户可以双击 `RelaySignet.cmd`。也可以从源码启动。

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

打开终端显示的本机地址，进入 **模型指纹 → 公开回放**。把声明设为 GPT-5.4，用 GPT-5.4 mini 的 192 次公开回答做对照。点击彩色格子，查看每个答案出现了几次。再将两边选成同一型号，比较结果。

指纹库由 [PAMELA 公开采集记录](https://doi.org/10.5281/zenodo.21278557)整理而来，收录 **148 个模型标签、4 种语言、32 组问题**。公开回放在本机运行。也可以[采集获授权线路的样本](docs/fingerprint.md#sample)，或[与自己的可信参考端比较](docs/fingerprint.md#pair)。

[查看实际界面](docs/assets/fingerprint.png) · [逐项验证结果](docs/fingerprint.md#results) · [数据及许可](data/fingerprint/README.md)

## 从发送前到结算后

| 场景 | 你可以核对什么 | 操作指南 |
| --- | --- | --- |
| 换一家中转站 | 比对域名、端口与路径，检查谁控制上游账号、找回邮箱及历史导出 | [地址检查](docs/safety-checks.md) · [账号权限](docs/account.md) |
| 提交代码或排障工单 | 识别个人信息、密钥、Cookie 和临时链接，保存遮盖稿或加密原稿 | [日志清理](docs/safety-checks.md#text) · [本机保存](docs/quickstart.md#editor) |
| 怀疑模型被换 | 对照回执中的请求、转发、返回和展示标识，查看提示词、上下文及参数变化，再独立核对行为指纹 | [验签示例](examples/README.md) · [指纹报告](docs/fingerprint.md#report) |
| 账单超出预期 | 按用量、缓存、倍率和单价复算，列出报价与实扣的差额 | [账单复算](docs/quickstart.md#bill) |
| 发现异常访问 | 独立审计源报告后，客户端立即验签并提醒。可区分访问申请、拒绝、正文读取、密文及明文导出 | [双窗口演练](docs/alerts.md#try) · [接入审计源](docs/alerts.md#integrate) |

[隐私与安全指南](docs/security.md)按请求经过的环节整理了 **9 类 63 项问题**。在客户端打开「安全指南」，可以直接搜索共享缓存、文件留存、工具权限或备份等风险及处理步骤。

## 三种证据怎样汇合

![独立客户端分别查看访问告警、回执差异和模型行为。](docs/assets/overview.svg)

- **访问记录**由客户端核对 Ed25519 签名、用户通道和会话序号。独立审计源失联或事件缺失时也会提示。
- **请求回执**可离线验签。本机实验用 TLS 重放 Responses、Messages 和 Chat Completions，对照网关、订阅账号与导出文件能看到的内容。
- **行为指纹**按题比较回答频次，用置换检验衡量差异。报告分别列出声明模型、相近候选与容易混淆的情况。

[系统架构](docs/architecture.md) · [原生请求实验](docs/native-audit.md) · [硬件证明核验](docs/nitro.md) · [完整验证记录](docs/validation.md)

## 继续使用或参与开发

- **日常使用**　[常见问题](docs/faq.md) · [本机代理](docs/quickstart.md#guard) · [私密工作台](docs/private-work.md) · [风险目录](docs/security.md)
- **站方接入**　[接口规范](docs/operator.md) · [告警协议](docs/alerts.md#wire) · [订阅池权限](docs/subscription-pools.md) · [事件处置](docs/incident.md)
- **独立复核**　[真实网关源码分析](docs/relay-internals.md) · [重建指纹库](data/fingerprint/README.md) · [核验发布包](docs/releases.md) · [贡献指南](CONTRIBUTING.md)

中转实验借鉴了 [Sub2API](https://github.com/Wei-Shaw/sub2api) 的账户调度、[New API](https://github.com/QuantumNous/new-api) 的模型映射和 [LiteLLM](https://github.com/BerriAI/litellm) 的网关钩子。行为指纹采用 [Tomáš Bruckner 的多语言探测思路](https://arxiv.org/abs/2607.10252)，在本项目独立实现比较和复测。[设计来源与致谢](docs/references.md)

[更新记录](CHANGELOG.md) · [安全报告](SECURITY.md) · [MIT 软件许可](LICENSE) · [指纹数据 CC BY 4.0](data/fingerprint/README.md) · [其他样本许可](test/fixtures/nitro/README.md)
