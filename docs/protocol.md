[首页](../README.md) / [完整文档](README.md) / 协议

# 实验协议 relaysignet.lab.v1

**用途**　可复核的软件实验，模拟一次文本调用。协议中的主体均由本机临时生成。它不是 AWS Nitro 证明格式，没有生产信任根或独立安全审计。下文与[可运行样本](../examples/README.md)对应。

## 编码与签名

[编码实现](../src/core/codec.mjs)使用 UTF-8、对象键按 UTF-16 码元排序、无额外空白、数组保持顺序。数字只接受 JavaScript 安全整数，拒绝负零、重复键、未配对代理项、非规范编码和多余字段。嵌套层级小于 24。二进制采用不带填充的规范 Base64URL。文件最大 256 KiB，可带单个末尾换行。

这是受限的本项目 JSON 格式，参考 [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html)，没有宣称完整兼容所有 JCS 数值。`H(x)` 表示对规范编码字节取 SHA-256 后做 Base64URL。

签名信封为 `{body, signature}`。签名内容是 `RelaySignet/synthetic/v1/` 拼接用途、一个换行和规范编码的 body。各用途不得互换。

| 用途 | 签名者 | 绑定内容 |
| --- | --- | --- |
| `policy` | 本地实验根 | 版本、最低范围、模块、有效期、模拟证明公钥、账务公钥和撤销版本 |
| `attestation` | 本地证明签名器 | 挑战、双方通信公钥、回执签名公钥、配置度量、发布摘要、时间和调试状态 |
| `quote` | 模拟账务方 | 会话、请求编号与获准价格表 |
| `receipt` | 本次模拟工作区 | 请求和回答绑定、上游观察、转换、完整性、用量 |
| `settlement` | 模拟账务方 | 会话、请求编号、签名回执摘要和实际模拟扣款 |

签名使用 Ed25519。实验根、证明方、工作区与账务方用不同密钥。私钥以 Web Crypto 不可导出对象保存在内存中。实验根每次重建，仅本机原有的核对文件是离线比较依据。它不具备外部硬件背书。

## 策略、挑战与一次性通道

1. 客户端按 [PROFILE](../src/protocol/policy.mjs) 核对整条请求和回复、模块集合、唯一目标、版本、最小资源和禁止回退。拒绝任何额外字段。策略最长 24 小时，当前实验签发约 1 小时。
2. 本机创建 32 字节新随机挑战和一次性 X25519 密钥对。工作区生成独立通信密钥和回执签名密钥。客户端独立保存握手预期，比较证据中的挑战、公钥、度量、调试标志和时间。证明窗口最多 60 秒，右端点不包含在内。
3. `session = H(已签名的证明信封)`。对 X25519 共享秘密执行 HKDF-SHA-256，盐为解码后的会话摘要。两个方向的 info 分别为 `RelaySignet/synthetic/v1/request` 和 `RelaySignet/synthetic/v1/response`。
4. 每个方向使用独立 AES-256-GCM 密钥和 128 位标签。IV 为 8 字节零加大端 32 位计数，计数从零开始。附加认证数据为 `{session,direction,seq}` 的规范编码。帧只再增加 `ciphertext` 字段，包含密文和标签。每个临时会话仅一条请求，最多 255 条文本分片和一条结束记录。失败后关闭通道，严禁复用密钥。
5. 在封装前重新核对连接，发送前检查过期时间。握手、公钥或节点变化时停止。每次实验重新开始，不自动换号或重放。

底层原语由 [Web Crypto](https://nodejs.org/api/webcrypto.html) 提供。[协议代码](../src/protocol/crypto.mjs)是专用实验封装。它没有实现标准 TLS、HPKE 或 MPC-TLS。

## 请求、响应和计量

- `id` 是本机新生成的 16 字节随机编号。`quoteHash = H(报价信封)`。
- `requestHash = H({session,id,request,quoteHash,corpusVersion})`。离线验签根据本机记录的题号与固定版本重新生成 request。
- 工作区将聊天消息转成模拟 Responses 格式，再从实际输出结构反读模型、推理强度、输出上限、存储、流和有序角色摘要。`forwarded.context` 只含角色与消息摘要。系统消息变化、上下文缩短和其他变化分别标明。
- 模拟上游只允许一条开始事件、文本增量、最后一条完成事件。按字节增量解码，拒绝非法 UTF-8、缺结束、未知事件、错误和工具参数，具体见 [SSE 子集](../src/lab/upstream.mjs)。
- `responseHash = H({session,id,chunks,finish})`，其中 `finish` 必须为 `stop`。分片次序和边界也在摘要中。普通宿主拿到的计量对象仅有 `{id,session,usage,receiptHash}`。
- 账务方为签名回执的摘要出具结算。它能说明“站方报告了什么”，不能替代银行或上游独立凭据。

## 离线核对需要两份文件

| 文件 | 顶层字段 | 用途 |
| --- | --- | --- |
| `lab.receipt.json` | `kind, release, evidence, quote, receipt, settlement, chunks` | 验证发布、连接、观察、结算与合成回答 |
| `local.trust.json` | `kind, trust, client` | 本地根、撤销下限、预期握手、会话、题号、摘要与接收时间 |
| `summary.json` | `kind, evidence, mode, privacy, origin, model, parameters, behavior, billing` | 可选脱敏摘要，无法独立验签 |

[验签实现](../src/protocol/receipt.mjs)先验证策略、证据与本机预期，再核对报价、回执、请求、分片、结算和参数。证据的有效期按本机记录的接收时间复查，防止旧回执仅因窗口结束而无法复盘。新连接必须检查当前时钟。离线核对会执行本机提供的撤销列表，但**不会联网更新撤销状态**。如果两份文件同时被替换，缺少独立保管的信任锚时无法识别。

<a id="billing"></a>

## 手算一笔账

合成单价以微美元每 token 计，1 美元等于 1,000,000 微美元。实验定义缓存输入已包含在总输入中。所有值用有界整数表示。

```text
推算费用 = (输入 − 缓存输入) × 普通输入单价
         + 缓存输入 × 缓存输入单价
         + 输出 × 输出单价
差额 = 站方报告扣款 − 推算费用
```

[公开换模样本](../examples/alias/receipt.json)中，输入 82、缓存 0、输出 2，单价依次为 2、1、8。推算是 82 × 2 + 2 × 8 = 180 微美元，站方模拟扣款也是 180。模型有差异与账单一致可以同时成立。

缺少用量、费率或扣款时显示未知。负数、不可表示的整数和大于总输入的缓存量拒绝计算。真实服务的阶梯价、最低消费、推理 token、缓存写入、批量折扣、币种和税费尚未建模，不应套用本实验费率。

## 结果解释

`signature:valid` 只说明给定信任锚下的签名与绑定通过。`model`、`parameters`、`behavior` 和 `billing.status` 各自报告。`origin:simulator`、`privacy:no-real-route` 在所有有效实验中保留。分享摘要永远不携带可还原原文的内容。
