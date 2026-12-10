import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { normalizeAudioFileInPlace } from "./audioMastering";

const execFileAsync = promisify(execFile);

export type VoiceProvider = "fish_audio" | "elevenlabs";

export interface VoiceItem {
  provider: VoiceProvider;
  voiceId: string;
  name: string;
  description?: string;
  languages?: string[];
  category?: string;
  tags?: string[];
  previewUrl?: string;
}

export interface VoiceProvidersStatus {
  ok: true;
  fish_audio: {
    configured: boolean;
    apiKeyMasked: string;
    defaultVoiceId: string;
    defaultModel: string;
    availableModels: string[];
  };
  elevenlabs: {
    configured: boolean;
    apiKeyMasked: string;
    defaultVoiceId: string;
    defaultModel: string;
    availableModels: string[];
  };
}

export const FISH_AUDIO_MODELS = ["s3-pro", "s2.1-pro", "drama-3", "s2-pro", "s3-pro-free"] as const;
export const ELEVENLABS_MODELS = [
  "eleven_multilingual_v2",
  "eleven_flash_v2_5",
  "eleven_turbo_v2_5",
  "eleven_v3",
] as const;

export function getVoiceoversDir(mediaDir: string): string {
  const dir = path.join(mediaDir, "voiceovers");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function maskKey(raw?: string): string {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return "****";
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

function sanitizeSlug(raw: string, maxLen = 40): string {
  const clean = String(raw || "voiceover")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen);
  return clean || "voiceover";
}

export function normalizeVoiceProvider(raw?: string): VoiceProvider {
  const v = String(raw || "").trim().toLowerCase().replace(/[\s.-]+/g, "_");
  if (v === "elevenlabs" || v === "eleven_labs" || v === "eleven" || v === "11labs") {
    return "elevenlabs";
  }
  if (v === "fish_audio" || v === "fishaudio" || v === "fish") {
    return "fish_audio";
  }
  // Auto-pick whichever provider is configured in env when omitted
  if (process.env.FISH_AUDIO_API_KEY?.trim()) return "fish_audio";
  if (process.env.ELEVENLABS_API_KEY?.trim()) return "elevenlabs";
  return "fish_audio";
}

export function resolveProviderApiKey(provider: VoiceProvider, overrideKey?: string): string {
  const explicit = String(overrideKey || "").trim();
  if (explicit) return explicit;
  if (provider === "fish_audio") {
    return String(process.env.FISH_AUDIO_API_KEY || "").trim();
  }
  return String(process.env.ELEVENLABS_API_KEY || "").trim();
}

export function getVoiceProvidersStatus(): VoiceProvidersStatus {
  const fishKey = String(process.env.FISH_AUDIO_API_KEY || "").trim();
  const elKey = String(process.env.ELEVENLABS_API_KEY || "").trim();
  return {
    ok: true,
    fish_audio: {
      configured: Boolean(fishKey),
      apiKeyMasked: maskKey(fishKey),
      defaultVoiceId: String(process.env.FISH_AUDIO_DEFAULT_VOICE_ID || "").trim(),
      defaultModel: String(process.env.FISH_AUDIO_DEFAULT_MODEL || "s3-pro").trim() || "s3-pro",
      availableModels: [...FISH_AUDIO_MODELS],
    },
    elevenlabs: {
      configured: Boolean(elKey),
      apiKeyMasked: maskKey(elKey),
      defaultVoiceId: String(process.env.ELEVENLABS_DEFAULT_VOICE_ID || "").trim(),
      defaultModel:
        String(process.env.ELEVENLABS_DEFAULT_MODEL || "eleven_multilingual_v2").trim() ||
        "eleven_multilingual_v2",
      availableModels: [...ELEVENLABS_MODELS],
    },
  };
}

/**
 * Splits long narration scripts into natural sentence-bounded chunks so long YouTube/documentary
 * voiceovers never hit provider per-request character limits.
 */
function splitTextIntoSpeechChunks(rawText: string, maxChars: number): string[] {
  const clean = String(rawText || "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  const pushSentence = (sentence: string) => {
    const s = sentence.trim();
    if (!s) return;
    if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxChars) {
      current = `${current} ${s}`;
    } else {
      chunks.push(current);
      current = s;
    }
  };

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      if (!current) {
        current = para;
      } else if (current.length + 2 + para.length <= maxChars) {
        current = `${current}\n\n${para}`;
      } else {
        chunks.push(current);
        current = para;
      }
      continue;
    }
    const sentences = para.split(/(?<=[.!?…])\s+/);
    for (const sentence of sentences) {
      if (sentence.length <= maxChars) {
        pushSentence(sentence);
      } else {
        // Hard wrap ultra-long punctuation-less segments on word boundaries
        const words = sentence.split(/\s+/);
        let piece = "";
        for (const w of words) {
          if (!piece) piece = w;
          else if (piece.length + 1 + w.length <= maxChars) piece = `${piece} ${w}`;
          else {
            pushSentence(piece);
            piece = w;
          }
        }
        if (piece) pushSentence(piece);
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function probeAudioDuration(filePath: string): Promise<number | undefined> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-print_format", "json", "-show_format", filePath],
      { timeout: 8000 },
    );
    const parsed = JSON.parse(stdout || "{}");
    const dur = Number(parsed?.format?.duration);
    return Number.isFinite(dur) && dur > 0 ? Number(dur.toFixed(2)) : undefined;
  } catch {
    return undefined;
  }
}

async function concatAudioChunks(chunkPaths: string[], outPath: string, format: "mp3" | "wav"): Promise<void> {
  if (chunkPaths.length === 1) {
    fs.copyFileSync(chunkPaths[0], outPath);
    return;
  }
  const listPath = `${outPath}.concat-${Date.now()}.txt`;
  const lines = chunkPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join("\n");
  fs.writeFileSync(listPath, lines + "\n", "utf-8");
  try {
    const codecArgs =
      format === "wav"
        ? ["-c:a", "pcm_s16le", "-ar", "48000"]
        : ["-c:a", "libmp3lame", "-b:a", "192k", "-ar", "48000"];
    await execFileAsync(
      "ffmpeg",
      ["-y", "-f", "concat", "-safe", "0", "-i", listPath, ...codecArgs, outPath],
      { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 },
    );
  } finally {
    try {
      fs.unlinkSync(listPath);
    } catch {}
  }
}

async function synthesizeFishAudioChunk(params: {
  text: string;
  apiKey: string;
  voiceId?: string;
  model: string;
  format: "mp3" | "wav";
  latency?: "normal" | "balanced" | "low";
  normalizeText?: boolean;
  speed?: number;
  volume?: number;
  temperature?: number;
  topP?: number;
}): Promise<Buffer> {
  const latencyMode: "normal" | "balanced" | "low" =
    params.latency === "balanced" || params.latency === "low" ? params.latency : "normal";
  const body: Record<string, unknown> = {
    text: params.text,
    format: params.format,
    normalize: params.normalizeText !== false,
    latency: latencyMode,
  };
  if (params.voiceId && params.voiceId.trim()) {
    body.reference_id = params.voiceId.trim();
  }
  if (params.format === "mp3") {
    body.mp3_bitrate = 192;
  }
  if (typeof params.speed === "number" || typeof params.volume === "number") {
    body.prosody = {
      ...(typeof params.speed === "number" ? { speed: Math.max(0.5, Math.min(2.0, params.speed)) } : {}),
      ...(typeof params.volume === "number" ? { volume: Math.max(-20, Math.min(20, params.volume)) } : {}),
    };
  }
  if (typeof params.temperature === "number" && Number.isFinite(params.temperature)) {
    body.temperature = Math.max(0.1, Math.min(1.0, params.temperature));
  }
  if (typeof params.topP === "number" && Number.isFinite(params.topP)) {
    body.top_p = Math.max(0.1, Math.min(1.0, params.topP));
  }

  const resp = await fetch("https://api.fish.audio/v1/tts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
      model: params.model || "s3-pro",
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`Fish Audio API HTTP ${resp.status}: ${errText.slice(0, 400) || resp.statusText}`);
  }
  return Buffer.from(await resp.arrayBuffer());
}

async function synthesizeElevenLabsChunk(params: {
  text: string;
  apiKey: string;
  voiceId: string;
  model: string;
  format: "mp3" | "wav";
  languageCode?: string;
  stability?: number;
  similarityBoost?: number;
  style?: number;
  useSpeakerBoost?: boolean;
  speed?: number;
}): Promise<Buffer> {
  const outputFormat = params.format === "wav" ? "pcm_44100" : "mp3_44100_128";
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(params.voiceId)}?output_format=${encodeURIComponent(outputFormat)}`;

  const voiceSettings: Record<string, unknown> = {
    stability: typeof params.stability === "number" ? Math.max(0, Math.min(1, params.stability)) : 0.5,
    similarity_boost:
      typeof params.similarityBoost === "number" ? Math.max(0, Math.min(1, params.similarityBoost)) : 0.75,
    use_speaker_boost: params.useSpeakerBoost !== false,
  };
  if (typeof params.style === "number" && Number.isFinite(params.style)) {
    voiceSettings.style = Math.max(0, Math.min(1, params.style));
  }
  if (typeof params.speed === "number" && Number.isFinite(params.speed)) {
    voiceSettings.speed = Math.max(0.7, Math.min(1.2, params.speed));
  }

  const body: Record<string, unknown> = {
    text: params.text,
    model_id: params.model || "eleven_multilingual_v2",
    voice_settings: voiceSettings,
  };
  if (params.languageCode && params.languageCode.trim()) {
    body.language_code = params.languageCode.trim();
  }

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "xi-api-key": params.apiKey,
      "Content-Type": "application/json",
      Accept: params.format === "wav" ? "application/octet-stream" : "audio/mpeg",
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    throw new Error(`ElevenLabs API HTTP ${resp.status}: ${errText.slice(0, 400) || resp.statusText}`);
  }
  const rawBuf = Buffer.from(await resp.arrayBuffer());
  if (params.format === "wav") {
    // Wrap raw 44.1kHz 16-bit mono PCM from ElevenLabs pcm_44100 in a proper RIFF WAV header
    return wrapPcm16MonoAsWav(rawBuf, 44100);
  }
  return rawBuf;
}

function wrapPcm16MonoAsWav(pcm: Buffer, sampleRate: number): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function listProviderVoices(params: {
  provider: VoiceProvider | "all";
  search?: string;
  language?: string;
  onlyMine?: boolean;
  limit?: number;
  fishAudioApiKey?: string;
  elevenLabsApiKey?: string;
}): Promise<{ ok: true; voices: VoiceItem[]; errors?: Record<string, string> }> {
  const limit = Math.max(1, Math.min(50, Number(params.limit || 20)));
  const voices: VoiceItem[] = [];
  const errors: Record<string, string> = {};

  const wantFish = params.provider === "all" || params.provider === "fish_audio";
  const wantEleven = params.provider === "all" || params.provider === "elevenlabs";

  if (wantFish) {
    const apiKey = resolveProviderApiKey("fish_audio", params.fishAudioApiKey);
    if (!apiKey) {
      if (params.provider === "fish_audio") {
        throw new Error(
          "Fish Audio no tiene API Key configurada. Configura FISH_AUDIO_API_KEY en el .env de Remotion o en Herramientas → Remotion Video API.",
        );
      }
      errors.fish_audio = "FISH_AUDIO_API_KEY no configurada.";
    } else {
      try {
        const qs = new URLSearchParams({
          page_size: String(limit),
          page_number: "1",
          sort_by: "score",
        });
        if (params.search?.trim()) qs.set("title", params.search.trim());
        if (params.language?.trim()) qs.set("language", params.language.trim());
        if (params.onlyMine) qs.set("self", "true");

        const resp = await fetch(`https://api.fish.audio/model?${qs.toString()}`, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
        });
        if (!resp.ok) {
          const errText = await resp.text().catch(() => "");
          throw new Error(`Fish Audio HTTP ${resp.status}: ${errText.slice(0, 260)}`);
        }
        const data: any = await resp.json();
        const items = Array.isArray(data?.items) ? data.items : [];
        for (const item of items) {
          voices.push({
            provider: "fish_audio",
            voiceId: String(item._id || item.id || ""),
            name: String(item.title || "Sin título"),
            description: typeof item.description === "string" ? item.description.slice(0, 200) : undefined,
            languages: Array.isArray(item.languages) ? item.languages.map(String) : undefined,
            category: typeof item.visibility === "string" ? item.visibility : undefined,
            tags: Array.isArray(item.tags) ? item.tags.map(String).slice(0, 8) : undefined,
            previewUrl:
              Array.isArray(item.samples) && item.samples[0]?.audio ? String(item.samples[0].audio) : undefined,
          });
        }
      } catch (err) {
        if (params.provider === "fish_audio") throw err;
        errors.fish_audio = err instanceof Error ? err.message : String(err);
      }
    }
  }

  if (wantEleven) {
    const apiKey = resolveProviderApiKey("elevenlabs", params.elevenLabsApiKey);
    if (!apiKey) {
      if (params.provider === "elevenlabs") {
        throw new Error(
          "ElevenLabs no tiene API Key configurada. Configura ELEVENLABS_API_KEY en el .env de Remotion o en Herramientas → Remotion Video API.",
        );
      }
      errors.elevenlabs = "ELEVENLABS_API_KEY no configurada.";
    } else {
      try {
        const resp = await fetch("https://api.elevenlabs.io/v1/voices", {
          headers: {
            "xi-api-key": apiKey,
            Accept: "application/json",
          },
        });
        if (!resp.ok) {
          const errText = await resp.text().catch(() => "");
          throw new Error(`ElevenLabs HTTP ${resp.status}: ${errText.slice(0, 260)}`);
        }
        const data: any = await resp.json();
        const rawVoices = Array.isArray(data?.voices) ? data.voices : [];
        const qLower = String(params.search || "").trim().toLowerCase();
        const filtered = rawVoices.filter((v: any) => {
          if (params.onlyMine && v.category === "premade") return false;
          if (!qLower) return true;
          const hay = `${v.name || ""} ${v.description || ""} ${JSON.stringify(v.labels || {})}`.toLowerCase();
          return hay.includes(qLower);
        });
        for (const v of filtered.slice(0, limit)) {
          const labels = v.labels && typeof v.labels === "object" ? Object.values(v.labels).map(String) : [];
          voices.push({
            provider: "elevenlabs",
            voiceId: String(v.voice_id || ""),
            name: String(v.name || "Sin nombre"),
            description: typeof v.description === "string" ? v.description.slice(0, 200) : undefined,
            category: typeof v.category === "string" ? v.category : undefined,
            tags: labels.slice(0, 8),
            previewUrl: typeof v.preview_url === "string" ? v.preview_url : undefined,
          });
        }
      } catch (err) {
        if (params.provider === "elevenlabs") throw err;
        errors.elevenlabs = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return {
    ok: true,
    voices,
    ...(Object.keys(errors).length > 0 ? { errors } : {}),
  };
}

export async function testVoiceProvider(params: {
  provider: VoiceProvider;
  apiKey?: string;
}): Promise<{
  ok: boolean;
  provider: VoiceProvider;
  message: string;
  voiceCount?: number;
  subscription?: { tier?: string; characterCount?: number; characterLimit?: number };
}> {
  const apiKey = resolveProviderApiKey(params.provider, params.apiKey);
  if (!apiKey) {
    return {
      ok: false,
      provider: params.provider,
      message:
        params.provider === "fish_audio"
          ? "Falta la API Key de Fish Audio (FISH_AUDIO_API_KEY)."
          : "Falta la API Key de ElevenLabs (ELEVENLABS_API_KEY).",
    };
  }

  if (params.provider === "fish_audio") {
    const resp = await fetch("https://api.fish.audio/model?page_size=5&page_number=1&self=true", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      return {
        ok: false,
        provider: "fish_audio",
        message: `Fish Audio rechazó la clave (HTTP ${resp.status}): ${errText.slice(0, 200) || resp.statusText}`,
      };
    }
    const data: any = await resp.json();
    const total = Number(data?.total ?? (Array.isArray(data?.items) ? data.items.length : 0));
    return {
      ok: true,
      provider: "fish_audio",
      voiceCount: total,
      message: `Fish Audio conectado correctamente (${total} voz/modelos propios en tu cuenta + biblioteca pública disponible).`,
    };
  }

  // ElevenLabs
  const voicesResp = await fetch("https://api.elevenlabs.io/v1/voices", {
    headers: { "xi-api-key": apiKey, Accept: "application/json" },
  });
  if (!voicesResp.ok) {
    const errText = await voicesResp.text().catch(() => "");
    return {
      ok: false,
      provider: "elevenlabs",
      message: `ElevenLabs rechazó la clave (HTTP ${voicesResp.status}): ${errText.slice(0, 200) || voicesResp.statusText}`,
    };
  }
  const voicesData: any = await voicesResp.json();
  const voiceCount = Array.isArray(voicesData?.voices) ? voicesData.voices.length : 0;

  let subscription: { tier?: string; characterCount?: number; characterLimit?: number } | undefined;
  try {
    const subResp = await fetch("https://api.elevenlabs.io/v1/user/subscription", {
      headers: { "xi-api-key": apiKey, Accept: "application/json" },
    });
    if (subResp.ok) {
      const sub: any = await subResp.json();
      subscription = {
        tier: typeof sub.tier === "string" ? sub.tier : undefined,
        characterCount: Number.isFinite(Number(sub.character_count)) ? Number(sub.character_count) : undefined,
        characterLimit: Number.isFinite(Number(sub.character_limit)) ? Number(sub.character_limit) : undefined,
      };
    }
  } catch {}

  const quotaStr =
    subscription?.characterLimit !== undefined
      ? ` · Cuota: ${subscription.characterCount ?? 0}/${subscription.characterLimit} chars (${subscription.tier || "plan"})`
      : "";

  return {
    ok: true,
    provider: "elevenlabs",
    voiceCount,
    subscription,
    message: `ElevenLabs conectado correctamente (${voiceCount} voces disponibles${quotaStr}).`,
  };
}

export async function generateVoiceover(params: {
  provider?: string;
  text: string;
  voiceId?: string;
  model?: string;
  format?: "mp3" | "wav";
  latency?: "normal" | "balanced" | "low";
  normalizeText?: boolean;
  languageCode?: string;
  speed?: number;
  volume?: number;
  temperature?: number;
  topP?: number;
  stability?: number;
  similarityBoost?: number;
  style?: number;
  useSpeakerBoost?: boolean;
  normalizeLufs?: boolean;
  fileName?: string;
  apiKey?: string;
  mediaDir: string;
  baseUrl: string;
}) {
  const cleanText = String(params.text || "").trim();
  if (!cleanText) {
    throw new Error("Debes proporcionar 'text' con el guion o texto a narrar.");
  }

  const provider = normalizeVoiceProvider(params.provider);
  const apiKey = resolveProviderApiKey(provider, params.apiKey);
  if (!apiKey) {
    throw new Error(
      provider === "fish_audio"
        ? "Fish Audio no tiene API Key configurada. Agrégala en Herramientas → Remotion Video API (sección Voces IA) o en FISH_AUDIO_API_KEY dentro del .env de Remotion."
        : "ElevenLabs no tiene API Key configurada. Agrégala en Herramientas → Remotion Video API (sección Voces IA) o en ELEVENLABS_API_KEY dentro del .env de Remotion.",
    );
  }

  // Fish Audio supports lossless PCM WAV on all tiers — default to WAV so there is zero lossy re-encoding
  // before final MP4 render. ElevenLabs defaults to MP3 for compatibility across starter/creator plans.
  const format: "mp3" | "wav" =
    params.format === "wav"
      ? "wav"
      : params.format === "mp3"
        ? "mp3"
        : provider === "fish_audio"
          ? "wav"
          : "mp3";
  const latencyMode: "normal" | "balanced" | "low" =
    params.latency === "balanced" || params.latency === "low" ? params.latency : "normal";
  const voiceDir = getVoiceoversDir(params.mediaDir);

  let resolvedVoiceId = String(params.voiceId || "").trim();
  if (!resolvedVoiceId) {
    resolvedVoiceId =
      provider === "fish_audio"
        ? String(process.env.FISH_AUDIO_DEFAULT_VOICE_ID || "").trim()
        : String(process.env.ELEVENLABS_DEFAULT_VOICE_ID || "21m00Tcm4TlvDq8ikWAM").trim();
  }

  const resolvedModel =
    String(params.model || "").trim() ||
    (provider === "fish_audio"
      ? String(process.env.FISH_AUDIO_DEFAULT_MODEL || "s3-pro").trim()
      : String(process.env.ELEVENLABS_DEFAULT_MODEL || "eleven_multilingual_v2").trim());

  const maxCharsPerChunk = provider === "fish_audio" ? 3200 : 4000;
  const chunks = splitTextIntoSpeechChunks(cleanText, maxCharsPerChunk);

  const tmpFiles: string[] = [];
  const stamp = Date.now();
  const safeBase = params.fileName
    ? sanitizeSlug(params.fileName.replace(/\.[a-z0-9]+$/i, ""), 44)
    : sanitizeSlug(cleanText.slice(0, 48), 34);
  const finalFileName = `vo_${provider === "fish_audio" ? "fish" : "eleven"}_${safeBase}_${stamp}.${format}`;
  const finalPath = path.join(voiceDir, finalFileName);

  try {
    for (let i = 0; i < chunks.length; i++) {
      const chunkBuf =
        provider === "fish_audio"
          ? await synthesizeFishAudioChunk({
              text: chunks[i],
              apiKey,
              voiceId: resolvedVoiceId || undefined,
              model: resolvedModel,
              format,
              latency: latencyMode,
              normalizeText: params.normalizeText,
              speed: params.speed,
              volume: params.volume,
              temperature: params.temperature,
              topP: params.topP,
            })
          : await synthesizeElevenLabsChunk({
              text: chunks[i],
              apiKey,
              voiceId: resolvedVoiceId || "21m00Tcm4TlvDq8ikWAM",
              model: resolvedModel,
              format,
              languageCode: params.languageCode,
              stability: params.stability,
              similarityBoost: params.similarityBoost,
              style: params.style,
              useSpeakerBoost: params.useSpeakerBoost,
              speed: params.speed,
            });

      const chunkPath = path.join(voiceDir, `.tmp_vo_${stamp}_${i}.${format}`);
      fs.writeFileSync(chunkPath, chunkBuf);
      tmpFiles.push(chunkPath);
    }

    await concatAudioChunks(tmpFiles, finalPath, format);

    let normalized = false;
    let normalizationMode: string = "disabled";
    let measuredLufs: number | null = null;
    if (params.normalizeLufs !== false) {
      try {
        // Transparent 2-pass linear loudness leveling (no harsh 3kHz EQ boost, no 1-pass dynamic pumping;
        // skips re-encoding altogether when Fish Audio / ElevenLabs output is already on target).
        const normRes = await normalizeAudioFileInPlace(finalPath, "voice_ai");
        normalized = normRes.normalized;
        normalizationMode = normRes.mode || (normRes.normalized ? "2pass-linear" : "failed");
        measuredLufs = normRes.afterLufs;
      } catch (normErr) {
        normalizationMode = "failed";
        console.warn("[voiceoverService] LUFS normalization skipped:", normErr instanceof Error ? normErr.message : normErr);
      }
    }

    const stat = fs.statSync(finalPath);
    const durationSec = await probeAudioDuration(finalPath);

    return {
      ok: true,
      provider,
      model: resolvedModel,
      voiceId: resolvedVoiceId || "(voz por defecto del modelo)",
      format,
      ...(provider === "fish_audio" ? { latency: latencyMode } : {}),
      chunksSynthesized: chunks.length,
      characterCount: cleanText.length,
      normalizedLufs: normalized ? (measuredLufs ?? -14) : null,
      normalizationMode,
      fileName: finalFileName,
      relativePath: `voiceovers/${finalFileName}`,
      localPath: finalPath,
      url: `${params.baseUrl}/media/voiceovers/${encodeURIComponent(finalFileName)}`,
      audioUrl: `${params.baseUrl}/media/voiceovers/${encodeURIComponent(finalFileName)}`,
      sizeBytes: stat.size,
      durationSec,
      note: "Locución generada en alta fidelidad (sin pérdida WAV en Fish Audio + nivelación lineal transparente 2-pass) lista para <Audio src={audioUrl} />, transcribe_media, edit_audio o mix_audio.",
    };
  } finally {
    for (const f of tmpFiles) {
      try {
        fs.unlinkSync(f);
      } catch {}
    }
  }
}

export function listLocalVoiceovers(mediaDir: string, baseUrl: string) {
  const dir = getVoiceoversDir(mediaDir);
  const files = fs
    .readdirSync(dir)
    .filter((n) => !n.startsWith(".") && /\.(mp3|wav|m4a|ogg)$/i.test(n))
    .map((name) => {
      const fullPath = path.join(dir, name);
      const stat = fs.statSync(fullPath);
      return {
        fileName: name,
        relativePath: `voiceovers/${name}`,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString(),
        url: `${baseUrl}/media/voiceovers/${encodeURIComponent(name)}`,
      };
    })
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));

  return {
    ok: true,
    directory: dir,
    count: files.length,
    files,
  };
}
