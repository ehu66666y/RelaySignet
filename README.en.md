<p align="center"><img src="assets/relaysignet.svg" width="72" alt="RelaySignet"></p>
<h1 align="center">RelaySignet</h1>
<p align="center">Local privacy checks and an offline receipt lab for AI relays.</p>
<p align="center"><a href="README.md">简体中文</a> · <a href="docs/README.md">Documentation</a> · <a href="SECURITY.md">Security</a> · <a href="LICENSE">MIT</a></p>

**Real text stays on your device.** Version 0.1.0 has no production upstream connector, hardware trust root or account verification service. The receipt lab only accepts IDs from a fixed synthetic corpus. Its keys and policy are created locally for each experiment.

## Primary threat model — operator-controlled subscription pools

[25 controlled experiments](docs/subscription-pools.md) separate the ordinary host, processing worker, mock provider and test client. The worker establishes real TLS 1.3 over a local TCP relay. When the host holds the decryption key, encrypted ingress can still lead to plaintext processing. With a separate worker, the test operator can still read retained copies through a simulated account export. An upstream that reports slot A while charging slot B can generate the same observable evidence as an honest one.

These experiments use synthetic accounts and local processes only. They cannot establish hardware isolation, real subscription eligibility or the prevalence of these practices. [Machine-readable observations](docs/data/pool.json)

## Run locally

Use Node.js 24 or newer. No dependency installation, API key or subscription is required.

```sh
git clone https://github.com/ehu66666y/RelaySignet.git
cd RelaySignet
node bin/relaysignet.mjs serve
```

Open the printed loopback URL. The Chinese UI provides a text preview, manual masking, encrypted local files, an account-access checklist, a receipt lab and offline verification. The static page has a connection-denying Content Security Policy. The optional `guard` process offers an authenticated local chat-completions endpoint that returns **scan counts only**. It never calls a model.

## Verify the worked example

The optional pool wire experiment and full test suite require an existing OpenSSL executable. The local UI and basic receipt lab require only Node.js and a modern browser.

```sh
node bin/relaysignet.mjs verify examples/alias/receipt.json --trust examples/alias/checkpoint.json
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
