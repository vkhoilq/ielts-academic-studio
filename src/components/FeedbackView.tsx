"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Download,
  FileDiff,
  Highlighter,
  Lightbulb,
  PenLine,
  Sparkles,
  Target,
} from "lucide-react";
import { resolveAnnotations, type ResolvedAnnotationSpan } from "@/lib/annotations";
import { formatDuration } from "@/lib/ielts";
import type {
  AnnotationCategory,
  CriterionFeedback,
  SubmissionDetail,
} from "@/lib/types";
import { BandBadge, formatBand } from "./BandBadge";
import { TaskChart } from "./TaskChart";

type FeedbackTab = "annotated" | "rewrites" | "action_plan" | "prompt";

const CATEGORY_META: Record<
  AnnotationCategory,
  {
    label: string;
    highlightClass: string;
    activeHighlightClass: string;
    badgeClass: string;
    borderClass: string;
  }
> = {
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
  coherence: {
    label: "Coherence",
    highlightClass: "bg-sky-100/80 border-b-2 border-sky-400 hover:bg-sky-200/70",
    activeHighlightClass: "bg-sky-200 border-b-2 border-sky-600 ring-2 ring-sky-300",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    borderClass: "border-sky-300 ring-2 ring-sky-200",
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
  data,
}: {
  title: string;
  data: CriterionFeedback;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col justify-between space-y-3">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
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

function buildMarkdownExport(detail: SubmissionDetail): string {
  const { submission, topic, evaluation } = detail;
  const p = evaluation.payload;
  const criterion1Title =
    topic.taskType === "task1" ? "Task Achievement" : "Task Response";

  const lines = [
    `# IELTS Academic ${topic.taskType === "task1" ? "Task 1" : "Task 2"} Review`,
    `- **Date:** ${new Date(submission.createdAt).toLocaleString()}`,
    `- **Type:** ${topic.questionType} (${topic.theme})`,
    `- **Attempt:** #${submission.attemptNumber} · **Words:** ${submission.wordCount} · **Time:** ${formatDuration(submission.durationSeconds)}`,
    `- **Overall Band:** **${formatBand(evaluation.overallBand)}** (${criterion1Title}: ${formatBand(evaluation.taTrBand)}, CC: ${formatBand(evaluation.ccBand)}, LR: ${formatBand(evaluation.lrBand)}, GRA: ${formatBand(evaluation.graBand)})`,
    "",
    "## Prompt",
    topic.promptText,
    "",
    "## Examiner Overview",
    p.examinerOverview,
    "",
    "## Top Priorities",
    ...p.topPriorities.map((item, idx) => `${idx + 1}. ${item}`),
    "",
    "## Submitted Essay",
    submission.essayText,
    "",
    "## Detailed Annotations",
    ...p.annotations.map(
      (a) =>
        `- **[${a.category.toUpperCase()}]** \`${a.quote}\`\n  - Issue: ${a.issue}\n  - Better: ${a.suggestion}\n  - Rule: ${a.ruleOrTip}`
    ),
    "",
    "## Band 8+ Paragraph Upgrades",
    ...p.paragraphRewrites.flatMap((r) => [
      `### ${r.label}`,
      `**Original:** ${r.original}`,
      "",
      `**Band 8+ Upgrade:** ${r.upgradedBand8}`,
      "",
      ...(r.keyUpgrades.length > 0
        ? ["**Key Upgrades:**", ...r.keyUpgrades.map((k) => `- ${k}`), ""]
        : []),
    ]),
  ];

  return lines.join("\n");
}

export function FeedbackView({ detail }: { detail: SubmissionDetail }) {
  const [activeTab, setActiveTab] = useState<FeedbackTab>("annotated");
  const [categoryFilter, setCategoryFilter] = useState<
    AnnotationCategory | "all"
  >("all");
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const resolved = useMemo(
    () =>
      resolveAnnotations(
        detail.submission.essayText,
        detail.evaluation.payload.annotations
      ),
    [detail]
  );

  const visibleSpans = useMemo(() => {
    if (categoryFilter === "all") return resolved.spans;
    return resolved.spans.filter(
      (s) => s.annotation.category === categoryFilter
    );
  }, [resolved.spans, categoryFilter]);

  const visibleUnmatched = useMemo(() => {
    if (categoryFilter === "all") return resolved.unmatched;
    return resolved.unmatched.filter(
      (u) => u.annotation.category === categoryFilter
    );
  }, [resolved.unmatched, categoryFilter]);

  const categoryCounts = useMemo(() => {
    const counts: Record<AnnotationCategory | "all", number> = {
      all: 0,
      grammar: 0,
      vocabulary: 0,
      coherence: 0,
      strength: 0,
    };
    const all = [...resolved.spans, ...resolved.unmatched];
    counts.all = all.length;
    for (const item of all) {
      counts[item.annotation.category] += 1;
    }
    return counts;
  }, [resolved]);

  function focusAnnotation(id: string) {
    setSelectedAnnId(id);
    const el = cardRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function handleExportMarkdown() {
    const md = buildMarkdownExport(detail);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ielts-${detail.topic.taskType}-band-${formatBand(
      detail.evaluation.overallBand
    )}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const { submission, topic, evaluation, attempts } = detail;
  const payload = evaluation.payload;
  const criterion1Title =
    topic.taskType === "task1" ? "Task Achievement" : "Task Response";

  // Build segments of essayText split by visible non-overlapping spans
  const essaySegments: Array<
    | { type: "text"; text: string }
    | { type: "span"; span: ResolvedAnnotationSpan }
  > = [];
  let cursor = 0;
  for (const span of visibleSpans) {
    if (span.start > cursor) {
      essaySegments.push({
        type: "text",
        text: submission.essayText.slice(cursor, span.start),
      });
    }
    essaySegments.push({ type: "span", span });
    cursor = span.end;
  }
  if (cursor < submission.essayText.length) {
    essaySegments.push({
      type: "text",
      text: submission.essayText.slice(cursor),
    });
  }

  const orderedCards = [
    ...visibleSpans.map((s) => ({
      id: s.id,
      annotation: s.annotation,
      matchedInText: true,
    })),
    ...visibleUnmatched.map((u) => ({
      id: u.id,
      annotation: u.annotation,
      matchedInText: false,
    })),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      {/* Top Breadcrumb & Actions */}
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
            {topic.taskType === "task1" ? "Academic Task 1" : "Academic Task 2"}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            {topic.questionType}
          </span>
          <span className="text-xs text-slate-500">
            {new Date(submission.createdAt).toLocaleString()} ·{" "}
            {submission.wordCount} words ·{" "}
            {formatDuration(submission.durationSeconds)}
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
            href={`/writing?reviseFrom=${submission.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
          >
            <PenLine className="h-3.5 w-3.5" />
            Revise &amp; Resubmit
          </Link>
        </div>
      </div>

      {/* Attempt Switcher (when revised multiple times) */}
      {attempts.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
          <span className="font-semibold text-slate-600">
            Attempts on this topic:
          </span>
          {attempts.map((a) => {
            const isCurrent = a.id === submission.id;
            return (
              <Link
                key={a.id}
                href={`/submissions/${a.id}`}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                  isCurrent
                    ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>Attempt #{a.attemptNumber}</span>
                <span className="font-mono font-bold">
                  {formatBand(a.overallBand)}
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {/* Scorecard Hero */}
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
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">
                  Attempt #{submission.attemptNumber} · Graded by{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                    {evaluation.modelName}
                  </code>
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-800">
                {payload.examinerOverview}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Official Criteria */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <CriterionCard
            title={criterion1Title}
            data={payload.taskAchievementOrResponse}
          />
          <CriterionCard
            title="Coherence & Cohesion"
            data={payload.coherenceAndCohesion}
          />
          <CriterionCard
            title="Lexical Resource"
            data={payload.lexicalResource}
          />
          <CriterionCard
            title="Grammatical Range & Accuracy"
            data={payload.grammaticalRangeAndAccuracy}
          />
        </div>
      </section>

      {/* Multi-Layer Feedback Tabs */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab("annotated")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === "annotated"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Highlighter className="h-4 w-4" />
            Annotated Essay ({categoryCounts.all})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("rewrites")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === "rewrites"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <FileDiff className="h-4 w-4" />
            Band 8+ Rewrite ({payload.paragraphRewrites.length})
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
          <button
            type="button"
            onClick={() => setActiveTab("prompt")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 sm:px-4 sm:py-2 text-xs sm:text-sm font-semibold transition-colors ${
              activeTab === "prompt"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Prompt{topic.chartSpec ? " & Chart" : ""}
          </button>
        </div>

        {/* Tab 1: Annotated Essay */}
        {activeTab === "annotated" ? (
          <div className="space-y-4">
            {/* Category Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                ["all", "grammar", "vocabulary", "coherence", "strength"] as const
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

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Highlighted Essay */}
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs">
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Your Essay (click any highlight)
                  </h3>
                  <span className="text-xs text-slate-500">
                    {submission.wordCount} words
                  </span>
                </div>

                <div className="whitespace-pre-wrap text-[15px] leading-8 text-slate-800">
                  {essaySegments.map((seg, idx) => {
                    if (seg.type === "text") {
                      return <span key={idx}>{seg.text}</span>;
                    }
                    const meta = CATEGORY_META[seg.span.annotation.category];
                    const isSelected = selectedAnnId === seg.span.id;
                    return (
                      <button
                        key={seg.span.id}
                        type="button"
                        onClick={() => focusAnnotation(seg.span.id)}
                        className={`inline text-left rounded px-0.5 transition-all cursor-pointer ${
                          isSelected
                            ? meta.activeHighlightClass
                            : meta.highlightClass
                        }`}
                      >
                        {seg.span.matchedText}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Annotation Cards */}
              <div className="lg:col-span-5 space-y-3 lg:max-h-[720px] lg:overflow-y-auto lg:pr-1">
                {orderedCards.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500 text-center">
                    No annotations in this category.
                  </div>
                ) : (
                  orderedCards.map(({ id, annotation, matchedInText }) => {
                    const meta = CATEGORY_META[annotation.category];
                    const isSelected = selectedAnnId === id;
                    return (
                      <div
                        key={id}
                        ref={(el) => {
                          cardRefs.current[id] = el;
                        }}
                        onClick={() => setSelectedAnnId(id)}
                        className={`rounded-2xl border bg-white p-4 shadow-xs transition-all cursor-pointer space-y-2.5 ${
                          isSelected ? meta.borderClass : "border-slate-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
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
                              : "Better: "}
                          </strong>
                          {annotation.suggestion}
                        </div>

                        <div className="flex items-start gap-1.5 text-[11px] text-slate-500">
                          <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-500 mt-0.5" />
                          <span>{annotation.ruleOrTip}</span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : null}

        {/* Tab 2: Band 8+ Paragraph Rewrites */}
        {activeTab === "rewrites" ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-900 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>
                These Band 8.0–8.5 rewrites preserve <strong>your own arguments and examples</strong>, upgrading phrasing, cohesion, and grammatical range.
              </span>
            </div>

            {payload.paragraphRewrites.map((para, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
              >
                <div className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                  {para.label}
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Your Original
                    </div>
                    <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
                      {para.original}
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                      Band 8+ Upgrade
                    </div>
                    <p className="text-sm leading-relaxed text-slate-900 whitespace-pre-wrap">
                      {para.upgradedBand8}
                    </p>
                  </div>
                </div>

                {para.keyUpgrades.length > 0 ? (
                  <div className="border-t border-slate-100 pt-3">
                    <div className="mb-1.5 text-xs font-semibold text-slate-700">
                      Key Improvements:
                    </div>
                    <ul className="space-y-1 text-xs text-slate-600">
                      {para.keyUpgrades.map((up, uIdx) => (
                        <li key={uIdx} className="flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{up}</span>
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
        {activeTab === "action_plan" ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Top Priorities for Your Next Essay
              </h3>
              <ol className="space-y-2.5">
                {payload.topPriorities.map((prio, idx) => (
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
                Topic Vocabulary &amp; Collocation Upgrades
              </h3>
              {payload.vocabularyUpgrades.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No specific vocabulary swaps listed for this essay.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                          You wrote
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                          Band 8+ Alternative
                        </th>
                        <th className="px-3 py-2 text-left text-xs font-semibold text-slate-600">
                          Natural Context
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payload.vocabularyUpgrades.map((v, idx) => (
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

        {/* Tab 4: Prompt & Chart Reference */}
        {activeTab === "prompt" ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                {topic.taskType === "task1"
                  ? "Academic Task 1"
                  : "Academic Task 2"}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {topic.questionType}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {topic.theme}
              </span>
            </div>
            <p className="text-[15px] leading-relaxed font-medium text-slate-900 whitespace-pre-line">
              {topic.promptText}
            </p>
            {topic.chartSpec ? <TaskChart spec={topic.chartSpec} /> : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
