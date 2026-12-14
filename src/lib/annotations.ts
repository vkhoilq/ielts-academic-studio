import type { AnnotationItem } from "./types";

export interface ResolvedSpan<T extends { quote: string }> {
  id: string;
  start: number;
  end: number;
  matchedText: string;
  annotation: T;
}

export interface AnnotationResolution<T extends { quote: string }> {
  spans: ResolvedSpan<T>[];
  unmatched: Array<{ id: string; annotation: T }>;
}

export type ResolvedAnnotationSpan = ResolvedSpan<AnnotationItem>;
export type AnnotationResolutionResult = AnnotationResolution<AnnotationItem>;

function normalizeChar(ch: string): string {
  if (ch === "’" || ch === "‘" || ch === "‛") return "'";
  if (ch === "“" || ch === "”" || ch === "„") return '"';
  if (ch === "—" || ch === "–") return "-";
  if (/\s/.test(ch)) return " ";
  return ch;
}

/**
 * Builds a whitespace-collapsed normalized string along with a map from each
 * normalized character index back to its original character index in `source`.
 */
function buildNormalizedIndex(source: string): {
  norm: string;
  toOrigStart: number[];
  toOrigEnd: number[];
} {
  let norm = "";
  const toOrigStart: number[] = [];
  const toOrigEnd: number[] = [];
  let inSpace = false;

  for (let i = 0; i < source.length; i++) {
    const c = normalizeChar(source[i]);
    if (c === " ") {
      if (!inSpace && norm.length > 0) {
        norm += " ";
        toOrigStart.push(i);
        toOrigEnd.push(i + 1);
      } else if (inSpace && toOrigEnd.length > 0) {
        toOrigEnd[toOrigEnd.length - 1] = i + 1;
      }
      inSpace = true;
    } else {
      inSpace = false;
      norm += c;
      toOrigStart.push(i);
      toOrigEnd.push(i + 1);
    }
  }

  if (norm.endsWith(" ")) {
    norm = norm.slice(0, -1);
    toOrigStart.pop();
    toOrigEnd.pop();
  }

  return { norm, toOrigStart, toOrigEnd };
}

function findSpanRange(
  essayText: string,
  quote: string,
  usedRanges: Array<{ start: number; end: number }>
): { start: number; end: number } | null {
  const cleanQuote = quote.trim();
  if (!cleanQuote) return null;

  const overlaps = (start: number, end: number) =>
    usedRanges.some((r) => start < r.end && end > r.start);

  // 1. Exact match (scan all occurrences to pick first non-overlapping)
  let searchFrom = 0;
  while (searchFrom < essayText.length) {
    const idx = essayText.indexOf(cleanQuote, searchFrom);
    if (idx === -1) break;
    const end = idx + cleanQuote.length;
    if (!overlaps(idx, end)) {
      return { start: idx, end };
    }
    searchFrom = idx + 1;
  }

  // 2. Normalized whitespace / smart-quote match (exact case, then case-insensitive)
  const essayIdx = buildNormalizedIndex(essayText);
  const quoteNorm = buildNormalizedIndex(cleanQuote).norm;
  if (!quoteNorm) return null;

  for (const ignoreCase of [false, true]) {
    const hay = ignoreCase ? essayIdx.norm.toLowerCase() : essayIdx.norm;
    const needle = ignoreCase ? quoteNorm.toLowerCase() : quoteNorm;

    let normFrom = 0;
    while (normFrom < hay.length) {
      const idx = hay.indexOf(needle, normFrom);
      if (idx === -1) break;
      const origStart = essayIdx.toOrigStart[idx];
      const origEnd = essayIdx.toOrigEnd[idx + needle.length - 1];
      if (
        origStart !== undefined &&
        origEnd !== undefined &&
        !overlaps(origStart, origEnd)
      ) {
        return { start: origStart, end: origEnd };
      }
      normFrom = idx + 1;
    }
  }

  return null;
}

/**
 * Resolves annotation quotes onto non-overlapping character spans in `sourceText`.
 * Any quote that cannot be uniquely/non-overlappingly placed is returned in `unmatched`
 * so feedback is always visible to the learner.
 */
export function resolveTextAnnotations<T extends { quote: string }>(
  sourceText: string,
  annotations: T[]
): AnnotationResolution<T> {
  const spans: ResolvedSpan<T>[] = [];
  const unmatched: Array<{ id: string; annotation: T }> = [];
  const usedRanges: Array<{ start: number; end: number }> = [];

  annotations.forEach((annotation, index) => {
    const id = `ann-${index + 1}`;
    const range = findSpanRange(sourceText, annotation.quote, usedRanges);
    if (range) {
      usedRanges.push(range);
      spans.push({
        id,
        start: range.start,
        end: range.end,
        matchedText: sourceText.slice(range.start, range.end),
        annotation,
      });
    } else {
      unmatched.push({ id, annotation });
    }
  });

  spans.sort((a, b) => a.start - b.start);
  return { spans, unmatched };
}

export function resolveAnnotations(
  essayText: string,
  annotations: AnnotationItem[]
): AnnotationResolutionResult {
  return resolveTextAnnotations(essayText, annotations);
}
