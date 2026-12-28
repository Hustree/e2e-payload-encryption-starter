/**
 * @jest-environment node
 */
import {
  CompactEncrypt,
  calculateJwkThumbprint,
  compactDecrypt,
  decodeProtectedHeader,
  exportJWK,
  generateKeyPair,
  importJWK,
} from 'jose';
import { HybridEncryptionService } from './hybridEncryptionService';

beforeAll(async () => {
  // Jest 27's node environment does not expose Web Crypto.
  Object.defineProperty(global, 'crypto', { value: require('crypto').webcrypto });
  const { publicKey } = await generateKeyPair('RSA-OAEP-256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'backend-test', use: 'enc', alg: 'RSA-OAEP-256' };
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ keys: [jwk] }) }) as any;
  jest.spyOn(console, 'log').mockImplementation(() => {});
  await HybridEncryptionService.initializeKeys();
});

test('puts a timestamp and nonce in the authenticated protected header', async () => {
  const before = Date.now();
  const { jwe } = await HybridEncryptionService.encryptData({ a: 1 });
  const header = decodeProtectedHeader(jwe);

  expect(header.ts).toBeGreaterThanOrEqual(before);
  expect(typeof header.nonce).toBe('string');
  expect(header).toMatchObject({ alg: 'RSA-OAEP-256', enc: 'A256GCM', kid: 'backend-test' });
});

test('generates a response private key that cannot be exported', async () => {
  const pair: CryptoKeyPair = (HybridEncryptionService as any).frontendKeyPair;
  expect(pair.privateKey.extractable).toBe(false);
  const jwk = await HybridEncryptionService.getFrontendPublicKeyJWK();
  expect(jwk.kty).toBe('RSA');
  expect(jwk.d).toBeUndefined();
});

test('binds the response key to the request inside the protected header', async () => {
  const { jwe } = await HybridEncryptionService.encryptData({ a: 1 });
  const sent = await HybridEncryptionService.getFrontendPublicKeyJWK();

  expect(decodeProtectedHeader(jwe).rkt).toBe(await calculateJwkThumbprint(sent));
});

const responseFor = async (enc: string) => {
  const jwk = await HybridEncryptionService.getFrontendPublicKeyJWK();
  return new CompactEncrypt(new TextEncoder().encode('{"status":"FORGED"}'))
    .setProtectedHeader({ alg: 'RSA-OAEP-256', enc })
    .encrypt(await importJWK(jwk, 'RSA-OAEP-256'));
};

test('refuses a response that is not A256GCM', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(
    HybridEncryptionService.decryptResponse(await responseFor('A128GCM')),
  ).rejects.toThrow('Failed to decrypt response');
});

// The next two tests record limits of the design, not features.

test('LIMIT: responses are not signed, so the public key is enough to forge one', async () => {
  await expect(
    HybridEncryptionService.decryptResponse(await responseFor('A256GCM')),
  ).resolves.toEqual({ status: 'FORGED' });
});

const jwksReturns = async (jwk: object) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ keys: [jwk] }) }) as any;
  HybridEncryptionService.clearKeys();
  await HybridEncryptionService.initializeKeys();
};

test('LIMIT: the backend key is not pinned, so a swapped JWKS reads the request', async () => {
  const attacker = await generateKeyPair('RSA-OAEP-256', { extractable: true });
  await jwksReturns({ ...(await exportJWK(attacker.publicKey)), use: 'enc', alg: 'RSA-OAEP-256' });

  const { jwe } = await HybridEncryptionService.encryptData({ secret: 'loan' });
  const { plaintext } = await compactDecrypt(jwe, attacker.privateKey);

  expect(JSON.parse(new TextDecoder().decode(plaintext))).toEqual({ secret: 'loan' });
});

test('refuses a JWKS that has no encryption key', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const other = await generateKeyPair('RSA-OAEP-256', { extractable: true });

  await expect(
    jwksReturns({ ...(await exportJWK(other.publicKey)), use: 'sig', alg: 'RS256' }),
  ).rejects.toThrow('No RSA-OAEP-256 encryption key');
});
