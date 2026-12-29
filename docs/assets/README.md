# docs/assets

Images embedded in top-level documentation (README, docs/*).

## `demo.gif`

Short recording of the end-to-end encrypted flow: fill the form, submit, then what was typed, what was sent and what came back. Keep it under 2.5 MB, with made-up names only.

Record it again after the screen changes:

1. `cd frontend && npm ci`
2. `./scripts/dev.sh`
3. In another terminal, from the repo root: `node scripts/record-demo.mjs` (needs ffmpeg)

## `hero.png`

Optional static hero image. A 1200×630 OG-style graphic works well — the left half can show the JWE structure (`Header.EncryptedKey.IV.Ciphertext.AuthTag`), the right half a browser/server split.
