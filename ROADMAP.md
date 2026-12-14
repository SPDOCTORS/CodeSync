# CodeSync roadmap

## Restore and verify the production deployment

1. Deploy the hardened `/healthz` store-mode reporting and Vercel fail-closed Redis guard, then confirm `https://code-sync-rho-brown.vercel.app/healthz` returns HTTP 200 with `{"ok":true,"store":"redis"}`.
2. Confirm OAuth start redirects to `github.com`, complete sign-in in Chrome, and verify the opaque extension session survives a backend instance restart.
3. Reload the unpacked extension from `dist/` without removing it or clearing storage. Sign in, enter `SPDOCTORS/Competitive-Programming`, and choose **Use this repository**. Do not create another repository.
4. Inspect the preserved queue and retry an existing failed submission where appropriate. Verify one `commit-confirmed` diagnostic and the corresponding file and commit in `SPDOCTORS/Competitive-Programming`.

## After the first verified commit

Review remaining adapter behavior using real Accepted submissions across LeetCode, Codeforces, CodeChef, CSES, and AtCoder (verifying duplicate prevention), prioritize proven defects, and deploy small tested fixes. Keep new feature work separate until the end-to-end path is verified.
