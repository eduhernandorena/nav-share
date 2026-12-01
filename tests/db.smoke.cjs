const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const configPath = path.join(root, "supabase", "config.toml");
const migrationPath = path.join(
  root,
  "supabase",
  "migrations",
  "20261130_trip_sharing.sql",
);
const sqlTestsPath = path.join(
  root,
  "supabase",
  "tests",
  "trip_sharing.test.sql",
);

assert.ok(fs.existsSync(configPath), "Missing Supabase project config");
assert.ok(fs.existsSync(migrationPath), "Missing trip-sharing database migration");
assert.ok(fs.existsSync(sqlTestsPath), "Missing trip-sharing SQL tests");
const config = fs.readFileSync(configPath, "utf8");
const migration = fs.readFileSync(migrationPath, "utf8");
const sqlTests = fs.readFileSync(sqlTestsPath, "utf8");

function getSection(name) {
  const header = new RegExp(
    `^\\[${name}\\][ \\t]*(?:\\#[^\\r\\n]*)?\\r?$`,
    "m",
  );
  const match = header.exec(config);
  assert.ok(match, `Missing [${name}] section`);

  const contentStart = match.index + match[0].length;
  const nextHeader =
    /^[ \t]*\[[^\]\r\n]+\][ \t]*(?:\#[^\r\n]*)?\r?$/m.exec(
      config.slice(contentStart),
    );
  return config.slice(
    contentStart,
    nextHeader ? contentStart + nextHeader.index : undefined,
  );
}

assert.match(config, /^project_id\s*=\s*"live-trip-link"\s*$/m);
assert.match(getSection("api"), /^\s*enabled\s*=\s*true\s*$/m);
assert.match(getSection("db"), /^\s*major_version\s*=\s*15\s*$/m);

for (const table of ["trips", "trip_current_locations"]) {
  assert.match(
    migration,
    new RegExp(`create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?public\\.${table}\\b`, "i"),
    `Migration must create public.${table}`,
  );
  assert.match(
    migration,
    new RegExp(`alter\\s+table\\s+public\\.${table}\\s+enable\\s+row\\s+level\\s+security`, "i"),
    `Migration must enable RLS on public.${table}`,
  );
}
assert.match(migration, /share_token_hash/i, "Migration must store token hashes");
assert.match(migration, /record_trip_location/i, "Migration must define serialized location updates");
assert.match(migration, /end_trip/i, "Migration must define trip revocation");
assert.match(migration, /get_shared_trip/i, "Migration must define an atomic public snapshot");
assert.match(sqlTests, /plan\s*\(/i, "SQL tests must use pgTAP assertions");
assert.match(sqlTests, /trip_current_locations/i, "SQL tests must cover current-location storage");

const supabase = spawnSync("supabase", ["test", "db"], {
  cwd: root,
  encoding: "utf8",
  stdio: "inherit",
});
if (supabase.error && supabase.error.code === "ENOENT") {
  console.log("DB migration checks passed; pgTAP execution skipped (Supabase CLI unavailable).");
} else {
  assert.equal(
    supabase.status,
    0,
    `Supabase database tests failed with exit code ${supabase.status}`,
  );
}
