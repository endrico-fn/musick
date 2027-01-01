import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INSTALL_SH = path.join(REPO_ROOT, "install.sh");
const DESKTOP_TEMPLATE = path.join(REPO_ROOT, "src-tauri", "linux", "musick.desktop");

const V020_PAYLOAD = Buffer.from("#!/bin/sh\necho musick-v0.2.0\n", "utf8");
const V030_PAYLOAD = Buffer.from("#!/bin/sh\necho musick-v0.3.0\n", "utf8");
const V040_PAYLOAD = Buffer.from("#!/bin/sh\necho musick-v0.4.0\n", "utf8");
const TAMPERED_PAYLOAD = Buffer.from("#!/bin/sh\necho tampered\n", "utf8");
const ICON_SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"></svg>\n',
  "utf8",
);
const ICON_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function escapeDesktopExec(value) {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("`", "\\`")
    .replaceAll("$", "\\$")
    .replaceAll("%", "%%");
}

function makeEnv(baseDir, apiBase, rawBase, extra = {}) {
  const homeDir = path.join(baseDir, "home");
  const dataHome = path.join(baseDir, "data home");
  const configHome = path.join(baseDir, "config home");
  const cacheHome = path.join(baseDir, "cache home");
  const stateHome = path.join(baseDir, "state home");
  const binDir = path.join(baseDir, "bin dir");

  return {
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      HOME: homeDir,
      XDG_DATA_HOME: dataHome,
      XDG_CONFIG_HOME: configHome,
      XDG_CACHE_HOME: cacheHome,
      XDG_STATE_HOME: stateHome,
      MUSICK_BIN_DIR: binDir,
      MUSICK_API_BASE: apiBase,
      MUSICK_RAW_BASE: rawBase,
      NO_COLOR: "1",
      ...extra,
    },
    paths: {
      homeDir,
      dataHome,
      configHome,
      cacheHome,
      stateHome,
      binDir,
      appDir: path.join(dataHome, "musick", "app"),
      appImage: path.join(dataHome, "musick", "app", "musick.AppImage"),
      binLink: path.join(binDir, "musick"),
      desktopFile: path.join(dataHome, "applications", "musick.desktop"),
      iconSvg: path.join(dataHome, "icons", "hicolor", "scalable", "apps", "musick.svg"),
      iconPng: path.join(dataHome, "icons", "hicolor", "256x256", "apps", "musick.png"),
      icon128: path.join(dataHome, "icons", "hicolor", "128x128", "apps", "musick.png"),
      iconPixmap: path.join(dataHome, "pixmaps", "musick.png"),
      libraryDb: path.join(dataHome, "musick", "library.sqlite3"),
      downloadedTrack: path.join(dataHome, "musick", "downloads", "track.opus"),
      configFile: path.join(configHome, "musick", "config.toml"),
      cacheDir: path.join(cacheHome, "musick"),
      stateDir: path.join(stateHome, "musick"),
      dataDir: path.join(dataHome, "musick"),
      configDir: path.join(configHome, "musick"),
    },
  };
}

function runInstaller(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn("sh", [INSTALL_SH, ...args], { env });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`install.sh timed out after 15s (args: ${args.join(" ")})`));
    }, 15_000);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function assertNoTmpFiles(dir) {
  if (!fs.existsSync(dir)) {
    return;
  }
  const leftovers = fs.readdirSync(dir).filter((name) => name.includes(".tmp."));
  assert.deepEqual(leftovers, [], `Expected zero .tmp.* files in ${dir}, found: ${leftovers}`);
}

function buildMinimalPosixBin(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  const tools = [
    "sh",
    "awk",
    "sed",
    "grep",
    "tr",
    "uname",
    "chmod",
    "cp",
    "mv",
    "rm",
    "rmdir",
    "ln",
    "mkdir",
    "mktemp",
    "readlink",
    "cat",
    "touch",
    "sleep",
    "date",
    "stat",
    "ls",
    "curl",
    "sha256sum",
    "ldconfig",
  ];
  const searchDirs = (process.env.PATH ?? "/usr/bin:/bin").split(":");
  for (const tool of tools) {
    for (const dir of searchDirs) {
      const candidate = path.join(dir, tool);
      if (fs.existsSync(candidate)) {
        const dest = path.join(targetDir, tool);
        if (!fs.existsSync(dest)) {
          fs.symlinkSync(candidate, dest);
        }
        break;
      }
    }
  }
}

describe("install.sh end-to-end", () => {
  let server;
  let baseUrl = "";
  let tempRoot = "";
  let routes = new Map();

  before(async () => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "musick installer test-"));

    server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
      const entry = routes.get(reqUrl.pathname);
      if (!entry) {
        res.statusCode = 404;
        res.end("not found");
        return;
      }
      if (typeof entry === "function") {
        entry(req, res);
        return;
      }
      res.statusCode = entry.status ?? 200;
      res.setHeader("Content-Type", entry.contentType ?? "application/octet-stream");
      if (entry.body !== undefined) {
        res.setHeader("Content-Length", String(Buffer.byteLength(entry.body)));
      }
      res.end(entry.body);
    });

    await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === "object", "Expected server address object");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    if (tempRoot) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  function setDefaultRoutes({
    latestTag = "v0.3.0",
    latestPayload = V030_PAYLOAD,
    latestAssetName = "musick_0.3.0_amd64.AppImage",
    latestSumsContent = null,
    latestDigest = undefined,
    compactJson = false,
  } = {}) {
    routes = new Map();
    const sums =
      latestSumsContent ?? `${sha256(latestPayload)}  ${latestAssetName}\n0000  other.deb\n`;
    const latestAsset = {
      name: latestAssetName,
      browser_download_url: `${baseUrl}/assets/${latestTag}/${latestAssetName}`,
      size: latestPayload.length,
      uploader: { login: "github-actions[bot]", url: "https://example.invalid/bot" },
    };
    if (latestDigest !== undefined) {
      latestAsset.digest = latestDigest;
    }

    const latestRelease = {
      tag_name: latestTag,
      author: { login: "endrico-fn" },
      assets: [
        {
          name: "SHA256SUMS.txt",
          browser_download_url: `${baseUrl}/assets/${latestTag}/SHA256SUMS.txt`,
          size: Buffer.byteLength(sums),
          uploader: { login: "github-actions[bot]" },
        },
        latestAsset,
      ],
    };

    const legacyAssetName = "musick_0.2.0_amd64.AppImage";
    const legacyRelease = {
      tag_name: "v0.2.0",
      assets: [
        {
          name: legacyAssetName,
          browser_download_url: `${baseUrl}/assets/v0.2.0/${legacyAssetName}`,
          size: V020_PAYLOAD.length,
          digest: `sha256:${sha256(V020_PAYLOAD)}`,
          uploader: { login: "github-actions[bot]" },
        },
      ],
    };

    const noChecksumAssetName = "musick_0.1.0_amd64.AppImage";
    const noChecksumRelease = {
      tag_name: "v0.1.0",
      assets: [
        {
          name: noChecksumAssetName,
          browser_download_url: `${baseUrl}/assets/v0.1.0/${noChecksumAssetName}`,
          size: V020_PAYLOAD.length,
        },
      ],
    };

    const serialize = (obj) => (compactJson ? JSON.stringify(obj) : JSON.stringify(obj, null, 2));

    routes.set("/repos/endrico-fn/musick/releases/latest", {
      contentType: "application/json",
      body: serialize(latestRelease),
    });
    routes.set(`/repos/endrico-fn/musick/releases/tags/${latestTag}`, {
      contentType: "application/json",
      body: serialize(latestRelease),
    });
    routes.set(`/assets/${latestTag}/${latestAssetName}`, {
      body: latestPayload,
    });
    routes.set(`/assets/${latestTag}/SHA256SUMS.txt`, {
      contentType: "text/plain",
      body: sums,
    });
    routes.set(`/endrico-fn/musick/${latestTag}/src-tauri/icons/icon.svg`, {
      contentType: "image/svg+xml",
      body: ICON_SVG,
    });
    routes.set(`/endrico-fn/musick/${latestTag}/src-tauri/icons/128x128@2x.png`, {
      contentType: "image/png",
      body: ICON_PNG,
    });
    routes.set(`/endrico-fn/musick/${latestTag}/src-tauri/icons/128x128.png`, {
      contentType: "image/png",
      body: ICON_PNG,
    });

    routes.set("/repos/endrico-fn/musick/releases/tags/v0.2.0", {
      contentType: "application/json",
      body: serialize(legacyRelease),
    });
    routes.set(`/assets/v0.2.0/${legacyAssetName}`, {
      body: V020_PAYLOAD,
    });
    routes.set("/endrico-fn/musick/v0.2.0/src-tauri/icons/icon.svg", {
      contentType: "image/svg+xml",
      body: ICON_SVG,
    });
    routes.set("/endrico-fn/musick/v0.2.0/src-tauri/icons/128x128@2x.png", {
      contentType: "image/png",
      body: ICON_PNG,
    });
    routes.set("/endrico-fn/musick/v0.2.0/src-tauri/icons/128x128.png", {
      contentType: "image/png",
      body: ICON_PNG,
    });

    routes.set("/repos/endrico-fn/musick/releases/tags/v0.1.0", {
      contentType: "application/json",
      body: serialize(noChecksumRelease),
    });
    routes.set(`/assets/v0.1.0/${noChecksumAssetName}`, {
      body: V020_PAYLOAD,
    });
  }

  test("1. fresh install with SHA256SUMS.txt into path containing spaces", async () => {
    setDefaultRoutes();
    const caseDir = path.join(tempRoot, "case 1 fresh");
    const mockBinDir = path.join(caseDir, "mock-bin");
    const sycocaLog = path.join(caseDir, "kbuildsycoca6.log");
    fs.mkdirSync(mockBinDir, { recursive: true });
    const mockSycoca = path.join(mockBinDir, "kbuildsycoca6");
    fs.writeFileSync(mockSycoca, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${sycocaLog}"\n`, {
      mode: 0o755,
    });
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl, {
      PATH: `${mockBinDir}:${process.env.PATH ?? "/usr/bin:/bin"}`,
    });

    const res = await runInstaller([], env);
    assert.equal(res.status, 0, `stderr:\n${res.stderr}\nstdout:\n${res.stdout}`);
    assert.equal(
      res.stdout.includes("\u001b["),
      false,
      "NO_COLOR=1 must disable stdout ANSI codes",
    );
    assert.equal(
      res.stderr.includes("\u001b["),
      false,
      "NO_COLOR=1 must disable stderr ANSI codes",
    );

    assert.equal(fs.existsSync(paths.appImage), true);
    assert.deepEqual(fs.readFileSync(paths.appImage), V030_PAYLOAD);
    const stat = fs.statSync(paths.appImage);
    assert.equal(stat.mode & 0o111, 0o111, "AppImage must be executable");

    const linkStat = fs.lstatSync(paths.binLink);
    assert.equal(linkStat.isSymbolicLink(), true, "CLI binary must be a symlink");
    assert.equal(fs.readlinkSync(paths.binLink), paths.appImage);

    const templateLines = fs.readFileSync(DESKTOP_TEMPLATE, "utf8").trim().split("\n");
    const desktopContent = fs.readFileSync(paths.desktopFile, "utf8");
    const expectedExec = `Exec="${escapeDesktopExec(paths.appImage)}" %U`;
    const expectedIcon = `Icon=${paths.iconPng.replaceAll("\\", "\\\\")}`;
    const expectedLines = templateLines.map((line) => {
      if (line.startsWith("Exec=")) {
        return expectedExec;
      }
      if (line.startsWith("Icon=")) {
        return expectedIcon;
      }
      return line;
    });
    assert.equal(desktopContent.trim(), expectedLines.join("\n"));
    assert.match(desktopContent, /^StartupNotify=true$/m);

    assert.deepEqual(fs.readFileSync(paths.iconSvg), ICON_SVG);
    assert.deepEqual(fs.readFileSync(paths.iconPng), ICON_PNG);
    assert.deepEqual(fs.readFileSync(paths.icon128), ICON_PNG);
    assert.deepEqual(fs.readFileSync(paths.iconPixmap), ICON_PNG);
    assert.equal(fs.readFileSync(sycocaLog, "utf8").trim(), "--noincremental");
    assertNoTmpFiles(paths.appDir);
  });

  test("2. legacy v0.2.0 fallback verifies GitHub API asset.digest without SHA256SUMS.txt", async () => {
    setDefaultRoutes();
    const caseDir = path.join(tempRoot, "case 2 legacy");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    const res = await runInstaller(["--version", "v0.2.0"], env);
    assert.equal(res.status, 0, `stderr:\n${res.stderr}\nstdout:\n${res.stdout}`);
    assert.deepEqual(fs.readFileSync(paths.appImage), V020_PAYLOAD);
    assert.equal(fs.readlinkSync(paths.binLink), paths.appImage);
    assertNoTmpFiles(paths.appDir);
  });

  test("3. checksum mismatch aborts, preserves existing AppImage, and cleans temp files", async () => {
    setDefaultRoutes({
      latestPayload: TAMPERED_PAYLOAD,
      latestSumsContent: `${sha256(V030_PAYLOAD)}  musick_0.3.0_amd64.AppImage\n`,
    });
    const caseDir = path.join(tempRoot, "case 3 mismatch");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    fs.mkdirSync(paths.appDir, { recursive: true });
    fs.writeFileSync(paths.appImage, V020_PAYLOAD, { mode: 0o755 });

    const res = await runInstaller([], env);
    assert.notEqual(res.status, 0, "Mismatch must fail with non-zero exit code");
    assert.match(res.stderr, /mismatch/i, `Expected mismatch error, got:\n${res.stderr}`);
    assert.deepEqual(fs.readFileSync(paths.appImage), V020_PAYLOAD);
    assertNoTmpFiles(paths.appDir);
  });

  test("4. atomic --update upgrades existing AppImage cleanly", async () => {
    setDefaultRoutes({
      latestTag: "v0.4.0",
      latestAssetName: "musick_0.4.0_amd64.AppImage",
      latestPayload: V040_PAYLOAD,
    });
    const caseDir = path.join(tempRoot, "case 4 update");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    fs.mkdirSync(paths.appDir, { recursive: true });
    fs.writeFileSync(paths.appImage, V030_PAYLOAD, { mode: 0o755 });

    const res = await runInstaller(["--update"], env);
    assert.equal(res.status, 0, `stderr:\n${res.stderr}\nstdout:\n${res.stdout}`);
    assert.deepEqual(fs.readFileSync(paths.appImage), V040_PAYLOAD);
    assert.equal(fs.statSync(paths.appImage).mode & 0o111, 0o111);
    assert.equal(fs.readlinkSync(paths.binLink), paths.appImage);
    assertNoTmpFiles(paths.appDir);
  });

  test("5. --uninstall removes managed files while preserving user data", async () => {
    setDefaultRoutes();
    const caseDir = path.join(tempRoot, "case 5 uninstall");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    const installRes = await runInstaller([], env);
    assert.equal(installRes.status, 0, `stderr:\n${installRes.stderr}`);

    fs.mkdirSync(path.dirname(paths.downloadedTrack), { recursive: true });
    fs.writeFileSync(paths.libraryDb, "sqlite-data");
    fs.writeFileSync(paths.downloadedTrack, "opus-audio");
    fs.mkdirSync(path.dirname(paths.configFile), { recursive: true });
    fs.writeFileSync(paths.configFile, "auto_check_updates = true\n");

    const uninstallRes = await runInstaller(["--uninstall"], env);
    assert.equal(
      uninstallRes.status,
      0,
      `stderr:\n${uninstallRes.stderr}\nstdout:\n${uninstallRes.stdout}`,
    );

    assert.equal(fs.existsSync(paths.appImage), false);
    assert.equal(fs.existsSync(paths.appDir), false);
    assert.equal(fs.existsSync(paths.binLink), false);
    assert.equal(fs.existsSync(paths.desktopFile), false);
    assert.equal(fs.existsSync(paths.iconSvg), false);
    assert.equal(fs.existsSync(paths.iconPng), false);
    assert.equal(fs.existsSync(paths.icon128), false);
    assert.equal(fs.existsSync(paths.iconPixmap), false);

    assert.equal(fs.readFileSync(paths.libraryDb, "utf8"), "sqlite-data");
    assert.equal(fs.readFileSync(paths.downloadedTrack, "utf8"), "opus-audio");
    assert.equal(fs.readFileSync(paths.configFile, "utf8"), "auto_check_updates = true\n");
  });

  test("6. --uninstall --purge --yes removes all musick XDG directories", async () => {
    setDefaultRoutes();
    const caseDir = path.join(tempRoot, "case 6 purge");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    const installRes = await runInstaller([], env);
    assert.equal(installRes.status, 0, `stderr:\n${installRes.stderr}`);

    fs.mkdirSync(path.dirname(paths.downloadedTrack), { recursive: true });
    fs.writeFileSync(paths.libraryDb, "sqlite-data");
    fs.writeFileSync(paths.downloadedTrack, "opus-audio");
    fs.mkdirSync(paths.configDir, { recursive: true });
    fs.writeFileSync(paths.configFile, "auto_check_updates = true\n");
    fs.mkdirSync(paths.cacheDir, { recursive: true });
    fs.writeFileSync(path.join(paths.cacheDir, "cache.bin"), "cache");
    fs.mkdirSync(paths.stateDir, { recursive: true });
    fs.writeFileSync(path.join(paths.stateDir, "state.log"), "state");

    const purgeRes = await runInstaller(["--uninstall", "--purge", "--yes"], env);
    assert.equal(purgeRes.status, 0, `stderr:\n${purgeRes.stderr}\nstdout:\n${purgeRes.stdout}`);

    assert.equal(fs.existsSync(paths.dataDir), false);
    assert.equal(fs.existsSync(paths.configDir), false);
    assert.equal(fs.existsSync(paths.cacheDir), false);
    assert.equal(fs.existsSync(paths.stateDir), false);
    assert.equal(fs.existsSync(paths.binLink), false);
    assert.equal(fs.existsSync(paths.desktopFile), false);
    assert.equal(fs.existsSync(paths.iconSvg), false);
    assert.equal(fs.existsSync(paths.iconPng), false);
    assert.equal(fs.existsSync(paths.icon128), false);
    assert.equal(fs.existsSync(paths.iconPixmap), false);
  });

  test("7. POSIX syntax check passes with sh -n and dash -n", () => {
    const shRes = spawnSync("sh", ["-n", INSTALL_SH], { encoding: "utf8" });
    assert.equal(shRes.status, 0, `sh -n failed:\n${shRes.stderr}`);

    const dashRes = spawnSync("dash", ["-n", INSTALL_SH], { encoding: "utf8" });
    assert.equal(dashRes.status, 0, `dash -n failed:\n${dashRes.stderr}`);
  });

  test("8. missing checksum aborts without overwriting existing AppImage", async () => {
    setDefaultRoutes();
    const caseDir = path.join(tempRoot, "case 8 no checksum");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    fs.mkdirSync(paths.appDir, { recursive: true });
    fs.writeFileSync(paths.appImage, V030_PAYLOAD, { mode: 0o755 });

    const res = await runInstaller(["--version", "v0.1.0"], env);
    assert.notEqual(res.status, 0, "Missing checksum must abort");
    assert.match(res.stderr, /checksum|sha-?256/i, `Expected checksum error, got:\n${res.stderr}`);
    assert.deepEqual(fs.readFileSync(paths.appImage), V030_PAYLOAD);
    assertNoTmpFiles(paths.appDir);
  });

  test("9. pure POSIX awk JSON fallback handles compact JSON without jq or python3", async () => {
    setDefaultRoutes({ compactJson: true });
    const caseDir = path.join(tempRoot, "case 9 awk fallback");
    const minimalBin = path.join(caseDir, "posix-bin");
    buildMinimalPosixBin(minimalBin);
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl, { PATH: minimalBin });

    const res = await runInstaller([], env);
    assert.equal(res.status, 0, `stderr:\n${res.stderr}\nstdout:\n${res.stdout}`);
    assert.deepEqual(fs.readFileSync(paths.appImage), V030_PAYLOAD);
    assertNoTmpFiles(paths.appDir);

    const legacyRes = await runInstaller(["--version", "v0.2.0"], env);
    assert.equal(legacyRes.status, 0, `stderr:\n${legacyRes.stderr}\nstdout:\n${legacyRes.stdout}`);
    assert.deepEqual(fs.readFileSync(paths.appImage), V020_PAYLOAD);
    assertNoTmpFiles(paths.appDir);
  });

  test("10. --uninstall refuses to delete unmanaged $BIN_DIR/musick", async () => {
    setDefaultRoutes();
    const caseDir = path.join(tempRoot, "case 10 unmanaged");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    const installRes = await runInstaller([], env);
    assert.equal(installRes.status, 0, `stderr:\n${installRes.stderr}`);

    const otherBin = path.join(caseDir, "other-musick");
    fs.writeFileSync(otherBin, "#!/bin/sh\necho user-managed\n", { mode: 0o755 });
    fs.unlinkSync(paths.binLink);
    fs.symlinkSync(otherBin, paths.binLink);

    const uninstallRes = await runInstaller(["--uninstall"], env);
    assert.equal(uninstallRes.status, 0, `stderr:\n${uninstallRes.stderr}`);
    assert.equal(fs.lstatSync(paths.binLink).isSymbolicLink(), true);
    assert.equal(fs.readlinkSync(paths.binLink), otherBin);
    assert.equal(fs.existsSync(paths.appImage), false);
  });

  test("11. --uninstall --purge --yes with XDG_CONFIG_HOME=/ aborts without deleting managed files", async () => {
    setDefaultRoutes();
    const caseDir = path.join(tempRoot, "case 11 invalid xdg purge");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);

    const installRes = await runInstaller([], env);
    assert.equal(installRes.status, 0, `stderr:\n${installRes.stderr}`);

    const purgeEnv = { ...env, XDG_CONFIG_HOME: "/" };
    const purgeRes = await runInstaller(["--uninstall", "--purge", "--yes"], purgeEnv);
    assert.notEqual(purgeRes.status, 0, "Invalid XDG_CONFIG_HOME=/ must fail with non-zero exit");
    assert.match(
      purgeRes.stderr,
      /invalid XDG base path/i,
      `Expected invalid XDG base path error, got:\n${purgeRes.stderr}`,
    );

    assert.equal(fs.existsSync(paths.appImage), true);
    assert.deepEqual(fs.readFileSync(paths.appImage), V030_PAYLOAD);
    assert.equal(fs.lstatSync(paths.binLink).isSymbolicLink(), true);
    assert.equal(fs.readlinkSync(paths.binLink), paths.appImage);
    assert.equal(fs.existsSync(paths.desktopFile), true);
    assert.equal(fs.existsSync(paths.iconSvg), true);
    assert.equal(fs.existsSync(paths.iconPng), true);
    assert.equal(fs.existsSync(paths.icon128), true);
    assert.equal(fs.existsSync(paths.iconPixmap), true);
  });

  test("12. desktop Icon falls back from 256x256 PNG to SVG and then theme name", async () => {
    // Subcase A: 256x256 PNG returns 404 -> falls back to SVG path.
    setDefaultRoutes();
    routes.delete("/endrico-fn/musick/v0.3.0/src-tauri/icons/128x128@2x.png");
    const caseA = path.join(tempRoot, "case 12 fallback svg");
    const envA = makeEnv(caseA, baseUrl, baseUrl);
    const resA = await runInstaller([], envA.env);
    assert.equal(resA.status, 0, `stderr:\n${resA.stderr}\nstdout:\n${resA.stdout}`);
    const desktopA = fs.readFileSync(envA.paths.desktopFile, "utf8");
    assert.ok(
      desktopA.includes(`Icon=${envA.paths.iconSvg.replaceAll("\\", "\\\\")}\n`),
      `Expected SVG fallback icon path in:\n${desktopA}`,
    );

    // Subcase B: both 256x256 PNG and SVG return 404 -> falls back to theme name "musick".
    setDefaultRoutes();
    routes.delete("/endrico-fn/musick/v0.3.0/src-tauri/icons/128x128@2x.png");
    routes.delete("/endrico-fn/musick/v0.3.0/src-tauri/icons/icon.svg");
    const caseB = path.join(tempRoot, "case 12 fallback name");
    const envB = makeEnv(caseB, baseUrl, baseUrl);
    const resB = await runInstaller([], envB.env);
    assert.equal(resB.status, 0, `stderr:\n${resB.stderr}\nstdout:\n${resB.stdout}`);
    const desktopB = fs.readFileSync(envB.paths.desktopFile, "utf8");
    assert.match(desktopB, /^Icon=musick$/m);
  });

  test("13. retries transient HTTP 502 AppImage download and verifies checksum", async () => {
    setDefaultRoutes();
    let attempts = 0;
    routes.set("/assets/v0.3.0/musick_0.3.0_amd64.AppImage", (_req, res) => {
      attempts += 1;
      if (attempts === 1) {
        res.statusCode = 502;
        res.setHeader("Content-Type", "text/plain");
        res.end("bad gateway");
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Length", String(V030_PAYLOAD.length));
      res.end(V030_PAYLOAD);
    });

    const caseDir = path.join(tempRoot, "case 13 retry");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);
    const res = await runInstaller([], env);
    assert.equal(res.status, 0, `stderr:\n${res.stderr}\nstdout:\n${res.stdout}`);
    assert.equal(attempts, 2, `Expected exactly 2 download attempts, got ${attempts}`);
    assert.deepEqual(fs.readFileSync(paths.appImage), V030_PAYLOAD);
    assertNoTmpFiles(paths.appDir);
  });

  test("14. interactive PTY renders header, numbered steps, and progress bar", async () => {
    const bigPayload = Buffer.alloc(262_144, 0x41);
    setDefaultRoutes({ latestPayload: bigPayload });
    const caseDir = path.join(tempRoot, "case 14 pty");
    const { env, paths } = makeEnv(caseDir, baseUrl, baseUrl);
    delete env.NO_COLOR;
    env.TERM = "xterm-256color";
    env.LC_ALL = "C.UTF-8";
    env.LANG = "C.UTF-8";

    const pyScript = [
      "import os, pty, select, sys, time",
      "master, slave = pty.openpty()",
      "pid = os.fork()",
      "if pid == 0:",
      "    os.setsid()",
      "    os.dup2(slave, 0); os.dup2(slave, 1); os.dup2(slave, 2)",
      "    os.close(master); os.close(slave)",
      "    os.execv('/bin/sh', ['sh', sys.argv[1]])",
      "os.close(slave)",
      "buf = bytearray()",
      "deadline = time.time() + 15.0",
      "while time.time() < deadline:",
      "    r, _, _ = select.select([master], [], [], 0.1)",
      "    if r:",
      "        try:",
      "            chunk = os.read(master, 4096)",
      "        except OSError:",
      "            break",
      "        if not chunk:",
      "            break",
      "        buf.extend(chunk)",
      "    else:",
      "        wpid, status = os.waitpid(pid, os.WNOHANG)",
      "        if wpid == pid:",
      "            os.close(master)",
      "            sys.stdout.buffer.write(buf)",
      "            sys.exit(os.waitstatus_to_exitcode(status))",
      "os.close(master)",
      "_, status = os.waitpid(pid, 0)",
      "sys.stdout.buffer.write(buf)",
      "sys.exit(os.waitstatus_to_exitcode(status))",
    ].join("\n");

    const res = await new Promise((resolve, reject) => {
      const child = spawn("python3", ["-c", pyScript, INSTALL_SH], { env });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error("PTY test timed out after 20s"));
      }, 20_000);
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk;
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on("close", (status) => {
        clearTimeout(timer);
        resolve({ status, stdout, stderr });
      });
    });
    assert.equal(res.status, 0, `PTY run failed:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const ansiRegex = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, "g");
    const clean = res.stdout.replace(ansiRegex, "");
    assert.match(clean, /musick.*Linux Installer/i);
    for (const stepNum of ["1/5", "2/5", "3/5", "4/5", "5/5"]) {
      assert.ok(
        clean.includes(`[${stepNum}]`),
        `Expected step [${stepNum}] in PTY output:\n${clean}`,
      );
    }
    assert.ok(
      clean.includes("100%") && (clean.includes("\u2588") || clean.includes("#")),
      `Expected progress bar with 100% in PTY output:\n${clean}`,
    );
    assert.deepEqual(fs.readFileSync(paths.appImage), bigPayload);
    assertNoTmpFiles(paths.appDir);
  });
});
