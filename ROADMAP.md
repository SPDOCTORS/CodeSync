# CodeSync roadmap

## Restore the existing deployment

1. Correct the existing Vercel `REDIS_URL` with the active Redis TCP/TLS connection string (`redis://` or `rediss://`), not an HTTP REST endpoint. Keep credentials only in Vercel environment variables. Redeploy and confirm `/healthz` changes from the current safe 503 to 200.
2. Confirm OAuth start redirects to `github.com`, complete sign-in, and verify the opaque extension session survives a backend instance restart.
3. Reload the unpacked extension from `dist/` without removing it or clearing storage. Sign in, enter `SPDOCTORS/Competitive-Programming`, and choose **Use this repository**. Do not create another repository.
4. Inspect the preserved queue and retry an existing failed submission where appropriate. Verify one `commit-confirmed` diagnostic and the corresponding file and commit in the existing GitHub repository.

## After the first verified commit

Review remaining adapter behavior using real Accepted submissions, prioritize proven defects, and deploy small tested fixes. Keep new platform and feature work separate until the end-to-end path is verified.
