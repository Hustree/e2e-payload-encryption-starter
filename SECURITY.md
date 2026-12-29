# Security

## Reporting a vulnerability

If you find a security issue, please report it privately.

- Email: `joshuabascos@gmail.com`
- Subject line: `[SECURITY] e2e-payload-encryption-starter: <short description>`

Please do not open a public GitHub issue for vulnerabilities.

Include:

- Affected component (backend crypto, frontend crypto, a specific endpoint or file)
- Steps to reproduce
- Impact assessment, if known
- Suggested fix, if you have one

Expect an acknowledgement within 72 hours and a proposed remediation path within two weeks.

## Supported versions

`main` is the only supported branch. Once a tagged release exists, the two most recent minor versions will be supported for security fixes.

## Known-good security hygiene

This repo ships with:

- **Hybrid JWE encryption** of request and response bodies (RSA-OAEP-256 + A256GCM, both pinned on the server).
- **Replay checks**: `ts` and `nonce` in the protected header, ±60s window, each nonce accepted once per process.
- **Response key bound to the request**: `rkt` in the protected header must match the `X-Frontend-Public-Key` header.
- **Ephemeral per-tab frontend keys** with a non-exportable private key.
- **Strict CORS allowlist** — `*` is never the default; production deployments must narrow to their specific frontend origin.
- **CodeQL** scans on PRs and weekly cron (Java + TypeScript).
- **No secrets tracked** — `.env*` files are gitignored; `.env.example` holds placeholders only.

## Known limitations (by design, since this is a reference project)

These are documented here rather than silently shipped:

- **No user authentication.** There is no login, session, or bearer token on `POST /api/encrypted/loan`. Wrap the endpoint with your preferred auth layer (JWT, OIDC, mTLS) in production.
- **Replay memory is per process.** Up to 100,000 nonces are held in memory; when full, new requests are refused. Several instances sharing a key pair need a shared store with the same rule (record the nonce until `ts` + 60s).
- **Backend key is trusted on first fetch.** An active attacker can replace the JWKS or the script. Fix for the key: pin it or ship a signed JWKS with the app. A browser app cannot defend itself against a party that controls the code it is served.
- **Responses are not signed.** Fix: sign then encrypt (JWS inside JWE) with a pinned server key.
- **RSA keys live in process memory.** A restart creates a new key pair and `kid`, so open tabs must reload. In production, source the key pair from a KMS.
- **No forward secrecy.** The backend private key decrypts every request made to that process.
- **No rate limiting.** A determined attacker can still exhaust the service with malformed JWEs. Put this behind a rate-limiting reverse proxy.
- **No audit log.** Successful/failed decryption attempts are not persisted. Emit structured logs and forward to SIEM before production use.
- **No post-quantum resistance.** RSA-OAEP is vulnerable to a future cryptographically-relevant quantum computer. AES-256 is PQ-safe at symmetric strength. When ML-KEM (Kyber) matures, migrate the key-wrap step.

## Out of scope

- Denial of service via large request bodies — Quarkus defaults cap input size, but a determined attacker can still exhaust the network. Put the service behind a rate-limiting reverse proxy.
- Side-channel attacks on the underlying crypto primitives: the project relies on `nimbus-jose-jwt` (Java) and `jose` (JavaScript), both vetted libraries. Vulnerabilities in those libraries should be reported upstream.
