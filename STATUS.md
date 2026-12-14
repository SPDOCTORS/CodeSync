# CodeSync status — 2026-12-14

## Implemented

- Manifest V3 extension with Accepted-submission adapters for LeetCode, Codeforces, CodeChef, CSES, and AtCoder.
- Durable local submission queue, retry handling, GitHub repository verification, OAuth handoff, and a Node/Vercel GitHub proxy.
- Redis-backed server sessions when `REDIS_URL` is configured; local development retains the in-memory store fallback when running outside Vercel.
- On Vercel (`VERCEL` or `VERCEL_ENV` set), in-memory Redis fallback is disabled so missing, empty, or malformed `REDIS_URL` configurations fail closed (`unavailableSessionStore`) without crashing the serverless module.
- Optional Chrome host access is declared for localhost and custom HTTPS authorization servers. Chrome still requests only the selected backend origin at sign-in.
- `/healthz` verifies Redis `PING` connectivity, reports the non-secret `store` mode (`redis`, `memory`, or `unavailable`), and returns HTTP 503 with a generic error when the session store is unavailable.

## Verified today

- `npm test`: 260 passed, 0 failed (including regression tests for Vercel fail-closed behavior without `REDIS_URL`, local memory fallback preservation, `/healthz` non-secret `store` mode reporting, and Redis `PING` failure handling).
- `npm run build`: TypeScript and Vite production build passed; `dist/` is ready to load as an unpacked extension.
- Production backend (`https://code-sync-rho-brown.vercel.app`) verified after the replacement Redis database deployment:
  - `GET /healthz` returned HTTP 200 (`{"ok":true}`) and `npm run server:check` passed.
  - `GET /v1/oauth/github/start` returned HTTP 302 redirecting to `https://github.com/login/oauth/authorize` with `client_id`, `scope=repo`, `state`, and `redirect_uri=https://code-sync-rho-brown.vercel.app/v1/oauth/github/callback`.
  - Unauthenticated `/v1/github/session` and `/v1/github/repos/...` returned HTTP 401; invalid `/v1/oauth/github/callback` and `/v1/oauth/github/exchange` requests returned HTTP 400.

## Broken or unverified

- Deployment of the new `/healthz` `store` field and Vercel no-fallback guard awaits push to `origin/main` and live `/healthz` confirmation (`store: "redis"`).
- Live interactive GitHub OAuth sign-in (`GITHUB_CLIENT_SECRET` token exchange and callback handoff) and cross-instance session persistence in Redis remain unverified from a real Chrome session.
- Selection of `SPDOCTORS/Competitive-Programming`, a live solution write, and a resulting remote file/commit remain unverified. A queued or imported submission does not prove GitHub delivery.
- Live Accepted submission verification across LeetCode, Codeforces, CodeChef, CSES, and AtCoder (and duplicate commit prevention) awaits browser testing after OAuth sign-in.

## Preservation

No extension storage, queued submissions, target GitHub repository, OAuth secrets, or existing submission files were changed during this update.
