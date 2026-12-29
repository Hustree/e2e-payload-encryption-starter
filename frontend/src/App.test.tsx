// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import App from './App';

test('renders the loan form and reports the loaded key', async () => {
  // Only the network is faked: the app imports this key with real Web Crypto.
  const { publicKey } = await crypto.subtle.generateKey(
    { name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['encrypt', 'decrypt'],
  );
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'test-kid', use: 'enc', alg: 'RSA-OAEP-256' };
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ keys: [jwk] }) }));
  vi.spyOn(console, 'log').mockImplementation(() => {});

  render(<App />);

  expect(screen.getByRole('heading', { name: /loan application/i })).toBeInTheDocument();
  expect(await screen.findByText(/Ready - Key ID: test-kid/)).toBeInTheDocument();
});
