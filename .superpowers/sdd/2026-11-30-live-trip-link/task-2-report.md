# Task 2: Secure Supabase Backend

## Files changed

- `package.json` — run endpoint behavior tests from `test:functions`.
- `tsconfig.base.json` — include Edge Function code and TypeScript tests in typecheck.
- `supabase/config.toml` — require JWT verification for owner functions; disable it only for `get-shared-trip`.
- `supabase/migrations/20261130_trip_sharing.sql` — add trips/current-location tables, owner RLS, token-hash storage, serialized sequence updates, atomic public snapshots, and idempotent ending/coordinate clearing.
- `supabase/functions/_shared/deno.d.ts` — Deno runtime declarations for the repository typecheck.
- `supabase/functions/_shared/handlers.ts` — shared auth, validation, secure PostgREST access, token generation/hashing, freshness, CORS, and endpoint handlers.
- `supabase/functions/_shared/endpoint_test_cases.ts` — shared endpoint behavior cases.
- `supabase/functions/_shared/handlers_test.ts` — native `Deno.test` registration for the shared cases.
- `supabase/functions/start-trip/index.ts`
- `supabase/functions/update-location/index.ts`
- `supabase/functions/get-shared-trip/index.ts`
- `supabase/functions/end-trip/index.ts`
- `supabase/tests/trip_sharing.test.sql` — 33 pgTAP assertions covering RLS, ownership, validation, ordering, freshness, end idempotency, ended-link responses, and coordinate clearing.
- `tests/db.smoke.cjs` — migration checks and optional Supabase pgTAP execution.
- `tests/functions.smoke.cjs` — Edge Function/JWT configuration checks and optional native Deno test execution.
- `tests/functions.test.ts` — Vitest runner for shared endpoint cases.
- `.superpowers/sdd/2026-11-30-live-trip-link/task-2-report.md` — this report; written after the implementation commit so it can record that commit's hash.

The pre-existing untracked `docs/` directory was not modified or staged.

## Tests and commands

- RED phase: `pnpm test:db` failed as expected before implementation with `Missing trip-sharing database migration`.
- RED phase: `pnpm test:functions` failed as expected before implementation with `Missing ...\supabase\functions\_shared\handlers.ts`.
- Additional RED checks reproduced scalar PostgREST response handling, malformed authenticated user IDs, split-snapshot public reads, and browser preflight failures before their fixes.
- `pnpm test:db` — passed migration/configuration checks. Output: `DB migration checks passed; pgTAP execution skipped (Supabase CLI unavailable).`
- `pnpm test:functions` — passed. Output: native Deno tests were skipped because the Deno CLI is unavailable; Vitest ran the shared cases: `1` test file, `15` tests passed.
- `pnpm typecheck` — passed with no TypeScript errors.
- `pnpm test:contracts` — passed: `1` test file, `30` tests passed.
- `git diff --check` — passed with no output.
- Confirmed pgTAP test-plan count: `33` assertions, matching `plan(33)`.

The pgTAP test file and native Deno tests are present, but neither runtime suite could execute in this environment. Supabase CLI/PostgreSQL/Docker and Deno were unavailable; the endpoint cases did execute under Vitest.

## Commit

- Hash: `d748a5438baaa0a83e52cc330d2d868d44c51383`
- Subject: `feat: add secure trip sharing backend`
- Trailer: `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`

## Concerns

- SQL behavior was not exercised against a live/local PostgreSQL instance; run `supabase test db` where Supabase CLI and its database runtime are available.
- Native Deno execution was not available locally; `pnpm test:functions` ran the same handler cases through Vitest.
- Deployment requires `PUBLIC_VIEWER_URL` to be configured as the HTTPS origin/base path of the viewer, in addition to Supabase's Edge Function environment values.

## Task 2 review fix

- Corrected the sequence-4 pgTAP expectations: its first insert must return `updated`, and an equal-sequence repeat must return `ignored`.
- Updated the assertion descriptions to match those semantics. The later lower-sequence rejection and sequence-5 highest-sequence acceptance checks remain unchanged.
- Validation:
  - `pnpm test:db` — migration/configuration checks passed; pgTAP execution skipped because the Supabase CLI is unavailable.
  - `pnpm test:functions` — passed; endpoint/JWT checks passed and Vitest ran 15 tests. Native Deno tests were skipped because Deno is unavailable.
