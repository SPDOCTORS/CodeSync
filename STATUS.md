# CodeSync status — 2026-12-14

## Implemented

- Manifest V3 extension with Accepted-submission adapters for LeetCode, Codeforces, CodeChef, CSES, and AtCoder.
- Durable local submission queue, retry handling, GitHub repository verification, OAuth handoff, and a Node/Vercel GitHub proxy.
- Redis-backed server sessions when `REDIS_URL` is configured; a memory store is available for local development.
- Local source fix: optional Chrome host access is now declared for localhost and custom HTTPS authorization servers. Chrome still requests only the selected backend origin at sign-in.
- Local source fix: `/healthz` now checks the session store and returns HTTP 503 with a generic error when it is unavailable.
- Local source fix: malformed Redis configuration no longer crashes the serverless module; the backend stays fail-closed and `/healthz` returns a safe 503.

## Verified today

- `npm test`: 256 passed, 0 failed.
- `npm run build`: TypeScript and Vite production build passed; `dist/` is ready to load as an unpacked extension.
- Vercel shows the current production deployment is still built from commit `aed63fd`; today's local readiness, manifest, and initialization fixes are not deployed.
- On 2026-12-14, both the public `/healthz` and OAuth start endpoints returned HTTP 500 with Vercel `FUNCTION_INVOCATION_FAILED`. This occurs before the application can return its own diagnostic response.
- Local Git HEAD `aed63fd` matched GitHub `SPDOCTORS/CodeSync` remote HEAD before today's uncommitted changes.

## Broken or unverified

- **Hosted OAuth is broken.** The earlier deployment exposed an unresolved Redis hostname; after the replacement Redis configuration and redeploy, Vercel now reports a function invocation failure. The dashboard runtime-log view did not finish loading, so the exact production initialization error remains unverified.
- The GitHub OAuth Client ID/Secret values and Vercel Redis configuration were not inspected. A working OAuth exchange is unverified.
- Selection of `SPDOCTORS/Competitive-Programming`, a live solution write, and a resulting remote file/commit remain unverified. A queued or imported submission does not prove GitHub delivery.
- Today's manifest, readiness, and initialization-guard changes are local only. No new source commit was deployed, and no accessible CodeSync Chrome session was used for an end-to-end browser integration test.

## Preservation

No extension storage, queued submissions, GitHub repository, OAuth secrets, or existing remote files were changed during this audit. Only source, tests, build output, and project documentation were changed locally.
