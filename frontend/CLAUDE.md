# Frontend — Agent Orientation

React 19 + TypeScript + Create React App (`react-scripts`) + `jose` library + axios + Playwright. Read this file before editing.

## How to run

```bash
npm install          # once
npm start            # :3000 — requires backend running on :8080
npm run build        # production bundle
npm test             # jest via react-scripts
npx playwright test  # Playwright E2E (requires backend running)
```

## Folder map

```
frontend/
├── public/                         static shell (index.html, favicon, manifest)
├── src/
│   ├── index.tsx                   entry → mounts <App/>
│   ├── App.tsx                     shell
│   ├── components/
│   │   └── LoanApplicationForm.tsx form + submit + render decrypted result
│   └── services/
│       └── hybridEncryptionService.ts   JWE encrypt/decrypt via `jose` library
├── tests/
│   └── encryption-e2e.spec.ts      Playwright bidirectional flow test
└── .env.example                    REACT_APP_API_URL
```

## Crypto conventions

- **Library:** `jose` (v5+). Never hand-roll AES, RSA, or JWE — always go through `jose`.
- **Key wrap:** `RSA-OAEP-256`
- **Content encryption:** `A256GCM`
- **Frontend key pair:** generated fresh per tab with Web Crypto, private key not extractable. Cached in the `HybridEncryptionService` singleton for the tab's lifetime.
- **Never send plaintext** to endpoints under `/api/encrypted/`. The prefix signals the contract.
- **Never hardcode a backend public key** in the JS bundle. Fetch from `/.well-known/jwks.json` at boot.

## The service module pattern

`hybridEncryptionService.ts` exposes:

- `initializeKeys()` — generates the frontend RSA key pair and fetches the backend JWKS. Call once at app boot.
- `encryptData(data)` returns `{ jwe }` to send as the POST body.
- `decryptResponse(jwe)`: takes the `jwe` string from the backend's `{ encrypted: true, jwe }` and returns the plaintext object.
- `getFrontendPublicKeyJWK()`: returns the JWK to send in the `X-Frontend-Public-Key` header.

Wrap all encrypted API calls through this service. Don't import `jose` directly from components.

## Adding a new encrypted API call

1. In `services/<name>Service.ts`:
   - Import the encryption service
   - Call `encryptData(requestData)` to get `{ jwe }`
   - POST with `X-Frontend-Public-Key: JSON.stringify(await getFrontendPublicKeyJWK())` and body `{ jwe }`
   - On 2xx, call `decryptResponse(responseBody.jwe)`: the plaintext shape is your return type
2. In the component, await the service function and render the plaintext result.
3. Never render or log the raw JWE in production — it doesn't leak plaintext, but it does leak traffic patterns.

## React Scripts quirks

- This project uses CRA (`react-scripts@5.0.1`), not Vite. Env vars must be prefixed `REACT_APP_*` to be exposed to the browser.
- `npm test` runs jest in watch mode by default. Use `npm test -- --watchAll=false` in CI and for one-shot runs.
- No TypeScript path aliases configured — use relative imports.

## Testing conventions

- **Jest/RTL** (unit): `*.test.tsx` next to the code. See `App.test.tsx` for the pattern.
- **Playwright** (E2E): `tests/*.spec.ts`. `playwright.config.ts` auto-starts the frontend dev server; **you must start the backend separately** before running E2E. Set `PORT` and `REACT_APP_API_URL` to move off the default ports.
- Write E2E that exercises the full bidirectional flow — encrypted submit, decrypted render.

## Gotchas

- **Page refresh loses the frontend private key.** A response in flight when the user refreshes becomes undecryptable. This is acceptable — responses arrive synchronously with requests.
- **A backend restart creates a new key.** The frontend reads the key at boot only, so reload the page.
- **`extractable: false`** keeps the private key from being exported. Web Crypto still lets the public key be exported for the header.

## Files you should not edit without a good reason

- `package.json` scripts — `react-scripts` builds assume the default layout.
- `tsconfig.json` — CRA controls most of the options; overriding can break the build.
- `services/hybridEncryptionService.ts`: core encryption module. Any change here requires a test covering happy path + response decryption.
