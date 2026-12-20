# ESG_ClaimCheckerUI

Web app for the ESG Claim Checker, in the light design: dark sidebar, white working area. The API and engine live in [ESG_ClaimChecker](https://github.com/DhananjayaSenadheera/ESG_ClaimChecker).

The UI never talks to Claude or the database, and holds no scoring logic. It only calls the API.

## Run it locally

Needs Node 22 or later. Start the API first (see the API repo's README). It listens on `http://localhost:5276`, and the dev server forwards `/api` and `/health` to it.

```bash
npm install
npm run dev
```

The top bar shows whether the API is reachable.

## Docker

`Dockerfile` builds the app and serves it with nginx (non-root, port 8080). nginx forwards `/api` and `/health` to the `api` container and allows 50 MB uploads. The stack that runs it lives in the API repo: `deploy/local/docker-compose.yml`, at http://localhost:8088.

## Checks

```bash
npm run lint
npm test
npm run build
```

## Stack

Vite, React, TypeScript, React Router, Geist fonts (bundled, no CDN), Vitest and Testing Library.

## Secret scanning

gitleaks runs before every commit (`sh scripts/install-hooks.sh`, needs `brew install gitleaks`) and on every push and pull request.
