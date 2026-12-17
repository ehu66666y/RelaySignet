# 安全报告 · Security

当前维护 v0.3.x 的本机工作台、可选公开下载器、可信本地对话及合成实验。项目不运营模型服务、生产 TEE 或第三方账号池。

## 数据边界

- `native` 只向本机普通进程发送虚构请求。`--stdin` 由用户提供完整合成请求体。它们在模拟源站、工作进程和实验控制器内出现明文。模拟宿主的网络捕获与账号对照不能证明抵御整机管理员。
- `nitro` 按归档签发时间使用固定 AWS G1 指纹离线核验证书与签名，临时文件只写入公开证书。它不鉴定当前连接或账号。
- 导出核对仅在本机页面读取用户选择的文件。不把真实导出、标记文件、测试账号或可关联的证据发到公开仓库。

- `serve` 的编辑器与工作台只提供本机静态资源，页面禁止数据连接。选择内置资料不需要任何账号。
- `bin/public-kit.mjs` 必须显式指定发送，才可向用户配置的 HTTPS 域名发送一份固定公开请求。禁止把私密字段、历史、摘要、选题标记和本机令牌放入此进程的出站数据。目标站点可读自己的站内令牌。
- `chat` 仅连接用户明确指定的回环端口。它需要可信的本机离线引擎，该引擎能看到完整上下文。引擎若自行转发、记录或调用工具，将破坏这一前提。不要把站方提供的本地壳程序当作可信引擎。

完整边界与受控复测见[原文透传实验](docs/native-audit.md)与[工作台说明](docs/private-work.md)。

发现私密内容被意外发送、未验证的回答被放行、错误信息泄露内容、密钥或回执校验异常，请通过 [GitHub 私密漏洞报告](https://github.com/ehu66666y/RelaySignet/security/advisories/new) 联系维护者。不要在公开 Issue 或讨论中提交真实材料。

建议提供以下最小信息：

- 项目版本、操作系统、Node.js 或浏览器主版本。
- 只含自造数据的最小复现和期望结果。
- 实际观察到的错误枚举、影响范围和是否出现了额外网络请求。
- 若有关联的合成场景，写场景名即可。

请勿上传真实对话、身份证号、账号、私钥、API key、环境变量、未经处理的日志或私人回执。若发现真实凭据泄露，请先在相应服务撤销并轮换凭据。只在自己控制或获得明确授权的环境进行复核。

项目目前未经过独立安全审计。参见[威胁模型](docs/threat-model.md)与[发布复核](docs/releases.md)。

Please use [private vulnerability reporting](https://github.com/ehu66666y/RelaySignet/security/advisories/new). Include only synthetic reproduction data, version information and redacted error codes. Do not submit secrets or personal receipts.
