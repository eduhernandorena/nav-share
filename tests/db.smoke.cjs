const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const configPath = path.join(root, "supabase", "config.toml");

assert.ok(fs.existsSync(configPath), "Missing Supabase project config");
const config = fs.readFileSync(configPath, "utf8");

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

console.log("DB scaffold checks passed (Supabase project and database config found).");
