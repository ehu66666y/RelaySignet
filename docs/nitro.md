[首页](../README.md) / [原厂推理研究](native-inference.md) / 历史硬件证明

# 离线检查 AWS Nitro 证明

一张由 AWS 签过的历史证明，可以用于检查验签实现。它本身不能证明今天的站点正在运行对应代码。这里的命令没有访问在线站点或授权传输的功能。

```sh
node bin/relaysignet.mjs nitro test/fixtures/nitro/aws_nitro_document.base64
node --test test/nitro.test.mjs
```

输入为本地二进制 CBOR 或后缀为 `.base64` 的标准 Base64 编码。使用 Node.js 24+ 和本机已有的 OpenSSL 3.x。只输出归档摘要与校验状态，未输出实例 ID、证书原文、挑战值或用户数据。摘要仍可关联到具体证明。

## 实际检查了什么

[解析器](../src/nitro/cbor.mjs)限制长度、深度、键类型、重复键与对象尾部，接受 Nitro 所需的定长 CBOR 子集。只接受单一 ES384 保护头、空未保护头与 96 字节签名。按 [RFC 9052 第 4.4 节](https://www.rfc-editor.org/rfc/rfc9052.html#section-4.4) 使用原始负载和保护头构造签名输入，使用 Node.js 的 P-384 验证。

[核验程序](../src/nitro/evidence.mjs)固定 [AWS 公布的商业分区 G1 根证书指纹](https://docs.aws.amazon.com/enclaves/latest/user/verify-root.html)，检查每一级签名、顺序、CA 身份和叶证书算法。将规范化后的公开证书临时写入独立目录，通过 [OpenSSL verify](https://docs.openssl.org/3.5/man1/openssl-verify/) 用唯一的固定根在签名所载时间核查路径，随后清理该目录。没有读取账号信息或下载证书。未覆盖其他分区、在线撤销、可信时间戳或当前会话。

| 公开归档 | ES384 和签名所载时间的标准证书链 | 额外 `-x509_strict` 检查 | 挑战字段存在 | 当前连接通过 |
| --- | --- | --- | --- | --- |
| [2022-11-09 样本](../test/fixtures/nitro/README.md) | 通过 | 未通过 | 是 | 否 |
| [2025-05-05 样本](https://github.com/anchorageoss/awsnitroverifier/blob/e3abf764dbd9ad81caee74ddb4a7cc3d9a454dae/testdata/turnkey-prod.base64) | 通过 | 未通过 | 否 | 否 |

本机 OpenSSL 3.5.7 在附加严格检查下报告两个样本的叶证书均缺少 Authority Key Identifier，2022 样本另有中间证书标识字段缺失。两项结果独立展示。[附加检查](https://docs.openssl.org/3.5/man1/openssl-verification-options/)可能随 OpenSSL 版本变化。第二份样本的解码 SHA-256 为 `c3742e1f860d581c5828db7964f6220b264319e2bd04cbc23ce8d0087fc28cc2`，仓库只附第一份公开样本。

**报告中的 `liveSessionVerified` 和 `privateIngress` 始终为 false。** 没有拿到由当前客户端发出的新挑战，无法检验时效、重放、受审版本、撤销或当次 TLS 密钥。三项镜像度量非零仅排除一种明显异常。它们还必须匹配独立批准的镜像度量。归档样本与 RelaySignet 的镜像无关。

## 生产连接还需要什么

[参考项目的客户端](https://github.com/SipengXie2024/confidential-llm-router/blob/29720fb69528f8e0c9fffcd775d32eb37a9722f4/backend/internal/sidecar/verify.go#L22-L84)把新挑战、PCR 和实际 TLS 叶证书的哈希与硬件签名绑定。客户端还要核对独立发布并签名的程序与配置清单，拒绝调试和回滚，绑定实际发送连接，换钥重验。详见 [AWS 的证明说明](https://docs.aws.amazon.com/enclaves/latest/user/set-up-attestation.html)。

这一步能缩小网关上允许读到明文的程序范围。它不约束原厂另行向账号所有者展示哪些记录。[账号风险的独立对照](native-audit.md#worlds)
