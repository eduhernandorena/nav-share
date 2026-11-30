const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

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

for (const requiredPath of [configPath, contractPath, contractTestPath]) {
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
assert.match(
  fs.readFileSync(contractTestPath, "utf8"),
  /isTripStatus[\s\S]*isValidCoordinates/,
);

console.log(
  "Functions scaffold checks passed (local Supabase API and shared contract guards found).",
);
