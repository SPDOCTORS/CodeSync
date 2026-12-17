# CodeSync status — 2026-12-17

**Production readiness:** 95% (core OAuth, Redis session store, queue drain, and build/test suite verified; manual browser and forced Vercel restart checks pending).

## Implemented

- Manifest V3 extension with Accepted-submission adapters for LeetCode, Codeforces, CodeChef, CSES, and AtCoder.
- Durable local submission queue, retry handling, GitHub repository verification, OAuth handoff, and a Node/Vercel GitHub proxy.
- Redis-backed server sessions when `REDIS_URL` is configured; local development retains the in-memory store fallback when running outside Vercel.
- On Vercel (`VERCEL` or `VERCEL_ENV` set), in-memory Redis fallback is disabled so missing, empty, or malformed `REDIS_URL` configurations fail closed (`unavailableSessionStore`) without crashing the serverless module.
- Optional Chrome host access is declared for localhost and custom HTTPS authorization servers. Chrome still requests only the selected backend origin at sign-in.
- `/healthz` verifies Redis `PING` connectivity, reports the non-secret `store` mode (`redis`, `memory`, or `unavailable`), and returns HTTP 503 with a generic error when the session store is unavailable.

## Verified today

- `main` is clean and matches `origin/main` at `c3a3f71` (`fix: require Redis on Vercel and report healthz store mode`).
- `npm test`: 260 passed, 0 failed (including regression tests for Vercel fail-closed behavior without `REDIS_URL`, local memory fallback preservation, `/healthz` non-secret `store` mode reporting, and Redis `PING` failure handling).
- `npm run build`: TypeScript and Vite production build passed; `dist/` is ready to load as an unpacked extension.
- Production backend (`https://code-sync-rho-brown.vercel.app`) verified from the live Vercel response:
  - `GET /healthz` returned HTTP 200 with `{"ok":true,"store":"redis"}` (`npm run server:check` passed). The `store` field proves the hardened deployment is live, and the successful Redis `PING` proves production Redis connectivity.
  - `GET /v1/oauth/github/start` returned HTTP 302 redirecting to `https://github.com/login/oauth/authorize` with `client_id`, `scope=repo`, `state`, and `redirect_uri=https://code-sync-rho-brown.vercel.app/v1/oauth/github/callback`.
  - Unauthenticated `GET /v1/github/session` returned HTTP 401 (`{"error":"Sign in again."}`).
  - Interactive Chrome OAuth completed successfully, the backend session was exchanged, and `SPDOCTORS/Competitive-Programming` was verified without recreating the repository.
- The unpacked extension was reloaded without removing it or clearing storage. Its preserved queue resumed after OAuth:
  - A queued Codeforces submission produced commit `a637f98` on `main` and file `Codeforces/1100/1899B-250-Thousand-Tons-of-TNT-402537633.py` in `SPDOCTORS/Competitive-Programming`.
  - The remaining active retry and five preserved permanent failures were retried successfully. The UI finished at `566 solutions synced to GitHub` with no pending, retrying, or failed items.

## Remaining verification (Pending manual tests)

- **Pending — Five-adapter live testing & duplicate prevention**: Live Accepted-submission capture and duplicate prevention still need deliberate browser verification across LeetCode, Codeforces, CodeChef, CSES, and AtCoder. The restored queue proves GitHub delivery and includes historical files from several platforms, but it does not by itself prove every current live adapter path.
- **Pending — Explicit Vercel restart verification**: An explicit forced Vercel instance restart / redeploy was not performed. The OAuth transaction, session exchange, repository verification, and sequential GitHub writes succeeded across separate production serverless requests backed by Redis, and post-restart survival of an existing Chrome session remains to be confirmed manually.

## Preservation

No extension storage, queued submissions, target GitHub repository, OAuth secrets, or existing submission files were changed during this update.
