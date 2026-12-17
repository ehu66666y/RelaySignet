[首页](../README.md) / [文档](README.md) / 网关源码走读

# 一次请求在中转站里经过什么

核对日期为 2026-12-17。下文按具体提交阅读不同网关、隔离版分支与官方客户端，沿一条文本请求追踪数据。链接指向固定版本的代码行。不同部署可换分支、改策略、关闭日志或启用插件。**能接触明文、实际留存明文、站主能回看明文是三件事**。这里没有登录第三方后台，也没有用任何订阅账号发起请求。

| 观察点 | 传统网关如何工作 | 隐私边界内应放在哪里 |
| --- | --- | --- |
| 接入 | 接收用户端 API key，请求可能已在 CDN、反代或应用层结束 TLS | 本地签发单次请求，普通入口只见会话和密文 |
| 授权、额度 | 核对用户、分组、余额、并发和限流 | 普通后台可分配预算，不得要求正文或替换请求 |
| 选路 | 按渠道、模型映射、账号池状态和重试规则选路 | 先交给用户端审查账号边界，再绑定本次证明和路线 |
| 适配 | 解析消息、改参数、注入模板、翻译上游格式 | 只允许本地或经验证的程序处理，保留转换前后差异 |
| 回传 | 将 SSE 事件转换为用户端格式，提取模型和用量 | 转换前记录上游原始标识，客户端核对序号、结束和摘要 |
| 对账 | 预扣、计量、结算、退款、写用量记录 | 后台只拿必要用量，单独出示报价、实际扣款和缺失证据 |

<a id="pool-routing"></a>

## 订阅池与普通 API 单一上游有什么不同

站内 API key 可能只标识付款用户。中转系统还能另外选择本次使用的上游授权主体。相同会话可以优先尝试原有绑定，遇到不可用状态后也可能改变。源码中有以下可核查的证据：

| 证据 | 实现体现的机制 | 对隐私验证的影响 |
| --- | --- | --- |
| Sub2API [用量窗口结构](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/account_usage_service.go#L222-L240) | 账号使用量具有不同时间窗口 | 站内扣款与上游额度消耗不能混为同一笔证明 |
| Sub2API [按上下文选择账号](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_account_scheduler.go#L438-L482)和[失败决策](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/handler/openai_gateway_handler.go#L1108-L1127) | 已有响应、会话与失败状态会参与选择 | 每一次尝试都要重新绑定账号，不应让私密请求被静默重放 |
| CLIProxyAPI [会话关联说明](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/sdk/cliproxy/auth/selector.go#L1373-L1382)和[执行时的提供方选择](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/sdk/cliproxy/auth/conductor_execution.go#L1995-L2008) | 会话与授权主体可以关联，失效时存在更换路径 | 会话标识或一次握手不足以证明长期使用同一订阅主体 |

这些代码只说明实现可以怎样工作，不能认定某个部署正在使用未获授权的订阅池。站主从哪里获得额度、是否有权转接以及实际扣了哪个账号，需要独立证据。参见[从实验台观察暗中换号](subscription-pools.md)。

<a id="native"></a>

## 订阅分支已经关闭存储，究竟还差什么

下面按实际代码分支查隐私相关的字段。代码里出现某个分支，只能证明该版本有这段处理逻辑。这里没有确认真实站点的配置、成功率或账号导出范围。

| 项目与固定提交 | 从源码能直接读到的行为 | 还需要核对什么 |
| --- | --- | --- |
| [Sub2API · 请求转换](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_codex_transform.go#L203-L237) | 常规订阅转换会把 `store` 设为假、`stream` 设为真。压缩分支删除这两个键，另有模型规范化与参数过滤 | 两条路径的应用状态语义要分别核查。删除字段不能推断为开启存储。普通宿主在这里已经可以读到内容 |
| [Sub2API · 续接](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_gateway_forward.go#L721-L729) | 在特定传输方式和非 API 密钥账号下删除前次响应标识 | 检查上下文是否完整、由谁保存、重连会向哪个账号发送。如果新账号能看到上文，旧轮次也受影响 |
| [CLIProxyAPI · Responses 转换](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/internal/translator/codex/openai/responses/codex_openai-responses_request.go#L24-L39)与[各传输分支](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/internal/runtime/executor/codex_executor_request.go#L459-L520) | 字符串输入会转换成消息数组。常规、长连接和压缩请求对存储与流式字段的处理不同 | 即使目标都显示同一模型，也应分别观察普通请求、续接和压缩。需审查转换之前的日志与副本 |
| [Codex 官方客户端](https://github.com/openai/codex/blob/16dc7ef1e1e334790a685683969d64c4190d66e7/codex-rs/core/src/client.rs#L1478-L1534) | 构造请求时携带推理相关条目、实际输入和工具，并关闭响应存储 | 这说明该客户端能构造无持久响应的请求。厂商后台或其他角色能取得的记录要另找证据 |

### 公开实现如何让普通宿主退出正文路径

[Confidential LLM Router](https://github.com/SipengXie2024/confidential-llm-router/tree/29720fb69528f8e0c9fffcd775d32eb37a9722f4) 是一个基于 Sub2API 的公开分支，与 AEGIS 论文的系统设计对应。沿该提交的请求路径观察：

1. [本机适配器](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/cmd/client-sidecar/main.go#L74-L120)先取得 TLS 叶证书，生成随机挑战，交给[证明校验](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/internal/sidecar/verify.go#L22-L84)核对签名链、PCR、挑战和证书哈希，再限制后续连接接受的证书。
2. [隔离区主程序](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/cmd/enclave-core/main.go#L47-L104)读取请求体，只把调度所需的信息交给宿主。[普通宿主选择账号](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/cmd/host-orchestrator/main.go#L49-L83)并提供该账号的授权。账号所有权没有因硬件隔离转移。
3. [策略表](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/internal/confidential/policy.go#L25-L47)固定若干域名与路径。这里的 OpenAI 目标是标准 `/v1/responses`。看到账号调度代码不能证明个人订阅的任意转接方式都能走这条路。
4. [出站程序](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/internal/enclave/forward.go#L63-L112)使用原始字节构造请求、筛选请求头并附加授权。[重定向边界](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/internal/enclave/forward.go#L138-L162)也在隔离区。
5. 这份实现[在回复尚未写给客户端时可能重试](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/cmd/enclave-core/main.go#L103-L120)。首字尚未返回时，前一账号仍可能已经接收过原文。RelaySignet 的本机对照实验禁用了自动换号重放，并特意测量首段响应时的账号可见性。

我们采用原生正文透传、分离授权与数据处理、固定上游和双向核验的思路。没有复制或运行该项目的网关代码。新增的 [27 次实验](native-audit.md#worlds)进一步检查账号回看和历史重放，使用普通进程，未复现作者的生产硬件部署。

## Sub2API · 订阅账号和出站插件

以 OpenAI 兼容的 Responses 入口为例。

1. [路由注册与 API key 中间件](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/server/routes/gateway.go#L202-L248)把请求交给相应的 handler。[Responses](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/handler/openai_gateway_handler.go#L418-L461) 从上下文取站内凭据，读取 JSON。请求到这里时应用已经能读正文。
2. [扣费资格检查](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/handler/openai_gateway_handler.go#L666-L680)与[按能力选账号](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/handler/openai_gateway_handler.go#L755-L781)是分开的。一个站内用户和一个上游账号没有天然的一对一关系。
3. [生成本次尝试的正文并调用 Forward](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/handler/openai_gateway_handler.go#L980-L997) 后，[构建上游请求并发出](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_gateway_forward.go#L1144-L1172)。返回后按[流式与非流式](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_gateway_forward.go#L1340-L1406)分别处理。
4. [带条件的 SSE 模型名替换](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_gateway_response_handling.go#L738-L749)能把映射名还原成客户端原名。这是合理的兼容需求，也解释了为何只看聊天窗口的模型名不够。程序另有[原始上游字段](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_gateway_service.go#L247-L263)、[事件用量提取](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/service/openai_gateway_response_handling.go#L1331-L1366)与[用量记录](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/internal/handler/openai_gateway_handler.go#L1033-L1056)。
5. [出站插件契约](https://github.com/Wei-Shaw/sub2api/blob/3e3708377f131b084439f51fdeb435138b076a9d/backend/pkg/pluginapi/docs/development.md#L1-L39)把连接交给插件，宿主仍掌管下游处理、响应解析、账号和计费。仅替换这一层不能保护此前的明文。其“请求可能已发送”的区分也适用于防止双扣。

**接入选择**　独立密文入口放在常规 JSON handler 之前。与旧系统仅交换限额、一次性预留和结算凭据。网络中断时，状态不确定就停止，禁止换号重放。

## New API · 渠道与格式转换

[令牌鉴权和分发](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/router/relay-router.go#L72-L112)之后，分发中间件[读取模型并选择渠道](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/middleware/distributor.go#L46-L121)。控制器[校验请求、准备计费、建立失败退款路径](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/controller/relay.go#L145-L191)。以兼容文本路径为例：

- [模型映射、是否携带用量、转 Responses 的条件](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/relay/compatible_handler.go#L42-L95)决定哪些配置生效。
- [适配器转换、可选系统提示和参数覆盖](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/relay/compatible_handler.go#L113-L147)可能改变最终字节。透传与转换分支不同，不能一概认定请求被改过。
- [上游调用、处理返回值、按用量结算](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/relay/compatible_handler.go#L163-L198) 与[流式响应转换](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/relay/channel/openai/relay-openai.go#L24-L75)分属不同函数。[账务会话](https://github.com/QuantumNous/new-api/blob/65e80c796ab47c42e0e37a27fddf6bf21c6f6b11/service/billing_session.go#L44-L93)区分资金结算和失败退款。

**接入选择**　单独对照客户端请求、上游实际请求、原始响应模型、展示模型。每一项可缺失。模型别名需要公开映射关系，参数差异不能因为模型名相同被忽略。报价用整数，缺失用量不能当成零用量。

## CLIProxyAPI · 兼容入口与执行器

[受保护的路由](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/internal/api/server_routes.go#L68-L96)将聊天请求交给 [ChatCompletions](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/sdk/api/handlers/openai/openai_handlers.go#L120-L148)。它读取请求体，按格式和 stream 分支处理。流式路径分别涉及[流式调度](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/sdk/api/handlers/openai/openai_handlers.go#L496-L542)、[携带已选授权对象调用执行器](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/sdk/cliproxy/auth/conductor_stream.go#L1148-L1168)、[提供方请求翻译](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/internal/runtime/executor/codex_executor_stream.go#L67-L93)、[读取上游事件](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/internal/runtime/executor/codex_executor_stream.go#L254-L270)和[回译输出](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/internal/runtime/executor/codex_executor_stream.go#L357-L371)。[用量对象](https://github.com/router-for-me/CLIProxyAPI/blob/b2b8f863e3a867de90e219f162b455b4d41f7bae/sdk/cliproxy/usage/manager.go#L106-L121)还区分推理、缓存等维度。

**接入选择**　兼容同一个 HTTP 路径不能证明账号归属、上游产品或数据留存方式。翻译前后的流要分别核对。RelaySignet 不实现订阅凭据提取、账号池运营或代登录。

## LiteLLM · 标准网关

[请求上下文整合](https://github.com/BerriAI/litellm/blob/1e1acfab68c7b4aafc0bd20cc2c920a9420ddd75/litellm/proxy/common_request_processing.py#L3892-L3910)、[调用前钩子](https://github.com/BerriAI/litellm/blob/1e1acfab68c7b4aafc0bd20cc2c920a9420ddd75/litellm/proxy/common_request_processing.py#L4061-L4076)、[路由分派](https://github.com/BerriAI/litellm/blob/1e1acfab68c7b4aafc0bd20cc2c920a9420ddd75/litellm/proxy/common_request_processing.py#L4711-L4729)、[流式响应分支](https://github.com/BerriAI/litellm/blob/1e1acfab68c7b4aafc0bd20cc2c920a9420ddd75/litellm/proxy/common_request_processing.py#L4778-L4796)和[成功回调](https://github.com/BerriAI/litellm/blob/1e1acfab68c7b4aafc0bd20cc2c920a9420ddd75/litellm/proxy/common_request_processing.py#L4989-L5006)展示了可插拔网关中不止一个环节能接触数据。[费用日志构建](https://github.com/BerriAI/litellm/blob/1e1acfab68c7b4aafc0bd20cc2c920a9420ddd75/litellm/proxy/spend_tracking/spend_tracking_utils.py#L694-L710)有独立的实现选择。可结合[官方架构说明](https://docs.litellm.ai/docs/simple_proxy)检查具体部署的日志、重试与策略。

**接入选择**　需要审查完整链条，包括观察性插件、异常上报、队列、缓存及任何旁路。对常规 API 和订阅通道使用同样的明文边界要求，但分别核查账号端权限。

## OpenRouter · 在运营的网关如何对外说明

这里核对的是运营方的公开接口和隐私文档，证据等级与固定提交源码不同。

| 可直接查到的能力 | 能从中推断什么 | 仍缺什么证据 |
| --- | --- | --- |
| [提供方选择](https://openrouter.ai/docs/guides/routing/provider-selection)包含排序、后备、参数及数据策略筛选 | 同一模型请求可能由不同提供方承接 | 该次请求的实际目标、是否切换、选到的端点支持哪些参数 |
| [日志与隐私说明](https://openrouter.ai/docs/guides/privacy/data-collection)区分自选记录、组织内权限和例外留存 | 数据会经过多处处理，站内设置有实际含义 | 当前组织具体开关、原厂留存、导出主体与恢复权限 |
| [用量字段](https://openrouter.ai/docs/cookbook/administration/usage-accounting)与[单次生成元数据](https://openrouter.ai/docs/api/api-reference/generations/get-generation)提供核对入口 | 可以把调用记录与终端扣款分开核对 | 上游费用可能缺失，站内用量不自动构成原厂签名 |

若一个小站再转给另一个网关，第一跳的 TLS 证书只能说明这次连接到了那个网关。只看最后一段回答，无法补出中间的路由证据。未对该服务发起付费或账户请求。

## 从走读到可重复实验

运行 `node bin/relaysignet.mjs demo --scenario alias` 可看到展示模型与请求一致、上游原始字段却不同的情况。用 `inject`、`shorten`、`downgrade`、`overcharge` 和 `missing-usage` 分别检查其他环节。这些实验由本项目自行合成，未执行上述项目的代码。它们说明需要什么证据，不判定任何第三方存在违规行为。

下一步阅读 [隔离边界](architecture.md) · [接入契约](operator.md) · [回执格式](protocol.md) · [来源与借鉴](references.md)
