"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { resolveTextAnnotations } from "@/lib/annotations";
import { formatDuration } from "@/lib/ielts";
import { READING_QUESTION_TYPE_LABELS } from "@/lib/reading";
import type { ReadingAttemptDetail, ReadingGradedResult } from "@/lib/types";
import { BandBadge, formatBand } from "./BandBadge";

type ResultFilter = "all" | "incorrect" | "correct";

function buildReadingMarkdown(detail: ReadingAttemptDetail): string {
  const { attempt, test } = detail;
  const lines = [
    `# IELTS Academic Reading Review — ${test.title}`,
    `- **Theme:** ${test.theme}`,
    `- **Mode:** ${test.mode} | **Attempt:** #${attempt.attemptNumber}`,
    `- **Score:** **${attempt.rawScore} / ${attempt.totalQuestions}** (Band **${formatBand(attempt.estimatedBand)}**)`,
    `- **Time:** ${formatDuration(attempt.durationSeconds)}`,
    "",
    "## Accuracy by Question Type",
    ...attempt.breakdown.map(
      (b) => `- **${b.label}:** ${b.correct}/${b.total} (${b.accuracyPct}%)`
    ),
    "",
    "## Question-by-Question Review",
    ...attempt.results.flatMap((r) => [
      `### Q${r.questionNumber} [${r.isCorrect ? "CORRECT" : "INCORRECT"}] — ${READING_QUESTION_TYPE_LABELS[r.type]}`,
      `- **Prompt:** ${r.prompt}`,
      `- **Your Answer:** ${r.userAnswer || "(blank)"}`,
      `- **Accepted Answer(s):** ${r.correctAnswers.join(" / ")}`,
      ...(r.evidenceParagraph
        ? [`- **Evidence (Paragraph ${r.evidenceParagraph}):** ${r.evidenceQuote}`]
        : []),
      `- **Explanation:** ${r.explanation}`,
      "",
    ]),
  ];
  return lines.join("\n");
}

export function ReadingReviewView({ detail }: { detail: ReadingAttemptDetail }) {
  const { attempt, test, attempts } = detail;
  const [activePassageNum, setActivePassageNum] = useState<number>(1);
  const [mobilePane, setMobilePane] = useState<"questions" | "passage">(
    "questions"
  );
  const [filter, setFilter] = useState<ResultFilter>("all");
  const [selectedQuestionNum, setSelectedQuestionNum] = useState<number | null>(
    attempt.results[0]?.questionNumber ?? null
  );
  const evidenceRefs = useRef<Record<string, HTMLElement | null>>({});

  const selectedResult = useMemo(
    () =>
      attempt.results.find((r) => r.questionNumber === selectedQuestionNum) ??
      null,
    [attempt.results, selectedQuestionNum]
  );

  const visibleResults = useMemo(() => {
    if (filter === "incorrect") {
      return attempt.results.filter((r) => !r.isCorrect);
    }
    if (filter === "correct") {
      return attempt.results.filter((r) => r.isCorrect);
    }
    return attempt.results;
  }, [attempt.results, filter]);

  const activePassage = useMemo(
    () =>
      test.passages.find((p) => p.passageNumber === activePassageNum) ??
      test.passages[0],
    [test.passages, activePassageNum]
  );

  function locateEvidence(result: ReadingGradedResult) {
    setSelectedQuestionNum(result.questionNumber);
    if (result.evidenceParagraph || result.evidenceQuote.trim()) {
      setMobilePane("passage");
    }
    if (result.passageNumber !== activePassageNum) {
      setActivePassageNum(result.passageNumber);
    }
    setTimeout(() => {
      evidenceRefs.current[`q-${result.questionNumber}`]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 60);
  }

  function handleExportMarkdown() {
    const md = buildReadingMarkdown(detail);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ielts-reading-band-${formatBand(attempt.estimatedBand)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const accuracyPct =
    attempt.totalQuestions > 0
      ? Math.round((attempt.rawScore / attempt.totalQuestions) * 100)
      : 0;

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
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            Reading · {test.mode === "full" ? "Full Mock" : test.mode === "drill" ? "Drill" : "Single Passage"}
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
            {test.theme}
          </span>
          <span className="text-xs text-slate-500">
            {new Date(attempt.createdAt).toLocaleString()}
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
            href={`/reading?retakeTestId=${test.id}&parentAttemptId=${attempt.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retake Same Test
          </Link>
        </div>
      </div>

      {/* Attempt Switcher */}
      {attempts.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
          <span className="font-semibold text-slate-600">
            Attempts on this test:
          </span>
          {attempts.map((a) => {
            const isCurrent = a.id === attempt.id;
            return (
              <Link
                key={a.id}
                href={`/reading/attempts/${a.id}`}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition-colors ${
                  isCurrent
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span>Attempt #{a.attemptNumber}</span>
                <span className="font-mono font-bold">
                  {a.rawScore}/{a.totalQuestions} ({formatBand(a.estimatedBand)})
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {/* Scorecard Hero */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-5">
            <div className="flex flex-col items-center">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                {test.totalQuestions === 40 ? "Reading Band" : "Est. Band"}
              </span>
              <BandBadge score={attempt.estimatedBand} size="lg" />
            </div>

            <div className="space-y-1">
              <h1 className="text-lg font-semibold text-slate-900">
                {test.title}
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span>
                  Score:{" "}
                  <strong className="text-slate-900">
                    {attempt.rawScore} / {attempt.totalQuestions} ({accuracyPct}
                    %)
                  </strong>
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {formatDuration(attempt.durationSeconds)}
                </span>
                <span>·</span>
                <span>Attempt #{attempt.attemptNumber}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Accuracy by Question Type */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {attempt.breakdown.map((b) => (
            <div
              key={b.type}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-800 truncate">
                  {b.label}
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {b.correct}/{b.total}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full ${
                    b.accuracyPct >= 75
                      ? "bg-emerald-500"
                      : b.accuracyPct >= 50
                        ? "bg-amber-500"
                        : "bg-rose-500"
                  }`}
                  style={{ width: `${b.accuracyPct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Mobile Questions / Passage Switcher */}
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 p-1 lg:hidden sticky top-[98px] z-20 backdrop-blur">
        <button
          type="button"
          onClick={() => setMobilePane("questions")}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
            mobilePane === "questions"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600"
          }`}
        >
          Answers ({attempt.rawScore}/{attempt.totalQuestions})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("passage")}
          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
            mobilePane === "passage"
              ? "bg-white text-slate-900 shadow-xs"
              : "text-slate-600"
          }`}
        >
          Passage {activePassage.passageNumber} Evidence
        </button>
      </div>

      {/* Split Evidence Review */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Passage with Evidence Highlight */}
        <div
          className={`${
            mobilePane === "passage" ? "flex" : "hidden lg:flex"
          } lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-xs flex-col lg:max-h-[75vh]`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {test.passages.map((p) => (
                <button
                  key={p.passageNumber}
                  type="button"
                  onClick={() => setActivePassageNum(p.passageNumber)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                    activePassage.passageNumber === p.passageNumber
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Passage {p.passageNumber}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-500">
              Click any question to locate evidence
            </span>
          </div>

          <div className="overflow-y-auto p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {activePassage.title}
              </h2>
              {activePassage.subtitle ? (
                <p className="mt-1 text-sm italic text-slate-600">
                  {activePassage.subtitle}
                </p>
              ) : null}
            </div>

            <div className="space-y-4">
              {activePassage.paragraphs.map((para) => {
                const quoteToHighlight =
                  selectedResult &&
                  selectedResult.passageNumber === activePassage.passageNumber &&
                  selectedResult.evidenceQuote.trim().length > 0 &&
                  (!selectedResult.evidenceParagraph ||
                    selectedResult.evidenceParagraph.toUpperCase() ===
                      para.label.toUpperCase())
                    ? [
                        {
                          id: `ev-${selectedResult.questionNumber}`,
                          quote: selectedResult.evidenceQuote,
                        },
                      ]
                    : [];

                const resolved = resolveTextAnnotations(
                  para.text,
                  quoteToHighlight
                );
                const segments: Array<
                  | { type: "text"; text: string }
                  | { type: "ev"; text: string }
                > = [];
                let cursor = 0;
                for (const sp of resolved.spans) {
                  if (sp.start > cursor) {
                    segments.push({
                      type: "text",
                      text: para.text.slice(cursor, sp.start),
                    });
                  }
                  segments.push({ type: "ev", text: sp.matchedText });
                  cursor = sp.end;
                }
                if (cursor < para.text.length) {
                  segments.push({
                    type: "text",
                    text: para.text.slice(cursor),
                  });
                }

                const isParaTarget =
                  selectedResult &&
                  selectedResult.passageNumber === activePassage.passageNumber &&
                  selectedResult.evidenceParagraph.toUpperCase() ===
                    para.label.toUpperCase();

                return (
                  <div
                    key={para.label}
                    ref={(el) => {
                      if (
                        selectedResult &&
                        isParaTarget &&
                        resolved.spans.length === 0
                      ) {
                        evidenceRefs.current[`q-${selectedResult.questionNumber}`] =
                          el;
                      }
                    }}
                    className={`flex gap-3 rounded-xl p-2 -mx-2 text-[15px] leading-7 transition-colors ${
                      isParaTarget ? "bg-amber-50/40" : ""
                    }`}
                  >
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-700">
                      {para.label}
                    </span>
                    <p className="flex-1 text-slate-800">
                      {segments.map((seg, idx) =>
                        seg.type === "text" ? (
                          <span key={idx}>{seg.text}</span>
                        ) : (
                          <mark
                            key={idx}
                            ref={(el) => {
                              if (selectedResult) {
                                evidenceRefs.current[
                                  `q-${selectedResult.questionNumber}`
                                ] = el;
                              }
                            }}
                            className="rounded bg-amber-200 px-1 py-0.5 font-medium text-slate-900 ring-2 ring-amber-400"
                          >
                            {seg.text}
                          </mark>
                        )
                      )}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Question-by-Question Answer Key & Explanations */}
        <div
          className={`${
            mobilePane === "questions" ? "flex" : "hidden lg:flex"
          } lg:col-span-6 space-y-3 lg:max-h-[75vh] flex-col`}
        >
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: `All (${attempt.results.length})` },
                {
                  id: "incorrect",
                  label: `Incorrect (${attempt.results.filter((r) => !r.isCorrect).length})`,
                },
                {
                  id: "correct",
                  label: `Correct (${attempt.results.filter((r) => r.isCorrect).length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  filter === tab.id
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="overflow-y-auto space-y-3 pr-1">
            {visibleResults.map((r) => {
              const isSelected = selectedQuestionNum === r.questionNumber;
              return (
                <div
                  key={r.questionNumber}
                  onClick={() => locateEvidence(r)}
                  className={`rounded-2xl border bg-white p-4 shadow-xs cursor-pointer transition-all space-y-2.5 ${
                    isSelected
                      ? "border-amber-400 ring-2 ring-amber-200"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          r.isCorrect
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {r.isCorrect ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" />
                        )}
                        Q{r.questionNumber}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">
                        {READING_QUESTION_TYPE_LABELS[r.type]}
                      </span>
                    </div>

                    {r.evidenceParagraph ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                        <MapPin className="h-3 w-3" />
                        P{r.passageNumber} · Para {r.evidenceParagraph}
                      </span>
                    ) : null}
                  </div>

                  <p className="text-sm font-medium text-slate-900">
                    {r.prompt}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div
                      className={`rounded-lg border px-3 py-2 ${
                        r.isCorrect
                          ? "border-emerald-200 bg-emerald-50/60 text-emerald-900"
                          : "border-rose-200 bg-rose-50/60 text-rose-900"
                      }`}
                    >
                      <span className="font-semibold">Your answer: </span>
                      <span>{r.userAnswer || "(blank)"}</span>
                      {r.wordLimitExceeded ? (
                        <span className="block text-[11px] font-semibold text-rose-700 mt-0.5">
                          Exceeded word limit
                        </span>
                      ) : null}
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800">
                      <span className="font-semibold">Correct: </span>
                      <span>{r.correctAnswers.join(" / ")}</span>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600">
                    {r.explanation}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
