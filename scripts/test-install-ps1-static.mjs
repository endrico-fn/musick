import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INSTALL_PS1 = path.join(REPO_ROOT, "install.ps1");

function readScript() {
  assert.ok(fs.existsSync(INSTALL_PS1), `Expected ${INSTALL_PS1} to exist`);
  return fs.readFileSync(INSTALL_PS1, "utf8");
}

/**
 * Minimal PowerShell lexer that tracks balanced (), {}, [] and returns code
 * with comments and string bodies removed (preserving code inside $(...) subexpressions).
 */
function scanPowerShell(source) {
  const stack = [];
  const codeChars = [];
  const modeStack = ["code"]; // "code" | "dquote" | "dhere"
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count; k += 1) {
      if (source[i] === "\n") {
        line += 1;
        col = 1;
      } else {
        col += 1;
      }
      i += 1;
    }
  };

  while (i < source.length) {
    const mode = modeStack[modeStack.length - 1];
    const ch = source[i];
    const next = source[i + 1];

    if (mode === "code") {
      if (ch === "<" && next === "#") {
        const startLine = line;
        const startCol = col;
        advance(2);
        let closed = false;
        while (i < source.length) {
          if (source[i] === "#" && source[i + 1] === ">") {
            advance(2);
            closed = true;
            break;
          }
          advance(1);
        }
        assert.ok(closed, `Unclosed block comment starting at ${startLine}:${startCol}`);
        codeChars.push(" ");
        continue;
      }

      if (ch === "#") {
        while (i < source.length && source[i] !== "\n" && source[i] !== "\r") {
          advance(1);
        }
        codeChars.push(" ");
        continue;
      }

      if (ch === "@" && next === "'") {
        const startLine = line;
        const startCol = col;
        advance(2);
        let closed = false;
        while (i < source.length) {
          if (source[i] === "\n" && source[i + 1] === "'" && source[i + 2] === "@") {
            advance(3);
            closed = true;
            break;
          }
          advance(1);
        }
        assert.ok(closed, `Unclosed single-quoted here-string at ${startLine}:${startCol}`);
        codeChars.push('""');
        continue;
      }

      if (ch === "@" && next === '"') {
        advance(2);
        modeStack.push("dhere");
        codeChars.push(" ");
        continue;
      }

      if (ch === "'") {
        const startLine = line;
        const startCol = col;
        advance(1);
        let closed = false;
        while (i < source.length) {
          if (source[i] === "'") {
            if (source[i + 1] === "'") {
              advance(2);
              continue;
            }
            advance(1);
            closed = true;
            break;
          }
          advance(1);
        }
        assert.ok(closed, `Unclosed single-quoted string at ${startLine}:${startCol}`);
        codeChars.push("''");
        continue;
      }

      if (ch === '"') {
        advance(1);
        modeStack.push("dquote");
        codeChars.push('""');
        continue;
      }

      if (ch === "`" && i + 1 < source.length) {
        advance(2);
        codeChars.push(" ");
        continue;
      }

      if (ch === "{" || ch === "(" || ch === "[") {
        stack.push({ ch, line, col, returnTo: null });
        codeChars.push(ch);
        advance(1);
        continue;
      }

      if (ch === "}" || ch === ")" || ch === "]") {
        const expected = ch === "}" ? "{" : ch === ")" ? "(" : "[";
        const top = stack.pop();
        assert.ok(top, `Unexpected closing '${ch}' at ${line}:${col}`);
        assert.equal(
          top.ch,
          expected,
          `Mismatched delimiter: expected closing for '${top.ch}' (opened at ${top.line}:${top.col}), got '${ch}' at ${line}:${col}`,
        );
        codeChars.push(ch);
        advance(1);
        if (top.returnTo) {
          modeStack.push(top.returnTo);
        }
        continue;
      }

      codeChars.push(ch);
      advance(1);
      continue;
    }

    if (mode === "dquote") {
      if (ch === "`" && i + 1 < source.length) {
        advance(2);
        continue;
      }
      if (ch === "$" && next === "(") {
        stack.push({ ch: "(", line, col, returnTo: "dquote" });
        codeChars.push(" (");
        advance(2);
        modeStack.pop();
        continue;
      }
      if (ch === '"') {
        advance(1);
        modeStack.pop();
        continue;
      }
      advance(1);
      continue;
    }

    if (mode === "dhere") {
      if (ch === "`" && i + 1 < source.length) {
        advance(2);
        continue;
      }
      if (ch === "$" && next === "(") {
        stack.push({ ch: "(", line, col, returnTo: "dhere" });
        codeChars.push(" (");
        advance(2);
        modeStack.pop();
        continue;
      }
      if (ch === "\n" && next === '"' && source[i + 2] === "@") {
        advance(3);
        modeStack.pop();
        continue;
      }
      advance(1);
    }
  }

  assert.equal(
    modeStack.length,
    1,
    `Unclosed string or here-string at EOF (mode: ${modeStack[modeStack.length - 1]})`,
  );
  assert.equal(
    stack.length,
    0,
    `Unclosed delimiter(s) at EOF: ${stack.map((d) => `${d.ch}@${d.line}:${d.col}`).join(", ")}`,
  );

  return codeChars.join("");
}

function stripLeadingComments(source) {
  let i = 0;
  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) {
      i += 1;
    }
    if (source[i] === "<" && source[i + 1] === "#") {
      const end = source.indexOf("#>", i + 2);
      assert.ok(end !== -1, "Unclosed leading block comment");
      i = end + 2;
      continue;
    }
    if (source[i] === "#") {
      const end = source.indexOf("\n", i + 1);
      i = end === -1 ? source.length : end + 1;
      continue;
    }
    break;
  }
  return source.slice(i);
}

describe("install.ps1 static contract", () => {
  test("exists, uses pure ASCII and LF line endings, and has balanced delimiters", () => {
    const content = readScript();
    assert.ok(content.length > 0, "install.ps1 must not be empty");
    assert.ok(!content.includes("\r"), "install.ps1 should use LF line endings");
    // Pure ASCII avoids Windows PowerShell 5.1 UTF-8-without-BOM misdecoding.
    for (let idx = 0; idx < content.length; idx += 1) {
      const code = content.charCodeAt(idx);
      assert.ok(
        code <= 0x7f,
        `install.ps1 must be pure ASCII (found U+${code.toString(16)} at ${idx})`,
      );
    }
    scanPowerShell(content);
  });

  test("defines top-level -Version, -Interactive, and -Uninstall params first", () => {
    const content = readScript();
    const afterComments = stripLeadingComments(content);
    assert.match(afterComments, /^param\s*\(/, "param(...) must be the first executable statement");
    const paramBlockMatch = afterComments.match(/^param\s*\(([\s\S]*?)\)/);
    assert.ok(paramBlockMatch, "Failed to extract param(...) block");
    const paramBlock = paramBlockMatch[1];
    assert.match(paramBlock, /\[string\]\s*\$Version\s*=\s*["']latest["']/);
    assert.match(paramBlock, /\[switch\]\s*\$Interactive\b/);
    assert.match(paramBlock, /\[switch\]\s*\$Uninstall\b/);
  });

  test("avoids PowerShell 7-only syntax and variables", () => {
    const content = readScript();
    const codeOnly = scanPowerShell(content);
    assert.doesNotMatch(codeOnly, /\?\?=?/, "Must not use PS7 null-coalescing operator ??");
    assert.doesNotMatch(codeOnly, /\?\.[A-Za-z_]/, "Must not use PS7 null-conditional ?.");
    assert.doesNotMatch(codeOnly, /\?\[/, "Must not use PS7 null-conditional ?[");
    assert.doesNotMatch(codeOnly, /&&/, "Must not use PS7 pipeline chain operator &&");
    assert.doesNotMatch(codeOnly, /\|\|/, "Must not use PS7 pipeline chain operator ||");
    assert.doesNotMatch(codeOnly, /-AsHashtable\b/, "Must not use PS7-only -AsHashtable");
    assert.doesNotMatch(codeOnly, /-Parallel\b/, "Must not use PS7-only -Parallel");
    assert.doesNotMatch(
      codeOnly,
      /-SkipHeaderValidation\b/,
      "Must not use PS7-only -SkipHeaderValidation",
    );
    assert.doesNotMatch(codeOnly, /-NoHeader\b/, "Must not use PS7-only -NoHeader");
    assert.doesNotMatch(
      codeOnly,
      /\$Is(Windows|Linux|MacOS)\b/i,
      "Must not use PS7-only $IsWindows/$IsLinux/$IsMacOS variables",
    );
    assert.doesNotMatch(
      codeOnly,
      /-AdditionalChildPath\b/,
      "Must not use PS7-only Join-Path -AdditionalChildPath",
    );
  });

  test("enables strict mode, ErrorActionPreference Stop, and TLS 1.2", () => {
    const content = readScript();
    assert.match(content, /Set-StrictMode\s+-Version\s+Latest/);
    assert.match(content, /\$ErrorActionPreference\s*=\s*['"]Stop['"]/);
    assert.match(content, /SecurityProtocolType\]::Tls12/);
    assert.match(content, /\$ProgressPreference\s*=\s*['"]SilentlyContinue['"]/);
  });

  test("validates Windows platform and x64 (AMD64) architecture including WOW64", () => {
    const content = readScript();
    assert.match(content, /Win32NT/);
    assert.match(content, /PROCESSOR_ARCHITECTURE/);
    assert.match(content, /PROCESSOR_ARCHITEW6432/);
    assert.match(content, /['"]AMD64['"]/);
  });

  test("queries GitHub Releases API with User-Agent and validates HTTP(S) URLs and tags", () => {
    const content = readScript();
    assert.match(
      content,
      /https:\/\/api\.github\.com\/repos\/endrico-fn\/musick\/releases\/latest/,
    );
    assert.match(
      content,
      /https:\/\/api\.github\.com\/repos\/endrico-fn\/musick\/releases\/tags\//,
    );
    const hasInlineUserAgent = /['"]User-Agent['"]\s*=\s*['"]musick-installer['"]/.test(content);
    const hasVarUserAgent =
      /\$userAgent\s*=\s*['"]musick-installer['"]/.test(content) &&
      /['"]User-Agent['"]\s*=\s*\$userAgent\b/.test(content);
    assert.ok(hasInlineUserAgent || hasVarUserAgent, "Expected User-Agent: musick-installer");
    assert.match(content, /-UseBasicParsing\b/);
    assert.match(content, /\*_x64-setup\.exe/);
    assert.match(content, /\[System\.Uri\]::TryCreate/);
    assert.match(content, /['"]https['"]/);
    assert.match(content, /['"]http['"]/);
    assert.match(content, /PSObject\.Properties\['digest'\]/);
    assert.match(content, /PSObject\.Properties\['assets'\]/);
    assert.match(content, /@\(/);
  });

  test("verifies SHA-256 via Get-FileHash with SHA256SUMS.txt and asset.digest fallback", () => {
    const content = readScript();
    assert.match(content, /SHA256SUMS\.txt/);
    assert.match(content, /sha256:/);
    assert.match(content, /Get-FileHash\b[^\n]*-Algorithm\s+SHA256/);
    assert.match(content, /-cne\b/, "Should compare normalized SHA-256 digests strictly");
  });

  test("runs NSIS with uppercase '/S' unless -Interactive, checks exit code 0, and cleans up temp dir", () => {
    const content = readScript();
    assert.match(content, /Start-Process\b[^\n]*-ArgumentList\s+['"]\/S['"]\s+-Wait\s+-PassThru/);
    assert.match(content, /if\s*\(\s*\$Interactive\s*\)/);
    assert.match(content, /\.ExitCode\s+-ne\s+0/);
    assert.match(content, /musick-install-/);
    assert.match(content, /\[guid\]::NewGuid\(\)/);
    const finallyIdx = content.lastIndexOf("finally");
    assert.ok(finallyIdx !== -1, "Expected a finally block for temp cleanup");
    const finallySection = content.slice(finallyIdx);
    assert.match(finallySection, /Remove-Item\b[^\n]*-Recurse\s+-Force/);
  });

  test("implements HKCU Uninstall registry lookup and safe UninstallString quote stripping", () => {
    const content = readScript();
    assert.match(content, /HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\\*/);
    assert.match(content, /UninstallString/);
    assert.match(content, /if\s*\(\s*\$Uninstall\s*\)/);
    assert.match(content, /PSObject\.Properties\['UninstallString'\]/);
    assert.match(content, /PSObject\.Properties\['DisplayName'\]/);
    assert.match(content, /\^"\(\[\^"\]\+\)"/);
    assert.match(content, /Test-Path\s+-LiteralPath/);
  });

  test("confirms Start Menu shortcut after installation", () => {
    const content = readScript();
    assert.match(content, /GetFolderPath\(['"]Programs['"]\)/);
    assert.match(content, /musick\.lnk/);
  });

  test("implements streaming progress bar, 3-attempt retry, and structured CLI output", () => {
    const content = readScript();
    assert.match(content, /function\s+Write-Header\b/);
    assert.match(content, /function\s+Write-Step\b/);
    assert.match(content, /function\s+Write-CliProgressBar\b/);
    assert.match(content, /function\s+Invoke-DownloadWithProgress\b/);
    assert.match(content, /\[System\.Net\.HttpWebRequest\]::Create/);
    assert.match(content, /\$maxAttempts\s*=\s*3/);
    assert.match(content, /\[Console\]::IsOutputRedirected/);
    assert.match(content, /Start-Sleep\s+-Seconds\s+2/);
    assert.match(content, /Invoke-DownloadWithProgress\s+-Url\s+\$assetUrl/);
    assert.match(content, /Write-Header\s+["']Windows Installer \(x64\)["']/);
    assert.match(content, /Write-Header\s+["']Windows Uninstaller["']/);
  });
});
