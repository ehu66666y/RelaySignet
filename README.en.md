<p align="center"><img src="assets/relaysignet.svg" width="72" alt="RelaySignet"></p>
<h1 align="center">RelaySignet</h1>
<p align="center">Local privacy checks and an offline receipt lab for AI relays.</p>
<p align="center"><a href="README.md">简体中文</a> · <a href="docs/README.md">Documentation</a> · <a href="SECURITY.md">Security</a> · <a href="LICENSE">MIT</a></p>

> **A properly deployed AI relay with independent client verification through RelaySignet can substantially increase your confidence in the specific route you verified.**

RelaySignet checks relay addresses and sensitive text on your device. Compare model identifiers, parameters and charges with signed receipts. When a connected observer reports access or an export, the client verifies the event and shows a persistent warning.

The [privacy and security guide](docs/security.md) covers **63 issues in 9 areas**, from accidental cookie disclosure to shared subscription exports, agent tools and billing disputes.

<a id="start"></a>

## Try it locally

Use [Node.js 24+](https://nodejs.org/en/download). Download the [latest release](https://github.com/ehu66666y/RelaySignet/releases/latest) and run `RelaySignet.cmd` on Windows, or start from source.

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

Open the loopback address printed by the command. The interface is in Chinese.

- **Prepare a support ticket.** Paste synthetic logs in **发送前检查**, mark additional text and choose **保存遮盖稿** to review the exact text file. [Walkthrough](docs/safety-checks.md#text)
- **Check a new URL.** Open **核对中转地址** to compare a configured address with an independently obtained reference. [Address checks](docs/safety-checks.md#address)
- **See an export alert.** Choose **隐私告警 → 打开模拟站主窗口**. Click **导出密文** in the second window. [Operator drill](docs/alerts.md#try)

## What can I verify?

| Question | Evidence or action | Guide |
| --- | --- | --- |
| What might my logs expose? | Local redaction of common credentials, paths and signed links. Review embedded resources and tool instructions. | [Text review](docs/safety-checks.md) |
| Can a subscription owner retrieve code? | Compare live reads and exports in a simulated account, then inspect authorized test exports locally. | [Account experiment](docs/native-audit.md) |
| Did a relay rewrite the request? | Verify supported receipts and compare model IDs, prompts, context and parameters. | [Worked example](examples/README.md) |
| Do the charges add up? | Reconcile reported usage, cache prices, multipliers and debits. | [Billing](docs/quickstart.md#bill) |
| Who accessed the data? | Distinguish requests, denials, reads, ciphertext exports and plaintext exports from a pinned observer. | [Alerts](docs/alerts.md#integrate) · [Incident response](docs/incident.md) |

## Architecture

The client checks configuration and drafts locally and protects saved originals with AES-GCM. A separate verifier checks Ed25519 signatures, the observer channel, session challenge and sequence. The local gateway lab compares Responses, Messages and Chat Completions over loopback TLS against different simulated account permissions.

[Architecture and trust boundaries](docs/architecture.md) · [Threat model](docs/threat-model.md) · [Operator guide](docs/operator.md) · [Historical attestation checks](docs/nitro.md) · [Validation](docs/validation.md)

## Explore and contribute

The lab draws on account scheduling in [Sub2API](https://github.com/Wei-Shaw/sub2api), model mapping in [New API](https://github.com/QuantumNous/new-api) and gateway hooks in [LiteLLM](https://github.com/BerriAI/litellm). Read the [source walkthrough](docs/relay-internals.md) and [design credits](docs/references.md).

[FAQ](docs/faq.md) · [Release verification](docs/releases.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security reports](SECURITY.md) · [MIT](LICENSE) · [Fixture license](test/fixtures/nitro/README.md)
