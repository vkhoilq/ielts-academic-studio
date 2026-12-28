import dns from "node:dns/promises";
import net from "node:net";
import type { ReadAloudWordAlignment, ReadAloudWordToken } from "./types";

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 12_000;

export interface ExtractedArticle {
  url: string;
  domain: string;
  title: string;
  paragraphs: string[];
  fullText: string;
  wordCount: number;
}

export interface ArticleWordRef {
  index: number;
  paragraphIndex: number;
  display: string;
  normalized: string;
}

const BOILERPLATE_PATTERNS = [
  /all rights reserved/i,
  /subscribe (now|today|for)/i,
  /sign up for our newsletter/i,
  /cookie (policy|settings|preferences)/i,
  /accept all cookies/i,
  /already a subscriber/i,
  /create a free account/i,
  /advertisement\s*$/i,
  /^read more:/i,
  /^share this article/i,
];

export function isPrivateIpAddress(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase();
  if (!cleaned) return true;

  if (cleaned === "::1" || cleaned === "::") return true;
  if (cleaned.startsWith("::ffff:")) {
    return isPrivateIpAddress(cleaned.slice(7));
  }
  if (cleaned.startsWith("fe80:") || cleaned.startsWith("fc") || cleaned.startsWith("fd")) {
    return true;
  }

  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export async function validateSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Please enter a valid article URL starting with https:// or http://.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// article links are supported.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Local or private network URLs cannot be fetched.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) {
      throw new Error("Private IP addresses cannot be fetched.");
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (records.length === 0 || records.some((r) => isPrivateIpAddress(r.address))) {
      throw new Error("Resolved address points to a private or unreachable host.");
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes("private")) {
      throw err;
    }
    throw new Error(`Could not resolve domain "${hostname}".`);
  }

  return parsed;
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&nbsp;": " ",
    "&rsquo;": "'",
    "&lsquo;": "'",
    "&rdquo;": '"',
    "&ldquo;": '"',
    "&mdash;": " — ",
    "&ndash;": " – ",
    "&hellip;": "...",
  };

  let out = input.replace(
    /&(amp|lt|gt|quot|apos|nbsp|rsquo|lsquo|rdquo|ldquo|mdash|ndash|hellip|#39);/gi,
    (m) => named[m.toLowerCase()] ?? m
  );

  out = out.replace(/&#(\d+);/g, (_, num) => {
    const code = Number(num);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : "";
  });

  out = out.replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : "";
  });

  return out;
}

function stripTagsAndNormalize(htmlFragment: string): string {
  const withoutTags = htmlFragment.replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, " ").trim();
}

function extractTagInner(html: string, regex: RegExp): string {
  const match = html.match(regex);
  return match?.[1] ? stripTagsAndNormalize(match[1]) : "";
}

function extractMetaContent(html: string, propertyNames: string[]): string {
  for (const prop of propertyNames) {
    const escaped = prop.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const patterns = [
      new RegExp(
        `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
        "i"
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
        "i"
      ),
    ];
    for (const pat of patterns) {
      const m = html.match(pat);
      if (m?.[1]) {
        const cleaned = decodeHtmlEntities(m[1]).replace(/\s+/g, " ").trim();
        if (cleaned) return cleaned;
      }
    }
  }
  return "";
}

export function splitArticleParagraphs(text: string): string[] {
  return text
    .split(/\n{2,}|\r?\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);
}

export function extractArticleFromHtml(
  html: string
): Omit<ExtractedArticle, "url" | "domain"> & {
  title: string;
} {
  const ogTitle = extractMetaContent(html, ["og:title", "twitter:title"]);
  const h1Title = extractTagInner(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const docTitle = extractTagInner(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = (h1Title || ogTitle || docTitle || "Untitled Article").slice(0, 220);

  // Strip noise blocks before scanning paragraphs
  let cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(nav|footer|aside|header|form)[^>]*>[\s\S]*?<\/\1>/gi, " ");

  const articleMatch = cleaned.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = cleaned.match(/<main[^>]*>([\s\S]*?)<\/main>/i);

  const extractParagraphsFromRegion = (regionHtml: string): string[] => {
    const paragraphs: string[] = [];
    const pRegex = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let m: RegExpExecArray | null;
    while ((m = pRegex.exec(regionHtml)) !== null) {
      const text = stripTagsAndNormalize(m[1]);
      if (text.length < 30) continue;
      if (BOILERPLATE_PATTERNS.some((pat) => pat.test(text))) continue;
      paragraphs.push(text);
    }
    return paragraphs;
  };

  let paragraphs = articleMatch
    ? extractParagraphsFromRegion(articleMatch[1])
    : [];

  if (paragraphs.length < 2 && mainMatch) {
    const mainParagraphs = extractParagraphsFromRegion(mainMatch[1]);
    if (mainParagraphs.length > paragraphs.length) {
      paragraphs = mainParagraphs;
    }
  }

  if (paragraphs.length < 2) {
    const bodyParagraphs = extractParagraphsFromRegion(cleaned);
    if (bodyParagraphs.length > paragraphs.length) {
      paragraphs = bodyParagraphs;
    }
  }

  // Deduplicate exact repeated paragraphs sometimes caused by nested mobile/desktop DOM
  const seen = new Set<string>();
  paragraphs = paragraphs.filter((p) => {
    if (seen.has(p)) return false;
    seen.add(p);
    return true;
  });

  if (paragraphs.length === 0) {
    cleaned = "";
    throw new Error(
      "Could not extract readable article paragraphs from this page (it may use a paywall, bot protection, or client-only rendering). Try pasting the article text manually."
    );
  }

  const fullText = paragraphs.join("\n\n");
  const words = tokenizeArticleWords(fullText);

  return {
    title,
    paragraphs,
    fullText,
    wordCount: words.length,
  };
}

export async function fetchAndExtractArticle(
  rawUrl: string
): Promise<ExtractedArticle> {
  const urlObj = await validateSafePublicUrl(rawUrl);

  const response = await fetch(urlObj.toString(), {
    method: "GET",
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });

  if (!response.ok) {
    throw new Error(
      `The site returned HTTP ${response.status}. Some news sites block automated fetches — please paste the article text directly instead.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  if (
    contentType &&
    !contentType.includes("text/html") &&
    !contentType.includes("application/xhtml+xml") &&
    !contentType.includes("text/plain")
  ) {
    throw new Error(
      `Unsupported content type (${contentType}). Please link directly to a web article page.`
    );
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const sliced =
    buffer.byteLength > MAX_HTML_BYTES
      ? buffer.subarray(0, MAX_HTML_BYTES)
      : buffer;
  const bodyText = sliced.toString("utf-8");

  if (contentType.includes("text/plain")) {
    const paragraphs = splitArticleParagraphs(bodyText);
    const fullText = paragraphs.join("\n\n");
    return {
      url: response.url || urlObj.toString(),
      domain: urlObj.hostname.replace(/^www\./, ""),
      title: paragraphs[0]?.slice(0, 90) || urlObj.hostname,
      paragraphs,
      fullText,
      wordCount: tokenizeArticleWords(fullText).length,
    };
  }

  const extracted = extractArticleFromHtml(bodyText);
  const finalUrl = response.url || urlObj.toString();
  let finalDomain = urlObj.hostname.replace(/^www\./, "");
  try {
    finalDomain = new URL(finalUrl).hostname.replace(/^www\./, "");
  } catch {
    // Keep initial domain
  }

  return {
    url: finalUrl,
    domain: finalDomain,
    ...extracted,
  };
}

export function normalizeSpokenWord(token: string): string {
  return token
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "")
    .replace(/'s$/, "s");
}

export function tokenizeArticleWords(articleText: string): ArticleWordRef[] {
  const paragraphs = splitArticleParagraphs(articleText);
  const refs: ArticleWordRef[] = [];
  let idx = 0;

  paragraphs.forEach((para, pIdx) => {
    const rawParts = para.split(/\s+/).filter(Boolean);
    for (const part of rawParts) {
      const normalized = normalizeSpokenWord(part);
      if (!normalized) continue;
      refs.push({
        index: idx,
        paragraphIndex: pIdx,
        display: part,
        normalized,
      });
      idx += 1;
    }
  });

  return refs;
}

export function tokenizeTranscriptWords(transcript: string): Array<{
  display: string;
  normalized: string;
}> {
  return transcript
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => ({
      display: part,
      normalized: normalizeSpokenWord(part),
    }))
    .filter((w) => w.normalized.length > 0);
}

/**
 * Live karaoke tracker: advances cursor using recent spoken tokens across a small lookahead window
 * so a single STT slip doesn't freeze the highlight.
 */
export function advanceKaraokeCursor(
  articleNormalizedWords: string[],
  currentCursor: number,
  spokenText: string
): number {
  const spoken = tokenizeTranscriptWords(spokenText).map((w) => w.normalized);
  if (spoken.length === 0 || articleNormalizedWords.length === 0) {
    return currentCursor;
  }

  let cursor = Math.max(0, Math.min(currentCursor, articleNormalizedWords.length - 1));
  const tail = spoken.slice(-8);

  for (const w of tail) {
    const windowEnd = Math.min(articleNormalizedWords.length, cursor + 10);
    for (let i = cursor; i < windowEnd; i++) {
      if (articleNormalizedWords[i] === w) {
        cursor = Math.min(articleNormalizedWords.length - 1, i + 1);
        break;
      }
    }
  }

  return cursor;
}

/**
 * Aligns a spoken transcript against the article, automatically detecting where the reader stopped
 * early (or honoring stoppedAtWordIndex when appropriate) so unread paragraphs aren't penalized.
 */
export function alignSpokenToArticlePrefix(
  articleText: string,
  transcriptText: string,
  stoppedAtWordIndex?: number
): ReadAloudWordAlignment {
  const refWords = tokenizeArticleWords(articleText);
  const hypWords = tokenizeTranscriptWords(transcriptText);

  if (refWords.length === 0) {
    return {
      totalWordCount: 0,
      evaluatedUpToIndex: 0,
      matchedCount: 0,
      substitutedCount: 0,
      missedCount: 0,
      extraCount: 0,
      accuracyPercent: 0,
      tokens: [],
    };
  }

  if (
    hypWords.length === 0 ||
    transcriptText.trim() === "[No speech transcribed]"
  ) {
    const cutoff = Math.max(
      1,
      Math.min(
        refWords.length,
        stoppedAtWordIndex && stoppedAtWordIndex > 0 ? stoppedAtWordIndex : Math.min(20, refWords.length)
      )
    );
    const slice = refWords.slice(0, cutoff);
    return {
      totalWordCount: refWords.length,
      evaluatedUpToIndex: cutoff,
      matchedCount: 0,
      substitutedCount: 0,
      missedCount: slice.length,
      extraCount: 0,
      accuracyPercent: 0,
      tokens: slice.map((r) => ({
        id: `tok-m-${r.index}`,
        expectedIndex: r.index,
        paragraphIndex: r.paragraphIndex,
        expectedDisplay: r.display,
        status: "missed",
      })),
    };
  }

  // Cap search window around spoken length + generous slack (or stoppedAtWordIndex + slack)
  const hintLen =
    stoppedAtWordIndex && stoppedAtWordIndex > 0
      ? Math.max(stoppedAtWordIndex, hypWords.length)
      : hypWords.length;
  const searchLimit = Math.min(
    refWords.length,
    Math.max(hintLen + 35, Math.ceil(hypWords.length * 1.6) + 20)
  );
  const candidateRef = refWords.slice(0, searchLimit);

  const n = candidateRef.length;
  const m = hypWords.length;

  // Semi-global DP: allow free trailing gaps in reference (cost 0 to end early in article)
  // Using Levenshtein costs: match = 0, sub = 2, ins/del = 2
  const dp: number[][] = Array.from({ length: n + 1 }, () =>
    new Array<number>(m + 1).fill(0)
  );

  for (let i = 1; i <= n; i++) dp[i][0] = i * 2;
  for (let j = 1; j <= m; j++) dp[0][j] = j * 2;

  for (let i = 1; i <= n; i++) {
    const rNorm = candidateRef[i - 1].normalized;
    for (let j = 1; j <= m; j++) {
      const hNorm = hypWords[j - 1].normalized;
      const subCost = dp[i - 1][j - 1] + (rNorm === hNorm ? 0 : 2);
      const delCost = dp[i - 1][j] + 2; // skipped reference word
      const insCost = dp[i][j - 1] + 2; // extra spoken word
      dp[i][j] = Math.min(subCost, delCost, insCost);
    }
  }

  // Pick prefix length i* in [1..n] maximizing alignment score when finishing all m spoken words
  let bestEndI = Math.min(n, Math.max(1, m));
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 1; i <= n; i++) {
    // Slight preference to match closer to actual spoken length when scores tie
    const tieBreak = Math.abs(i - m) * 0.01;
    if (dp[i][m] + tieBreak < bestScore) {
      bestScore = dp[i][m] + tieBreak;
      bestEndI = i;
    }
  }

  // If the user's explicit stop cursor is slightly further cleanly, respect whichever covers what was read
  let i = bestEndI;
  let j = m;
  const reversed: ReadAloudWordToken[] = [];

  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      dp[i][j] ===
        dp[i - 1][j - 1] +
          (candidateRef[i - 1].normalized === hypWords[j - 1].normalized ? 0 : 2)
    ) {
      const ref = candidateRef[i - 1];
      const hyp = hypWords[j - 1];
      const matched = ref.normalized === hyp.normalized;
      reversed.push({
        id: `tok-${ref.index}-${j}`,
        expectedIndex: ref.index,
        paragraphIndex: ref.paragraphIndex,
        expectedDisplay: ref.display,
        status: matched ? "matched" : "substituted",
        heardWord: matched ? undefined : hyp.display,
      });
      i -= 1;
      j -= 1;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 2) {
      const ref = candidateRef[i - 1];
      reversed.push({
        id: `tok-m-${ref.index}`,
        expectedIndex: ref.index,
        paragraphIndex: ref.paragraphIndex,
        expectedDisplay: ref.display,
        status: "missed",
      });
      i -= 1;
    } else {
      const hyp = hypWords[j - 1];
      reversed.push({
        id: `tok-e-${j}`,
        expectedIndex: null,
        paragraphIndex: null,
        expectedDisplay: hyp.display,
        status: "extra",
        heardWord: hyp.display,
      });
      j -= 1;
    }
  }

  const tokens = reversed.reverse();
  let matchedCount = 0;
  let substitutedCount = 0;
  let missedCount = 0;
  let extraCount = 0;

  for (const t of tokens) {
    if (t.status === "matched") matchedCount += 1;
    else if (t.status === "substituted") substitutedCount += 1;
    else if (t.status === "missed") missedCount += 1;
    else if (t.status === "extra") extraCount += 1;
  }

  const denominator = matchedCount + substitutedCount + missedCount;
  const accuracyPercent =
    denominator > 0
      ? Math.round((matchedCount / denominator) * 1000) / 10
      : 0;

  return {
    totalWordCount: refWords.length,
    evaluatedUpToIndex: bestEndI,
    matchedCount,
    substitutedCount,
    missedCount,
    extraCount,
    accuracyPercent,
    tokens,
  };
}

export function buildReadAloudGradingPrompts(input: {
  title: string;
  sourceDomain: string;
  referenceExcerpt: string;
  evaluatedWordCount: number;
  totalWordCount: number;
  transcriptText: string;
  durationSeconds: number;
  wpm: number;
  alignment: ReadAloudWordAlignment;
  basis: "audio_model" | "transcript_inferred";
}): { systemPrompt: string; userPrompt: string } {
  const mismatchLines = input.alignment.tokens
    .filter((t) => t.status !== "matched")
    .slice(0, 40)
    .map((t) => {
      if (t.status === "substituted") {
        return `- Expected "${t.expectedDisplay}" -> Heard "${t.heardWord ?? ""}"`;
      }
      if (t.status === "missed") {
        return `- Skipped/missed word: "${t.expectedDisplay}"`;
      }
      return `- Extra/inserted spoken word: "${t.heardWord ?? t.expectedDisplay}"`;
    })
    .join("\n");

  const systemPrompt = `You are a senior English Pronunciation, Accent, and Intonation Coach specializing in IELTS Speaking clarity and news reading aloud.

${
  input.basis === "audio_model"
    ? `IMPORTANT AUDIO ACCESS: Real WAV audio of the reader's voice IS ATTACHED to this prompt. Listen carefully to the actual audio recording for:
1. Segmental pronunciation & accent clarity: vowel quality/length, consonant clusters, final consonants (-s/-ed/-t/-d), th/r/l/v/w distinctions.
2. Word stress & weak forms: stressed vs unstressed syllables in multisyllabic academic/news words.
3. Sentence intonation, pitch contours & chunking: rising/falling intonation across clauses, punctuation pauses (commas/periods), monotone vs expressive phrasing, rhythm and connected speech.`
    : `TRANSCRIPT-ONLY BASIS: Direct audio is unavailable in this environment; base word-accuracy findings strictly on the alignment diff and inferred pronunciation/intonation focus points from the difficult vocabulary in the excerpt, and clearly mention intonation scores are estimates from phrasing/pacing.`
}

Be encouraging, specific, concrete, and strictly grounded in what the reader read. Do NOT penalize unread parts of the article if they stopped early (words 1-${input.alignment.evaluatedUpToIndex} of ${input.totalWordCount} were attempted).

Return STRICT JSON matching this schema:
{
  "overallScore": number (0-100 integer),
  "estimatedPronunciationBand": number (0-9 in 0.5 increments),
  "intonationScore": number (0-100 integer),
  "stressAndRhythmScore": number (0-100 integer),
  "clarityAndArticulationScore": number (0-100 integer),
  "overview": "2-3 sentence overall coaching summary covering accuracy, accent clarity, intonation, and pacing",
  "intonationFeedback": {
    "summary": "Overall evaluation of intonation, pitch variation, and expressive tone",
    "pausingAndChunking": "How well thought groups, commas, and sentence boundaries were paused and paced",
    "pitchAndEmphasis": "Comment on sentence stress on key content words and rising/falling pitch contours",
    "strengths": ["1-3 specific strengths"],
    "weaknesses": ["1-3 specific areas to improve"]
  },
  "pronunciationIssues": [
    {
      "expectedWord": "word or short phrase from the excerpt",
      "heardOrObserved": "what was heard in audio/STT or specific pronunciation slip",
      "issueType": "mispronunciation" | "word_stress" | "ending_sound" | "intonation" | "pacing" | "skipped_or_inserted",
      "phoneticTip": "clear IPA/phonetic or mouth/stress tip e.g. Stress second syllable: e-CON-o-my",
      "practiceSentence": "short natural sentence containing the target word/pattern to drill aloud"
    }
  ],
  "pacingNote": "Comment on WPM and speaking rhythm (ideal news read-aloud is ~130-165 WPM)",
  "practiceDrills": ["3 to 5 short, actionable aloud practice sentences/phrases"]
}`;

  const userPrompt = `Article Title: ${input.title}${input.sourceDomain ? ` (${input.sourceDomain})` : ""}
Portion Attempted: ${input.evaluatedWordCount} of ${input.totalWordCount} words (${input.evaluatedWordCount < input.totalWordCount ? "reader stopped early intentionally" : "full article"})
Recording Duration: ${input.durationSeconds}s | Speed: ${input.wpm} WPM
Deterministic Word Accuracy: ${input.alignment.accuracyPercent}% (Matched: ${input.alignment.matchedCount}, Misread/Substituted: ${input.alignment.substitutedCount}, Skipped: ${input.alignment.missedCount}, Extra: ${input.alignment.extraCount})

Reference Text Attempted:
"""
${input.referenceExcerpt}
"""

STT Transcript:
"""
${input.transcriptText}
"""

Word-Level Mismatches (Reference vs STT):
${mismatchLines || "(No word-level mismatches detected by STT)"}

Analyze the recording thoroughly and return valid JSON.`;

  return { systemPrompt, userPrompt };
}
