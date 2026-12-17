[返回项目首页](../README.md) · [English](../README.en.md)

# RelaySignet 文档

**隐私与安全**　[按问题查找风险和处置方法](security.md) · [核对中转地址](safety-checks.md#address) · [清理代码与日志](safety-checks.md#text) · [已经泄露怎么办](incident.md)。

**第一次使用**　先读[三分钟上手](quickstart.md)。如果只想知道“我的对话会不会被站主看到”，直接看[基础问答](faq.md)和[账号回看风险](account.md)。

**隐私告警**　[查看导出密文的提醒](alerts.md) · [复测模拟账号回看](alerts.md#lab) · [接入独立签名源](alerts.md#integrate) · [延迟与漏报边界](validation.md#alerts)。

**核心场景**　[原厂完整推理与账号读权](native-inference.md) · [任意请求透传和账号导出复测](native-audit.md) · [隔离版中转源码](relay-internals.md#native) · [硬件证明检查](nitro.md) · [订阅池的 25 项对照](subscription-pools.md)。

| 你的问题 | 入口 | 能在这里找到什么 |
| --- | --- | --- |
| 中转返回的模型名可信到什么程度 | [模型指纹](fingerprint.md) · [留出验证](fingerprint.md#results) | 回放真实采样、导入自己的样本、识别难以区分的型号与已知误判 |
| 能否独立重建模型参考库 | [数据、许可与生成方式](../data/fingerprint/README.md) | 原始档案、题目哈希、拆分规则与统计结果 |
| 保留原厂推理需要本机模型吗 | [原厂端点对照](native-inference.md#product) | 账号读权、历史重放与各项工具的能力差距 |
| 怎么查自己的授权测试导出 | [离线核对](native-audit.md#markers) | 独立标记、阳性与混杂对照、未命中的限制 |
| 如何安装、接入本地聊天工具 | [使用指南](quickstart.md) | 图形界面、自查清单、回环接口、命令行 |
| 怎样继续使用中转而不交出私料 | [私密工作台](private-work.md) | 全量预取、选答、计算与本机推理 |
| 名词和能力边界怎么理解 | [基础问答](faq.md) | 中转、TLS、TEE、回执、费用、模型验真的限制 |
| 登录官方账号后还能看见什么 | [账号权限](account.md) | 自有号与共享号，网页、代码工具、云任务和商业 API |
| 站主有最高权限时还剩哪些风险 | [威胁模型](threat-model.md) | 保护对象、可见信息、信任假设和残留风险 |
| 真实网关在哪里解密、扣费 | [网关、隔离分支及官方客户端](relay-internals.md) | 固定提交、具体文件和行号、对应实验 |
| 如何避免在普通宿主接触明文 | [系统架构](architecture.md) | 控制数据、正文、策略、握手、回程 |
| 如何独立复核一次调用 | [协议与字段](protocol.md) · [样本](../examples/README.md) | 密钥、时间、流式完整性、单价与差额 |
| 如何查看既有站方账单的差额 | [本地复算](quickstart.md#bill) | 缓存、按百万计价、币种和舍入的核对口径 |
| 站方应如何适配 | [接入契约](operator.md) | 容量、独立入口、错误和重试、试点验收 |
| 如何判断质量是否稳定 | [测试资料与方法](evaluation.md) | 题源、预算、统计口径和对照限制 |
| 已实际测过什么 | [验证记录](validation.md) | 自动化、桌面浏览器、合成场景及未测范围 |
| 如何复核发布物 | [发布与撤销](releases.md) | 指纹、离线校验、策略和版本状态 |
| 下一阶段有哪些门槛 | [路线图](roadmap.md) · [硬件与 MPC-TLS 研究](research.md) | 需要谁配合、验证证据与退出条件 |
| 设计受哪些项目启发 | [设计来源与致谢](references.md) | 参考思路、实际实现和未集成项 |

## 源码入口

| 模块 | 关键代码 |
| --- | --- |
| 隐私与安全 | [目录来源](security.md) · [离线查询](../web/security.mjs) · [地址比对](../src/core/endpoint.mjs) · [出站地址检查](../src/local/public-dns.mjs) · [防护测试](../test/security.test.mjs) |
| 隐私告警 | [签名格式](../src/alerts/protocol.mjs) · [验签和记录](../src/alerts/monitor.mjs) · [独立接入](../src/local/observer.mjs) · [用户界面](../web/alerts.mjs) · [双窗口验收](../scripts/alerts-smoke.py) |
| 公开问题与本机处理 | [固定问题](../src/work/public.mjs) · [独立下载器](../bin/public-kit.mjs) · [生成](../src/work/compose.mjs) · [查阅](../src/work/reference.mjs) · [本机对话](../src/local/private-chat.mjs) |
| 站主管理全部记录 | [原文对照与导出复测](../src/pool/work-audit.mjs) · [机器可读记录](data/work.json) |
| 本地检查 | [编辑器](../web/editor.mjs) · [候选识别](../src/core/privacy.mjs) · [加密保存](../src/core/vault.mjs) |
| 权限决策 | [账号检查](../src/core/account.mjs) · [固定策略](../src/protocol/policy.mjs) |
| 合成中转 | [客户端](../src/lab/run.mjs) · [宿主](../src/lab/station.mjs) · [模拟工作区](../src/lab/worker.mjs) · [合成上游](../src/lab/upstream.mjs) |
| 号池实测 | [实验台](../src/pool/audit.mjs) · [进程边界](../src/pool/peers.mjs) · [模拟账号视图](../src/pool/provider.mjs) · [断言](../test/pool.test.mjs) |
| 复核 | [传输加密](../src/protocol/crypto.mjs) · [回执](../src/protocol/receipt.mjs) · [账务](../src/core/billing.mjs) |
| 实测 | [本地接口](../test/local.test.mjs) · [策略与回执](../test/protocol.test.mjs) · [隐私](../test/privacy.test.mjs) · [浏览器](../scripts/ui-smoke.py) |

发现隐私问题时请先阅读[安全报告方式](../SECURITY.md)，公开讨论只用合成内容。
