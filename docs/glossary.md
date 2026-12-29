# 🔐 **Encryption Jargon Dictionary**
## **Complete Guide to Technical Terms in This Project**

---

## **Core Encryption Concepts**

### **RSA**
**RSA** stands for **Rivest–Shamir–Adleman**, the names of its inventors.

- **What it is**: An asymmetric encryption algorithm
- **How it works**: You have a public key (to lock/encrypt data) and a private key (to unlock/decrypt data)
- **In fintech**: RSA is often used to wrap symmetric keys (like AES keys), because RSA itself is too slow for bulk data
- **Key size**: 2048-bit (in this project) - very secure but computationally expensive
- **Real-world analogy**: Like a mailbox - anyone can drop mail in (public key), but only you can take it out (private key)

### **AES**
**AES** means **Advanced Encryption Standard**.

- **What it is**: A symmetric encryption algorithm
- **How it works**: The same key encrypts and decrypts
- **Performance**: Very fast and secure, ideal for encrypting the actual JSON data
- **Key sizes**: 128, 192, or 256 bits (we use 256-bit for maximum security)
- **Real-world analogy**: Like a house key - the same key opens and closes the door

### **AES-256-GCM**
**AES** with a **256-bit key** (very strong) in **GCM mode**.

- **AES-256**: 256-bit key size (extremely secure)
- **GCM** = **Galois/Counter Mode**: A mode of AES that gives both encryption and integrity checks in one shot
- **Benefits**: Fast, secure, and protects against tampering
- **Why preferred in fintech**: It's fast and protects against tampering
- **Authentication**: Built-in integrity verification (if data is modified, decryption fails)

### **RSA-OAEP-256**
**RSA** with **Optimal Asymmetric Encryption Padding (OAEP)**.

- **OAEP**: Adds randomness and structure to RSA, making it more secure than older padding schemes
- **The "256"**: Refers to using SHA-256 hashing as part of the padding
- **Why padding matters**: Without it, the same message always encrypts to the same output (bad for security!)
- **Security**: Prevents various cryptographic attacks on RSA

---

## **Hybrid Encryption & Envelope Pattern**

### **Hybrid Encryption**
Combines **symmetric (AES)** and **asymmetric (RSA)** encryption.

- **The problem**: RSA is slow for large data, AES is fast but sharing the key is risky
- **The solution**: Use AES for data, RSA for the AES key
- **Result**: Fast + secure = best of both worlds
- **Real-world analogy**: Put your document in a locked briefcase (AES), put the briefcase key in a small safe (RSA)

### **Envelope Encryption**
A design pattern for hybrid encryption:

1. **Encrypt data** with a data key (AES)
2. **Encrypt the data key** with a master key (RSA)
3. **Send both** together

- **Used by**: Cloud KMS services (AWS KMS, Azure Key Vault)
- **Benefits**: Single expensive RSA operation per payload
- **In this project**: This is exactly what we implement

---

## **JOSE & JWE Standards**

### **JOSE**
**JOSE** = **JavaScript Object Signing and Encryption** (IETF standard family).

- **What it is**: A set of specs for handling JSON data securely
- **Includes**: JWE (JSON Web Encryption) for encryption and JWS (JSON Web Signature) for signing
- **Libraries**: `jose` (JavaScript) and `nimbus-jose-jwt` (Java) implement these standards
- **Why use it**: Industry standard, well-tested, secure

### **JWE**
**JWE** = **JSON Web Encryption**.

- **What it is**: A standard way to package encrypted data in JSON format
- **Output**: A compact string (five parts separated by dots)
- **Structure**: `Header.EncryptedKey.IV.Ciphertext.AuthTag`
- **Usage**: Widely used in fintech APIs for secure data transport
- **Example**: `eyJhbGc...U2FsdGVk...aGVsbG8...d29ybGQ...cGxlYXNl...`

### **JWE Components**
1. **Header**: Algorithm metadata (RSA-OAEP-256, A256GCM, kid)
2. **Encrypted Key**: The AES key locked with RSA
3. **IV** (Initialization Vector): Random data to make encryption unique
4. **Ciphertext**: Your actual encrypted loan data
5. **Auth Tag**: The tamper-proof seal

---

## **Key Management & Distribution**

### **JWKS**
**JWKS** = **JSON Web Key Set**.

- **What it is**: A standard endpoint (`/.well-known/jwks.json`) that publishes public keys
- **Purpose**: Frontends fetch this to know which key to use when encrypting
- **Format**: JSON containing public key information
- **Caching**: Sent with `no-store` here, because the key changes on every restart
- **In this project**: Backend serves RSA public key via JWKS endpoint

### **Key ID (kid)**
**Key ID** = **Key Identifier**.

- **What it is**: A unique identifier for each encryption key
- **Purpose**: Allows key rotation and multiple keys
- **In this project**: `a random id per backend start`
- **Usage**: Frontend includes kid in JWE header, backend uses it to select correct key

### **Key Rotation**
**Key Rotation** = **Periodically changing encryption keys**.

- **Why**: Limits damage if a key is compromised
- **How**: Generate new keys, update JWKS endpoint, phase out old keys
- **In this project**: A new key on each restart; production would use managed keys

---

## **Security Features**

### **AAD (Additional Authenticated Data)**
**AAD** = **Additional Authenticated Data**.

- **What it is**: Extra data that AES-GCM authenticates. In compact JWE it is the protected header
- **Properties**: Not encrypted, but integrity-protected
- **Examples**: nonce, timestamp, HTTP path
- **Purpose**: Prevents replay attacks or out-of-context use
- **In this project**: `ts` and `nonce` in the protected header

### **Nonce**
**Nonce** = **"Number used once"**.

- **What it is**: A unique random value for each encryption
- **Purpose**: Prevents attackers from reusing old encrypted messages
- **Generation**: `crypto.randomUUID()` in this project
- **Security**: Ensures each encryption is unique, even with same data

### **Replay Protection**
**Replay Protection** = **Prevents replay attacks**.

- **What it is**: Prevents an attacker from taking an old valid message and resending it
- **How achieved**: Timestamp and nonce inside the protected header; each nonce is accepted once per process
- **In this project**: 60-second timestamp validation
- **Example**: If request is older than 60 seconds, it's rejected

### **Timestamp Validation**
**Timestamp Validation** = **Time-based request validation**.

- **What it is**: Checks that requests are recent (not old or future)
- **Tolerance**: Usually 60 seconds (configurable)
- **Purpose**: Prevents replay attacks and clock skew attacks
- **In this project**: `Math.abs(currentTime - timestamp) > 60000`

---

## **Performance & Optimization Terms**

### **Envelope Pattern**
**Envelope Pattern** = **The core of hybrid encryption**.

- **What it is**: Encrypt data with fast symmetric key, encrypt that key with slow asymmetric key
- **Performance**: Single expensive RSA operation per payload
- **Why efficient**: Only small AES key needs RSA encryption, not the entire payload

### **Compact Serialization**
**Compact Serialization** = **JWE in string format**.

- **What it is**: JWE as a single string with dots separating parts
- **Alternative**: JSON serialization (larger)
- **Benefits**: Smaller payload size, faster transmission
- **Format**: `header.encryptedKey.iv.ciphertext.authTag`

### **Key Caching**
**Key Caching** = **Storing keys in memory**.

- **What it is**: Frontend caches public key to avoid repeated JWKS requests
- **Benefits**: Reduces network calls, improves performance
- **In this project**: `HybridEncryptionService` caches public key

---

## **Framework & Library Terms**

### **Quarkus**
**Quarkus** = **Java framework used in our backend**.

- **What it is**: Supersonic Subatomic Java framework
- **Benefits**: Fast startup, low memory usage, cloud-native
- **Startup time**: ~1 second (vs traditional Java ~10+ seconds)
- **In this project**: Powers the backend encryption service

### **Nimbus JOSE JWT**
**Nimbus JOSE JWT** = **Java library for JOSE/JWT**.

- **What it is**: Production-grade JOSE/JWT library for Java
- **Version**: 10.0.2 in this project
- **Features**: JWE creation/parsing, RSA operations, JWKS support
- **Why chosen**: Industry standard, well-tested, secure

### **JOSE Library (JavaScript)**
**JOSE Library** = **JavaScript library for JOSE**.

- **What it is**: Modern IETF JWE/JWS library for JavaScript
- **Version**: 5.x in this project
- **Features**: CompactEncrypt, importJWK, WebCrypto API integration
- **Why chosen**: TypeScript native, modern, standards-compliant

---

## **API & Protocol Terms**

### **CORS**
**CORS** = **Cross-Origin Resource Sharing**.

- **What it is**: HTTP mechanism for cross-origin requests
- **Problem**: Browsers block requests between different domains
- **Solution**: Server sends CORS headers to allow specific origins
- **In this project**: Backend allows `http://localhost:3000`

### **JWKS Endpoint**
**JWKS Endpoint** = **The URL that serves public keys**.

- **Standard path**: `/.well-known/jwks.json`
- **Purpose**: Discoverable public key distribution
- **Caching**: Not cached here (`no-store`)
- **In this project**: `http://localhost:8080/.well-known/jwks.json`

### **REST API**
**REST API** = **Representational State Transfer API**.

- **What it is**: Architectural style for web services
- **Methods**: GET, POST, PUT, DELETE
- **In this project**: `/api/encrypted/loan` endpoint
- **Format**: JSON request/response

---

## **Data Format Terms**

### **JSON**
**JSON** = **JavaScript Object Notation**.

- **What it is**: Lightweight data interchange format
- **Structure**: Key-value pairs, arrays, objects
- **In this project**: Loan application data, API responses
- **Example**: `{"customerId": "CUST-123", "amount": 50000}`

### **Base64**
**Base64** = **Binary-to-text encoding**.

- **What it is**: Encodes binary data as ASCII text
- **Usage**: Encodes encrypted data for JSON transmission
- **Characters**: A-Z, a-z, 0-9, +, /, =
- **Padding**: Uses = for padding

### **UTF-8**
**UTF-8** = **Unicode character encoding**.

- **What it is**: Variable-width character encoding
- **Usage**: Converts strings to bytes for encryption
- **In this project**: `new TextEncoder().encode(JSON.stringify(data))`

---

## **Security Standards & Compliance**

### **FIPS 140-2**
**FIPS 140-2** = **Federal Information Processing Standard**.

- **What it is**: US government standard for cryptographic modules
- **Compliance**: The algorithms are FIPS-approved. This project does not use a validated module and makes no compliance claim
- **Importance**: Required for government and financial systems

### **PCI DSS**
**PCI DSS** = **Payment Card Industry Data Security Standard**.

- **What it is**: Security standards for handling credit card data
- **Relevance**: This project makes no PCI DSS claim
- **Key management**: Proper key handling is PCI requirement

### **RFC 7516**
**RFC 7516** = **Request for Comments 7516**.

- **What it is**: IETF standard for JSON Web Encryption (JWE)
- **Compliance**: Our implementation follows RFC 7516
- **Benefits**: Interoperability, industry acceptance

---

## **Development & Testing Terms**

### **TypeScript**
**TypeScript** = **Typed superset of JavaScript**.

- **What it is**: JavaScript with static type checking
- **Benefits**: Catch errors at compile time, better IDE support
- **In this project**: Frontend is written in TypeScript

---

## **Error Handling Terms**

### **Exception Safety**
**Exception Safety** = **Secure error handling**.

- **What it is**: Handling errors without leaking sensitive information
- **In this project**: Generic error messages, no key exposure
- **Best practice**: Log details server-side, return generic errors to client

### **Graceful Degradation**
**Graceful Degradation** = **System continues working with reduced functionality**.

- **Example**: If JWKS fails, show error instead of crashing
- **In this project**: Frontend shows "Backend not available" message

---

## **Summary**

This project is a starter that shows the pattern. It is not a complete security system: read the threat model in the [README](../README.md#threat-model) first.

---

*Remember: Understanding these terms is crucial for implementing, maintaining, and extending secure encryption systems in production environments.*


