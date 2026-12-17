# 安全报告 · Security

当前维护 v0.1.x 的本地检查与合成实验。没有对外运行的模型服务、生产 TEE 或第三方账号池。

发现私密内容被意外发送、未验证的回答被放行、错误信息泄露内容、密钥或回执校验异常，请通过 [GitHub 私密漏洞报告](https://github.com/ehu66666y/RelaySignet/security/advisories/new) 联系维护者。不要在公开 Issue 或讨论中提交真实材料。

建议提供以下最小信息：

- 项目版本、操作系统、Node.js 或浏览器主版本。
- 只含自造数据的最小复现和期望结果。
- 实际观察到的错误枚举、影响范围和是否出现了额外网络请求。
- 若有关联的合成场景，写场景名即可。

请勿上传真实对话、身份证号、账号、私钥、API key、环境变量、未经处理的日志或私人回执。若发现真实凭据泄露，请先在相应服务撤销并轮换凭据。只在自己控制或获得明确授权的环境进行复核。

项目目前未经过独立安全审计。参见[威胁模型](docs/threat-model.md)与[发布复核](docs/releases.md)。

Please use [private vulnerability reporting](https://github.com/ehu66666y/RelaySignet/security/advisories/new). Include only synthetic reproduction data, version information and redacted error codes. Do not submit secrets or personal receipts.
