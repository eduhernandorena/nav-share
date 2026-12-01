const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const configPath = path.join(root, "supabase", "config.toml");
const contractPath = path.join(root, "packages", "contracts", "src", "trip.ts");
const contractTestPath = path.join(
  root,
  "packages",
  "contracts",
  "src",
  "trip.test.ts",
);
const sharedHandlersPath = path.join(
  root,
  "supabase",
  "functions",
  "_shared",
  "handlers.ts",
);
const endpointTestPath = path.join(root, "tests", "functions.test.ts");
const denoTestPath = path.join(
  root,
  "supabase",
  "functions",
  "_shared",
  "handlers_test.ts",
);

for (const requiredPath of [
  configPath,
  contractPath,
  contractTestPath,
  sharedHandlersPath,
  endpointTestPath,
  denoTestPath,
]) {
  assert.ok(fs.existsSync(requiredPath), `Missing scaffold file: ${requiredPath}`);
}

const config = fs.readFileSync(configPath, "utf8");
const contract = fs.readFileSync(contractPath, "utf8");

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

assert.match(getSection("api"), /^\s*enabled\s*=\s*true\s*$/m);
assert.match(contract, /export function isTripStatus\s*\(/);
assert.match(contract, /export function isValidCoordinates\s*\(/);
for (const fn of ["start-trip", "update-location", "get-shared-trip", "end-trip"]) {
  assert.ok(
    fs.existsSync(path.join(root, "supabase", "functions", fn, "index.ts")),
    `Missing ${fn} Edge Function`,
  );
}
for (const fn of ["start-trip", "update-location", "end-trip"]) {
  const section = getSection(`functions.${fn}`);
  assert.match(section, /^\s*verify_jwt\s*=\s*true\s*$/m);
}
assert.match(
  getSection("functions.get-shared-trip"),
  /^\s*verify_jwt\s*=\s*false\s*$/m,
);
assert.match(
  fs.readFileSync(contractTestPath, "utf8"),
  /isTripStatus[\s\S]*isValidCoordinates/,
);

const deno = spawnSync(
  "deno",
  ["test", "supabase/functions/_shared/handlers_test.ts"],
  { cwd: root, stdio: "inherit" },
);
if (deno.error && deno.error.code === "ENOENT") {
  console.log("Native Deno tests skipped (Deno CLI unavailable); Vitest runs the shared endpoint cases.");
} else {
  assert.equal(deno.status, 0, `Deno endpoint tests failed with exit code ${deno.status}`);
}

console.log("Functions endpoint and JWT configuration checks passed.");
