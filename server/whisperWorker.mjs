import os from "node:os";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

async function transcribeOne(whisperAddon, params, allowGpu) {
  if (allowGpu) {
    try {
      const res = await whisperAddon.transcribe({ ...params, use_gpu: true });
      return { res, usedGpu: true };
    } catch {
      const res = await whisperAddon.transcribe({ ...params, use_gpu: false });
      return { res, usedGpu: false };
    }
  }
  const res = await whisperAddon.transcribe({ ...params, use_gpu: false });
  return { res, usedGpu: false };
}

async function run() {
  const rawPayload = process.argv[2];
  if (!rawPayload) {
    throw new Error("Missing whisper worker payload");
  }
  const input = JSON.parse(rawPayload);

  const whisperAddon = require("@kutalia/whisper-node-addon");
  const cpuThreads = Math.max(
    2,
    Math.min(8, Number(input.threads) || Math.max(2, os.cpus().length - 1)),
  );
  const lang = String(input.language || "es").trim().toLowerCase();
  const isAutoLang = !lang || lang === "auto";

  const baseParams = {
    model: input.modelPath,
    language: isAutoLang ? "auto" : lang,
    detect_language: isAutoLang,
    translate: false,
    no_timestamps: false,
    no_prints: true,
    comma_in_time: false,
    flash_attn: false,
    n_threads: cpuThreads,
    // max_len: 0 prevents whisper.cpp from chopping words in half ("muñ ecas", "jue z")
    max_len: Number.isFinite(Number(input.maxLen)) ? Number(input.maxLen) : 0,
    ...(typeof input.prompt === "string" && input.prompt.trim()
      ? { prompt: input.prompt.trim() }
      : {}),
  };

  let usedGpu = false;
  let gpuAvailable = true;

  // VAD chunked mode: transcribe each isolated speech block separately so Whisper can NEVER
  // swallow/collapse a failed take into a later clean take across a silence pause!
  if (Array.isArray(input.chunks) && input.chunks.length > 0) {
    const chunkResults = [];
    for (const chunk of input.chunks) {
      const { res, usedGpu: didGpu } = await transcribeOne(
        whisperAddon,
        { ...baseParams, fname_inp: chunk.wavPath },
        gpuAvailable,
      );
      if (didGpu) usedGpu = true;
      else gpuAvailable = false;
      chunkResults.push({
        index: chunk.index,
        wavStartSec: chunk.wavStartSec,
        wavEndSec: chunk.wavEndSec,
        speechStartSec: chunk.speechStartSec,
        speechEndSec: chunk.speechEndSec,
        rawResult: res,
      });
    }
    process.stdout.write(
      "\n__REMOTION_WHISPER_JSON__:" +
        JSON.stringify({ ok: true, usedGpu, chunkResults }) +
        "\n",
    );
    return;
  }

  const { res: rawResult, usedGpu: didGpu } = await transcribeOne(
    whisperAddon,
    { ...baseParams, fname_inp: input.wavPath },
    true,
  );
  usedGpu = didGpu;

  process.stdout.write(
    "\n__REMOTION_WHISPER_JSON__:" +
      JSON.stringify({ ok: true, usedGpu, rawResult }) +
      "\n",
  );
}

run().catch((err) => {
  process.stdout.write(
    "\n__REMOTION_WHISPER_JSON__:" +
      JSON.stringify({ ok: false, error: err?.message || String(err) }) +
      "\n",
  );
  process.exit(1);
});
