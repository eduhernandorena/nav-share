# Task 4 Report: Public Trip Viewer

## Summary

Implemented the Next.js bearer-link viewer at `/t/[token]`. It reads only the
public `get-shared-trip` response and validates it against the shared trip
contract before rendering. The client sends the link token as both a Bearer
authorization value and the endpoint's required JSON `token`; neither the
request URL nor its referrer contains the token. The fetch uses `cache:
no-store`, omits credentials, and suppresses the referrer.

The viewer response is dynamically rendered with `Cache-Control: no-store,
max-age=0`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex,
nofollow`. It polls every 10 seconds, with a guard against overlapping
requests. A position is displayed only when its timestamp is valid, not in the
future, and no more than 30 seconds old. It is hidden at 30,001 ms, including
between polls; a stale timestamp may remain visible as last-update metadata,
but stale coordinates are discarded from the map. Ended links show no trip
coordinates; invalid/unavailable links use a generic message.

The route map always presents origin and destination for an active trip and
adds the current-position marker only while fresh. Google Maps is an optional
browser-key enhancement; the local schematic remains available without a key.
When enabled, the map is created once, fits all visible points, and updates or
removes the position marker as freshness changes. The Maps script uses an
origin-only referrer so the token path is never sent to Google.

## Files changed

- `apps/viewer/app/t/[token]/page.tsx`, `app/layout.tsx`, `app/globals.css`,
  `next.config.ts`, and `tsconfig.json` — dynamic route, metadata, styling,
  response headers, and strict shared TypeScript configuration.
- `apps/viewer/components/TripViewer.tsx`, `TripStatus.tsx`, `TripMap.tsx`,
  `TripMap.module.css` — polling, status/freshness presentation, map markers,
  and coordinate privacy.
- `apps/viewer/src/sharedTripApi.ts`, `locationFreshness.ts`,
  `locationFreshness.test.ts` — validated public fetch contract and strict
  30-second freshness boundary.
- `tests/e2e/public-trip-viewer.spec.ts`, `playwright.config.ts`,
  `tests/e2e.smoke.cjs` — browser suite and E2E runner integration.
- `package.json`, `pnpm-lock.yaml`, `.gitignore` — Playwright dependency,
  scripts, and generated-test-output exclusions.
- `apps/viewer/.env.example`, `apps/viewer/README.md` — public environment
  placeholders and Google Maps site-restriction/billing-alert setup.

## Test-first evidence

- New Playwright viewer scenarios failed before implementation because the
  token route rendered no status or map.
- A polling regression test failed when each update recreated the Google map;
  the map now reuses one instance and updates its markers.
- A paused-browser-clock test failed because a still-visible position did not
  expire at the freshness boundary; it now verifies hiding at 30,001 ms.
- A stale-transition regression verifies that the map detaches and clears the
  prior position coordinates.

## Verification

- `pnpm test:web` — passed; 2 files, 6 tests.
- `pnpm test:e2e` — passed; all 7 Playwright scenarios, including bearer-token
  transport, page cache/referrer headers, stale/unavailable/ended/invalid
  states, location privacy, and 10-second polling.
- `pnpm typecheck` — passed.
- `pnpm --filter @live-trip-link/viewer build` — passed; optimized Next.js
  production build, with `/t/[token]` dynamically rendered.
- `pnpm test:contracts` — passed; 30 tests.
- `pnpm test:mobile` — passed; 22 tests.
- `pnpm test:db` — migration checks passed; pgTAP was skipped because the
  Supabase CLI is unavailable.
- `pnpm test:functions` — passed; 15 Vitest endpoint tests. Native Deno tests
  were skipped because Deno is unavailable.
- `git diff --check` — passed.
- The mechanical Impeccable detector reported no findings for the viewer UI.

## Concerns

- No live Google Maps key was available. Playwright uses a fake Maps API and
  deterministic trip responses; follow the README's exact-host restriction
  and billing-alert guidance when deploying a real key.
- SQL pgTAP and native Deno suites could not run in this environment because
  their CLIs are unavailable.

## Commit

- Subject: `feat: add public trip viewer`
- Commit hash: the containing commit (resolve with `git rev-parse HEAD`).
- Trailer: `Co-authored-by: Copilot App <223556219+Copilot@users.noreply.github.com>`

## Follow-up review: refresh failure and unavailable location

The Task 4 review found that a failed refresh after a successful response kept
the previous trip and location visible, and that a successful response with no
location retained the prior update timestamp. The viewer now clears trip and
timestamp state for every refresh failure and reports the generic unavailable
state. Successful active responses without a location clear the timestamp and
show “Waiting for location” rather than stale.

Added E2E coverage for valid-to-404, valid-to-network-failure, and fresh-to-null
transitions. The prior polling assertion incorrectly expected stale after the
null response; it now verifies unavailable and no last-update timestamp.

Verification:

- Regression E2E cases failed before the fix with the prior Live/stale states.
- `pnpm test:web` — passed; 2 files, 6 tests.
- `pnpm test:e2e` — passed; all 9 Playwright scenarios.
- `pnpm typecheck` — passed.
