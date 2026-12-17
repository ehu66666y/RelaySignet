[首页](../README.md) / [完整文档](README.md) / 账号权限

# 分开核查服务器和官方账号

设想用户在共享账号发出一段摘要。网关没有保存正文，但账号所有者之后导出了聊天记录。此时销毁网关并不能撤回导出内容。**要排除这条路径，需要可独立核验的读取权限隔离，或者让敏感内容根本不进入该账号。**

## 站主仍掌握账号时

[原厂推理研究](native-inference.md)保留任意原文、代码和上下文。对于个人订阅转接，尚无覆盖所有账号读取功能的独立证明。请用[原生请求实验](native-audit.md)分别核对实时读取、导出和重放。账号可以取得的副本与原厂自己保留的记录需要分开。

风险提示不会关闭本地工作。预检的 `continuation` 字段列出本机任务、公开资料查阅、可选的独立公开请求与可信离线引擎对话。个人原文和最终选题都不交给站点。详见[继续使用方法](private-work.md)。这些能力不改变账号风险判断或上游授权状态。

## 自查表

在判断账号访问权之前，单独填写 `source`。选项为 `unknown`（不明）、`pool`（共享订阅池）、`unauthorized`（已知未获授权）、`own`（本人订阅）或 `api`（商业 API 或获授权网关）。这只是一条来源声明，不能视为独立证明。前期格式省略此字段时按不明处理。

即使把账号选为自有、其他项目全部设为自查未发现，`pool` 和 `unauthorized` 仍保留整体风险。程序不会从返回成功或一个模型名推断上游允许转售。详见[号池实验](subscription-pools.md)。

账号归属取 `user`、`station` 或 `unknown`。各项取 `exposed`（站方可访问）、`unknown`（无法确认）或 `declared`（用户自查未发现）。它们是本地观察。请勿输入真实账号、密码、组织编号或密钥。

| 字段 | 核心问题 | 需要识别的主体或记录 |
| --- | --- | --- |
| `recovery` | 谁能找回或重置账号 | 恢复邮箱、手机号、身份提供方和支持流程 |
| `sessions` | 谁还能用现有登录会话 | 其他设备、远程会话、已委托的应用 |
| `admin` | 谁有组织和合规权限 | 工作区所有者、组织管理员、审计员 |
| `history` | 请求和回复能否重新打开 | 普通聊天、归档记录、关联会话 |
| `files` | 文件是否独立存在 | 文件库、项目资源、上传对象 |
| `exports` | 能否通过导出重建内容 | 个人数据导出、组织导出 |
| `logs` | 谁能阅读日志和转录 | 合规接口、审计记录、可观测性后端 |
| `cloud` | 本地任务是否另有云端副本 | 同步、远程执行、云任务与产物 |

站方控制账号或任一项可访问时判为 `risk`。其余情况下，归属、产品或任一项不明判为 `unknown`。自有账号、已指定产品、全部自查未发现时判为 `unverified`。三种情况的 `privateSend` 都为 `false`。产品切换会清除旧产品的八项答案。

[填写示例](../examples/account.json) · [判定代码](../src/core/account.mjs) · [回归测试](../test/privacy.test.mjs)

## 各产品独立判断

以下为 2026-12-17 核对的公开规则。功能开关、计划、组织策略和保留例外会变化，应以实际产品和获授权的环境复核。

| 场景 | 官方材料能说明的部分 | 仍需查明 |
| --- | --- | --- |
| ChatGPT 网页 | [聊天与文件留存](https://help.openai.com/en/articles/8983778-chat-and-file-retention-in-chatgpt)分别说明聊天、文件库和项目。[临时聊天](https://help.openai.com/en/articles/8914046-temporary-chat-in-chatgpt)未转为普通聊天时不进入普通历史，仍有安全留存规则 | 谁控制账号或组织，文件和导出具体覆盖什么 |
| 自有计划、本地 Codex | [官方授权入口](https://developers.openai.com/siwc/token-sharing-open-source)有适用条件。[预览约束](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)区分 HTTP 响应存储与本机历史 | 设备、授权范围、组织权限及实际产品资格，不能据此推导共享号池安全 |
| Codex 云任务 | [计划与使用说明](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)区分产品能力和组织控制 | 任务日志、代码副本、输出归属与管理员权限 |
| Claude 网页 | [无痕聊天](https://support.claude.com/en/articles/12260368-use-incognito-chats)在相关团队和企业计划中仍可进入组织导出 | 所属计划和导出主体，不能推广到所有个人账号 |
| Claude Code | [数据使用](https://code.claude.com/docs/en/data-usage)和[会话转录](https://platform.claude.com/docs/en/manage-claude/compliance-sessions)说明本地、远程和企业合规路径有差异 | 特定组织是否启用、何时覆盖、谁有查看权限 |
| 标准商业 API | [对话状态](https://developers.openai.com/api/docs/guides/conversation-state)与[平台数据控制](https://developers.openai.com/api/docs/guides/your-data)区分对象存储与监控留存 | 请求对应的组织、端点和日志访问主体 |

**留存在厂商侧**和**站主有权读取**需要分别证明。把凭据放进隔离区也不能撤销此前复制过的凭据、恢复权或其他活跃设备。

## 试点时如何检查

仅在你管理或获得明确授权的测试环境，用不同虚构标记分别覆盖请求、响应、历史、文件、摘要、日志和导出。记录时间窗口、产品版本、角色和可访问范围。发现任一原文就收回对应隐私结论。一次检索没有找到记录，只能说明本次观测没有命中。

商业使用应核对实际服务授权，包括 [ChatGPT Pro 条件](https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers)和 [Claude Code 使用规则](https://code.claude.com/docs/en/legal-and-compliance)。本项目没有提供订阅凭证转接功能。
