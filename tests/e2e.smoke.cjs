const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function readRequired(relativePath) {
  const filePath = path.join(root, relativePath);
  assert.ok(fs.existsSync(filePath), `Missing app scaffold file: ${relativePath}`);
  return fs.readFileSync(filePath, "utf8");
}

const mobileConfig = JSON.parse(readRequired(path.join("apps", "mobile", "app.json")));
const mobilePackage = JSON.parse(
  readRequired(path.join("apps", "mobile", "package.json")),
);
const viewerPackage = JSON.parse(
  readRequired(path.join("apps", "viewer", "package.json")),
);
const mobileEntry = readRequired(path.join("apps", "mobile", "app", "index.tsx"));
const tripRoute = readRequired(
  path.join("apps", "mobile", "app", "trip", "[tripId].tsx"),
);
const viewerEntry = readRequired(path.join("apps", "viewer", "app", "page.tsx"));
const tokenRoute = readRequired(
  path.join("apps", "viewer", "app", "t", "[token]", "page.tsx"),
);

assert.equal(mobileConfig.expo.slug, "live-trip-link");
assert.deepEqual(mobileConfig.expo.platforms, ["ios", "android"]);
assert.equal(mobilePackage.name, "@live-trip-link/mobile");
assert.ok(mobilePackage.dependencies["expo-router"]);
assert.equal(viewerPackage.name, "@live-trip-link/viewer");
assert.ok(viewerPackage.dependencies.next);

assert.match(mobileEntry, /export default function TravelerScreen/);
assert.match(tripRoute, /export default function ActiveTripScreen/);
assert.match(viewerEntry, /export default function PublicViewerPage/);
assert.match(tokenRoute, /export default async function SharedTripPage/);
assert.ok(readRequired(path.join("apps", "viewer", "components", "TripViewer.tsx")));
assert.ok(readRequired(path.join("tests", "e2e", "public-trip-viewer.spec.ts")));

console.log(
  "E2E prerequisites passed (mobile and tokenized viewer routes are configured).",
);
