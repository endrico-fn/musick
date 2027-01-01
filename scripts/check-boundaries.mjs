import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MAX_LINES = 300;
const SCAN_DIRS = ["crates", "src-tauri/src", "src"];
const CODE_EXTS = new Set([".rs", ".ts", ".tsx"]);
const UI_STYLE_EXEMPT = new Set([path.normalize("src/styles/tokens.css")]);

const HEX_COLOR_RE = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g;
const ARBITRARY_TEXT_RE = /\btext-\[[0-9.]+(px|rem|em)\]/g;
const INLINE_FONT_SIZE_RE = /\bfontSize\s*:/g;

const errors = [];

function walk(dir) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return;

  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.name === "target" || entry.name === "node_modules") continue;
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(rel);
      continue;
    }

    const ext = path.extname(entry.name);
    if (!CODE_EXTS.has(ext) && ext !== ".css") continue;

    const abs = path.join(ROOT, rel);
    const content = fs.readFileSync(abs, "utf8");
    const trimmed = content.replace(/\r?\n$/, "");
    const lineCount = trimmed.length === 0 ? 0 : trimmed.split("\n").length;

    if (CODE_EXTS.has(ext) && lineCount > MAX_LINES) {
      errors.push(`[max-lines] ${rel}: ${lineCount} lines (limit ${MAX_LINES})`);
    }

    const normalized = path.normalize(rel);
    const isUiCode = normalized.startsWith(`src${path.sep}`);
    const isTest = normalized.endsWith(".test.ts") || normalized.endsWith(".test.tsx");

    if (isUiCode && !isTest && !UI_STYLE_EXEMPT.has(normalized)) {
      if (HEX_COLOR_RE.test(content)) {
        errors.push(`[design-token] ${rel}: hardcoded hex color found (use @theme tokens)`);
      }
      HEX_COLOR_RE.lastIndex = 0;

      if (ARBITRARY_TEXT_RE.test(content)) {
        errors.push(
          `[typography] ${rel}: arbitrary font-size class found (use text-meta/body/section/display)`,
        );
      }
      ARBITRARY_TEXT_RE.lastIndex = 0;

      if (INLINE_FONT_SIZE_RE.test(content)) {
        errors.push(
          `[typography] ${rel}: inline fontSize style found (use fixed 4-level typography tokens)`,
        );
      }
      INLINE_FONT_SIZE_RE.lastIndex = 0;
    }
  }
}

for (const dir of SCAN_DIRS) {
  walk(dir);
}

if (errors.length > 0) {
  console.error("Architecture boundary check failed:\n");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

process.stdout.write(
  "Architecture boundary check passed (LOC <= 300, centralized tokens intact).\n",
);
