[首页](../README.md) / [完整文档](README.md) / 设计来源与致谢

# 采用了哪些思路

资料核对日期为 2026-12-17。项目自己编写了软件实现、本机合成实验题、SVG 标志与架构图。模型指纹另用下列获许可的题目和采集数据。没有打包其他中转项目的实现代码、模型权重或上游凭据。名称和链接用于指明来源，不代表合作或安全背书。

## 模型行为与指纹数据

| 来源 | 采用的内容 |
| --- | --- |
| [One Token Is Enough](https://arxiv.org/abs/2607.10252) | 多语言短答分布与 Jensen–Shannon 散度。另行实现分题置换检验和留出验证 |
| [Tomáš Bruckner，测量数据](https://doi.org/10.5281/zenodo.21278557) | CC BY 4.0。提取正式批次的部分逐次回答，规范化、编码、重新分组及评测 |
| [同一作者的配套软件](https://doi.org/10.5281/zenodo.21278793) | MIT。保留所选题目的原始系统提示和用户提示，用清单哈希确认对应关系 |
| [IRIS-audit](https://github.com/Photen/IRIS-audit) | 对照少量路由混用的研究问题。未分发其受非商业条件限制的程序或数据 |

[本仓库数据变更说明、许可和重建命令](../data/fingerprint/README.md) · [逐型号实测](data/fingerprint-evaluation.json)

## 原文透传和独立取证

| 来源 | 本项目采用的思路 | 尚未验证 |
| --- | --- | --- |
| [AEGIS 预印本](https://arxiv.org/abs/2606.16358) 与 [Confidential LLM Router](https://github.com/SipengXie2024/confidential-llm-router/tree/29720fb69528f8e0c9fffcd775d32eb37a9722f4) | 将可信正文转发与普通调度分开，保持应用字节，固定允许的目标，独立核对响应。增加第二设备的账号权限对照 | 没有运行其程序、复制其实现或复现硬件性能数据 |
| [Codex 客户端](https://github.com/openai/codex/blob/16dc7ef1e1e334790a685683969d64c4190d66e7/codex-rs/core/src/client.rs#L1478-L1534)、[OpenAI 的无状态推理](https://developers.openai.com/api/docs/guides/reasoning)与 [Claude Messages](https://platform.claude.com/docs/en/build-with-claude/working-with-messages) | 保留原始消息、推理条目、工具调用与结果关联，不依赖本机模型 | 本机只产生代表性事件，未验证实际服务兼容性与个人订阅号池 |
| [AWS Nitro G1](https://docs.aws.amazon.com/enclaves/latest/user/verify-root.html) 与 [anchorageoss/awsnitroverifier 测试数据](https://github.com/anchorageoss/awsnitroverifier/tree/e3abf764dbd9ad81caee74ddb4a7cc3d9a454dae/testdata) | 独立实现历史证明核对。[随附一份公开样本和 Apache 2.0 许可](../test/fixtures/nitro/README.md)，项目代码继续采用 MIT | 未连接生产硬件，也不据此向真实账号发送数据 |

## 网关实现与实际服务

| 来源 | 借鉴与落点 | 尚未集成 |
| --- | --- | --- |
| [Sub2API](https://github.com/Wei-Shaw/sub2api) | 把账号调度、请求转换、上游原始字段和用量记录拆开观察。由出站插件的职责边界推导独立密文入口 | 没有加载其插件、账号或订阅 |
| [New API](https://github.com/QuantumNous/new-api) | 以渠道映射、条件提示和参数覆盖为线索设计 `alias`、`inject`、`downgrade`，用独立报价与结算再核对 | 没有接入其真实数据库和计费引擎 |
| [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI) | 把协议翻译前后的模型、消息和流式事件分开核查 | 没有实现订阅凭据获取或账号池运营 |
| [LiteLLM](https://github.com/BerriAI/litellm) | 将钩子、服务路由和计量列为不同审查位置，约束普通宿主只看固定字段 | 没有代理生产模型 |
| [OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection) | 参考实际网关如何说明提供方选择、数据策略与计费字段 | 只查公开文档，未调用服务 |

[真实源码位置与可复现实验](relay-internals.md)

## 隐私、证明与验签

| 来源 | 采用的思路 | 在本项目中的范围 |
| --- | --- | --- |
| [PAPILLON · NAACL 2025](https://aclanthology.org/2025.naacl-long.173/) | 把可以公开的工作与必须在本机完成的工作分开 | 没有复制模型或提示词。下载器完全不读私料，也不把基于原文生成的摘要交给站方。不沿用论文评测数字 |
| [OWASP 提示注入防护](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html) | 外来回答视作不可信数据，隔离工具与内容 | 模板严格检查、用户字段只填一遍、纯文本显示。系统指令由本地编写，站点只能选择已批准的步骤编号 |
| [Microsoft SEAL](https://github.com/microsoft/SEAL#introduction) | 区分传输保密与对密文进行计算 | 没有实现全同态推理，不要求上游改造普通文本模型 |
| [Ollama 兼容接口](https://docs.ollama.com/api/openai-compatibility)与 [Node.js HTTP](https://nodejs.org/docs/latest-v24.x/api/http.html) | 只需本机文本对话接口，单次连接独立处理 | 本机端口由用户明确指定，未打包或实测 Ollama 和任何实际权重。兼容协议并不保证引擎离线 |
| [Microsoft Presidio](https://github.com/microsoft/presidio) | 检测候选位置和变换文本分别处理，保留人工复核 | 自编本地规则与区间合并，没有引入 NLP 模型或 Presidio 运行库 |
| [Confidential Containers Trustee](https://github.com/confidential-containers/trustee) | 把证据验证、策略判断和受控能力释放分开 | 仅模拟签名和固定策略，无真实硬件密钥分发 |
| [AWS Nitro Enclaves](https://docs.aws.amazon.com/enclaves/latest/user/verify-root.html) | 独立随机挑战、度量和本次通信公钥关联 | 采用本机模拟证据格式，无 AWS 证书认证能力 |
| [Apple Private Cloud Compute](https://security.apple.com/blog/private-cloud-compute/) | 让外部检查发布构建与安全边界 | 公布源码和验证路径，未建设生产透明日志 |
| [proof-of-observation](https://github.com/focuxdot/proof-of-observation) | 将观测完整性与内容保密分开陈述 | 自有回执结构与签名验证，不兼容其原生证明格式 |
| [Sigstore Cosign](https://github.com/sigstore/cosign) | 在可信公钥或指纹约束下离线验证对象，避免无条件信任包内公钥 | 独立签名格式，不使用 Fulcio、Rekor 或 Cosign 服务 |
| [Routstr confidential](https://github.com/jooray/routstr-confidential) | 参考按上游逐项列兼容性、公开未完成测试与安全假设的方式 | 仅[研究对照](research.md)，未集成 MPC-TLS |
| [DFA 预印本](https://arxiv.org/abs/2610.37086) | 将跨请求的行为证据与单次调用的来源证明分开 | 只做固定合成对照，未复现论文统计方法 |

## 首页与工程组织

[Portkey Gateway](https://github.com/Portkey-AI/gateway) 的短路径上手、[Trustee](https://github.com/confidential-containers/trustee) 的组件与架构说明、[Cosign](https://github.com/sigstore/cosign) 的独立验签示例、[proof-of-observation](https://github.com/focuxdot/proof-of-observation) 的能力限制说明，分别启发了首页导航、架构图、可运行样本和信任边界的组织方式。

技术基础使用 [Node.js Web Crypto](https://nodejs.org/api/webcrypto.html)、[Ed25519](https://www.rfc-editor.org/rfc/rfc8032.html)、[X25519](https://www.rfc-editor.org/rfc/rfc7748.html)、[HKDF](https://www.rfc-editor.org/rfc/rfc5869.html) 和受限的 [JSON 规范化思路](https://www.rfc-editor.org/rfc/rfc8785.html)。真实账号政策的官方出处集中在[账号权限](account.md)中。

[New API](https://github.com/QuantumNous/new-api) 的能力清单和 [LiteLLM](https://github.com/BerriAI/litellm) 的场景化入口也用于比对首页信息层级。RelaySignet 按本机操作、核对证据和读者角色组织，单次更新另写入变更记录。安全风险分类及参考来源见[隐私与安全指南](security.md)。

## 怎样整合

用户端保留一套本地检查与权限判断。中转入口只接收密文帧，工作区集中处理转换、上游连接与计量证据，核验器用原有信任锚输出分开的结论。后续替换模拟证明和合成上游时，不能增加让站方选择弱保护的路径。外部代码若在未来引入，需另行记录具体版本、许可证、改动及分发义务。
