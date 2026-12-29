import { CompactEncrypt, calculateJwkThumbprint, compactDecrypt, importJWK, type JWK } from 'jose';

export interface EncryptedPayload {
  jwe: string;
}

export interface DecryptedResponse {
  message?: string;
  encryptionMethod?: string;
  [field: string]: unknown;
}

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

export class HybridEncryptionService {
  private static backendPublicKey: Awaited<ReturnType<typeof importJWK>> | null = null;
  private static keyId: string = '';
  private static frontendKeyPair: CryptoKeyPair | null = null;
  private static frontendKeyId: string = '';

  static async initializeKeys(): Promise<void> {
    try {
      // Generate frontend key pair for response decryption
      console.log('Generating frontend key pair...');
      this.frontendKeyPair = await crypto.subtle.generateKey(
        {
          name: 'RSA-OAEP',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        false, // private key cannot be exported; the public key always can
        ['encrypt', 'decrypt']
      );
      this.frontendKeyId = crypto.randomUUID();
      console.log(`Frontend key pair generated with ID: ${this.frontendKeyId}`);

      // Fetch backend public key for request encryption
      console.log('Fetching JWKS from backend...');
      const response = await fetch(`${API_URL}/.well-known/jwks.json`);

      if (!response.ok) {
        throw new Error(`Failed to fetch JWKS: ${response.status} ${response.statusText}`);
      }

      const jwks = await response.json();

      if (!jwks.keys || !Array.isArray(jwks.keys) || jwks.keys.length === 0) {
        throw new Error('No keys found in JWKS response');
      }

      const encKeyJwk = jwks.keys.find((k: JWK) =>
        k.use === 'enc' && k.alg === 'RSA-OAEP-256'
      );

      if (!encKeyJwk) {
        throw new Error('No RSA-OAEP-256 encryption key in the JWKS response');
      }
      this.keyId = encKeyJwk.kid;
      this.backendPublicKey = await importJWK(encKeyJwk, 'RSA-OAEP-256');

      console.log(`Successfully loaded backend public key with ID: ${this.keyId}`);
    } catch (error) {
      console.error('Failed to initialize encryption keys:', error);
      throw new Error(`Key initialization failed: ${error instanceof Error ? error.message : 'Unknown error'}`, { cause: error });
    }
  }
  
  static async encryptData(data: unknown): Promise<EncryptedPayload> {
    if (!this.backendPublicKey) {
      await this.initializeKeys();
    }

    try {
      // Convert data to JSON string
      const plaintext = new TextEncoder().encode(JSON.stringify(data));

      // The server answers only to the key named here, so a captured request cannot be answered to another one
      const rkt = await calculateJwkThumbprint(await this.getFrontendPublicKeyJWK());

      // rkt, ts and nonce sit in the protected header, which the GCM tag authenticates
      const jwe = await new CompactEncrypt(plaintext)
        .setProtectedHeader({
          alg: 'RSA-OAEP-256',
          enc: 'A256GCM',
          kid: this.keyId,
          typ: 'JWE',
          rkt,
          ts: Date.now(),
          nonce: crypto.randomUUID()
        })
        .encrypt(this.backendPublicKey!);

      return { jwe };

    } catch (error) {
      console.error('Encryption error:', error);
      throw new Error(`Failed to encrypt data: ${error instanceof Error ? error.message : 'Unknown error'}`, { cause: error });
    }
  }

  static async decryptResponse(jweToken: string): Promise<DecryptedResponse> {
    if (!this.frontendKeyPair) {
      throw new Error('Frontend key pair not initialized');
    }

    try {
      console.log('Decrypting JWE response from backend...');

      // Use the private key directly - JOSE library can work with CryptoKey
      const { plaintext } = await compactDecrypt(jweToken, this.frontendKeyPair.privateKey, {
        keyManagementAlgorithms: ['RSA-OAEP-256'],
        contentEncryptionAlgorithms: ['A256GCM'],
      });

      // Convert back to JSON
      const decryptedJson = new TextDecoder().decode(plaintext);
      const decryptedData = JSON.parse(decryptedJson);

      console.log('Successfully decrypted response from backend');
      return decryptedData;

    } catch (error) {
      console.error('Response decryption error:', error);
      throw new Error(`Failed to decrypt response: ${error instanceof Error ? error.message : 'Unknown error'}`, { cause: error });
    }
  }

  static async getFrontendPublicKeyJWK(): Promise<JWK> {
    if (!this.frontendKeyPair) {
      throw new Error('Frontend key pair not initialized');
    }

    try {
      const publicKeyJwk = await crypto.subtle.exportKey('jwk', this.frontendKeyPair.publicKey);
      return {
        ...publicKeyJwk,
        kid: this.frontendKeyId,
        use: 'enc',
        alg: 'RSA-OAEP-256'
      } as JWK;
    } catch (error) {
      console.error('Failed to export frontend public key:', error);
      throw new Error(`Failed to export public key: ${error instanceof Error ? error.message : 'Unknown error'}`, { cause: error });
    }
  }
  
  static isInitialized(): boolean {
    return this.backendPublicKey !== null && this.frontendKeyPair !== null;
  }

  static getKeyId(): string {
    return this.keyId;
  }

  static getFrontendKeyId(): string {
    return this.frontendKeyId;
  }

  static clearKeys(): void {
    this.backendPublicKey = null;
    this.keyId = '';
    this.frontendKeyPair = null;
    this.frontendKeyId = '';
  }
}