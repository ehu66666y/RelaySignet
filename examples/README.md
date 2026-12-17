[首页](../README.md) / [文档](../docs/README.md) / 可复现实例

# 公开样本

所有文件使用虚构输入。仓库里没有私钥、订阅凭据或真实聊天。

## 公开问题和本机报价

[固定问题](public-request.json)交给中转。[通用回答](public-kit.json)可以导入本机工作台。[报价字段](private-quote.json)只进入本机处理。公开问题里的占位符是字段规格，与用户输入无关。

在项目根目录用 PowerShell 7 运行以下命令。预期 36 件、单价 12.80 元、本机合计 460.80 元。该命令不联系任何站点。

```powershell
Get-Content -Raw -Encoding utf8 examples/private-quote.json | node bin/relaysignet.mjs work --task quote --kit examples/public-kit.json --show
```

另外运行 `node bin/relaysignet.mjs work-test` 可查看完整的[站方留存对照](../docs/private-work.md#evidence)。

## 展示名称相同，上游标识改变

[回执](alias/receipt.json) · [核对文件](alias/checkpoint.json) · [脱敏摘要](alias/summary.json)

在项目根目录执行：

```sh
node bin/relaysignet.mjs verify examples/alias/receipt.json --trust examples/alias/checkpoint.json
node bin/relaysignet.mjs share examples/alias/receipt.json --trust examples/alias/checkpoint.json
```

| 字段 | 预期 | 解读 |
| --- | --- | --- |
| `signature` | `valid` | 本地实验签名有效 |
| `models.requested` / `models.displayed` | `rs-text-1` | 请求与界面相同 |
| `models.sent` / `models.upstream` | `rs-text-small` | 实际模拟请求与原始返回均为其他标识 |
| `behavior` | `match` | 固定代码题仍得到 `4-14-2` |
| `billing.status` | `match` | 180 微美元模拟费用，与报价一致 |
| `privacy` | `no-real-route` | 没有真实线路的隐私结论 |

两份样本来自同一个仓库，只用于测试互操作性。真正核验要保留原来由自己设备生成的核对文件。分开保存，不能以后用站方提供的版本替换它。

## 负向检查

复制一份回执，将任意一个 `rs-text-small` 改成 `rs-text-large`，保留原有核对文件再运行验签。预期拒绝，不输出回答。格式化 JSON 也可能先触发编码校验。更多情况可执行 `node --test test/protocol.test.mjs`。

## 本地隐私检查

[虚构文本](text.txt)含姓名、邮箱和地址各一处。[账号示例](account.json)说明站方有恢复权但自查未发现历史时仍保留风险。见[标准输入命令](../docs/quickstart.md#cli)。

## 重新生成

```sh
node bin/relaysignet.mjs demo --scenario alias --sample code --out my-example
```

新实验使用新密钥、挑战、请求编号和时钟。模型、行为与费用结论应一致，完整文件不会逐字相同。
