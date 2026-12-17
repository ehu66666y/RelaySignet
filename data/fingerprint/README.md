[首页](../../README.md) / [模型指纹](../../docs/fingerprint.md) / 数据来源与许可

# 公开回答的来源和重建方法

## 来源与许可

**测量数据**　Tomáš Bruckner，© 2026 Tomas Bruckner。[*Single-token output distributions as behavioral fingerprints of large language models*](https://doi.org/10.5281/zenodo.21278557)，Zenodo v1，2026-07-08，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。采集经 OpenRouter 完成，服务商与模型名称取自档案中的标签。引用时请保留作者、题名、DOI、许可和修改说明。

**问题文本**　Tomáš Bruckner，[配套软件 v1](https://doi.org/10.5281/zenodo.21278793)，2026-07-09，[MIT 许可](LICENSE-PROMPTS.txt)。`suite.json` 取自 `config/prompts.json` 的四种系统提示和 32 个问题，保持原文，按语言和题名重排。原作者的采集与统计程序不随项目运行。

**修改说明**　RelaySignet 从测量档案中选取部分题目和有效回答，执行自有规范化与词表编码，按时间拆分、重新计算分布与置换统计。保留服务商与模型标签摘要，删除单次请求标识、原始用量与原始响应。下列派生资料、[结果表](../../docs/data/fingerprint-evaluation.json)及截图中的数据沿用 CC BY 4.0。软件实现为 [RelaySignet MIT](../../LICENSE)。原作者和服务商未为本项目的判断背书。

## 对应文件

| 文件 | 内容 |
| --- | --- |
| [suite.json](suite.json) | 来源、指纹方案编号、题目、参考标签、模型响应标识、提供方数量与排除记录 |
| [reference.json](reference.json) | 每题词表和各标签的前 12 个有效回答编码。词表只由建库数据生成 |
| [calibration.json](calibration.json) | 每题随后 6 个有效回答，用于检查方法和选取混用实验的相近标签 |
| [holdout.json](holdout.json) | 每题最后 6 个有效回答。评测时移除标签，仅交给比较器编码后的数据 |
| [providers.json](providers.json) | 9 个快速、3 个完整的跨服务商对照。与时间切分实验使用同一原始资料 |
| [pins.mjs](../../src/fingerprint/pins.mjs) | 各 JSON 内容重新序列化后的 SHA-256，省略文件末尾换行 |
| [history.mjs](../../src/fingerprint/history.mjs) | 公开对照曾出现差异的标签，只供评分后显示 |

## 复核原始资料

直接从上述 DOI 的文件区取得两个 ZIP。复制到项目根目录下自建的 `.research/pamela/`，保持下表文件名。无需解压、登录中转或执行资料内的脚本。只需浏览结果时可跳过下载。

| 文件 | 大小（字节） | 本项目复核的 SHA-256 |
| --- | ---: | --- |
| `pamela-publish-data.zip` | 52,366,366 | `160104321694472ba328d48de6f6b93ee962d0e97fb4d212a023efa5a2de9f7c` |
| `pamela-publish-code.zip` | 63,741 | `8a9c8db47609fd0682a44398e55a4e0b322cf3ae479c3189f0874aae928044ef` |

两份 ZIP 的 MD5 与 Zenodo 元数据一致。程序以 SHA-256 限制输入。`main-02/manifest.json` 对应的题目哈希为 `32f4fc3ab5077438f362bb4d0c06d1ebbe2bb5d2e0809474045dcd60a6b592c1`，配置哈希为 `b188f9983ddd0046f7f754e9709fc5d700f9a2781d38d94b55742b9c38ac24e3`，均与配套软件中的文件字节相符。较早的 `main-01` 采用另一份配置，未合并。

在干净的工作副本中，用 Node.js 24 和 Python 3.11 或更新的标准库重建。第一条命令重写本目录的 JSON 和固定摘要，第二条离线重算并逐字段比对已发布结果。第三条用独立的 Python 熵公式从原始数据复核两种模式的 296 个同标签散度，最后检查重建差异。

```sh
node scripts/build-fingerprints.mjs .research/pamela
node scripts/evaluate-fingerprints.mjs
python scripts/audit-fingerprint-source.py .research/pamela
git diff --exit-code -- data/fingerprint src/fingerprint/pins.mjs
```

[取数代码](../../scripts/extract-fingerprints.py)只读固定成员，检查原始生成记录的 `gen_id` 唯一，同时检查模型、题目、语言、重复序号组成的键唯一。[建库脚本](../../scripts/build-fingerprints.mjs)审核有效性和分组。只有维护者有意重新生成评测记录时才运行 `node scripts/evaluate-fingerprints.mjs --write`。

## Attribution for redistributors

The measurements in this directory are adapted from Tomáš Bruckner (2026), [Single-token output distributions as behavioral fingerprints of large language models](https://doi.org/10.5281/zenodo.21278557), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). RelaySignet selected and normalized responses, encoded words, split observations by time and provider, and recalculated statistics. The exact prompt subset comes from the author's [companion software](https://doi.org/10.5281/zenodo.21278793) under [MIT](LICENSE-PROMPTS.txt).
