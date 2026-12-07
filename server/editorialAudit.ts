import type { TranscriptSegment, TranscriptWord } from "./whisperService";
import type { RoughCutSegmentMapping } from "./mediaEditorialService";

export type TakeVerdict = "CLEAN" | "ERROR_BLOOPER" | "INCOMPLETE_TAKE" | "DUPLICATE_TAKE";

export interface AuditedTake {
  startSec: number;
  endSec: number;
  durationSec: number;
  text: string;
  wordCount: number;
  verdict: TakeVerdict;
  reason?: string;
  matchedCues?: string[];
  supersededBy?: string;
}

export interface ClipEditorialAudit {
  takes: AuditedTake[];
  cleanRanges: Array<{ startSec: number; endSec: number; durationSec: number; preview: string }>;
  errorRanges: Array<{ startSec: number; endSec: number; text: string; reason: string }>;
  hasErrors: boolean;
}

export interface RoughCutEditorialIssue {
  outputStartSec: number;
  outputEndSec: number;
  text: string;
  severity: "critical" | "warning";
  reason: string;
  matchedCues?: string[];
  segmentIndex?: number;
  sourceFile?: string;
  sourceApproxStartSec?: number;
  sourceApproxEndSec?: number;
  suggestedFix: string;
}

export interface RoughCutEditorialAudit {
  passedEditorialCheck: boolean;
  issueCount: number;
  editorialIssues: RoughCutEditorialIssue[];
  editorialActionRequired?: string;
}

const SPANISH_STOPWORDS = new Set([
  "el", "la", "los", "las", "un", "una", "unos", "unas", "de", "del", "al", "a", "en",
  "y", "o", "u", "que", "se", "su", "sus", "es", "son", "por", "para", "con", "sin",
  "lo", "le", "les", "me", "te", "nos", "mi", "tu", "este", "esta", "esto", "estos",
  "estas", "ese", "esa", "eso", "como", "mas", "pero", "si", "no", "ya", "muy", "hay",
  "fue", "ser", "esta", "estaba", "estaban", "aqui", "alli", "asi", "donde", "cuando",
  "quien", "cual", "porque", "entonces", "tambien", "todo", "toda", "todos", "todas",
]);

function normalizeForMatch(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[¿?¡!"'«»()\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractKeywords(raw: string): string[] {
  const norm = normalizeForMatch(raw).replace(/[.,;:…]+/g, " ");
  return norm
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !SPANISH_STOPWORDS.has(w));
}

const BLOOPER_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  // Explicit retake / mistake cues (avoid Spanish idioms like "una y otra vez" or "desde el inicio de su historia")
  { label: "espera / corte", regex: /\b(no\s*,?\s*espera|espera\s*,?\s*si\s+no|esperate|espera\s+un\s+segundo|espera\s+no)\b/i },
  { label: "otra vez / del inicio", regex: /\b(vamos\s+otra\s+vez|otra\s+vez\s*,?\s*(?:perdon|espera|dale|va|no)|empecemos\s+(?:de\s+nuevo|otra\s+vez|desde\s+el\s+inicio|del\s+inicio)|volvamos\s+a\s+empezar|hagamoslo\s+de\s+nuevo|repetimos|vuelve\s+a\s+decir|desde\s+el\s+inicio\s*[.,!?]?$|del\s+inicio\s*[.,!?]?$)\b/i },
  { label: "perdón / error verbal", regex: /\b(perdon|perdoname|disculpa|mentira\s+otra|sino\s+mentira|me\s+equivoque|me\s+trabe|me\s+enrede|asi\s+no\s+era|asi\s+no|mal\s+ahi|no\s+me\s+gusto)\b/i },
  // Off-camera direction & crew chatter
  { label: "dirección fuera de cámara", regex: /\b(mas\s+energia|por\s+favor\s*$|no\s+me\s+presiones|en\s+el\s+guion|improvisaste|se\s+ve\s+el\s+perro|es\s+mi\s+cara|grabate\s+un|no\s+repitas\s+las\s+palabras|aprendiera\s+las\s+cosas|teniamos\s+que\s+verlo|si\s+quieres\s+meter|muy\s+fans|solo\s+decir|esta\s+raro|inicia\s+no|ahora\s+si\s+quieres)\b/i },
  // Repetitive interjections ("ya, ya, ya", "ay, ya, ya", "no, no, no", "dale, dale")
  { label: "muletilla/interjección de set", regex: /\b(ya\s*,?\s*ya(\s*,?\s*ya)?|ay\s*,?\s*ya(\s*,?\s*ya)?|no\s*,?\s*no(\s*,?\s*no)?|dale\s*,?\s*dale|ok\s*,?\s*ya|pero\s+no\s*$|no\s*,?\s*para\s+ti|corte\s*$|corten\s*$)\b/i },
  // Standalone abort markers & TTS markdown reading glitches
  { label: "interjección suelta", regex: /^(no|si|ok|okay|ay|ya|bueno|dale|espera|perdon|a\s+usar|es\s+nada|a\s+encion|o\s+sea\s*,?\s*ya|saberia|cuentate|si\s+somos|la\s+mayoria|como\s+es)\.?$/i },
  { label: "artefacto TTS / guion leído", regex: /\b(numeral\s+numeral\w*|hash\s+hash|asterisco\s+asterisco|corchete\s+corchete)\b/i },
];

const TTS_PREFIX_GLITCH_REGEX = /^((?:numeral\w*|hash|asterisco|corchete)[\s,.:;-]+){2,4}/i;

export function detectBlooperCues(text: string): { isError: boolean; isIncomplete: boolean; cues: string[] } {
  const trimmed = String(text || "").trim();
  const norm = normalizeForMatch(trimmed);
  const cues: string[] = [];

  if (!norm || /^(\[.*\]|\(.*\))$/.test(trimmed)) {
    return { isError: true, isIncomplete: false, cues: ["ruido/murmullo"] };
  }

  for (const pat of BLOOPER_PATTERNS) {
    if (pat.regex.test(norm)) {
      cues.push(pat.label);
    }
  }

  const wordCount = norm.split(/\s+/).filter(Boolean).length;
  const endsWithEllipsis = /(\.\.\.|…)\s*$/.test(trimmed);
  const endsWithAbruptNo = /\b(no|espera|perdon|mentira)\s*\.?$/i.test(norm) && wordCount <= 9;

  if (endsWithAbruptNo && cues.length === 0) {
    cues.push("cierre abortado con 'no/espera'");
  }

  const isError = cues.length > 0;
  // NOTE: Do NOT mark short continuations or Whisper mid-sentence ellipses as errors on their own
  // (Whisper often splits natural speech breaths into 2-word chunks like "habiendo afectada" or "a quien le...").
  const isIncomplete = !isError && endsWithEllipsis && wordCount <= 5;

  return { isError, isIncomplete, cues };
}

/**
 * Splits coarse multi-sentence Whisper segments into individual sentences using word timestamps
 * (splitting on sentence punctuation . ! ? ... OR real speech pauses >= 0.40s) so an adjacent
 * blooper like "Ay, ya, ya." is NEVER merged with the clean sentence right after it!
 */
export function splitIntoAtomicSentences(
  segments: TranscriptSegment[],
  words?: TranscriptWord[],
): TranscriptSegment[] {
  if (Array.isArray(words) && words.length > 0) {
    const out: TranscriptSegment[] = [];
    let bucket: TranscriptWord[] = [];

    const flush = () => {
      if (bucket.length === 0) return;
      const text = bucket.map((w) => w.word).join(" ").replace(/\s+/g, " ").trim();
      if (text) {
        out.push({
          text,
          startSec: Number(bucket[0].startSec.toFixed(3)),
          endSec: Number(bucket[bucket.length - 1].endSec.toFixed(3)),
        });
      }
      bucket = [];
    };

    // Build set of original Whisper segment start times so we also respect Whisper's own sentence breaks even if punctuation is missing
    const segStarts = new Set(segments.map((s) => Number(s.startSec.toFixed(2))));

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!w || !w.word) continue;
      if (bucket.length > 0) {
        const prev = bucket[bucket.length - 1];
        const gap = w.startSec - prev.endSec;
        const startsNewWhisperSeg =
          segStarts.has(Number(w.startSec.toFixed(2))) && bucket.length >= 3;
        if (gap >= 0.34 || startsNewWhisperSeg) {
          flush();
        }
      }
      bucket.push(w);
      if (/[.!?…]$/.test(w.word.trim())) {
        flush();
      }
    }
    flush();
    if (out.length > 0) return out;
  }
  return segments;
}

/**
 * Groups consecutive raw Whisper segments into logical editorial takes while ALWAYS splitting
 * at silences >= 0.55s OR whenever a segment is flagged as a blooper/incomplete take.
 */
export function buildClipEditorialAudit(
  segments: TranscriptSegment[],
  words?: TranscriptWord[],
): ClipEditorialAudit {
  const atomicSegments = splitIntoAtomicSentences(segments, words);
  if (!Array.isArray(atomicSegments) || atomicSegments.length === 0) {
    return { takes: [], cleanRanges: [], errorRanges: [], hasErrors: false };
  }

  const rawUnits: AuditedTake[] = [];
  for (const s of atomicSegments) {
    if (!s || typeof s.text !== "string" || !s.text.trim()) continue;
    const text = s.text.trim();
    const ttsPrefixMatch = text.match(TTS_PREFIX_GLITCH_REGEX);
    if (ttsPrefixMatch) {
      const prefixText = ttsPrefixMatch[0].trim();
      const restText = text.slice(ttsPrefixMatch[0].length).trim();
      const restWords = restText.split(/\s+/).filter(Boolean);
      if (restWords.length >= 3) {
        // Isolate ONLY the spoken TTS markdown prefix ("Numeral numeral") so the real narration right after it stays CLEAN!
        const prefixWordCount = prefixText.split(/\s+/).filter(Boolean).length;
        const matchedWords = Array.isArray(words)
          ? words.filter((w) => w.startSec >= s.startSec - 0.08 && w.endSec <= s.endSec + 0.08)
          : [];
        let splitSec: number;
        if (matchedWords.length > prefixWordCount) {
          // Pull back 80ms so the consonant attack of the first real word right after the TTS prefix is preserved!
          splitSec = matchedWords[prefixWordCount - 1].endSec - 0.08;
        } else {
          const ratio = Math.min(0.42, Math.max(0.12, prefixText.length / Math.max(1, text.length)));
          splitSec = s.startSec + (s.endSec - s.startSec) * ratio - 0.08;
        }
        splitSec = Number(Math.max(s.startSec + 0.25, Math.min(s.endSec - 0.3, splitSec)).toFixed(2));
        rawUnits.push({
          startSec: Number(s.startSec.toFixed(2)),
          endSec: splitSec,
          durationSec: Number(Math.max(0.1, splitSec - s.startSec).toFixed(2)),
          text: prefixText,
          wordCount: prefixWordCount,
          verdict: "ERROR_BLOOPER",
          matchedCues: ["artefacto TTS / guion leído"],
          reason: "Artefacto TTS al inicio de frase (eliminar solo el prefijo)",
        });
        const restCheck = detectBlooperCues(restText);
        const restVerdict: TakeVerdict = restCheck.isError
          ? "ERROR_BLOOPER"
          : restCheck.isIncomplete
            ? "INCOMPLETE_TAKE"
            : "CLEAN";
        rawUnits.push({
          startSec: splitSec,
          endSec: Number(s.endSec.toFixed(2)),
          durationSec: Number(Math.max(0.1, s.endSec - splitSec).toFixed(2)),
          text: restText,
          wordCount: restWords.length,
          verdict: restVerdict,
          ...(restCheck.cues.length > 0
            ? { matchedCues: restCheck.cues, reason: `Error de grabación: ${restCheck.cues.join(", ")}` }
            : {}),
        });
        continue;
      }
    }

    const check = detectBlooperCues(text);
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const verdict: TakeVerdict = check.isError
      ? "ERROR_BLOOPER"
      : check.isIncomplete
        ? "INCOMPLETE_TAKE"
        : "CLEAN";
    rawUnits.push({
      startSec: Number(s.startSec.toFixed(2)),
      endSec: Number(s.endSec.toFixed(2)),
      durationSec: Number(Math.max(0.05, s.endSec - s.startSec).toFixed(2)),
      text,
      wordCount,
      verdict,
      ...(check.cues.length > 0 ? { matchedCues: check.cues, reason: `Error de grabación: ${check.cues.join(", ")}` } : {}),
      ...(verdict === "INCOMPLETE_TAKE" ? { reason: "Frase incompleta o demasiado corta" } : {}),
    });
  }

  // Sentence-level sliding-window duplicate detection BEFORE merging into long takes!
  // Catches BOTH consecutive repeated sentences (e.g. 332.58s vs 341.08s) AND tail-repeats across a silence (e.g. 33s vs 56s)!
  for (let i = 0; i < rawUnits.length; i++) {
    const uA = rawUnits[i];
    if (uA.verdict !== "CLEAN") continue;
    const kwA = extractKeywords(uA.text);
    if (kwA.length < 4) continue;
    const setA = new Set(kwA);

    for (let j = i + 1; j < Math.min(rawUnits.length, i + 7); j++) {
      const uB = rawUnits[j];
      if (uB.verdict !== "CLEAN") continue;
      if (uB.startSec - uA.endSec > 45) break;
      const kwB = extractKeywords(uB.text);
      if (kwB.length < 4) continue;
      const shared = kwB.filter((w) => setA.has(w)).length;
      const minLen = Math.min(kwA.length, kwB.length);
      const overlap = shared / minLen;

      if ((shared >= 5 && overlap >= 0.65) || (shared >= 4 && overlap >= 0.78)) {
        // Decide which copy is safer to remove:
        // 1. If uB continues a DUPLICATE_TAKE block right before it (e.g. second sentence of a repeated block after dead air), remove uB too!
        // 2. If uB sits isolated between silences (>= 0.45s before AND >= 0.45s after) while uA is glued to its preceding sentence (< 0.18s) AND uA is >= 82% complete, remove uB.
        // 3. If uB starts after a long dead-air silence (>= 4s) and uA is complete, remove uB.
        // 4. Otherwise (classic flawed first attempt followed by a cleaner/longer retake), remove uA.
        const gapBeforeA = i > 0 ? uA.startSec - rawUnits[i - 1].endSec : 99;
        const gapBeforeB = uB.startSec - rawUnits[j - 1].endSec;
        const gapAfterB = j + 1 < rawUnits.length ? rawUnits[j + 1].startSec - uB.endSec : 99;
        const bContinuesDuplicateBlock = j > 0 && rawUnits[j - 1].verdict === "DUPLICATE_TAKE" && gapBeforeB < 2.5;
        const bIsolatedInSilence = gapBeforeB >= 0.45 && gapAfterB >= 0.45;
        const aGluedBefore = gapBeforeA < 0.18;
        const aSubstantiallyComplete = uA.wordCount >= uB.wordCount * 0.82;
        const bAfterLongDeadAir = gapBeforeB >= 4.0 && aSubstantiallyComplete;

        if (bContinuesDuplicateBlock || (bIsolatedInSilence && aGluedBefore && aSubstantiallyComplete) || bAfterLongDeadAir) {
          uB.verdict = "DUPLICATE_TAKE";
          uB.reason = `Frase duplicada aislada entre silencios; ya dicha limpiamente en [${uA.startSec}s-${uA.endSec}s]`;
          uB.supersededBy = `[${uA.startSec}s-${uA.endSec}s]`;
        } else {
          uA.verdict = "DUPLICATE_TAKE";
          uA.reason = `Toma repetida; existe una toma posterior en [${uB.startSec}s-${uB.endSec}s]`;
          uA.supersededBy = `[${uB.startSec}s-${uB.endSec}s]`;
          break;
        }
      }
    }
  }

  // Upgrade isolated 1-2 word fragments to INCOMPLETE_TAKE ONLY when surrounded by long pauses (>= 0.85s)
  // or adjacent to an ERROR_BLOOPER (never when continuing a clean sentence 0.2s later!)
  for (let i = 0; i < rawUnits.length; i++) {
    const u = rawUnits[i];
    if (u.verdict !== "CLEAN") continue;
    if (u.wordCount <= 2) {
      const prev = i > 0 ? rawUnits[i - 1] : null;
      const next = i + 1 < rawUnits.length ? rawUnits[i + 1] : null;
      const gapPrev = prev ? u.startSec - prev.endSec : 99;
      const gapNext = next ? next.startSec - u.endSec : 99;
      const isolatedFromClean =
        (!prev || prev.verdict !== "CLEAN" || gapPrev >= 0.85) &&
        (!next || next.verdict !== "CLEAN" || gapNext >= 0.85);
      if (isolatedFromClean) {
        u.verdict = "INCOMPLETE_TAKE";
        u.reason = "Fragmento suelto aislado (<= 2 palabras)";
      }
    }
  }

  // Merge adjacent CLEAN segments separated by natural pauses (< 1.15s) so complete sentences stay intact,
  // while keeping EVERY ERROR_BLOOPER / INCOMPLETE_TAKE strictly isolated!
  const takes: AuditedTake[] = [];
  for (const unit of rawUnits) {
    const prev = takes[takes.length - 1];
    const gap = prev ? unit.startSec - prev.endSec : 999;

    if (prev && prev.verdict === "CLEAN" && unit.verdict === "CLEAN" && gap < 1.15) {
      // Check if unit restarts the exact same opening phrase as prev (intra-clip retake without error word!)
      const prevKw = extractKeywords(prev.text).slice(0, 5);
      const currKw = extractKeywords(unit.text).slice(0, 5);
      const sharedOpening = currKw.filter((w) => prevKw.includes(w)).length;
      if (prevKw.length >= 3 && currKw.length >= 3 && sharedOpening >= 3) {
        // Keep them separate so retake detection can discard the earlier attempt!
        takes.push(unit);
      } else {
        prev.endSec = Math.max(prev.endSec, unit.endSec);
        prev.durationSec = Number((prev.endSec - prev.startSec).toFixed(2));
        prev.text = `${prev.text} ${unit.text}`.replace(/\s+/g, " ").trim();
        prev.wordCount += unit.wordCount;
      }
    } else if (prev && prev.verdict === "ERROR_BLOOPER" && unit.verdict === "ERROR_BLOOPER" && gap < 1.2) {
      prev.endSec = Math.max(prev.endSec, unit.endSec);
      prev.durationSec = Number((prev.endSec - prev.startSec).toFixed(2));
      prev.text = `${prev.text} ${unit.text}`.replace(/\s+/g, " ").trim();
      prev.wordCount += unit.wordCount;
      const mergedCues = Array.from(new Set([...(prev.matchedCues || []), ...(unit.matchedCues || [])]));
      prev.matchedCues = mergedCues;
      prev.reason = `Error de grabación: ${mergedCues.join(", ")}`;
    } else if (prev && prev.verdict === "DUPLICATE_TAKE" && unit.verdict === "DUPLICATE_TAKE" && gap < 1.5) {
      prev.endSec = Math.max(prev.endSec, unit.endSec);
      prev.durationSec = Number((prev.endSec - prev.startSec).toFixed(2));
      prev.text = `${prev.text} ${unit.text}`.replace(/\s+/g, " ").trim();
      prev.wordCount += unit.wordCount;
    } else {
      takes.push(unit);
    }
  }

  // Intra-clip repeated-take detection: if a later CLEAN take repeats the opening of an earlier take
  // in the same clip and is longer/cleaner, mark the earlier one as DUPLICATE_TAKE
  for (let i = 0; i < takes.length; i++) {
    const earlier = takes[i];
    if (earlier.verdict !== "CLEAN") continue;
    const kwA = extractKeywords(earlier.text);
    if (kwA.length < 3) continue;
    const openA = kwA.slice(0, 5);

    for (let j = i + 1; j < takes.length; j++) {
      const later = takes[j];
      if (later.verdict !== "CLEAN") continue;
      const kwB = extractKeywords(later.text);
      if (kwB.length < 3) continue;
      const openB = kwB.slice(0, 5);
      const sharedOpen = openA.filter((w) => openB.includes(w)).length;
      if (sharedOpen >= 3 && later.wordCount >= earlier.wordCount * 0.85) {
        earlier.verdict = "DUPLICATE_TAKE";
        earlier.reason = `Toma repetida dentro del mismo clip; existe una toma posterior más completa en [${later.startSec}s-${later.endSec}s]`;
        earlier.supersededBy = `[${later.startSec}s-${later.endSec}s]`;
        break;
      }
    }
  }

  const cleanRanges = takes
    .filter((t) => t.verdict === "CLEAN" && t.wordCount >= 4)
    .map((t) => ({
      startSec: t.startSec,
      endSec: t.endSec,
      durationSec: t.durationSec,
      preview: t.text.length > 140 ? `${t.text.slice(0, 137)}...` : t.text,
    }));

  const errorRanges = takes
    .filter((t) => t.verdict !== "CLEAN")
    .map((t) => ({
      startSec: t.startSec,
      endSec: t.endSec,
      text: t.text,
      reason: t.reason || t.verdict,
    }));

  return {
    takes,
    cleanRanges,
    errorRanges,
    hasErrors: errorRanges.length > 0,
  };
}

/**
 * Post-rough-cut automated audit: scans the newly cut & re-transcribed video for ANY remaining
 * recording bloopers, off-camera crew chatter, aborted starts, or duplicated sentences, and maps
 * every issue back to the exact source clip + timestamp using segmentMap!
 */
export function auditRoughCutOutput(
  segments: TranscriptSegment[],
  segmentMap: RoughCutSegmentMapping[],
  words?: TranscriptWord[],
): RoughCutEditorialAudit {
  const atomicSegments = splitIntoAtomicSentences(segments, words);
  const issues: RoughCutEditorialIssue[] = [];

  const mapTimeToSource = (outStart: number, outEnd: number) => {
    const mid = (outStart + outEnd) / 2;
    const hit =
      segmentMap.find((m) => mid >= m.outputStartSec - 0.15 && mid <= m.outputEndSec + 0.15) ||
      segmentMap.find((m) => outEnd > m.outputStartSec && outStart < m.outputEndSec);
    if (!hit) return {};
    const offsetInSegStart = Math.max(0, outStart - hit.outputStartSec);
    const offsetInSegEnd = Math.max(offsetInSegStart, outEnd - hit.outputStartSec);
    return {
      segmentIndex: hit.index,
      sourceFile: hit.sourceFile,
      sourceApproxStartSec: Number((hit.sourceStartSec + offsetInSegStart).toFixed(2)),
      sourceApproxEndSec: Number(Math.min(hit.sourceEndSec, hit.sourceStartSec + offsetInSegEnd).toFixed(2)),
      segmentRef: hit,
    };
  };

  for (let i = 0; i < atomicSegments.length; i++) {
    const seg = atomicSegments[i];
    const check = detectBlooperCues(seg.text);

    // In post-rough-cut audit, ONLY flag unmistakable recording bloopers/errors (check.isError)
    // NEVER flag mid-sentence pauses or 2-word Whisper splits, or the agent will panic-chop valid sentences!
    if (check.isError) {
      const mapped = mapTimeToSource(seg.startSec, seg.endSec);
      const isNearSegStart =
        mapped.segmentRef && seg.startSec - mapped.segmentRef.outputStartSec <= 2.5;
      const isNearSegEnd =
        mapped.segmentRef && mapped.segmentRef.outputEndSec - seg.endSec <= 2.5;

      let suggestedFix = `Elimina o recorta el rango [${seg.startSec.toFixed(1)}s-${seg.endSec.toFixed(1)}s] del rough_cut.`;
      if (mapped.segmentRef && isNearSegStart && mapped.sourceApproxEndSec !== undefined) {
        suggestedFix = `En segments[${mapped.segmentIndex}] (${mapped.sourceFile}), avanza startSec a ~${(mapped.sourceApproxEndSec + 0.15).toFixed(2)}s para omitir "${seg.text.slice(0, 60)}".`;
      } else if (mapped.segmentRef && isNearSegEnd && mapped.sourceApproxStartSec !== undefined) {
        suggestedFix = `En segments[${mapped.segmentIndex}] (${mapped.sourceFile}), reduce endSec a ~${Math.max(mapped.segmentRef.sourceStartSec + 0.5, mapped.sourceApproxStartSec - 0.15).toFixed(2)}s para cortar "${seg.text.slice(0, 60)}".`;
      } else if (mapped.segmentRef && mapped.sourceApproxStartSec !== undefined && mapped.sourceApproxEndSec !== undefined) {
        suggestedFix = `Divide segments[${mapped.segmentIndex}] (${mapped.sourceFile}) en dos cortes saltando [${mapped.sourceApproxStartSec}s-${mapped.sourceApproxEndSec}s].`;
      }

      issues.push({
        outputStartSec: Number(seg.startSec.toFixed(2)),
        outputEndSec: Number(seg.endSec.toFixed(2)),
        text: seg.text,
        severity: "critical",
        reason: `Se coló un error de grabación / frase de set (${check.cues.join(", ")})`,
        ...(check.cues.length > 0 ? { matchedCues: check.cues } : {}),
        segmentIndex: mapped.segmentIndex,
        sourceFile: mapped.sourceFile,
        sourceApproxStartSec: mapped.sourceApproxStartSec,
        sourceApproxEndSec: mapped.sourceApproxEndSec,
        suggestedFix,
      });
    }

    // Check for back-to-back or nearby duplicated sentences (agent left both failed take & retake!)
    if (i > 0) {
      const kwCurr = extractKeywords(seg.text);
      const setCurr = new Set(kwCurr);
      if (kwCurr.length >= 4) {
        for (let k = Math.max(0, i - 3); k < i; k++) {
          const prev = atomicSegments[k];
          if (seg.startSec - prev.endSec > 35) continue;
          const kwPrev = extractKeywords(prev.text);
          if (kwPrev.length < 4) continue;
          const shared = kwPrev.filter((w) => setCurr.has(w)).length;
          const overlap = shared / Math.min(kwPrev.length, kwCurr.length);
          if ((shared >= 5 && overlap >= 0.65) || (shared >= 4 && overlap >= 0.78)) {
            const mapped = mapTimeToSource(seg.startSec, seg.endSec);
            issues.push({
              outputStartSec: Number(seg.startSec.toFixed(2)),
              outputEndSec: Number(seg.endSec.toFixed(2)),
              text: `${prev.text}  ⟶  ${seg.text}`,
              severity: "critical",
              reason: "Frase repetida en la pista editada (quedaron dos tomas duplicadas)",
              segmentIndex: mapped.segmentIndex,
              sourceFile: mapped.sourceFile,
              sourceApproxStartSec: mapped.sourceApproxStartSec,
              sourceApproxEndSec: mapped.sourceApproxEndSec,
              suggestedFix:
                mapped.sourceApproxStartSec !== undefined && mapped.sourceApproxEndSec !== undefined
                  ? `Elimina una de las dos repeticiones usando removeRanges: [{ startSec: ${mapped.sourceApproxStartSec}, endSec: ${mapped.sourceApproxEndSec} }] en edit_audio (o ajusta rough_cut).`
                  : `Elimina la repetición en [${seg.startSec.toFixed(1)}s-${seg.endSec.toFixed(1)}s].`,
            });
            break;
          }
        }
      }
    }
  }

  const criticalCount = issues.filter((it) => it.severity === "critical").length;
  const passedEditorialCheck = criticalCount === 0 && issues.length === 0;

  return {
    passedEditorialCheck,
    issueCount: issues.length,
    editorialIssues: issues,
    ...(!passedEditorialCheck
      ? {
          editorialActionRequired: `⛔ ALTO — AUDITORÍA EDITORIAL FALLIDA (${issues.length} problema(s) detectado(s) dentro del video cortado). NO pases todavía a create_composition ni a render. Corrige los rangos indicados en editorialIssues y vuelve a ejecutar rough_cut hasta obtener passedEditorialCheck: true.`,
        }
      : {}),
  };
}
