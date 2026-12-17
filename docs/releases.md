[首页](../README.md) / [完整文档](README.md) / 发布复核

# 发布物、签名与撤销

[版本目录](../releases/catalog.json)是随源码分发的公开快照。v0.6.0 提供[模型指纹与授权采样](fingerprint.md)、[风险指南](security.md)、[地址核对与遮盖稿](safety-checks.md)、[隐私告警接收与演练](alerts.md)、原生请求与账号读权对照、导出核对、历史证明检查及原有本机工具。生产根、已批准生产度量均为空。没有联网自动更新，也没有在线撤销服务。**发布包签名不能授权处理私密正文。**

指纹参考库随版本固定，另见[许可、分割规则与摘要](../data/fingerprint/README.md)。发布包公钥指纹用于验签，模型行为指纹用于统计比较，两者用途不同。

## 核对下载包

在 [GitHub Releases](https://github.com/ehu66666y/RelaySignet/releases) 获取对应的三个附件。本节示例使用 v0.6.0。

- `RelaySignet-0.6.0.zip` 由已提交的 Git 树生成。
- `RelaySignet-0.6.0.zip.proof.json` 含版本、源码提交、文件名、SHA-256、一次性 Ed25519 公钥和签名。
- `SHA256SUMS` 用于快速发现下载损坏。自动生成的 GitHub “Source code” 归档与上面带签名的附件不保证逐字节相同。

请先通过可信渠道取得**独立保存**的 64 位十六进制公钥指纹。指纹是公钥 DER SPKI 字节的 SHA-256。不要从待验证的 proof 文件本身提取指纹当成可信输入。若材料和指纹均来自同一个可被替换的页面，只能验证自洽性。

把 ZIP 和 proof 放在同一目录，使用单独取得且已检查的验证器。不要先运行尚未核对的下载包内的脚本。下例在已信任的源码目录中执行，`PIN` 是独立记录的指纹：

```sh
node scripts/verify-release.mjs /path/to/RelaySignet-0.6.0.zip --pin "$PIN"
```

PowerShell 的环境变量写作 `$env:PIN`。结果必须为 `verified: true`，并核对返回的版本和 commit 符合预期。错误指纹、修改包内容、修改 commit 或重命名文件都不能通过。

### 不运行项目脚本时

用系统散列工具核实来自可信渠道的包哈希。Windows 示例：

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\RelaySignet-0.6.0.zip
```

## 签名范围

签名输入为 UTF-8 编码的 `relaysignet.source-archive.v1`、一个换行和按[受限规范编码](protocol.md)串行化的 body。验签器要求外部指纹与公钥一致，然后校验密码学签名和 ZIP 摘要。[实现](../scripts/archive-proof.mjs)与[负向测试](../test/release.test.mjs)可单独审阅。

每次打包都生成独立的临时发布密钥，只在内存使用，不写入磁盘，不继承为下版信任根。它能配合事先固定的指纹检查指定包，不能单独提供跨版本的长期发布者身份。正式生产分发还需长期密钥治理、独立渠道、透明记录和撤销机制。

## 从源码构建

在已检查的干净 Git 工作树运行。完整测试需要本机已有 OpenSSL。先完成[首页审阅](../CONTRIBUTING.md#homepage)。打包会用版本目录中上一正式版本的本地 Git 标签比对中英文正文。如果是浅克隆，请先从可信仓库获取上版标签。

```sh
node --test
node scripts/check.mjs
node scripts/review-home.mjs
node scripts/release.mjs
```

打包器调用 `git archive`，不安装依赖，不带入未跟踪文件。默认目录 `dist/RelaySignet-版本号` 必须不存在，防止覆盖旧发布物。相同提交可比较解压后的树，签名会因使用不同密钥而变化。Git 版本和打包选项也可能改变容器字节。

## 发现问题时

1. 暂停分发受影响版本，更新公开目录和安全说明，注明影响的版本与接口。
2. 客户端应停止使用已知撤销的版本和密钥。合成验签会检查本机核对文件中的撤销列表与最低策略版本，不自动获取最新快照。
3. 后续生产版本需要独立签名的新鲜撤销清单和本机持久防回滚状态，清单过期或缺失时禁止发送。当前没有可供启用的生产根。
