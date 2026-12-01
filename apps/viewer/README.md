# Public trip viewer configuration

Copy `.env.example` to `.env.local` and set the Supabase project URL and public
anonymous key. Never put a Supabase service-role key in this app or in a
`NEXT_PUBLIC_` variable. The Google Maps browser key is intentionally public;
the Google Maps JavaScript API uses it in the visitor's browser.

To enable the Google map, create a separate browser key in Google Cloud,
enable only the Maps JavaScript API, and restrict the key by HTTP referrer to
the exact viewer hosts (for example `https://trips.example.com/*` and
`http://localhost:3000/*` for local development). Do not use an unrestricted
key, a wildcard host, or a server-side key in this client app. The map script
uses an origin-only referrer so the trip token in the page path is not sent to
Google; the viewer document and its API requests use `no-referrer`.

Configure a Google Cloud billing budget and email alerts (for example at 50%,
90%, and 100% of the budget), and review Maps API usage regularly. Budget
alerts notify you; they do not cap or stop charges. Keep the key's API and
website restrictions enabled even when billing alerts are configured.

Without a configured map key, the viewer uses a local schematic map. It
continues to show the origin and destination, and displays the current
position only while its location update is no more than 30 seconds old.

For browser tests, install Chromium once with `pnpm exec playwright install
chromium`, then run `pnpm test:e2e`. The suite starts the viewer locally and
uses deterministic fake trip and map responses.
