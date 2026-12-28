"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  FileDiff,
  Gauge,
  Highlighter,
  Lightbulb,
  Loader2,
  Mic,
  RotateCcw,
  Sparkles,
  Target,
  Volume2,
} from "lucide-react";
import { resolveTextAnnotations } from "@/lib/annotations";
import { formatDuration } from "@/lib/ielts";
import type {
  CriterionFeedback,
  SpeakingAnnotationCategory,
  SpeakingAnnotationItem,
  SpeakingSessionDetail,
} from "@/lib/types";
import { BandBadge, formatBand } from "./BandBadge";

type SpeakingTab = "transcript" | "upgrades" | "action_plan";

const CATEGORY_META: Record<
  SpeakingAnnotationCategory,
  {
    label: string;
    highlightClass: string;
    activeHighlightClass: string;
    badgeClass: string;
    borderClass: string;
  }
> = {
  fluency: {
    label: "Fluency",
    highlightClass: "bg-sky-100/80 border-b-2 border-sky-400 hover:bg-sky-200/70",
    activeHighlightClass: "bg-sky-200 border-b-2 border-sky-600 ring-2 ring-sky-300",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    borderClass: "border-sky-300 ring-2 ring-sky-200",
  },
  grammar: {
    label: "Grammar",
    highlightClass: "bg-rose-100/80 border-b-2 border-rose-400 hover:bg-rose-200/70",
    activeHighlightClass: "bg-rose-200 border-b-2 border-rose-600 ring-2 ring-rose-300",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    borderClass: "border-rose-300 ring-2 ring-rose-200",
  },
  vocabulary: {
    label: "Vocabulary",
    highlightClass: "bg-amber-100/80 border-b-2 border-amber-400 hover:bg-amber-200/70",
    activeHighlightClass: "bg-amber-200 border-b-2 border-amber-600 ring-2 ring-amber-300",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    borderClass: "border-amber-300 ring-2 ring-amber-200",
  },
  strength: {
    label: "Strength",
    highlightClass: "bg-emerald-100/80 border-b-2 border-emerald-400 hover:bg-emerald-200/70",
    activeHighlightClass: "bg-emerald-200 border-b-2 border-emerald-600 ring-2 ring-emerald-300",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    borderClass: "border-emerald-300 ring-2 ring-emerald-200",
  },
};

function CriterionCard({
  title,
  badgeNote,
  data,
}: {
  title: string;
  badgeNote?: string;
  data: CriterionFeedback;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col justify-between space-y-3">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            {badgeNote ? (
              <span className="inline-block mt-0.5 text-[10px] font-medium text-slate-500">
                {badgeNote}
              </span>
            ) : null}
          </div>
          <BandBadge score={data.band} size="sm" />
        </div>
        <p className="text-xs leading-relaxed text-slate-600">{data.summary}</p>
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-2.5 text-xs">
        <div className="rounded-lg bg-slate-50 p-2.5">
          <div className="font-semibold text-slate-700 mb-0.5">
            Why Band {formatBand(data.band)}
          </div>
          <p className="text-slate-600 leading-relaxed">{data.whyThisScore}</p>
        </div>
        <div className="rounded-lg bg-indigo-50/70 p-2.5">
          <div className="font-semibold text-indigo-800 mb-0.5">
            To unlock next band
          </div>
          <p className="text-indigo-900/85 leading-relaxed">
            {data.toUnlockNextBand}
          </p>
        </div>
      </div>
    </div>
  );
}

function buildSpeakingMarkdown(detail: SpeakingSessionDetail): string {
  const { session, turns, evaluation } = detail;
  const lines = [
    `# IELTS Speaking (${session.mode.toUpperCase()}) Review`,
    `- **Theme:** ${session.theme}`,
    `- **Date:** ${new Date(session.createdAt).toLocaleString()}`,
    `- **Attempt:** #${session.attemptNumber}`,
  ];

  if (evaluation) {
    lines.push(
      `- **Overall Band:** **${formatBand(evaluation.overallBand)}** (FC: ${formatBand(
        evaluation.fcBand
      )}, LR: ${formatBand(evaluation.lrBand)}, GRA: ${formatBand(
        evaluation.graBand
      )}, PR: ${formatBand(evaluation.prBand)} [${evaluation.pronunciationBasis}])`,
      "",
      "## Examiner Overview",
      evaluation.payload.examinerOverview,
      "",
      "## Top Priorities",
      ...evaluation.payload.topPriorities.map((p, i) => `${i + 1}. ${p}`)
    );
  }

  lines.push("", "## Turns & Transcripts");
  for (const t of turns) {
    lines.push(
      `### Part ${t.part} — Turn ${t.turnIndex + 1} (${t.durationSeconds}s, ${t.wpm} WPM, ${t.fillerCount} fillers)`,
      `**Question:** ${t.questionText}`,
      ...(t.userNotes.trim() ? [`**Prep Notes:** ${t.userNotes}`] : []),
      "",
      t.transcriptText,
      ""
    );
  }

  if (evaluation) {
    lines.push("## Natural Band 8+ Spoken Upgrades");
    for (const u of evaluation.payload.turnUpgrades) {
      lines.push(
        `### Part ${u.part} — ${u.question}`,
        `**What you said:** ${u.originalTranscript}`,
        "",
        `**Band 8+ Spoken:** ${u.naturalBand8Spoken}`,
        ""
      );
    }
  }

  return lines.join("\n");
}

export function SpeakingFeedbackView({
  detail,
}: {
  detail: SpeakingSessionDetail;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SpeakingTab>("transcript");
  const [categoryFilter, setCategoryFilter] = useState<
    SpeakingAnnotationCategory | "all"
  >("all");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [scoringNow, setScoringNow] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const { session, turns, evaluation, attempts } = detail;

  const totalSeconds = useMemo(
    () => turns.reduce((acc, t) => acc + t.durationSeconds, 0),
    [turns]
  );
  const totalWords = useMemo(
    () => turns.reduce((acc, t) => acc + t.wordCount, 0),
    [turns]
  );
  const totalFillers = useMemo(
    () => turns.reduce((acc, t) => acc + t.fillerCount, 0),
    [turns]
  );
  const avgWpm =
    totalSeconds > 0 && totalWords > 0
      ? Math.round((totalWords / totalSeconds) * 60)
      : 0;

  // Group annotations by turnIndex and resolve spans per turn
  const resolvedByTurn = useMemo(() => {
    const map = new Map<
      number,
      ReturnType<typeof resolveTextAnnotations<SpeakingAnnotationItem>>
    >();
    const allAnns = evaluation?.payload.annotations ?? [];

    for (const turn of turns) {
      const turnAnns = allAnns.filter((a) => a.turnIndex === turn.turnIndex);
      map.set(
        turn.turnIndex,
        resolveTextAnnotations(turn.transcriptText, turnAnns)
      );
    }
    return map;
  }, [turns, evaluation]);

  const categoryCounts = useMemo(() => {
    const counts: Record<SpeakingAnnotationCategory | "all", number> = {
      all: 0,
      fluency: 0,
      grammar: 0,
      vocabulary: 0,
      strength: 0,
    };
    const all = evaluation?.payload.annotations ?? [];
    counts.all = all.length;
    for (const item of all) {
      counts[item.category] += 1;
    }
    return counts;
  }, [evaluation]);

  const orderedCards = useMemo(() => {
    const list: Array<{
      key: string;
      turnIndex: number;
      part: number;
      annotation: SpeakingAnnotationItem;
      matchedInText: boolean;
    }> = [];

    for (const turn of turns) {
      const res = resolvedByTurn.get(turn.turnIndex);
      if (!res) continue;
      for (const s of res.spans) {
        if (
          categoryFilter === "all" ||
          s.annotation.category === categoryFilter
        ) {
          list.push({
            key: `t${turn.turnIndex}-${s.id}`,
            turnIndex: turn.turnIndex,
            part: turn.part,
            annotation: s.annotation,
            matchedInText: true,
          });
        }
      }
      for (const u of res.unmatched) {
        if (
          categoryFilter === "all" ||
          u.annotation.category === categoryFilter
        ) {
          list.push({
            key: `t${turn.turnIndex}-${u.id}`,
            turnIndex: turn.turnIndex,
            part: turn.part,
            annotation: u.annotation,
            matchedInText: false,
          });
        }
      }
    }
    return list;
  }, [turns, resolvedByTurn, categoryFilter]);

  function focusCard(key: string) {
    setSelectedKey(key);
    const el = cardRefs.current[key];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function handleExportMarkdown() {
    const md = buildSpeakingMarkdown(detail);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ielts-speaking-${session.mode}${
      evaluation ? `-band-${formatBand(evaluation.overallBand)}` : ""
    }.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRunEvaluation() {
    setScoreError(null);
    setScoringNow(true);
    try {
      const res = await fetch(
        `/api/speaking/sessions/${session.id}/evaluate`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to evaluate.");
      router.refresh();
    } catch (err) {
      setScoreError(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setScoringNow(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link
            href="/history"
            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            History
          </Link>
          <span className="text-slate-300">/</span>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
            Speaking · {session.mode === "full" ? "Full Mock" : session.mode.toUpperCase()}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            {session.theme}
          </span>
          <span className="text-xs text-slate-500">
            {new Date(session.createdAt).toLocaleString()}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export .md
          </button>
          <Link
            href={`/speaking?retakeFrom=${session.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retake Same Prompt
          </Link>
        </div>
      </div>

      {/* Attempt Switcher */}
      {attempts.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
          <span className="font-semibold text-slate-600">
            Attempts on this prompt:
          </span>
          {attempts.map((a) => {
            const isCurrent = a.id === session.id;
            return (
              <Link
                key={a.id}
                href={`/speaking/sessions/${a.id}`}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                  isCurrent
                    ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>Attempt #{a.attemptNumber}</span>
                {a.overallBand !== null ? (
                  <span className="font-mono font-bold">
                    {formatBand(a.overallBand)}
                  </span>
                ) : (
                  <span className="text-slate-400">unscored</span>
                )}
                <span className="text-[11px] text-slate-500">
                  ({a.avgWpm} WPM)
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {/* Delivery Metrics Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Gauge className="h-3.5 w-3.5 text-indigo-600" />
            Speaking Pace
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {avgWpm} <span className="text-xs font-normal text-slate-500">WPM</span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Clock className="h-3.5 w-3.5 text-indigo-600" />
            Total Speaking Time
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {formatDuration(totalSeconds)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Mic className="h-3.5 w-3.5 text-indigo-600" />
            Turns / Words
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {turns.length}{" "}
            <span className="text-xs font-normal text-slate-500">
              ({totalWords} words)
            </span>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Volume2 className="h-3.5 w-3.5 text-amber-600" />
            Filler Words
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {totalFillers}
          </div>
        </div>
      </div>

      {/* Scorecard Hero (or Evaluate prompt if unscored) */}
      {evaluation ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex flex-col items-center">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                  Overall Band
                </span>
                <BandBadge score={evaluation.overallBand} size="lg" />
              </div>
              <div className="space-y-1 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>Attempt #{session.attemptNumber}</span>
                  <span>·</span>
                  <span>
                    Graded by{" "}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                      {evaluation.modelName}
                    </code>
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800">
                  {evaluation.payload.examinerOverview}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <CriterionCard
              title="Fluency & Coherence"
              data={evaluation.payload.fluencyAndCoherence}
            />
            <CriterionCard
              title="Lexical Resource"
              data={evaluation.payload.lexicalResource}
            />
            <CriterionCard
              title="Grammatical Range & Accuracy"
              data={evaluation.payload.grammaticalRangeAndAccuracy}
            />
            <CriterionCard
              title="Pronunciation"
              badgeNote={
                evaluation.pronunciationBasis === "audio_model"
                  ? "Direct audio assessment"
                  : "Inferred from fluency & transcript"
              }
              data={evaluation.payload.pronunciation}
            />
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-amber-900">
                This speaking session has not been scored yet.
              </h2>
              <p className="text-xs text-amber-800">
                {turns.length} recorded turn(s) are saved. Run the IELTS examiner
                evaluation now.
              </p>
            </div>
            <button
              type="button"
              disabled={scoringNow || turns.length === 0}
              onClick={handleRunEvaluation}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {scoringNow ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Scoring…
                </>
              ) : (
                "Score Session Now"
              )}
            </button>
          </div>
          {scoreError ? (
            <div className="text-xs text-rose-700">{scoreError}</div>
          ) : null}
        </section>
      )}

      {/* Tabs */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab("transcript")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === "transcript"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Highlighter className="h-4 w-4" />
            Transcript &amp; Audio ({turns.length})
          </button>

          {evaluation ? (
            <>
              <button
                type="button"
                onClick={() => setActiveTab("upgrades")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  activeTab === "upgrades"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <FileDiff className="h-4 w-4" />
                Band 8+ Spoken Upgrades ({evaluation.payload.turnUpgrades.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("action_plan")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-semibold transition-colors ${
                  activeTab === "action_plan"
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Target className="h-4 w-4" />
                Action Plan &amp; Vocab
              </button>
            </>
          ) : null}
        </div>

        {/* Tab 1: Transcript & Audio Replay */}
        {activeTab === "transcript" ? (
          <div className="space-y-4">
            {evaluation ? (
              <div className="flex flex-wrap items-center gap-2">
                {(
                  ["all", "fluency", "grammar", "vocabulary", "strength"] as const
                ).map((cat) => {
                  const active = categoryFilter === cat;
                  const label = cat === "all" ? "All" : CATEGORY_META[cat].label;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {label} ({categoryCounts[cat]})
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7 space-y-4">
                {turns.map((turn) => {
                  const res = resolvedByTurn.get(turn.turnIndex);
                  const visibleSpans = (res?.spans ?? []).filter(
                    (s) =>
                      categoryFilter === "all" ||
                      s.annotation.category === categoryFilter
                  );

                  const segments: Array<
                    | { type: "text"; text: string }
                    | { type: "span"; key: string; text: string; category: SpeakingAnnotationCategory }
                  > = [];
                  let cursor = 0;
                  for (const span of visibleSpans) {
                    if (span.start > cursor) {
                      segments.push({
                        type: "text",
                        text: turn.transcriptText.slice(cursor, span.start),
                      });
                    }
                    segments.push({
                      type: "span",
                      key: `t${turn.turnIndex}-${span.id}`,
                      text: span.matchedText,
                      category: span.annotation.category,
                    });
                    cursor = span.end;
                  }
                  if (cursor < turn.transcriptText.length) {
                    segments.push({
                      type: "text",
                      text: turn.transcriptText.slice(cursor),
                    });
                  }

                  return (
                    <div
                      key={turn.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          Part {turn.part} · Turn #{turn.turnIndex + 1}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {formatDuration(turn.durationSeconds)} · {turn.wpm}{" "}
                          WPM · {turn.fillerCount} fillers
                        </span>
                      </div>

                      <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700 whitespace-pre-line border border-slate-200/70">
                        {turn.questionText}
                      </div>

                      {turn.userNotes.trim() ? (
                        <div className="rounded-xl bg-amber-50/70 px-3.5 py-2 text-xs text-amber-900 border border-amber-200/60">
                          <strong>Prep notes:</strong> {turn.userNotes}
                        </div>
                      ) : null}

                      {turn.audioPath ? (
                        <audio
                          controls
                          preload="none"
                          src={`/api/speaking/audio/${turn.id}`}
                          className="w-full h-9"
                        />
                      ) : null}

                      <div className="whitespace-pre-wrap text-[15px] leading-7 text-slate-800 pt-1">
                        {segments.map((seg, idx) => {
                          if (seg.type === "text") {
                            return <span key={idx}>{seg.text}</span>;
                          }
                          const meta = CATEGORY_META[seg.category];
                          const isSelected = selectedKey === seg.key;
                          return (
                            <button
                              key={seg.key}
                              type="button"
                              onClick={() => focusCard(seg.key)}
                              className={`inline text-left rounded px-0.5 transition-all cursor-pointer ${
                                isSelected
                                  ? meta.activeHighlightClass
                                  : meta.highlightClass
                              }`}
                            >
                              {seg.text}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Annotation Cards */}
              {evaluation ? (
                <div className="lg:col-span-5 space-y-3 lg:max-h-[820px] lg:overflow-y-auto lg:pr-1">
                  {orderedCards.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 text-center">
                      No annotations in this category.
                    </div>
                  ) : (
                    orderedCards.map(
                      ({ key, part, turnIndex, annotation, matchedInText }) => {
                        const meta = CATEGORY_META[annotation.category];
                        const isSelected = selectedKey === key;
                        return (
                          <div
                            key={key}
                            ref={(el) => {
                              cardRefs.current[key] = el;
                            }}
                            onClick={() => setSelectedKey(key)}
                            className={`rounded-2xl border bg-white p-4 shadow-xs transition-all cursor-pointer space-y-2.5 ${
                              isSelected ? meta.borderClass : "border-slate-200"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                <span className="text-[11px] font-medium text-slate-500">
                                  Part {part} · Turn #{turnIndex + 1}
                                </span>
                              </div>
                              {!matchedInText ? (
                                <span className="text-[11px] text-slate-400">
                                  General note
                                </span>
                              ) : null}
                            </div>

                            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs italic text-slate-700 border border-slate-200/70">
                              “{annotation.quote}”
                            </div>

                            <p className="text-xs leading-relaxed text-slate-700">
                              <strong className="text-slate-900">
                                {annotation.category === "strength"
                                  ? "Why it works: "
                                  : "Issue: "}
                              </strong>
                              {annotation.issue}
                            </p>

                            <div className="rounded-lg bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 border border-emerald-200/60">
                              <strong className="text-emerald-800">
                                {annotation.category === "strength"
                                  ? "Note: "
                                  : "Natural spoken fix: "}
                              </strong>
                              {annotation.suggestion}
                            </div>

                            <div className="flex items-start gap-1.5 text-[11px] text-slate-500">
                              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-500 mt-0.5" />
                              <span>{annotation.ruleOrTip}</span>
                            </div>
                          </div>
                        );
                      }
                    )
                  )}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Tab 2: Band 8+ Spoken Upgrades */}
        {activeTab === "upgrades" && evaluation ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>
                These Band 8.0–8.5 spoken versions keep <strong>your real stories and ideas</strong> while upgrading phrasing to natural conversational English.
              </span>
            </div>

            {evaluation.payload.turnUpgrades.map((u, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                    Part {u.part} · Turn #{u.turnIndex + 1}
                  </span>
                  <span className="text-xs font-medium text-slate-700">
                    {u.question}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      What You Said
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
                      {u.originalTranscript}
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                      Band 8+ Spoken Upgrade
                    </div>
                    <p className="text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
                      {u.naturalBand8Spoken}
                    </p>
                  </div>
                </div>

                {u.keyUpgrades.length > 0 ? (
                  <div className="border-t border-slate-100 pt-3">
                    <div className="mb-1.5 text-xs font-semibold text-slate-700">
                      Key Spoken Upgrades:
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600">
                      {u.keyUpgrades.map((k, kIdx) => (
                        <li key={kIdx} className="flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{k}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {/* Tab 3: Action Plan & Vocabulary */}
        {activeTab === "action_plan" && evaluation ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Top Priorities for Your Next Speaking Session
              </h3>
              <ol className="space-y-2.5">
                {evaluation.payload.topPriorities.map((prio, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-800"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{prio}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Natural Spoken Vocabulary &amp; Idioms
              </h3>
              {evaluation.payload.vocabularyUpgrades.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No specific vocabulary swaps listed for this session.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                          You said
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                          Band 8+ Spoken Phrase
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                          Example
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {evaluation.payload.vocabularyUpgrades.map((v, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-2.5 text-rose-700 font-medium">
                            {v.used}
                          </td>
                          <td className="px-3 py-2.5 text-emerald-700 font-semibold">
                            <span className="inline-flex items-center gap-1">
                              <ArrowRight className="h-3 w-3 text-slate-400" />
                              {v.better}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 text-xs leading-relaxed">
                            {v.context}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
