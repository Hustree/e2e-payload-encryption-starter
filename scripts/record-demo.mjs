#!/usr/bin/env node
// Records a short Playwright video of the end-to-end encrypted loan flow,
// then converts it to docs/assets/demo.gif via ffmpeg.
//
// Requires: backend and frontend running (./scripts/dev.sh), ffmpeg installed,
// and `npm ci` done in ../frontend.
// Run from repo root:  node scripts/record-demo.mjs
// On other ports:      APP_URL=http://localhost:3090 node scripts/record-demo.mjs
//
// Uses the Playwright install from ../frontend/node_modules — no separate install needed.

import { chromium } from '../frontend/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const ROOT = join(__dirname, '..');
const RECORD_DIR = join(ROOT, '.recording');
const OUTPUT_GIF = join(ROOT, 'docs', 'assets', 'demo.gif');

rmSync(RECORD_DIR, { recursive: true, force: true });
mkdirSync(RECORD_DIR, { recursive: true });

const SIZE = { width: 720, height: 900 };

console.log('[record] launching browser...');
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: SIZE,
  recordVideo: { dir: RECORD_DIR, size: SIZE },
});
const page = await context.newPage();
const startedAt = Date.now();

console.log(`[record] opening ${APP_URL} ...`);
await page.goto(APP_URL);

// Wait for keys to initialize
console.log('[record] waiting for encryption keys...');
await page.getByText(/Ready - Key ID:/).waitFor({ timeout: 30_000 });
// The video starts before the page has loaded, so the GIF starts from here.
const skipSeconds = (Date.now() - startedAt) / 1000;
await page.waitForTimeout(1200);

console.log('[record] filling form...');
const fields = {
  '#customerId': 'CUST-DEMO-001',
  '#customerName': 'Jane Sample',
  '#amount': '25000',
  '#term': '24',
  '#purpose': 'Kitchen repair',
};
for (const [selector, value] of Object.entries(fields)) {
  await page.fill(selector, value);
  await page.waitForTimeout(350);
}

console.log('[record] submitting encrypted request...');
await page.getByRole('button', { name: 'Submit JWE Encrypted Application' }).click();
await page.getByText(/submitted successfully/).waitFor({ timeout: 15_000 });
await page.waitForTimeout(1500);

// Hold on each part of the exchange long enough to read its caption.
for (const heading of ['What you typed', 'What travels over the network', 'What came back after decryption']) {
  await page
    .getByRole('heading', { name: heading })
    .evaluate((el) => window.scrollTo({ top: el.offsetTop - 16 }));
  await page.waitForTimeout(2800);
}

console.log('[record] done, closing context to flush video...');
await context.close();
await browser.close();

// Find the video file
const files = readdirSync(RECORD_DIR).filter((f) => f.endsWith('.webm'));
if (files.length === 0) throw new Error('no video recorded');
const webm = join(RECORD_DIR, files[0]);
console.log(`[record] video: ${webm}`);

// Convert webm → GIF
console.log('[record] converting to GIF via ffmpeg...');
const palette = join(RECORD_DIR, 'palette.png');

// Two-pass for quality: generate palette then use it
const input = ['-ss', skipSeconds.toFixed(2), '-i', webm];
await runFfmpeg(['-y', ...input, '-vf', 'fps=8,scale=640:-1:flags=lanczos,palettegen=max_colors=48', '-update', '1', '-frames:v', '1', palette]);
await runFfmpeg([
  '-y', ...input, '-i', palette,
  '-lavfi', 'fps=8,scale=640:-1:flags=lanczos [x]; [x][1:v] paletteuse=dither=none:diff_mode=rectangle',
  '-map_metadata', '-1',
  OUTPUT_GIF,
]);

console.log(`[record] wrote ${OUTPUT_GIF}`);
rmSync(RECORD_DIR, { recursive: true, force: true });

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}`))));
  });
}
