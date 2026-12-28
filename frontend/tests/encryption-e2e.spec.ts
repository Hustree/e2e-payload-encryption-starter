import { test, expect, Page } from '@playwright/test';

// Needs the backend running, except for the last test.
const loan = {
  customerId: 'CUST-E2E-12345',
  customerName: 'John Doe Test',
  amount: '25000',
  term: '24',
  purpose: 'Home improvement',
};

async function fillForm(page: Page) {
  await page.getByLabel('Customer ID:').fill(loan.customerId);
  await page.getByLabel('Customer Name:').fill(loan.customerName);
  await page.getByLabel('Loan Amount:').fill(loan.amount);
  await page.getByLabel('Term (months):').fill(loan.term);
  await page.getByLabel('Purpose:').fill(loan.purpose);
}

test('submits an encrypted application and shows the decrypted reply', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/Ready - Key ID:/)).toBeVisible();
  await fillForm(page);

  const exchange = page.waitForResponse(
    (r) => r.url().endsWith('/api/encrypted/loan') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Submit JWE Encrypted Application' }).click();
  const response = await exchange;

  // Nothing readable on the wire in either direction
  expect(response.status()).toBe(201);
  expect(response.request().postData()).not.toContain(loan.customerName);
  expect(await response.text()).not.toContain(loan.customerName);

  await expect(page.getByRole('status')).toContainText('Loan application submitted successfully');
  await expect(page.getByText('"status": "SUCCESS"')).toBeVisible();
});

test('will not send anything when the backend key cannot be fetched', async ({ page }) => {
  let posts = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST') posts += 1;
  });
  await page.route('**/.well-known/jwks.json', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByText('Failed to load keys - Backend not available')).toBeVisible();

  await fillForm(page);
  await page.getByRole('button', { name: 'Submit JWE Encrypted Application' }).click();

  await expect(page.getByRole('alert')).toContainText('Encryption keys not initialized');
  expect(posts).toBe(0);
});
