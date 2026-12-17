<p align="center"><img src="assets/relaysignet.svg" width="72" alt="RelaySignet"></p>
<h1 align="center">RelaySignet</h1>
<p align="center">Local privacy checks and an offline receipt lab for AI relays.</p>
<p align="center"><a href="README.md">简体中文</a> · <a href="docs/README.md">Documentation</a> · <a href="SECURITY.md">Security</a> · <a href="LICENSE">MIT</a></p>

> **A properly deployed AI relay with independent client verification through RelaySignet can substantially increase your confidence in the specific route you verified.** A logo alone establishes no protection for the rest of the site or for account history.

**v0.4.0 · Privacy alerts research preview.** The intended model sees the complete original prompt, code and conversation. The client handles protocol state and cryptography. No local model, preset question or template is required for this research path. This repository currently provides a loopback experiment with a synthetic origin. No production private route is authorized.

## What happens if the operator exports my data?

The client displays a persistent warning as soon as it verifies an observed access request, denial, plaintext read, ciphertext export or plaintext export. The default drill uses an encrypted synthetic record. Run `node bin/relaysignet.mjs serve`, select **隐私告警 → 打开模拟站主窗口** and click **导出密文** in the second window. For the separate account access experiment, run `node scripts/observe-native.mjs` and press Enter in that terminal.

[Connect an independent observer](docs/alerts.md#integrate) using `serve --alert-trust FILE`. This disables the drill. The local verifier checks the pinned key, user channel, session challenge, freshness and event chain. A lost heartbeat or a gap is visible. No operator keys are pretrusted. A silent disk copy or activity on an unmonitored provider account may leave no signal. Exporting ciphertext does not prove access to the plaintext.

## Can a subscription owner still read the original?

[AEGIS](https://arxiv.org/abs/2606.16358) reports real upstream experiments using an attested router. This covers the data path through the relay. If the provider separately exposes a copy to the account owner, the router cannot revoke that access. Account ownership alone does not establish universal readback either. [Product evidence](docs/native-inference.md) · [Source review](docs/relay-internals.md#native)

In [27 local transfers](docs/data/native.json), native Responses, Messages and Chat Completions request and response bodies survived byte-for-byte. All mock accounts showed empty history. The owner recovered 0/9 conversations in the metering-only condition, 9/9 with readback and 6/9 when readback started after turn one. Replaying context exposed the original code in later turns. These counts describe simulated policies. There were no real model calls, subscription tests or hardware-confidential sessions.

Run `node bin/relaysignet.mjs native` or use `native --api responses --stdin` with an arbitrary synthetic JSON request. The mock streams protocol events and performs no inference. See [wire tests and local export inspection](docs/native-audit.md) and [historical AWS Nitro verification](docs/nitro.md).

## Primary threat model — operator-controlled subscription pools

[25 controlled experiments](docs/subscription-pools.md) separate the ordinary host, processing worker, mock provider and test client. The worker establishes real TLS 1.3 over a local TCP relay. When the host holds the decryption key, encrypted ingress can still lead to plaintext processing. With a separate worker, the test operator can still read retained copies through a simulated account export. An upstream that reports slot A while charging slot B can generate the same observable evidence as an honest one.

These experiments use synthetic accounts and local processes only. They cannot establish hardware isolation, real subscription eligibility or the prevalence of these practices. [Machine-readable observations](docs/data/pool.json)

## Run locally

Use Node.js 24 or newer. No npm installation, key or subscription is required for the built-in tasks.

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

Open the printed loopback URL. Choose **订阅池验证 → 原文透传与导出核对** to explore owner access and check local synthetic exports. Choose **私密工作台** to run local tasks and search reference material. The static page blocks data connections. The optional `guard` process returns scan counts only. A separate `chat` process talks only to your explicitly configured, trusted offline engine at a literal loopback address. A local address alone does not guarantee the engine is offline.

`node bin/public-kit.mjs` prints the public request without sending it. The separate download command requires explicit opt-in, an authorized HTTPS service and a key. A real request may cost money. The project tested this with a local synthetic server only.

## Verify the worked example

The optional pool wire experiment and full test suite require an existing OpenSSL executable. The local UI and basic receipt lab require only Node.js and a modern browser.

```sh
node bin/relaysignet.mjs verify examples/alias/receipt.json --trust examples/alias/checkpoint.json
node bin/relaysignet.mjs native
node bin/relaysignet.mjs nitro test/fixtures/nitro/aws_nitro_document.base64
node bin/relaysignet.mjs pool --scenario sealed-export
node bin/relaysignet.mjs demo --scenario alias --loopback --out my-run
node bin/relaysignet.mjs share my-run/lab.receipt.json --trust my-run/local.trust.json
node bin/relaysignet.mjs list
node --test
```

The alias sample shows identical requested and displayed names while the upstream identifier differs. The synthetic answer still matches. A gateway signature describes an observation. It cannot identify internal weights, guarantee upstream retention or prove who controls a subscription.

Keep your original local checkpoint separate. A bundle and checkpoint supplied by the same untrusted party can be fabricated together. Verification checks validity at the recorded receipt time and does not retrieve new revocations.

## Design

- Check account ownership, recovery, sessions, organization privileges, history, files, exports, compliance logs and cloud tasks separately.
- Authenticate the simulated connection and bind it to a fresh challenge and ephemeral key. The lab uses Ed25519, X25519, HKDF-SHA-256 and AES-256-GCM via Web Crypto.
- Keep ordinary host interfaces restricted to encrypted frames and accounting fields. The mock worker shares the process with the host. A local administrator can read memory.
- Compare requested, forwarded, upstream and displayed model names. Report parameter changes, stream completeness, usage, quoted rates and debits separately.
- Recalculate a manual station invoice locally with `node bin/relaysignet.mjs bill` and the [sample JSON](examples/statement.json) on standard input. The upstream subscription cost remains unknown.
- Do not send private text or enable failover when evidence is missing. No lab outcome can unlock real traffic.

[Source walkthrough](docs/relay-internals.md) · [Protocol](docs/protocol.md) · [Test evidence](docs/validation.md) · [Attribution](docs/references.md) · [Roadmap](docs/roadmap.md)

For security reports, use only synthetic material. Do not post prompts, secrets or full personal receipts to public issues.
