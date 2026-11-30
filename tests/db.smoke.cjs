const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const configPath = path.join(root, "supabase", "config.toml");

assert.ok(fs.existsSync(configPath), "Missing Supabase project config");
const config = fs.readFileSync(configPath, "utf8");

assert.match(config, /^project_id\s*=\s*"live-trip-link"\s*$/m);
assert.match(config, /^\[api\]\s*$/m);
assert.match(config, /^\s*enabled\s*=\s*true\s*$/m);
assert.match(config, /^\[db\]\s*$/m);
assert.match(config, /^\s*major_version\s*=\s*15\s*$/m);

console.log("DB scaffold checks passed (Supabase project and database config found).");
