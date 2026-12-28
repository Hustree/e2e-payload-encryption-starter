# ADR 0004: Timestamp + Nonce in the Protected Header

**Status:** Accepted
**Date:** 2026-04-23

## Context

Encryption alone doesn't stop an attacker who captures an encrypted message from replaying it verbatim later. If the server decrypts "approve $25,000 loan for CUST-12345" once, the ciphertext is valid forever unless we add a freshness check.

Options:

1. **Do nothing.** Accept replay risk.
2. **Strict nonce uniqueness.** Keep a store of every nonce seen; reject repeats. Strong but stateful and requires coordination across backend instances.
3. **Timestamp window.** Reject messages older than a few minutes; accept the small window as the replay risk.
4. **Timestamp window + nonce uniqueness within the window.** Belt-and-braces; nonce store only needs to hold messages from the last N seconds.

## Decision

Ship option (4). The timestamp and a random nonce are custom parameters in the JWE protected header; compact serialization has no separate AAD field, so the protected header is itself the authenticated data. The server accepts a timestamp within ±60 seconds and each nonce once.

The header also carries `rkt`, the RFC 7638 thumbprint of the response key. The server encrypts a reply only to that key, so a captured request cannot be re-answered to someone else, even where the nonce memory cannot see it.

The first version shipped option (3) alone, which let a captured request be resent within the window under any response key. An even earlier one sent the values beside the JWE in the JSON body, where nothing authenticated them.

## Consequences

- **Positive.** The GCM tag covers the header, so a captured request cannot be given a new timestamp, nonce or response key.
- **Positive.** Memory is bounded: an entry lives only until its timestamp is too old to be accepted.
- **Negative.** The nonce memory is per process. Instances that share a key pair need a shared store.
- **Negative.** The memory holds 100,000 entries. When full, new requests are refused rather than accepted unchecked.
- **Negative.** Clock skew between client and server matters.

## Alternatives considered

1. **No replay protection.** Rejected — cheap to add, catches the most common attack.
2. **Hard nonce store with no time window.** Rejected — unbounded memory growth; requires distributed coordination.
3. **Per-session counters.** Rejected — requires explicit session state on the backend, which we deliberately avoid (see ADR 0002).
4. **HMAC over the request plus a signed timestamp.** Rejected: the protected header already does this.
