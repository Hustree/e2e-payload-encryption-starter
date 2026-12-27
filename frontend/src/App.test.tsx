import React from 'react';
import { render, screen } from '@testing-library/react';
import App from './App';

// jsdom has no Web Crypto, and this test is about the form, not the cipher.
jest.mock('./services/hybridEncryptionService', () => ({
  HybridEncryptionService: {
    initializeKeys: () => Promise.resolve(),
    getKeyId: () => 'test-kid',
  },
}));

test('renders the loan form and reports the loaded key', async () => {
  render(<App />);

  expect(screen.getByRole('heading', { name: /loan application/i })).toBeInTheDocument();
  expect(await screen.findByText(/Ready - Key ID: test-kid/)).toBeInTheDocument();
});
