#!/usr/bin/env node
/**
 * Nexus Remotion Engine — Safe Cross-Platform Base Updater
 *
 * Updates ONLY the base engine from Git (fast-forward only) without touching:
 *   - .env (local API keys & config)
 *   - media/ (local cutouts, designs, stock, music, SFX, AI backgrounds)
 *   - out/ (rendered videos and stills)
 *   - models/ (cached Whisper & Waifu2x ONNX weights)
 *   - src/custom/ (PC-specific custom compositions)
 *
 * Usage:
 *   node scripts/update.mjs [--check] [--no-restart] [--branch main]
 */

import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

const argv = process.argv.slice(2);
const CHECK_ONLY = argv.includes("--check");
const NO_RESTART = argv.includes("--no-restart");
const JSON_OUT = argv.includes("--json");
const branchFlagIdx = argv.indexOf("--branch");
const TARGET_BRANCH =
  (branchFlagIdx >= 0 && argv[branchFlagIdx + 1]) || process.env.REMOTION_UPDATE_BRANCH || "main";

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: PROJECT_ROOT,
    encoding: "utf-8",
    shell: process.platform === "win32" && (cmd === "npm" || cmd === "npx"),
    ...opts,
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: (res.stdout || "").trim(),
    stderr: (res.stderr || "").trim(),
  };
}

function fileSha256(filePath) {
  if (!fs.existsSync(filePath)) return "";
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function log(msg) {
  if (!JSON_OUT) console.log(msg);
}

function outputAndExit(payload, exitCode = 0) {
  if (JSON_OUT) {
    console.log(JSON.stringify(payload, null, 2));
  }
  process.exit(exitCode);
}

function restartBackgroundService() {
  if (NO_RESTART) return { attempted: false, restarted: false, method: "skipped" };

  if (process.platform === "linux") {
    const check = run("systemctl", ["--user", "is-enabled", "remotion-api.service"]);
    const active = run("systemctl", ["--user", "is-active", "remotion-api.service"]);
    if (check.ok || active.ok) {
      log("[update] Restarting systemd --user remotion-api.service...");
      const restarted = run("systemctl", ["--user", "restart", "remotion-api.service"]);
      return {
        attempted: true,
        restarted: restarted.ok,
        method: "systemd-user",
        detail: restarted.stderr || "ok",
      };
    }
    return { attempted: false, restarted: false, method: "none (not running via systemd)" };
  }

  if (process.platform === "darwin") {
    const uid = typeof process.getuid === "function" ? process.getuid() : "";
    const label = "com.nexus.remotion-api";
    if (uid !== "") {
      const restarted = run("launchctl", ["kickstart", "-k", `gui/${uid}/${label}`]);
      if (restarted.ok) {
        log("[update] Restarted macOS LaunchAgent com.nexus.remotion-api.");
        return { attempted: true, restarted: true, method: "launchd" };
      }
    }
    return { attempted: false, restarted: false, method: "none (LaunchAgent not loaded)" };
  }

  if (process.platform === "win32") {
    const taskName = "NexusRemotionAPI";
    // Read PORT from .env if present (default 3030) so we free the exact listening port before restarting
    let port = Number(process.env.PORT || 3030) || 3030;
    try {
      const envPath = path.join(PROJECT_ROOT, ".env");
      if (fs.existsSync(envPath)) {
        const m = fs.readFileSync(envPath, "utf-8").match(/^PORT\s*=\s*(\d+)/m);
        if (m) port = Number(m[1]) || 3030;
      }
    } catch {}

    const query = run("schtasks", ["/Query", "/TN", taskName]);
    // schtasks /End only kills cmd.exe, leaving the child node.exe holding port 3030 (EADDRINUSE).
    // Force-stop any process listening on `port` first so the restarted task binds cleanly!
    run("powershell.exe", [
      "-NoProfile",
      "-Command",
      `schtasks /End /TN "${taskName}" 2>$null | Out-Null; ` +
        `$conns = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue; ` +
        `foreach ($c in $conns) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }; ` +
        `Start-Sleep -Milliseconds 1200`,
    ]);
    if (query.ok) {
      const started = run("schtasks", ["/Run", "/TN", taskName]);
      log(`[update] Restarted Windows Scheduled Task ${taskName} (freed port ${port}).`);
      return { attempted: true, restarted: started.ok, method: "schtasks+port-cleanup" };
    }
    return { attempted: true, restarted: false, method: "port-cleanup (Scheduled Task not found)" };
  }

  return { attempted: false, restarted: false, method: "unsupported-os" };
}

function main() {
  if (!fs.existsSync(path.join(PROJECT_ROOT, ".git"))) {
    const err = "This directory is not a Git repository. Clone Eldani110/nexus-remotion-engine first.";
    if (!JSON_OUT) console.error(`[update] ERROR: ${err}`);
    outputAndExit({ ok: false, error: err }, 1);
  }

  const remoteCheck = run("git", ["remote", "get-url", "origin"]);
  if (!remoteCheck.ok) {
    const err = "No Git remote 'origin' configured.";
    if (!JSON_OUT) console.error(`[update] ERROR: ${err}`);
    outputAndExit({ ok: false, error: err }, 1);
  }

  log(`[update] Fetching latest base engine from origin/${TARGET_BRANCH}...`);
  const fetchRes = run("git", ["fetch", "origin", TARGET_BRANCH, "--quiet"]);
  if (!fetchRes.ok) {
    const err = `git fetch failed: ${fetchRes.stderr || fetchRes.stdout}`;
    if (!JSON_OUT) console.error(`[update] ERROR: ${err}`);
    outputAndExit({ ok: false, error: err }, 1);
  }

  const localCommit = run("git", ["rev-parse", "--short", "HEAD"]).stdout;
  const remoteCommit = run("git", ["rev-parse", "--short", `origin/${TARGET_BRANCH}`]).stdout;
  const behindCount = Number(
    run("git", ["rev-list", "--count", `HEAD..origin/${TARGET_BRANCH}`]).stdout || "0",
  );
  const pkgBefore = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "package.json"), "utf-8"));

  if (CHECK_ONLY) {
    const status = {
      ok: true,
      branch: TARGET_BRANCH,
      engineVersion: pkgBefore.version || "1.0.0",
      localCommit,
      remoteCommit,
      commitsBehind: behindCount,
      updateAvailable: behindCount > 0,
    };
    if (!JSON_OUT) {
      console.log(
        behindCount > 0
          ? `[update] Update available: ${localCommit} -> ${remoteCommit} (${behindCount} commit(s) behind).`
          : `[update] Already up to date (${pkgBefore.version} @ ${localCommit}).`,
      );
    }
    outputAndExit(status, 0);
  }

  if (behindCount === 0) {
    log(`[update] Already up to date (v${pkgBefore.version} @ ${localCommit}).`);
    outputAndExit(
      {
        ok: true,
        updated: false,
        engineVersion: pkgBefore.version || "1.0.0",
        previousCommit: localCommit,
        currentCommit: localCommit,
        dependenciesInstalled: false,
        restart: { attempted: false, restarted: false, method: "not-needed" },
      },
      0,
    );
  }

  // Ensure tracked files are clean before fast-forward pull (untracked/ignored local files are never affected)
  const dirtyTracked = run("git", ["status", "--porcelain", "--untracked-files=no"]);
  if (dirtyTracked.stdout.length > 0) {
    const err =
      "Tracked base files have local modifications. Commit or stash them before updating:\n" +
      dirtyTracked.stdout;
    if (!JSON_OUT) console.error(`[update] ERROR: ${err}`);
    outputAndExit({ ok: false, error: err }, 1);
  }

  const lockPath = path.join(PROJECT_ROOT, "package-lock.json");
  const lockHashBefore = fileSha256(lockPath);

  log(`[update] Applying ${behindCount} commit(s): ${localCommit} -> ${remoteCommit}...`);
  const pullRes = run("git", ["pull", "--ff-only", "origin", TARGET_BRANCH]);
  if (!pullRes.ok) {
    const err = `git pull --ff-only failed: ${pullRes.stderr || pullRes.stdout}`;
    if (!JSON_OUT) console.error(`[update] ERROR: ${err}`);
    outputAndExit({ ok: false, error: err }, 1);
  }

  const lockHashAfter = fileSha256(lockPath);
  let dependenciesInstalled = false;
  if (lockHashBefore !== lockHashAfter) {
    log("[update] package-lock.json changed — running npm ci...");
    const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
    const ciRes = run(npmCmd, ["ci", "--no-audit", "--no-fund"], {
      stdio: JSON_OUT ? "pipe" : "inherit",
      env: { ...process.env, npm_config_onnxruntime_node_install_cuda: "skip" },
    });
    if (!ciRes.ok) {
      const err = `npm ci failed: ${ciRes.stderr || "check console output"}`;
      if (!JSON_OUT) console.error(`[update] ERROR: ${err}`);
      outputAndExit({ ok: false, error: err }, 1);
    }
    dependenciesInstalled = true;
  } else {
    log("[update] Dependencies unchanged — skipping npm ci.");
  }

  // Ensure any new local directories / bootstrap hooks added in the update exist
  run(process.execPath, [path.join(PROJECT_ROOT, "scripts", "setup.mjs"), "--quiet"]);

  const pkgAfter = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "package.json"), "utf-8"));
  const currentCommit = run("git", ["rev-parse", "--short", "HEAD"]).stdout;
  const restart = restartBackgroundService();

  log(
    `[update] Done! Now running v${pkgAfter.version} @ ${currentCommit}${
      restart.restarted ? ` (service restarted via ${restart.method})` : ""
    }.`,
  );

  outputAndExit(
    {
      ok: true,
      updated: true,
      previousVersion: pkgBefore.version || "1.0.0",
      engineVersion: pkgAfter.version || "1.0.0",
      previousCommit: localCommit,
      currentCommit,
      commitsApplied: behindCount,
      dependenciesInstalled,
      restart,
    },
    0,
  );
}

main();
