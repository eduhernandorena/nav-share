# Live Trip Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a secure family-pilot system for sharing a traveler's fresh trip location through a revocable public link.

**Architecture:** A pnpm TypeScript monorepo contains an Expo/React Native sender, a Next.js public viewer, shared contracts, and Supabase SQL/Edge Functions. The sender authenticates anonymously, sends serialized latest-position updates, and retries offline ending; the viewer polls a bearer-token endpoint and withholds locations older than 30 seconds.

**Tech Stack:** pnpm, TypeScript, Expo/React Native, Expo Router, Expo Location/TaskManager, Next.js, Supabase Postgres and Edge Functions, Google Maps JavaScript API, Vitest/Jest-compatible tests, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-30-live-trip-link.md`

## Global Constraints

- Expo background location requires development builds, not Expo Go.
- Initial pilot defaults: `timeInterval: 10000`, `distanceInterval: 25`; viewer polls every 10 seconds.
- Server and page withhold location older than 30 seconds.
- Never expose the Supabase service role or map secrets; restrict the Google Maps key and configure billing alerts.
- Only `get-shared-trip` is public/no-JWT and it must validate the bearer token; other functions require the traveler's anonymous-auth session.
- RLS denies direct public data reads.
- Server assigns `recordedAt`; mobile serializes updates with increasing per-trip sequence; repeated/out-of-order sequence never replaces newer position.
- Public responses use `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
- The owner app must not claim location is live when it is stale or unavailable.

## Review Focus

- Invalid or ended bearer links never return coordinates; test in Task 2 and Task 4.
- Denied, approximate, disabled, stale, or unavailable permissions/locations never appear live; test in Task 3 and Task 4.
- Repeated, out-of-order, offline, and old updates never regress or appear live; test in Task 2 and Task 3.
- Background and locked-screen updates continue best-effort around Waze/Maps navigation; test in Task 3 and Task 5.
- Ended links hide the final position and remain ended after retries; test in Task 2, Task 3, and Task 4.

---

### Task 1: Monorepo Scaffold

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`
- Create: `apps/mobile/` Expo Router app skeleton and focused tests
- Create: `apps/viewer/` Next.js app skeleton and focused tests
- Create: `packages/contracts/src/trip.ts` and contract tests
- Create: `supabase/config.toml`

**Interfaces:**
- Produces the shared trip types used by Tasks 2–5 and root scripts `test:contracts`, `test:mobile`, `test:web`, `test:db`, `test:functions`, `test:e2e`, and `typecheck`.

- [ ] Write failing contract tests for `TripStatus` and coordinate ranges (latitude -90..90, longitude -180..180).
- [ ] Implement the pnpm workspace, app skeletons, Supabase config, and shared contracts.
- [ ] Run all root smoke scripts and `typecheck`; verify the scaffold is usable.
- [ ] Commit with `chore: scaffold trip sharing monorepo` and the required Co-authored-by trailer.

### Task 2: Secure Supabase Backend

**Files:**
- Create: `supabase/migrations/20261130_trip_sharing.sql`
- Create: shared Edge Function helpers and `start-trip`, `update-location`, `get-shared-trip`, `end-trip`
- Create: SQL and Deno endpoint tests

**Interfaces:**
- Consumes contracts from Task 1.
- Produces `start-trip` `{ tripId, shareUrl }`, owner-authenticated update/end functions, and public `get-shared-trip` returning `SharedTrip`.

- [ ] Write failing SQL and endpoint tests for auth, invalid/ended links, coordinate validation, sequence ordering, stale locations, end idempotency, RLS, and coordinate clearing.
- [ ] Implement `trips` and `trip_current_locations`, token hashing, RLS, and the four functions.
- [ ] Ensure only `get-shared-trip` is no-JWT, public responses are no-store/no-referrer, and ended links return only `{ status: 'ended' }`.
- [ ] Run `pnpm test:db` and `pnpm test:functions`.
- [ ] Commit with `feat: add secure trip sharing backend` and the required trailer.

### Task 3: Mobile Traveler Flow

**Files:**
- Create: `apps/mobile/app/index.tsx`, `apps/mobile/app/trip/[tripId].tsx`
- Create: `apps/mobile/src/location/backgroundLocation.ts`
- Create: `apps/mobile/src/services/supabase.ts`, `tripApi.ts`, `shareTripLink.ts`
- Create: `apps/mobile/src/features/trip/tripLifecycle.ts`
- Create: `apps/mobile/src/services/endTripRetry.ts`
- Create: focused mobile tests

**Interfaces:**
- Consumes backend functions and contracts.
- Produces `startBackgroundLocation(tripId: string): Promise<void>`, `stopBackgroundLocation(): Promise<void>`, `shareTripLink(url: string): Promise<void>`, and `endTrip(tripId: string): Promise<{ status: 'confirmed' | 'pending' }>` plus sender screens.

- [ ] Write failing tests for permission denial/no consent, serialized increasing sequences, background updates, no registration, native share, and online/offline ending.
- [ ] Implement anonymous auth, start/current GPS and destination input, foreground/background permissions only after sharing starts, and native sharing.
- [ ] Implement persistent serialized background updates with `timeInterval: 10000`, `distanceInterval: 25`, freshness/unavailable UI, and immediate local stop on end.
- [ ] Persist offline revocation retries and report pending until server confirmation.
- [ ] Run `pnpm test:mobile` and typecheck.
- [ ] Commit with `feat: add traveler trip flow` and the required trailer.

### Task 4: Public Web Viewer

**Files:**
- Create: `apps/viewer/app/t/[token]/page.tsx`
- Create: `apps/viewer/components/TripMap.tsx`, `TripStatus.tsx`
- Create: `apps/viewer/src/sharedTripApi.ts`, `locationFreshness.ts`
- Create: viewer tests and Playwright E2E

**Interfaces:**
- Consumes `SharedTrip` and `get-shared-trip`.
- Produces `fetchSharedTrip(token: string): Promise<SharedTrip>` and `getFreshness(recordedAt: string | null, now: Date): 'live' | 'stale' | 'unavailable'`.

- [ ] Write failing tests for active/fresh, stale, unavailable, invalid token, ended link, no cache, no referrer, and no coordinate leakage.
- [ ] Implement polling every 10 seconds, freshness-aware status and last-update rendering, origin/destination map, and position only while fresh.
- [ ] Configure Google Maps key usage without exposing server secrets and document site restriction/billing-alert setup.
- [ ] Run `pnpm test:web` and `pnpm test:e2e`.
- [ ] Commit with `feat: add public trip viewer` and the required trailer.

### Task 5: Navigation Deep Links

**Files:**
- Create: `apps/mobile/src/services/navigationLinks.ts`
- Create: focused navigation-link tests

**Interfaces:**
- Produces `buildNavigationUrl(provider: 'waze' | 'google-maps', destination: Coordinates): string` with supported app/web fallbacks.

- [ ] Write failing tests for Waze and Google Maps destination URLs and fallback-safe encoding.
- [ ] Implement the URLs and integrate with the active trip flow without stopping background tracking.
- [ ] Run `pnpm test:mobile`.
- [ ] Commit with `feat: add navigation deep links` and the required trailer.

### Task 6: Family Pilot Validation

**Files:**
- Create: `docs/pilot-checklist.md`
- Modify: `README.md`
- Extend: Playwright end-to-end flow and root validation scripts

- [ ] Document setup, environment placeholders, development-build installation, secret restrictions, and pilot checks.
- [ ] Add the complete start/share/view/update/navigate/end/revocation Playwright flow.
- [ ] Run `pnpm test:contracts`, `test:mobile`, `test:web`, `test:db`, `test:functions`, `test:e2e`, and `typecheck`.
- [ ] Record real-device iPhone and Android pilot evidence and adjust cadence only from observed evidence.
- [ ] Commit with `test: validate family trip pilot` and the required trailer.
