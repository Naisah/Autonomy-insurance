# Agent log (one row per task)

| Task | Agent | Review rounds | What went wrong | Minutes | Reviewed by (agent, human) |
|---|---|---|---|---|---|
| T020 register and login (PR #29) | Forge | 1 (approve comments, no change requests) | contract:check not run (spectral missing locally); Prisma store not tested against Postgres; log rows left to Scribe | not recorded | Lens, Security (agent); Naisah (human, merged) |
| T033 chat REST (Phase 3 PR) | Claude | 0 | Matrix test read only flat route lines; fixed | not recorded | (pending) |
| T034 chat Socket.IO (Phase 3 PR) | Claude | 0 | core-api had no root CORS for browser preflights; found by the live browser test and fixed | not recorded | (pending) |
| T039 dashboard (Phase 3 PR) | Claude | 0 | none | not recorded | (pending) |
| T062 web client dashboard (Phase 3 PR) | Claude | 0 | none | not recorded | (pending) |
| T063 web client chat (Phase 3 PR) | Claude | 0 | none | not recorded | (pending) |
| T068 web agent desk (Phase 3 PR) | Claude | 0 | none | not recorded | (pending) |
| T084 mobile client dashboard (Phase 3 mobile PR) | Claude | 0 | none | not recorded | (pending) |
| T085a mobile client chat (Phase 3 mobile PR) | Claude | 0 | none | not recorded | (pending) |
| T090a mobile agent home (Phase 3 mobile PR) | Claude | 0 | none | not recorded | (pending) |
| T036 estimates (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T037 estimate review (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T038 policies (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T065 web client estimate (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T066 web client policy (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T069 web agent estimates (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T086 mobile estimate (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T087 mobile policy (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T090b mobile agent estimates (Phase 4 PR) | Claude | 0 | none | not recorded | (pending) |
| T042 AI assistant (Phase 5 PR) | Claude | 0 | none | not recorded | (pending) |
| T043 AI handoff (Phase 5 PR) | Claude | 0 | none | not recorded | (pending) |
| T064 web AI tab (Phase 5 AI tabs PR) | Antigravity | 0 | none | not recorded | (pending) |
| T085b mobile AI tab (Phase 5 AI tabs PR) | Antigravity | 0 | Initial test compile failed on ChatRest/SessionUser signatures; fixed | not recorded | (pending) |
| Phase 6 Rewards (T024b, T044, T045, T050-T053, T091, T100, T102, T103) | Antigravity | 0 | Fixed test PrismaLike/DirectoryLookup/titleMedium issues during verification | not recorded | (pending) |
| Phase 7 Claims, Manager, Admin, Biometrics | Antigravity | 0 | Aligned ClaimStatus/ClaimType enums and /manager/team schema with Prisma & OpenAPI | not recorded | (pending) |
| Phase 8 Hardening and demo (T110, T111, T112, T120) | Antigravity | 0 | Playwright browser binary not installed locally; matrix & static security checks passed | not recorded | (pending) |
| Audit bug fixes & wiring (BUG-2026-12-19-1/2/3 + 6 wiring gaps) | Antigravity | 0 | none | not recorded | (pending) |
| Laptop test run, staff screens and bug fixes (branch claude/project-thread-770pc8) | Claude | 0 | Prisma 6 AI guard blocked the auth reset; auth tests need the servers stopped (locked engine DLL) | not recorded | (pending) |
| Phase 8 finish (smoke flows, touch targets, reviews, T113 docs) | Claude | 2 | Smoke selectors matched two elements (strict mode); a new Agent took the waiting client, so the smoke test now creates a Manager | not recorded | (pending) |
| Overnight test pass and fixes (BUG-2026-12-24-1/2/3) | Claude | 1 | A dialog disposed its text controllers during the close animation; moved the form into its own widget | not recorded | (pending) |
| T033b chat attachments API | Claude | 1 | Content route missed the role check that loads the caller (401); the matrix test then showed Admin must be 403 per x-roles | not recorded | (pending) |
| T063b and T085c chat attachments on web and phone | Claude | 2 | Web helper line wrapped before Send (moved last); a stub PDF was refused by the phone viewer, a real one-page PDF opened | not recorded | (pending) |
| Edge-case passes and fixes (BUG-2026-12-24-7) | Claude | 3 | A start-date rule for claims was not in spec 02 D1 and blocked claims on new policies; removed and asked in the bug file. Hidden text for screen readers doubled claim numbers in tests; used aria-label | not recorded | (pending) |
| Spec 02 review, criterion by criterion (BUG-2026-12-24-8) | Claude | 3 | Found gaps by reading each criterion against the code and contract, not the tests; fixed only contradictions and listed unmet requirements and questions | not recorded | (pending) |
| Build unmet spec 02 requirements (BUG-2026-12-24-9) | Claude | 3 | Claim form steps, Save draft, documents and review on web and phone; reward results sent without the demo button; default client limit kept by auth | not recorded | (pending) |
| Three behaviour picks (BUG-2026-12-25-1) | Claude | 2 | Built the coordinator's suggested defaults where missing; each is a small change to undo | not recorded | (pending) |
| Account changes left people and records behind (BUG-2026-12-25-2) | Claude | 3 | Deactivation in order, escalations follow the team, team counts, new-agent chat line, moved clients leave the agent's list | not recorded | (pending) |
| AI assistant answers and upgrading from main (BUG-2026-12-25-3) | Claude | 2 | 96 to 114 of 120 questions answered from the right FAQ; account answer matches the app; nothing to run when upgrading | not recorded | (pending) |
