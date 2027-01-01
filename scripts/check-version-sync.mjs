import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
}

function readCargoWorkspaceVersion(relPath) {
  const content = fs.readFileSync(path.join(ROOT, relPath), "utf8");
  const sectionMatch = content.match(/\[workspace\.package\]([\s\S]*?)(?:\n\[|$)/);
  if (!sectionMatch) {
    throw new Error(`Missing [workspace.package] section in ${relPath}`);
  }
  const versionMatch = sectionMatch[1].match(/^\s*version\s*=\s*"([^"]+)"/m);
  if (!versionMatch) {
    throw new Error(`Missing version in [workspace.package] of ${relPath}`);
  }
  return versionMatch[1];
}

function parseTagArg(argv) {
  const idx = argv.indexOf("--tag");
  if (idx === -1) return null;
  return argv[idx + 1] ?? null;
}

const pkgVersion = readJson("package.json").version;
const cargoVersion = readCargoWorkspaceVersion("Cargo.toml");
const tauriVersion = readJson("src-tauri/tauri.conf.json").version;

const errors = [];

if (cargoVersion !== pkgVersion) {
  errors.push(`Cargo.toml (${cargoVersion}) != package.json (${pkgVersion})`);
}

if (tauriVersion !== "../package.json" && tauriVersion !== pkgVersion) {
  errors.push(
    `src-tauri/tauri.conf.json (${tauriVersion}) must be "../package.json" or match ${pkgVersion}`,
  );
}

const tag = parseTagArg(process.argv.slice(2));
if (tag) {
  const normalized = tag.trim().replace(/^v/, "");
  if (normalized !== pkgVersion) {
    errors.push(`Git tag ${tag} (${normalized}) != package.json (${pkgVersion})`);
  }
}

if (errors.length > 0) {
  console.error("Version sync check failed:\n");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

process.stdout.write(
  `Version sync check passed (version=${pkgVersion}${tag ? `, tag=${tag}` : ""}).\n`,
);
