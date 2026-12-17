[首页](../README.md) / [完整文档](README.md) / 隔离技术研究

# 硬件试点与 MPC-TLS

## 为什么优先验证 TEE

转接程序需要解析格式、管理请求上下文、校验上游连接和计量并签发回执。把它们保留在同一可度量环境中，便于检查每一处明文接触点。代价是仍需信任硬件、固件、构建、隔离区软件及其供应链。它也不能让第三方账号所有者自动丧失读取权限。

[AWS Nitro Enclaves 架构](https://docs.aws.amazon.com/enclaves/latest/user/nitro-enclave.html)限制持久磁盘、交互式登录和直接外网访问。目标部署由父机转发密文，连接上游的 TLS 和证书验证在区内完成。**本项目没有提供 Nitro 验证器。** [官方证明文档](https://docs.aws.amazon.com/enclaves/latest/user/verify-root.html)描述 CBOR、COSE、证书链和可选公钥与随机挑战字段。[调试和控制台模式](https://docs.aws.amazon.com/enclaves/latest/user/set-up-attestation.html)下的全零 PCR 不能纳入生产信任。

| 核对项 | 当前本地实验 | 硬件试点所需证据 |
| --- | --- | --- |
| 根信任 | 每次自建临时 Ed25519 根 | 有独立分发渠道的硬件根与经核验的证书链 |
| 度量 | 固定程序配置的摘要 | 镜像、内核、应用和启动配置的可复核实际度量 |
| 新鲜性 | 本机随机数、时钟和一次会话 | 硬件签名中的挑战、公钥、时效、禁止调试及撤销信息 |
| 网络 | 内存或两跳本机 HTTP | 经授权的区内 TLS，验证上游真实目标，不接受宿主代验 |
| 授权 | 合成题，无私人账号 | 可独立核查恢复、导出、管理员、文件与日志读取边界 |
| 透明度 | 开源代码、测试和发布物校验 | 独立重建、透明记录、持续撤销和外部复核 |

公开构建和可检查性参考 [Apple Private Cloud Compute 的公开说明](https://security.apple.com/blog/private-cloud-compute/)。没有复现其硬件或透明度服务。

## MPC-TLS 研究状态

目标是让用户和上游处理正文，授权提供方只参与必要认证。评估要覆盖双方秘密、会话状态、计费完整性和恶意参与者模型。若某个组合方案允许隔离区解密，应明确披露这条额外信任边界。

下表只整理 [Routstr v3 的自报兼容表](https://github.com/jooray/routstr-confidential/blob/main/docs/PROVIDERS.md)。2026-12-17 查阅，该表记录了 2026-11 的公开实验。它不代表 RelaySignet 的测试或可用性承诺。

| 对象 | 外部报告中的聊天情况 | 本项目实测 |
| --- | --- | --- |
| Venice、Numes | 记录了通过的样本 | 未测 |
| xKiro、OpenRouter、Cloudflare Workers AI | 报告聊天通过，注明需约束价格字段 | 未测 |
| NVIDIA NIM、Google AI Studio、UnoRouter、OpenCode Go | 报告存在协议或计量不兼容 | 未测 |
| OpenCode Zen | 当次测试未形成完整结论 | 未测 |
| ChatGPT 或 Claude 个人订阅 | 上述表格没有对应验证行 | 未测，不能推断兼容 |

[Routstr 的安全说明](https://github.com/jooray/routstr-confidential/blob/main/docs/SECURITY-CLAIMS.md)区分已测试行为、论证与独立审查。没有完成独立审查时，不向用户提供以此替代硬件证明的配置项。

## 并行研究的收敛条件

| 方向 | 要留下的记录 |
| --- | --- |
| 授权与续期 | 测试授权范围、有效期变化、令牌交接边界和退出行为 |
| 会话 | 重连、历史、云同步和退出后访问范围 |
| 响应 | 分片与结束事件的一致性，缺失、重复和异常处理 |
| 计费 | 单价、用量来源、缓存、扣款、退款和最大预算 |
| 性能 | 基线与实验方案的握手、首字、最终可交付、总时间、带宽及 p50/p95 |
| 安全 | 双方秘密隔离、内容可见主体、外部审查结果和剩余假设 |

先在自有模拟服务和获明确授权的环境中开展，公开失败结果。当前没有真实 MPC-TLS 传输或相关性能数据。
