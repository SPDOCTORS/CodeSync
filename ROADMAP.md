# CodeSync roadmap

## Restore and verify the production deployment

1. [x] Deploy the hardened `/healthz` store-mode reporting and Vercel fail-closed Redis guard; live health returns HTTP 200 with `{"ok":true,"store":"redis"}`.
2. [x] Confirm OAuth start redirects to GitHub and complete interactive sign-in in Chrome. The opaque session supported repository verification and multiple sequential serverless GitHub writes through Redis.
3. [x] Reload the unpacked extension from `dist/` without removing it or clearing storage, then verify the existing `SPDOCTORS/Competitive-Programming` repository without creating another repository.
4. [x] Resume and drain the preserved queue. Confirm commit `a637f98` and `Codeforces/1100/1899B-250-Thousand-Tons-of-TNT-402537633.py` in `SPDOCTORS/Competitive-Programming`; finish with 566 synced and no queued or failed items.

## After the first verified commit (95% production readiness)

1. [ ] **Pending manual test**: Verify live Accepted-submission capture and duplicate prevention in Chrome across LeetCode, Codeforces, CodeChef, CSES, and AtCoder against `SPDOCTORS/Competitive-Programming`.
2. [ ] **Pending manual test**: Trigger an explicit forced Vercel production restart/redeploy and confirm the existing Chrome extension session remains authenticated via Redis without re-signing in.
3. Review any proven defects from the live adapter matrix, deploy small tested fixes only if confirmed, and keep new feature work separate until these pending manual checks pass.
