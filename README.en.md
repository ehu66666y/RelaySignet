<p align="center"><img src="assets/relaysignet.svg" width="72" alt="RelaySignet"></p>
<h1 align="center">RelaySignet</h1>
<p align="center">Local privacy checks and an offline receipt lab for AI relays.</p>
<p align="center"><a href="README.md">简体中文</a> · <a href="docs/README.md">Documentation</a> · <a href="SECURITY.md">Security</a> · <a href="LICENSE">MIT</a></p>

> **A properly deployed AI relay with independent client verification through RelaySignet can substantially increase your confidence in the specific route you verified.**

**The relay says GPT-5.4. Do its responses behave like GPT-5.4?** Check model names, parameters and charges in receipts, then compare independently collected responses. RelaySignet also reviews addresses, redacts sensitive logs and verifies access or export events from a connected observer.

[Fingerprint study](docs/fingerprint.md) · [Privacy guide](docs/security.md) · [Billing](docs/quickstart.md#bill) · [Incident response](docs/incident.md)

<a id="start"></a>

## Replay a model switch

Use [Node.js 24+](https://nodejs.org/en/download). Download and extract the [latest release](https://github.com/ehu66666y/RelaySignet/releases/latest), then run `RelaySignet.cmd` on Windows. To start from source, use the following commands.

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

Open the loopback address and choose **模型指纹 → 公开回放**. The Chinese interface starts with a GPT-5.4 claim and 192 held-out GPT-5.4 mini responses. Select a cell to compare answer frequencies. To repeat this example in the terminal, run

```sh
node bin/relaysignet.mjs fingerprint --claim openai/gpt-5.4 --replay openai/gpt-5.4-mini
```

The offline library covers **148 model labels, 4 languages and 32 probes** from [PAMELA](https://doi.org/10.5281/zenodo.21278557). You can also [collect public probes on an authorized endpoint](docs/fingerprint.md#sample) or [compare two independent captures](docs/fingerprint.md#pair).

[Interface](docs/assets/fingerprint.png) · [Holdout results](docs/fingerprint.md#results) · [Data attribution](data/fingerprint/README.md)

## What to check

| When | What you can do | Guide |
| --- | --- | --- |
| Choosing a relay | Compare the host, port and path. Review account recovery, history and exports. | [Address checks](docs/safety-checks.md) · [Account controls](docs/account.md) |
| Sharing logs | Review credentials, cookies and signed links before saving a redacted copy. | [Text review](docs/safety-checks.md#text) |
| Checking a model | Compare model IDs and parameter changes in a receipt, then test behavior on separate samples. | [Receipt example](examples/README.md) · [Results](docs/fingerprint.md#report) |
| Reviewing charges | Reconcile usage, cache pricing, multipliers and debits. | [Billing](docs/quickstart.md#bill) |
| Investigating an alert | Distinguish access requests, denials, reads and exports. Check gaps in the observer feed. | [Alerts](docs/alerts.md) · [Response](docs/incident.md) |

The searchable [security guide](docs/security.md) covers **63 issues in 9 areas**, including shared accounts, tool permissions and retention.

## How the checks work

The client checks observer signatures, session binding and sequence numbers. The gateway lab uses loopback TLS to compare requests and receipts across simulated accounts. A separate statistical test compares answer distributions with the public reference library or a trusted capture. Each result retains its own scope.

[Architecture](docs/architecture.md) · [Protocol](docs/protocol.md) · [Historical attestation](docs/nitro.md) · [Validation](docs/validation.md)

## Reproduce and contribute

The gateway experiments draw on [Sub2API](https://github.com/Wei-Shaw/sub2api), [New API](https://github.com/QuantumNous/new-api) and [LiteLLM](https://github.com/BerriAI/litellm). The fingerprint comparison adapts [Tomáš Bruckner's multilingual probe design](https://arxiv.org/abs/2607.10252) with an independent implementation and validation protocol.

[FAQ](docs/faq.md) · [Design credits](docs/references.md) · [Release verification](docs/releases.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security reports](SECURITY.md) · [MIT software](LICENSE) · [CC BY 4.0 data](data/fingerprint/README.md) · [Other fixtures](test/fixtures/nitro/README.md)
