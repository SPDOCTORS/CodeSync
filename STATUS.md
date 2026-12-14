# CodeSync status — 2026-12-14

## Implemented

- Manifest V3 extension with Accepted-submission adapters for LeetCode, Codeforces, CodeChef, CSES, and AtCoder.
- Durable local submission queue, retry handling, GitHub repository verification, OAuth handoff, and a Node/Vercel GitHub proxy.
- Redis-backed server sessions when `REDIS_URL` is configured; a memory store is available for local development.
- Optional Chrome host access is declared for localhost and custom HTTPS authorization servers. Chrome still requests only the selected backend origin at sign-in.
- `/healthz` checks the session store and returns HTTP 503 with a generic error when it is unavailable.
- Malformed Redis configuration no longer crashes the serverless module; the backend stays fail-closed and `/healthz` returns a safe 503.

## Verified today

- `npm test`: 256 passed, 0 failed.
- `npm run build`: TypeScript and Vite production build passed; `dist/` is ready to load as an unpacked extension.
- Commit `1107f20` was pushed to `SPDOCTORS/CodeSync` and the readiness, manifest, and initialization fixes reached the production domain.
- Before that deployment, both public endpoints returned Vercel `FUNCTION_INVOCATION_FAILED`. After deployment, `/healthz` returns HTTP 503 and OAuth start returns HTTP 502 with the safe message `Session store unavailable.`
- The Vercel dashboard confirms `REDIS_URL` exists for Production and Preview and was updated 16 hours earlier. Its secret value was not revealed or logged.

## Broken or unverified

- **Hosted OAuth is blocked by Redis.** The deployed application now fails safely, but the configured `REDIS_URL` is malformed, unreachable, or not a Redis TCP/TLS connection string. The dashboard runtime-log view did not finish loading, so the exact connection error remains unverified.
- The GitHub OAuth Client ID/Secret values and Vercel Redis configuration were not inspected. A working OAuth exchange is unverified.
- Selection of `SPDOCTORS/Competitive-Programming`, a live solution write, and a resulting remote file/commit remain unverified. A queued or imported submission does not prove GitHub delivery.
- No accessible CodeSync Chrome session was used for an end-to-end browser integration test because OAuth cannot proceed until Redis is healthy.

## Preservation

No extension storage, queued submissions, target GitHub repository, OAuth secrets, or existing submission files were changed during this audit. The tested source and documentation were pushed to the CodeSync source repository for production deployment.
