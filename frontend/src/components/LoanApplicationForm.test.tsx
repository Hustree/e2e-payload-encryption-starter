// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import axios from 'axios';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HybridEncryptionService } from '../services/hybridEncryptionService';
import LoanApplicationForm from './LoanApplicationForm';

// The encryption service has its own tests. Here only the screen state matters.
beforeEach(() => {
  vi.spyOn(HybridEncryptionService, 'initializeKeys').mockResolvedValue();
  vi.spyOn(HybridEncryptionService, 'isInitialized').mockReturnValue(true);
  vi.spyOn(HybridEncryptionService, 'encryptData').mockResolvedValue({ jwe: 'request.jwe' });
  vi.spyOn(HybridEncryptionService, 'getFrontendPublicKeyJWK').mockResolvedValue({ kty: 'RSA' });
  vi.spyOn(HybridEncryptionService, 'decryptResponse').mockResolvedValue({ applicationId: 'LOAN-FIRST' });
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function submitSuccessfully() {
  vi.spyOn(axios, 'post').mockResolvedValueOnce({ data: { jwe: 'response.jwe' } });
  const { container } = render(<LoanApplicationForm />);
  fireEvent.submit(container.querySelector('form')!);
  await screen.findByText(/submitted successfully/);
  return container;
}

test('a failed submission does not keep showing the earlier reply', async () => {
  const container = await submitSuccessfully();
  vi.spyOn(axios, 'post').mockRejectedValueOnce(new Error('offline'));

  fireEvent.submit(container.querySelector('form')!);

  await screen.findByText('Failed to submit application');
  expect(screen.queryByText(/LOAN-FIRST/)).not.toBeInTheDocument();
});

test('a local encryption test does not keep the earlier success message', async () => {
  await submitSuccessfully();

  fireEvent.click(screen.getByRole('button', { name: 'Test JWE Encryption' }));

  await screen.findByText(/decryption requires backend/);
  expect(screen.queryByText(/submitted successfully/)).not.toBeInTheDocument();
});
