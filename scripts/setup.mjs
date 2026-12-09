#!/usr/bin/env node
/**
 * Nexus Remotion Engine — Cross-Platform Post-Clone Setup (Linux / macOS / Windows)
 *
 * Safe to run repeatedly on any machine:
 * - Creates required local runtime directories (media/*, out/*, models/*, src/custom/)
 * - Bootstraps src/custom/index.tsx ONLY if missing (never overwrites local custom compositions)
 * - Creates .env from .env.example with a fresh random REMOTION_API_KEY ONLY if .env does not exist
 * - Verifies Node.js version, ffmpeg/ffprobe availability, and optionally Remotion Chrome browser
 */

import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, "..");

const args = new Set(process.argv.slice(2));
const QUIET = args.has("--quiet");
const ENSURE_BROWSER = args.has("--ensure-browser");

function log(msg) {
  if (!QUIET) console.log(msg);
}

function commandExists(cmd) {
  const probe = process.platform === "win32" ? "where" : "which";
  const res = spawnSync(probe, [cmd], { stdio: "ignore" });
  return res.status === 0;
}

function ensureDirectories() {
  const dirs = [
    "media",
    "media/designs",
    "media/cutouts",
    "media/ai-backgrounds",
    "media/upscaled",
    "media/youtube",
    "media/voiceovers",
    "media/vectors",
    "media/lottie",
    "media/music",
    "media/sfx",
    "media/stock",
    "media/web-images",
    "out",
    "out/api",
    "out/api/stills",
    "models",
    "models/waifu2x",
    "src/custom",
  ];
  for (const rel of dirs) {
    fs.mkdirSync(path.join(PROJECT_ROOT, rel), { recursive: true });
  }
}

function ensureCustomBootstrap() {
  const customDir = path.join(PROJECT_ROOT, "src", "custom");
  const registryPath = path.join(customDir, "registry.json");
  const indexPath = path.join(customDir, "index.tsx");

  if (!fs.existsSync(registryPath)) {
    fs.writeFileSync(registryPath, "[]\n", "utf-8");
    log("[setup] Initialized empty src/custom/registry.json");
  }

  if (!fs.existsSync(indexPath)) {
    const defaultIndex = `import React from "react";

export const CustomCompositions: React.FC = () => {
  return null;
};
`;
    fs.writeFileSync(indexPath, defaultIndex, "utf-8");
    log("[setup] Bootstrapped src/custom/index.tsx");
  }
}

function ensureEnvFile() {
  const envPath = path.join(PROJECT_ROOT, ".env");
  const examplePath = path.join(PROJECT_ROOT, ".env.example");

  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf-8");
    const match = content.match(/^REMOTION_API_KEY=(.*)$/m);
    return { created: false, apiKey: match ? match[1].trim() : "" };
  }

  const generatedKey = crypto.randomBytes(24).toString("hex");
  let template = fs.existsSync(examplePath)
    ? fs.readFileSync(examplePath, "utf-8")
    : "PORT=3030\nHOST=0.0.0.0\nREMOTION_API_KEY=change-me-local-secret\nPUBLIC_BASE_URL=http://localhost:3030\nMAX_CONCURRENT_RENDERS=1\n";

  if (/^REMOTION_API_KEY=.*$/m.test(template)) {
    template = template.replace(/^REMOTION_API_KEY=.*$/m, `REMOTION_API_KEY=${generatedKey}`);
  } else {
    template += `\nREMOTION_API_KEY=${generatedKey}\n`;
  }

  fs.writeFileSync(envPath, template, { encoding: "utf-8", mode: 0o600 });
  log("[setup] Created local .env with a unique REMOTION_API_KEY");
  return { created: true, apiKey: generatedKey };
}

function checkRuntimeRequirements() {
  const major = Number(process.versions.node.split(".")[0]);
  if (!Number.isFinite(major) || major < 20) {
    console.warn(`[setup] WARNING: Node.js >= 20 is recommended (current: v${process.versions.node}).`);
  }

  const hasFfmpeg = commandExists("ffmpeg");
  const hasFfprobe = commandExists("ffprobe");
  if (!hasFfmpeg || !hasFfprobe) {
    console.warn(
      "[setup] WARNING: ffmpeg / ffprobe not found in PATH. Audio mastering, Whisper transcription and fast video muxing require ffmpeg.",
    );
    if (process.platform === "linux") {
      console.warn("        Install on Ubuntu/Debian: sudo apt update && sudo apt install -y ffmpeg");
    } else if (process.platform === "darwin") {
      console.warn("        Install on macOS: brew install ffmpeg");
    } else if (process.platform === "win32") {
      console.warn("        Install on Windows: winget install Gyan.FFmpeg");
    }
  } else {
    log("[setup] ffmpeg & ffprobe detected.");
  }
}

function ensureRemotionBrowser() {
  if (!ENSURE_BROWSER) return;
  log("[setup] Ensuring Remotion headless Chromium browser is installed...");
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  const res = spawnSync(npxCmd, ["remotion", "browser", "ensure"], {
    cwd: PROJECT_ROOT,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    console.warn("[setup] WARNING: 'npx remotion browser ensure' exited with non-zero code.");
  }
}

function main() {
  ensureDirectories();
  ensureCustomBootstrap();
  const envInfo = ensureEnvFile();
  checkRuntimeRequirements();
  ensureRemotionBrowser();

  if (!QUIET) {
    console.log("");
    console.log("=========================================================");
    console.log("  Nexus Remotion Engine — Local Setup Complete");
    console.log("=========================================================");
    console.log(`  Project dir : ${PROJECT_ROOT}`);
    console.log(`  API URL     : http://localhost:3030`);
    if (envInfo.apiKey) {
      console.log(`  API Key     : ${envInfo.apiKey}`);
    }
    console.log("  Start API   : npm run api");
    console.log("  Update Base : npm run update");
    console.log("=========================================================");
  }
}

main();
