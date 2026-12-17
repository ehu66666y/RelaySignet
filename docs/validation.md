[首页](../README.md) / [完整文档](README.md) / 验证记录

# v0.4.0 验证记录

测试日期为 2026-12-17。本机环境为 Windows、Node.js 24.19.0 和 Microsoft Edge。推理实验只使用虚构内容，历史证明另用公开测试样本。可复核 [29 个场景结果](data/scenarios.json)、[三组对照](data/controls.json)、[题库](data/corpus.json)及 [CI](https://github.com/ehu66666y/RelaySignet/actions/workflows/ci.yml)。

<a id="alerts"></a>

## 告警真的能送到用户页吗

用本机 Microsoft Edge 159.0.4402.55 无头模式，分别打开模拟站主窗口和用户页。每轮测试导出密文、读取正文、导出明文、申请、拒绝，连续四轮。两个窗口使用同一台机器的时钟。起点为站主窗口的点击事件，终点为用户页观察到警告有可见布局且标题匹配的时刻。下表为修复对话框点击问题后的一次完整测量，单位为毫秒。

| 轮次 | 导出密文 | 读取正文 | 导出明文 | 申请 | 拒绝 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1 | 13 | 10 | 8 | 7 | 9 |
| 2 | 5 | 8 | 5 | 7 | 8 |
| 3 | 6 | 6 | 5 | 6 | 7 |
| 4 | 6 | 7 | 6 | 7 | 6 |

**20 次均显示，延迟中位数 7 ms，P95 为 10 ms，最大 13 ms。** P95 取排序后第 19 项。该数据只覆盖回环请求、签名、校验、推送和用户页 DOM 更新。没有测量物理屏幕刷新、外网采集、原厂处理、系统桌面通知或休眠设备唤醒。无真实订阅调用。

- [双窗口脚本](../scripts/alerts-smoke.py)另测 320 到 1440 像素间的 13 种宽度、告警中心打开时的操作、其他对话框覆盖时的点击、跨页面、刷新、未读优先级、暂停心跳和本机断线。只允许所测回环地址的页面请求，检查已读数据与演练操作的字段。用通知接口替身检查授权前不发送、授权后仅发送通用提醒，不改变真实系统权限。
- [受控账号读取](alerts.md#lab)重新跑了三类权限，通过独立签名输入和 SSE 核对了 5 次原文读取、5 次明文导出。演练没有授予真实访问权限。
- [状态测试](../test/alerts.test.mjs)和[接口测试](../test/local.test.mjs)覆盖签名篡改、跨用户或旧会话、重放、迟到、断链、超时、溢出、旧已读位置、未知字段、浏览器来源与模拟入口禁用。
- 使用现有 Python Playwright 和浏览器运行 `python scripts/alerts-smoke.py` 即可复测。实际数字会随浏览器调度变化。

## 原文透传与独立账号视图

[三种原生请求格式](native-audit.md)各测三种权限和连续三轮，共 27 次。请求与回复的应用层字节 27 次完全一致，客户端均先收到流式首段，宿主捕获中未命中待测标记。普通历史均为空，模拟站主能从独立账号连接取得 15 份完整副本。该计数由模拟权限决定，不代表真实中转站泄露率。额外覆盖入口和出口换钥、重定向、截断与错误回显。[逐轮统计](data/native.json) · [重放测试](../test/native.test.mjs) · [离线标记测试](../test/markers.test.mjs)

[历史 Nitro 证明](nitro.md)使用两份公开归档检查，标准路径与额外严格模式分别记录。[自动化测试](../test/nitro.test.mjs)随仓库重放其中一份，同时修改签名、度量和挑战做反例。没有实际生产隔离区、真实模型或订阅账号接入。

## 独立工作台的对照

[第二组对照](private-work.md#evidence)允许模拟站主保留完整请求、回答、请求头和账号导出。固定公开请求保持一致，12 份本机输入均产生个性化成稿，6 次私密查阅在模拟站点停止后完成。[统计](data/work.json) · [测试](../test/work.test.mjs)

私密对话只用回环测试替身。已覆盖身份校验、跨来源、未批准字段、私密上下文、截断、畸形 JSON、重定向、工具调用与错误回显。[对话测试](../test/private-chat.test.mjs)

## 订阅池实测

优先验证不透明共享订阅池。[25 组原始结果](data/pool.json)来自四进程本地实验。[实验详解](subscription-pools.md)区分普通宿主可见性、工作区诊断、TLS 证书、五种账号端视图、隐蔽换号与发送前停止。下文的 29 个基础协议场景是另一套测试，不与这些记录相加计算准确率。

## 基础协议场景清单

这里的“发送”指本地合成入口提交一帧请求密文。所有场景均无真实外发。`verified` 表示签名和绑定有效，仍可能发现模型、费率或质量问题。

| 阶段 | 场景 | 验收观察 |
| --- | --- | --- |
| 发送前 | `no-hardware`、`capacity` | 无隔离能力或容量不足，密文帧为零 |
| 发送前 | `debug`、`expired`、`revoked`、`old-policy` | 调试、过期、撤销、回滚均拒绝 |
| 发送前 | `wrong-key`、`wrong-nonce`、`node-switch` | 公钥、挑战或实际节点不符，不回退 |
| 发送前 | `unknown-module`、`unknown-field` | 未审核模块与不支持字段整条拒绝 |
| 返回前 | `wrong-route`、`upstream-error`、`tool-output` | 未访问错误地址，不显示错误正文，不执行工具 |
| 返回前 | `damaged-stream`、`truncated`、`replay` | 认证失败、不完整或重复分片不交付 |
| 返回前 | `bad-signature`、`wrong-request` | 签名错误或错配回执不交付 |
| 可复核 | `normal`、`alias`、`missing-model` | 分别显示一致、标识变化和证据不足 |
| 可复核 | `inject`、`shorten`、`downgrade` | 报告系统提示、消息序列和推理强度变化 |
| 可复核 | `overcharge`、`missing-usage`、`missing-debit` | 分别显示多扣 25 微美元、缺用量和缺扣款 |
| 可复核 | `wrong-answer` | 行为对照异常，模型标识仍一致 |

本次记录中，11 项在第一帧前停止，8 项提交一次合成密文后停止，10 项生成可复核回执。失败不返回部分回答，不会开启普通代理。

## 可重复检查

```sh
node --test
node scripts/check.mjs
node bin/relaysignet.mjs work-test
node bin/relaysignet.mjs pool --scenario sealed-export
node bin/relaysignet.mjs demo --scenario alias --loopback
node bin/relaysignet.mjs bench --budget 0
```

- [本地隐私测试](../test/privacy.test.mjs)覆盖全角、重叠遮盖、编码边界、恢复权、日志、组织权限和口令错误。
- [订阅池测试](../test/pool.test.mjs)使用已有 OpenSSL 为模拟服务生成临时证书。测试对照逐项复测发布快照。维护者可用 `node scripts/pool-evidence.mjs` 刷新记录。
- [协议测试](../test/protocol.test.mjs)覆盖任意字节切分的 UTF-8、小数金额、缓存输入、修改签名字段、错用核对文件、会话方向、重复预留和关闭后的通道。
- [本机接口测试](../test/local.test.mjs)启动实际监听器，核对 Host、Origin、认证、最小响应和拒绝路径。两跳测试观察四段线上字节，核对请求原文、答案、模型字段和普通宿主的计量白名单。
- `node scripts/native-evidence.mjs` 重新生成 [原文透传与权限对照](data/native.json)。
- `node scripts/evidence.mjs` 重新生成 `docs/data` 下的公开 JSON。时间和本机延迟会变化。该命令供维护者更新记录，普通测试不重写仓库文件。

## 浏览器验收

可选 [Playwright 脚本](../scripts/ui-smoke.py)使用已存在的 Python Playwright 和浏览器，不属于运行依赖，脚本不会安装组件。脚本自己启动和停止本地服务。如果本机已有 Playwright Chromium，运行 `python scripts/ui-smoke.py`。也可通过环境变量 `RS_BROWSER` 指定本机 Chromium 系浏览器的完整路径。

- 宽度 320、390、768、912、1280、1440 像素，原文透传与工作台等七个页面均检查水平溢出。切换页面可能重新读取本机静态图标，不带输入。选择并扫描虚构导出、输入私料、生成、导入模板和追问期间没有新增请求。
- 另运行 `python scripts/chat-smoke.py` 验证[独立对话页](../scripts/chat-smoke.py)。同样覆盖六种宽度、两轮模拟问答、重定向拒绝、外部图片只显示文字、锁定后清除会话。
- 在无扩展的独立浏览器上下文中检查示例、手动遮盖、恢复、错口令、加密文件往返和页面重载。用户输入的 HTML 字符串未成为可点击节点。
- 检查页面请求列表，编辑及加密保存期间没有新增资源请求，拒绝外部请求。此结果只覆盖受测页面，不证明整个浏览器或操作系统没有其他流量。
- 让浏览器导出回执，再用独立 Node.js 进程验证。更改模型标识后拒绝，分享入口停用。

## 仍未验证

未接触第三方私人服务器、实际订阅账号、付费模型、真实 Nitro Enclave、MPC-TLS 链路或组织导出后台。公开代码走读不等于对部署的审计。当前没有第三方安全审计、灰度放量或生产隐私认证。
