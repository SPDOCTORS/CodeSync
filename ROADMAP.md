# CodeSync roadmap

## Restore the existing deployment

1. In the existing Vercel project, verify `REDIS_URL` is the active Redis TCP/TLS connection string (`redis://` or `rediss://`), not an HTTP REST endpoint, and verify `PUBLIC_BASE_URL`. Keep all credentials in Vercel environment variables.
2. Deploy the current tested source to that same Vercel project. Confirm `/healthz` returns 503 rather than a platform-level 500 for invalid/unreachable Redis, then correct the configuration until it returns 200. Confirm OAuth start redirects to `github.com`.
3. Reload the unpacked extension from `dist/` without removing it or clearing storage. Sign in, enter `SPDOCTORS/Competitive-Programming`, and choose **Use this repository**. Do not create another repository.
4. Inspect the preserved queue and retry an existing failed submission where appropriate. Verify one `commit-confirmed` diagnostic and the corresponding file and commit in the existing GitHub repository.

## After the first verified commit

Review remaining adapter behavior using real Accepted submissions, prioritize proven defects, and deploy small tested fixes. Keep new platform and feature work separate until the end-to-end path is verified.
