# Task 3 Report: Mobile Traveler Flow

## Summary

Implemented the Expo traveler flow on top of Tasks 1–2: anonymous Supabase auth, consent-gated trip creation, foreground/background permission checks, current GPS and destination coordinates, Expo background location updates, native link sharing, freshness-aware active-trip UI, and persistent offline revocation retries. The active link is not shown as live until a precise location update is accepted by the server; location samples with accuracy worse than 100 m and server-ignored sequences are not marked fresh. Ending a trip stops the task and clears local active-trip state before attempting server revocation.

## Files changed

- `apps/mobile/app/index.tsx` — consent, destination form, current-location permission flow, and trip start/share screen.
- `apps/mobile/app/trip/[tripId].tsx` — active/freshness state, re-share, immediate local end, and pending-revocation UI.
- `apps/mobile/app/_layout.tsx` — Expo Router root and retry-worker startup.
- `apps/mobile/app.json` — iOS background location mode, Android foreground/background location permissions, and permission copy.
- `apps/mobile/metro.config.js` — Expo Metro workspace root so shared contracts bundle from the monorepo.
- `apps/mobile/package.json`, `pnpm-lock.yaml` — Supabase, Expo location/task/secure storage, NetInfo, URL polyfill, and SDK 54-compatible React Native peer dependencies.
- `apps/mobile/src/services/supabase.ts` — secure session storage and anonymous session reuse/creation.
- `apps/mobile/src/services/tripApi.ts` — authenticated start/update/end Edge Function calls and response validation.
- `apps/mobile/src/services/shareTripLink.ts` — native OS share sheet.
- `apps/mobile/src/services/endTripRetry.ts` — persisted pending-end queue, connectivity/interval/startup retries, and `endTrip` API.
- `apps/mobile/src/services/endTripRetryCore.ts` — testable revocation queue logic.
- `apps/mobile/src/features/trip/tripLifecycle.ts` — consent/permission-gated lifecycle and freshness state.
- `apps/mobile/src/features/trip/tripStorage.ts` — persisted active-trip metadata and update sequence (no location history).
- `apps/mobile/src/location/backgroundLocation.ts` — Expo TaskManager/Location integration and task registration.
- `apps/mobile/src/location/backgroundLocationCore.ts` — serialized location queue, sequence persistence, and successful-update freshness.
- `apps/mobile/src/location/locationAccuracy.ts` — precision gate (`<=100 m`).
- Focused tests: `tripLifecycle.test.ts`, `backgroundLocation.test.ts`, `shareTripLink.test.ts`, and `supabase.test.ts` / `endTripRetry.test.ts` under `apps/mobile/src/`.

The pre-existing untracked `docs/` worktree content was not modified or staged.

## Tests and commands

- Test-first RED: `pnpm test:mobile` initially failed on the newly added tests because the mobile services were not implemented yet.
- Regression RED: new approximate-location and server-ignored-sequence cases failed before their fixes (3 failing tests: approximate current fix accepted, approximate background fix uploaded, and ignored update marked fresh).
- `pnpm test:mobile` — **PASS**, 6 files / 18 tests.
- `pnpm typecheck` — **PASS**, no TypeScript errors.
- `pnpm --filter @live-trip-link/mobile exec expo install --check` — **PASS**, `Dependencies are up to date`.
- `pnpm --filter @live-trip-link/mobile exec expo config --type public` — **PASS**, SDK 54 config resolved with the iOS location background mode and Android location/foreground-service permissions.
- `pnpm --filter @live-trip-link/mobile exec expo export --platform ios --output-dir dist` — **PASS**, iOS bundle exported (3.21 MB).
- `pnpm --filter @live-trip-link/mobile exec expo export --platform android --output-dir dist-android` — **PASS**, Android bundle exported (3.2 MB). Generated `dist` directories were removed after verification.
- `pnpm test:contracts` — **PASS**, 1 file / 30 tests.
- `pnpm test:web` — **PASS**, 1 file / 1 test.
- `pnpm test:db` — migration checks passed; pgTAP execution skipped because Supabase CLI is unavailable.
- `pnpm test:functions` — endpoint/JWT checks passed; Vitest 1 file / 15 tests passed; native Deno tests skipped because Deno is unavailable.
- `pnpm test:e2e` — **PASS**, scaffold checks confirmed mobile and tokenized viewer routes.
- `git diff --cached --check` and `git diff --check` — **PASS**, no whitespace errors.

## Self-review

Reviewed permission/consent ordering, accuracy and freshness gates, sequence persistence before network sends, anonymous-only auth, HTTPS link validation, local-stop-before-revocation ordering, and retry queue persistence. No remaining code-level finding was identified. No reviewer/subagent was used, per the task instruction.

## Commit

- Hash: `21b630feba75e02a80a192fd0338152c49323f0e`
- Subject: `feat: add traveler trip flow`
- Trailer: `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`

## Concerns and decisions

- No physical iOS/Android device was available; the bundles and config validate, but locked-screen tracking, native permission sheets, battery behavior, and share-sheet behavior still need real-device pilot checks. Background location requires a development/native build, not Expo Go.
- Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` before running the app; no service-role key is used by mobile.
- Destination input is latitude/longitude because the shared/backend contract uses coordinates and this project has no geocoding service; address entry would need a separate approved geocoding integration.
- The 100 m accuracy-radius ceiling is an implementation choice to avoid presenting approximate data as live; pilot evidence may justify tuning it.
- Pending revocation is persisted and retried on connectivity changes, every 30 seconds while the app is running, and when the app starts. Mobile OS scheduling cannot guarantee a retry while the app process is terminated; a pending end resumes when the app is opened again.
- Supabase CLI and Deno were unavailable, so pgTAP and native Deno suites were not executed here; the repository smoke checks and shared Vitest endpoint cases passed.

## Follow-up fix: pending end local cleanup retries

The pending-end retry path now retries `stopBackgroundLocation()` and `clearActiveTrip(tripId)` for each queued trip before attempting server revocation. A server-confirmed revoke leaves the trip queued when either local cleanup operation fails; the queue is cleared only once both local operations and server revocation succeed. The initial end attempt also retains pending status when local cleanup fails, even if server revocation succeeds, so a later retry can finish cleanup.

Added failure-first coverage where both local operations fail on the first retry and succeed on the second. The new test failed before the fix because retry skipped both local operations, then passed after implementation; it verifies the queue remains after the first server-confirmed attempt and clears after cleanup succeeds.

- `pnpm test:mobile` — **PASS**, 6 files / 19 tests.
- `pnpm typecheck` — **PASS**.

## Scoped re-review: preserve newer active trip during old-end retry

A retry for an older queued trip previously called the global background-location stop before clearing that trip. If trip A had ended offline and trip B had since started, retrying A could stop B's active tracking. Retry cleanup now reads the active trip and stops background location only when its ID matches the queued trip; trip-specific active-state cleanup and server revocation still run for old queued trips.

Added a regression test with pending trip A and active trip B. The test failed before the fix because the global stop cleared B, then passed after the change; it verifies B remains active while A is revoked and removed from the pending queue.

- `pnpm exec vitest run --config vitest.config.ts apps/mobile/src/services/endTripRetry.test.ts` — **PASS**, 1 file / 5 tests.
- `pnpm test:mobile` — **PASS**, 6 files / 20 tests.
- `pnpm typecheck` — **PASS**.

## Scoped re-review: close the trip replacement cleanup race

The prior active-trip check in `retryPendingEnds` could become stale before the global stop ran. Background-location stop now accepts an optional expected trip ID and rechecks the currently active trip immediately before unregistering the task. Both retry cleanup and direct end-trip cleanup pass their trip ID, so a stale cleanup cannot stop a replacement trip.

Added a concurrency regression that reads active trip A, swaps active state to B before stop executes, and verifies B remains active; a background-location service test also verifies a mismatched expected ID does not unregister tracking. Both new tests failed before the fix and pass afterward.

- Targeted mobile tests — **PASS**, 2 files / 12 tests.
- `pnpm test:mobile` — **PASS**, 6 files / 21 tests.
- `pnpm typecheck` — **PASS**.

## Scoped re-review: serialize background task lifecycle operations

The expected-trip check still left a race between checking trip A and native unregistration: trip B could become active and call `start()` while the old task still appeared registered, then the pending unregister would disable B's tracking. Background task `start()` and `stop()` operations now share a serialized lifecycle queue. A replacement start therefore rechecks registration only after an in-flight stop finishes and re-registers the task when needed.

Added a regression test that pauses A's native unregistration, activates trip B and attempts to start it during that window, then verifies B's tracking remains registered. The test failed before the fix (the task ended unregistered) and passes with serialized lifecycle operations.

- `pnpm exec vitest run --config vitest.config.ts apps/mobile/src/location/backgroundLocation.test.ts` — **PASS**, 1 file / 8 tests.
- `pnpm test:mobile` — **PASS**, 6 files / 22 tests.
- `pnpm typecheck` — **PASS**.
