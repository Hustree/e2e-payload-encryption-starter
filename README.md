# e2e-payload-encryption-starter

> Encrypted request and response bodies between a React frontend and a Quarkus backend. A starter to read and extend, not a finished security layer.

[![Backend CI](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/frontend-ci.yml)
[![CodeQL](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/codeql.yml/badge.svg)](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Demo walkthrough](docs/assets/demo.gif)

## What this is

A small reference for encrypting JSON bodies **in both directions** between a browser and an API server, using [JWE compact serialization (RFC 7516)](https://www.rfc-editor.org/rfc/rfc7516) with **RSA-OAEP-256** (key wrap) and **AES-256-GCM** (content). It is for developers who want to see the whole pattern in a few files.

**Know these limits before you use it.** Details are in the [threat model](#threat-model).

- The frontend does **not pin** the backend key. Whoever can change what the server sends can read and forge everything.
- Responses are **not signed**, and nobody is authenticated.
- Replay protection is **one process only**. It does not work across several instances that share a key.
- HTTPS is still required. The demo runs on plain HTTP on localhost.

## How it works in 30 seconds

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant S as Backend

    Note over B: Boot: generate ephemeral<br/>RSA key pair (per tab)

    B->>S: GET /.well-known/jwks.json
    S-->>B: backend public JWK (kid)

    Note over B: User submits form
    B->>B: Encrypt JSON → JWE<br/>RSA-OAEP-256 + A256GCM<br/>rkt + nonce + ts in the protected header

    B->>S: POST /api/encrypted/loan<br/>body { jwe }<br/>header X-Frontend-Public-Key
    S->>S: Decrypt with backend private key
    S->>S: Check response key matches rkt<br/>timestamp within 60s, nonce unused
    S->>S: Process request
    S->>S: Encrypt response → JWE<br/>to frontend public key
    S-->>B: { encrypted: true, jwe }

    B->>B: Decrypt with frontend private key<br/>Render result
```

## Threat model

**What TLS already covers.** With HTTPS, someone on the network cannot read or change requests or responses. If TLS runs all the way into your application process and nothing in between sees plaintext, this pattern adds very little.

**What this adds.** Bodies stay encrypted after TLS is terminated at a load balancer, CDN or proxy. Access logs, body captures, WAF logs and passive taps between that point and the application see compact JWE, not JSON. It does not cover logs or traces taken inside the application after it decrypts.

A request captured there cannot be used again:

- **Resending it** is refused. The server accepts each `nonce` once, and only within 60 seconds of `ts`.
- **Asking for the reply under another key** is refused. The request names the only response key allowed (`rkt`, its [RFC 7638](https://www.rfc-editor.org/rfc/rfc7638) thumbprint), inside the authenticated header.

**What it does not do:**

- **An active attacker at the terminator or a hostile server wins.** The backend public key and the JavaScript itself come over the same TLS channel. Whoever can change responses can swap the key or the script. A test shows a swapped key reading a request.
- **Responses can be forged** by anyone who has seen the frontend public key, which travels in a plain header. A test shows this.
- **A compromised browser wins.** XSS or a malicious extension sees the form before encryption. The private key is not exportable, but injected code can still use it or replace it.
- **Nobody is authenticated.** Anyone can encrypt a new request to the public key.
- **Replay memory is local and bounded.** It holds up to 100,000 nonces in one process. When full it refuses new requests, so put rate limiting in front. Several instances sharing a key pair need a shared store.
- **No forward secrecy.** Whoever gets the backend private key can decrypt requests recorded while that process was running.
- **Headers, URLs, sizes and timing** stay visible, including the JWE header (`kid`, `rkt`, `ts`, `nonce`).

**Not included:** user authentication, sessions, persistent keys, rate limiting. See [SECURITY.md](SECURITY.md) for the limits and possible fixes.

## Stack

| Layer | Tech |
|---|---|
| Backend | Java 17, Quarkus 3, Nimbus JOSE+JWT, JUnit 5, REST-Assured |
| Frontend | React 19, TypeScript, Create React App (no longer maintained upstream), [`jose`](https://github.com/panva/jose), axios, Playwright |
| CI | GitHub Actions, CodeQL (Java + TS) |

## Quick start

You need Java 17 or later and Node 22 or later.

```bash
git clone https://github.com/Hustree/e2e-payload-encryption-starter.git
cd e2e-payload-encryption-starter
./scripts/dev.sh
```

Then open http://localhost:3000.

If ports 8080 or 3000 are taken, move both sides together:

```bash
QUARKUS_HTTP_PORT=8090 PORT=3090 \
REACT_APP_API_URL=http://localhost:8090 \
QUARKUS_HTTP_CORS_ORIGINS=http://localhost:3090 ./scripts/dev.sh
```

- Backend alone: `cd backend && ./mvnw quarkus:dev` → http://localhost:8080
- Frontend alone: `cd frontend && npm install && npm start` → http://localhost:3000
- Headless smoke test: `cd scripts && npm install && npm run smoke`

## Features

- **Bidirectional JWE.** Requests are encrypted to the backend public key, responses to a per-tab frontend public key sent in the `X-Frontend-Public-Key` header.
- **Hybrid envelope encryption.** A fresh AES key and IV per message, one RSA operation per direction. The server accepts only RSA-OAEP-256 with A256GCM.
- **Replay checks.** `rkt`, `ts` and `nonce` sit in the JWE protected header, which the GCM tag authenticates. Stale, repeated and re-keyed requests are refused.
- **JWKS-based key distribution.** The frontend fetches the backend public key from `/.well-known/jwks.json` at boot. A restart creates a new key, so reload the page afterwards.
- **Ephemeral frontend keys.** Each tab generates its own RSA key pair with a non-exportable private key.

## Repo layout

```
e2e-payload-encryption-starter/
├── backend/                 Quarkus + Nimbus JOSE+JWT service
├── frontend/                React + jose-library app
├── docs/                    Architecture, API, ADRs, encryption primer, glossary
│   ├── adr/                 Architecture Decision Records
│   └── assets/              README images (demo.gif)
├── demo/sample-requests/    .http fixtures for the REST endpoints
├── scripts/dev.sh           Run backend + frontend concurrently
├── scripts/smoke-e2e.mjs    Headless bidirectional roundtrip test
├── CLAUDE.md                Agent orientation (root)
├── LICENSE                  MIT
└── .github/                 CI workflows, templates
```

## Documentation

- [Architecture](docs/architecture.md) — layers, mermaid sequence diagram, key lifecycle
- [Getting Started](docs/getting-started.md) — setup, dev loop, troubleshooting
- [API Reference](docs/api.md) — endpoints with JWE examples
- [Configuration](docs/configuration.md) — every backend + frontend knob
- [Encryption Explained](docs/encryption-explained.md) — beginner-friendly walkthrough of hybrid encryption
- [Glossary](docs/glossary.md) — jargon dictionary (RSA-OAEP, AES-GCM, JWE, JWKS, AAD, kid)
- [ADRs](docs/adr/) — Architecture Decision Records

## For AI agents

Start with [`CLAUDE.md`](CLAUDE.md). Each major directory (`backend/`, `frontend/`) has its own `CLAUDE.md` with local conventions. Rules, conventions, and "what not to do" live there — not scattered across code comments.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Commits follow Conventional Commits. Please keep CI green.

## Security

Vulnerabilities: see [SECURITY.md](SECURITY.md). Do **not** open a public issue for a vulnerability.

## License

MIT — see [LICENSE](LICENSE).
