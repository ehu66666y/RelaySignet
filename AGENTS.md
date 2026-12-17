# RelaySignet 仓库维护约定

每次更新版本，先通读 [中文首页](README.md) 和 [英文首页](README.en.md)。保留顶部标志、项目名称、导航和信任主张。除非用户特别要求改动顶部，否则从正文重新规划。按用户的使用路径重写已有段落，合并重叠内容，清除过时描述和截图。不得只在开头、结尾或中间新增一段版本介绍。

首页只讲能实际使用的功能，写清本机、模拟或需接入签名源等适用条件。技术边界、未完成内容与反例进入 [安全指南](docs/security.md)、[威胁模型](docs/threat-model.md) 和 [FAQ](docs/faq.md)。具体版本变化进入 [更新记录](CHANGELOG.md)。涉及敏感操作的界面仍须在操作前说明数据去向。

发布前执行 [首页复核步骤](CONTRIBUTING.md#homepage)，并运行 `node scripts/review-home.mjs`、`node --test` 和 `node scripts/check.mjs`。检查使用上一正式版本的 Git 标签。隐私实验只用合成内容。模型指纹另用[明确许可的公开题与回答](data/fingerprint/README.md)离线回归，不触发真实调用或扣费，保持零 npm 运行依赖。
