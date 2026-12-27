# e2e-payload-encryption-starter

> Reference implementation of end-to-end encrypted request/response payloads between a React frontend and a Quarkus backend — designed to be read and extended by humans **and** AI agents.

[![Backend CI](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/frontend-ci.yml/badge.svg)](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/frontend-ci.yml)
[![CodeQL](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/codeql.yml/badge.svg)](https://github.com/Hustree/e2e-payload-encryption-starter/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![Demo walkthrough](docs/assets/demo.gif)

## What this is

A small, opinionated reference implementation showing how to encrypt JSON payloads **in both directions** between a browser and an API server, so that request and response bodies are unreadable to logs and inspectors that sit where TLS has already ended. The wire format is [JWE compact serialization (RFC 7516)](https://www.rfc-editor.org/rfc/rfc7516) with a hybrid envelope of **RSA-OAEP-256** (key wrap) + **AES-256-GCM** (content encryption). Read the threat model below before relying on it: it does not stop an active attacker.

The project is sized as a **coding-standards exemplar** — small enough that an AI agent can model the entire codebase in context, large enough to demonstrate the real pattern.

## How it works in 30 seconds

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant S as Backend

    Note over B: Boot — generate ephemeral<br/>RSA key pair (per tab)

    B->>S: GET /.well-known/jwks.json
    S-->>B: backend public JWK (kid)

    Note over B: User submits form
    B->>B: Encrypt JSON → JWE<br/>RSA-OAEP-256 + A256GCM<br/>nonce + ts in the protected header

    B->>S: POST /api/encrypted/loan<br/>body { jwe }<br/>header X-Frontend-Public-Key
    S->>S: Decrypt with backend private key
    S->>S: Check header timestamp (±60s)
    S->>S: Process request
    S->>S: Encrypt response → JWE<br/>to frontend public key
    S-->>B: { encrypted: true, jwe }

    B->>B: Decrypt with frontend private key<br/>Render result
```

## Threat model

**What it adds over TLS:** bodies stay encrypted after TLS termination. A party that only *reads* traffic there (access logs, APM traces, WAF or CDN body logging, a passive sidecar tap) sees compact JWE, not JSON.

**What it does not do:**

- **An active attacker on the path or a hostile server wins.** The backend public key and the JavaScript itself arrive over the same TLS channel. Whoever can change responses can swap the JWKS key or the script and read everything.
- **A compromised browser wins.** XSS or a malicious extension sees the form before encryption. The private key is not exportable, but injected code can still use it or replace it.
- **Nobody is authenticated.** Anyone can encrypt a request to the public key. Responses are encrypted, not signed, so anyone who has the frontend public key can forge one.
- **The response key is not tied to the request.** It travels in a plain header. Someone who captures a request can resend it within 60 seconds with their own key and read the reply, which repeats the submitted data.
- **Replay is limited, not prevented.** The timestamp is authenticated, so a request expires after 60 seconds. The nonce is not stored.
- **Headers, URLs, sizes and timing** are visible as usual.

**Not included:** user authentication, sessions, persistent keys, rate limiting. See [SECURITY.md](SECURITY.md) for the limits and the fixes they need.

## Stack

| Layer | Tech |
|---|---|
| Backend | Java 17, Quarkus 3, Nimbus JOSE+JWT, commons-codec, JUnit 5, REST-Assured |
| Frontend | React 19, TypeScript, Create React App, [`jose`](https://github.com/panva/jose) library, axios, Playwright |
| CI | GitHub Actions, CodeQL (Java + TS) |

## Quick start

```bash
git clone https://github.com/Hustree/e2e-payload-encryption-starter.git
cd e2e-payload-encryption-starter
./scripts/dev.sh
```

Then open http://localhost:3000.

- Backend alone: `cd backend && ./mvnw quarkus:dev` → http://localhost:8080
- Frontend alone: `cd frontend && npm install && npm start` → http://localhost:3000
- Headless smoke test: `cd scripts && npm install && npm run smoke`

## Features

- **Bidirectional JWE.** Requests are encrypted to the backend public key, responses to a per-tab frontend public key sent in the `X-Frontend-Public-Key` header.
- **Hybrid envelope encryption.** A fresh AES key and IV per message, one RSA operation per direction. The server accepts only RSA-OAEP-256 with A256GCM.
- **Freshness check.** `ts` and `nonce` sit in the JWE protected header, which the GCM tag authenticates. The server rejects requests older or newer than 60 seconds.
- **JWKS-based key distribution.** The frontend fetches the backend public key from `/.well-known/jwks.json` at boot. A restart creates a new key, so reload the page afterwards.
- **Ephemeral frontend keys.** Each tab generates its own RSA key pair with a non-exportable private key.

## Repo layout

```
e2e-payload-encryption-starter/
├── backend/                 Quarkus + Nimbus JOSE+JWT service
├── frontend/                React + jose-library app
├── docs/                    Architecture, API, ADRs, encryption primer, glossary
│   ├── adr/                 Architecture Decision Records
│   └── assets/              README images (demo.gif, hero.png)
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

See [CONTRIBUTING.md](CONTRIBUTING.md). Commits follow Conventional Commits. All PRs require green CI.

## Security

Vulnerabilities: see [SECURITY.md](SECURITY.md). Do **not** open a public issue for a vulnerability.

## License

MIT — see [LICENSE](LICENSE).
