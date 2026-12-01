# Live Trip Link

## Intent

Build a family pilot for simple live trip sharing. A traveler starts a trip from an iOS or Android app, enters a destination, and shares a link. A recipient opens the link in a browser without installing an app or creating an account and sees the trip's origin, destination, current position when fresh, status, and last update time.

## Goals

- Start a trip from the traveler's current location and a destination.
- Share a high-entropy HTTPS bearer link through the OS share sheet.
- Show the recipient a public web view with origin, destination, fresh current position, status, and update time.
- Support opening the destination in Waze or Google Maps while continuing best-effort background updates.
- End sharing until the traveler starts another trip.
- Stop local collection immediately on end, clear stored current position, revoke access, and show only `trip ended`.
- If ending offline, show pending revocation and retry until server revocation is confirmed without claiming success prematurely.
- Store only the latest position, never a location history.
- Never present a stale (>30 seconds) or unavailable location as live.
- Use anonymous auth for the traveler; recipients need no auth.

## Non-goals

- Proprietary navigation or turn-by-turn directions.
- Radar alerts.
- Full CarPlay or Android Auto UI.
- Multiple tracked travelers, group chat, custom permission levels, delay sharing, social profiles, or public launch.
- WhatsApp live-location APIs; WhatsApp may carry the bearer link via the native share sheet.

## Security and privacy

- Share links are bearer links accessible to anyone who receives them.
- Tokens must be high entropy, HTTPS-only, revocable, uncached, and excluded from Referer headers.
- Store only a token hash server-side and retain it after ending so an ended link resolves to ended status.
- Public access is limited to the bearer-token endpoint; RLS denies direct public data reads.
- The public endpoint returns no coordinates for invalid, ended, stale, or unavailable links.
- The user approved hiding the final position after ending.

## Pilot acceptance

Pilot with family on real iOS and Android devices. Validate locked-screen behavior, external navigation, denied and approximate permissions, weak network, stale state, battery impact, sharing, and end/revocation. Adjust cadence from pilot evidence before any public launch.
