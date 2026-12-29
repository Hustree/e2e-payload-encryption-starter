# Architecture

## Overview

This project is a reference implementation of **end-to-end encrypted request/response payloads** between a browser and an API server. Both directions use the [JWE compact serialization](https://www.rfc-editor.org/rfc/rfc7516) with an envelope of **RSA-OAEP-256** (key wrap) and **AES-256-GCM** (content encryption).

Two deployables:

- **`backend/`** — Quarkus 3 + Java 17 + Nimbus JOSE+JWT. Serves a JWKS endpoint, accepts encrypted loan applications, and returns encrypted responses.
- **`frontend/`** — React 19 + TypeScript. Generates a per-session key pair, fetches the backend public key from JWKS, encrypts the request, and decrypts the response.

## Bidirectional flow

```mermaid
sequenceDiagram
    participant FE as Frontend (browser)
    participant BE as Backend (Quarkus)

    Note over FE: At boot: generate ephemeral RSA key pair

    FE->>BE: GET /.well-known/jwks.json
    BE-->>FE: { keys: [ backend public JWK ] }
    Note over FE: Cache backend public key by kid

    Note over FE: User submits loan form
    FE->>FE: Encrypt JSON → JWE (RSA-OAEP-256 + A256GCM)
    Note over FE: rkt + ts + nonce go in the protected header

    FE->>BE: POST /api/encrypted/loan<br/>body: { jwe }<br/>header: X-Frontend-Public-Key (frontend JWK)
    BE->>BE: Decrypt JWE with backend private key
    BE->>BE: Check rkt, timestamp (±60s), unused nonce
    BE->>BE: Process loan → response JSON
    BE->>BE: Import frontend JWK from header
    BE->>BE: Encrypt response → JWE with frontend public key
    BE-->>FE: { encrypted: true, jwe: "..." }

    FE->>FE: Decrypt response JWE with frontend private key
    FE->>FE: Render result
```

## Why end-to-end, not just TLS?

TLS only protects data between the browser and whatever terminates TLS — typically a load balancer, CDN, or reverse proxy. Once terminated, the plaintext is visible to every intermediary in the request path: access logs, WAFs, sidecars, and any compromised node between the edge and the application container.

Payload encryption keeps bodies unreadable to parties that only read traffic after TLS has ended: proxy or CDN body logs, passive sidecar taps, APM traces and debug dumps taken before the application decrypts. It does not stop a party that can change traffic. See the threat model in the [README](../README.md#threat-model).

TLS is still required. JWE sits on top of it, not instead.

## Backend package layout

```
com.example
├── crypto/
│   ├── RSAKeyManager.java          generates + serves the backend RSA key pair
│   └── HybridEncryptionService.java JWE encrypt/decrypt (Nimbus JOSE+JWT)
├── model/
│   ├── EncryptedPayload.java       { jwe }
│   └── LoanApplication.java        decrypted domain record
└── resource/
    ├── JWKSResource.java           GET /.well-known/jwks.json
    └── EncryptedLoanResource.java  POST /api/encrypted/loan, GET /api/encrypted/health
```

## Frontend folder layout

```
frontend/src
├── App.tsx                         shell
├── components/
│   └── LoanApplicationForm.tsx     form + submit + render result
└── services/
    └── hybridEncryptionService.ts  JWE encrypt/decrypt (jose library)
```

## Keys — who holds what

| Key | Owner | Lifecycle | Exposed via |
|---|---|---|---|
| Backend RSA private key | Backend process memory | Per-process (not persisted in this project) | Never leaves the backend |
| Backend RSA public key | Backend → JWKS | Rotated by restart | `GET /.well-known/jwks.json` |
| Frontend RSA private key | Browser memory | Per tab/session | Never leaves the browser |
| Frontend RSA public key | Frontend → HTTP header | Per request | `X-Frontend-Public-Key` header (JWK) |
| Content AES-256 key | Generated fresh each call | Single message | Wrapped by RSA into JWE |

The AES key is **ephemeral per payload** — each request generates a new one, wraps it with the peer's RSA public key, and discards it after encryption. This is the envelope pattern; it keeps expensive RSA ops to exactly one per direction regardless of payload size.

## Replay protection

Every request carries `rkt`, `ts` and `nonce` in the JWE protected header:

- The GCM tag authenticates the header, so changing it breaks decryption
- `rkt` must match the response key in `X-Frontend-Public-Key`
- `ts` must be within ±60s of server time
- `nonce` is accepted once. The server remembers it until the timestamp would be too old anyway (`ReplayCache`, one process only)

## What this repo does NOT do (by design)

- **No user authentication.** There is no login, session, or bearer token. Add your preferred auth layer (JWT, OIDC) as middleware before the encrypted endpoint in production.
- **No persistent key storage.** Keys live in process memory and reset on restart. Wire a KMS (AWS KMS, Google Cloud KMS, HashiCorp Vault) before shipping.
- **No rate limiting.** A determined attacker can still overwhelm the service with malformed JWEs. Put it behind a rate-limiting reverse proxy.
- **No audit log.** Successful/failed decryption attempts are not persisted. Emit structured logs + forward to SIEM in production.

See [`adr/`](adr/) for the reasoning behind specific design decisions.
