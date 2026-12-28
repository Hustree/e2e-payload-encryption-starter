# API Reference

Base URL in development: `http://localhost:8080`

All request/response bodies are JSON unless noted. JWE strings appear as compact-serialization (five base64url-encoded parts separated by `.`).

## `GET /.well-known/jwks.json`

Returns the backend's public key set. The frontend calls this at boot and caches the result.

**Response — 200**

```json
{
  "keys": [
    {
      "kty": "RSA",
      "use": "enc",
      "alg": "RSA-OAEP-256",
      "kid": "<random per backend start>",
      "n": "sQEbnjhhOCC3U0cRrBznGhknFOD...",
      "e": "AQAB"
    }
  ]
}
```

A backend restart creates a new key and `kid`. The response is sent with `Cache-Control: no-store`; reload the page after a restart.

## `GET /api/encrypted/health`

Unencrypted health probe.

**Response — 200**

```json
{ "status": "UP", "service": "Encrypted Loan Processing" }
```

## `POST /api/encrypted/loan`

Submit an encrypted loan application. Request is a JWE of a [`LoanApplication`](../backend/src/main/java/com/example/model/LoanApplication.java) JSON; response is a JWE of the processing result.

**Request headers**

| Header | Required | Purpose |
|---|---|---|
| `Content-Type: application/json` | yes | |
| `X-Frontend-Public-Key` | yes | Public RSA JWK, 2048 to 4096 bits, `use=enc`, `alg=RSA-OAEP-256`. The response is encrypted to it |

**Request body**

```json
{
  "jwe": "<compact-JWE string>"
}
```

The protected header must be `alg: RSA-OAEP-256`, `enc: A256GCM`, no `zip`, plus:

| Header | Rule |
|---|---|
| `rkt` | RFC 7638 SHA-256 thumbprint (base64url) of the key sent in `X-Frontend-Public-Key` |
| `ts` | Epoch milliseconds, within ±60s of server time |
| `nonce` | String of 16 to 128 characters, accepted once |

The JWE's plaintext, once decrypted by the backend, is:

```json
{
  "customerId": "CUST-12345",
  "customerName": "Jane Doe",
  "amount": 25000,
  "loanType": "PERSONAL",
  "term": 24,
  "purpose": "Home renovation"
}
```

**Response, 201 (encrypted)**

```json
{
  "encrypted": true,
  "jwe": "<compact-JWE string>"
}
```

Once decrypted by the frontend with its private key, the plaintext is:

```json
{
  "status": "SUCCESS",
  "applicationId": "LOAN-9F1C2A7B",
  "message": "JWE encrypted loan application received and processed",
  "processedData": {
    "applicationId": "LOAN-9F1C2A7B",
    "customerId": "CUST-12345",
    "amount": 25000,
    "status": "RECEIVED"
  },
  "encryptionMethod": "JWE (AES-256-GCM + RSA-OAEP-256)",
  "responseEncrypted": true
}
```

**Error responses**

| Status | Condition | Body |
|---|---|---|
| `400` | Missing or unsupported `X-Frontend-Public-Key` | plain JSON, nothing is processed |
| `400` | Bad JWE header, failed decryption, wrong `rkt`, stale or repeated request, replay memory full, bad payload | encrypted, generic message |
| `400` | Loan validation failed | encrypted, validation message |
| `500` | Response could not be encrypted | plain JSON, generic message |

## JWE headers (protected)

Every JWE produced by either side carries at least the following. Requests also carry `rkt`, `ts` and `nonce`.

```json
{
  "alg": "RSA-OAEP-256",
  "enc": "A256GCM",
  "kid": "<recipient-kid>"
}
```

- `alg` — how the content encryption key was wrapped
- `enc` — how the payload was encrypted
- `kid` — which recipient key was used (backend kid on requests, frontend kid on responses)

## Example — end-to-end via Node (for smoke testing)

See [`demo/sample-requests/`](../demo/sample-requests/) for executable fixtures. A fully working Node roundtrip lives at [`scripts/smoke-e2e.mjs`](../scripts/smoke-e2e.mjs).

```bash
# terminal 1
cd backend && ./mvnw quarkus:dev

# terminal 2
cd scripts && npm install && npm run smoke
```
