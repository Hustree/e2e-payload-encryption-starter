/**
 * @jest-environment node
 */
import { decodeProtectedHeader, exportJWK, generateKeyPair } from 'jose';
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
