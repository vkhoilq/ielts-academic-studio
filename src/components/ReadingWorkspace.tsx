"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Clock,
  Eraser,
  Flag,
  Highlighter,
  Loader2,
  Pause,
  Play,
  PlusCircle,
  Send,
  Sparkles,
} from "lucide-react";
import { resolveTextAnnotations } from "@/lib/annotations";
import { countWords, formatDuration } from "@/lib/ielts";
import {
  READING_QUESTION_TYPE_LABELS,
  READING_THEMES,
} from "@/lib/reading";
import type {
  ReadingHighlight,
  ReadingMode,
  ReadingPublicQuestion,
  ReadingQuestionType,
  ReadingTestPublic,
} from "@/lib/types";

const READING_DRAFT_PREFIX = "ielts-reading-draft:";

const HIGHLIGHT_STYLES: Record<ReadingHighlight["color"], string> = {
  yellow: "bg-yellow-200/80 border-b-2 border-yellow-400",
  green: "bg-emerald-200/75 border-b-2 border-emerald-400",
  pink: "bg-pink-200/75 border-b-2 border-pink-400",
};

export function ReadingWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const modeParam = searchParams.get("mode");
  const retakeTestId = searchParams.get("retakeTestId");
  const parentAttemptId = searchParams.get("parentAttemptId");

  const initialMode: ReadingMode =
    modeParam === "full" || modeParam === "drill" ? modeParam : "single";

  const [mode, setMode] = useState<ReadingMode>(initialMode);
  const [theme, setTheme] = useState<string>("");
  const [drillType, setDrillType] = useState<ReadingQuestionType>("tfng");

  const [test, setTest] = useState<ReadingTestPublic | null>(null);
  const [activePassageNum, setActivePassageNum] = useState<number>(1);
  const [mobilePane, setMobilePane] = useState<"passage" | "questions">("passage");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [highlights, setHighlights] = useState<ReadingHighlight[]>([]);
  const [highlightColor, setHighlightColor] =
    useState<ReadingHighlight["color"]>("yellow");
  const [pendingSelection, setPendingSelection] = useState<{
    paragraphLabel: string;
    quote: string;
  } | null>(null);

  // Timer
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);

  // Custom Passage drawer
  const [showCustomForm, setShowCustomForm] = useState<boolean>(false);
  const [customTitle, setCustomTitle] = useState<string>("");
  const [customTheme, setCustomTheme] = useState<string>("");
  const [customPassageText, setCustomPassageText] = useState<string>("");
  const [customQuestionCount, setCustomQuestionCount] = useState<number>(10);
  const [customDrillType, setCustomDrillType] = useState<string>("");

  const [generating, setGenerating] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [loadingRetake, setLoadingRetake] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const retakeLoadedRef = useRef(false);
  const questionRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Load retake test if ?retakeTestId=...
  useEffect(() => {
    if (!retakeTestId || retakeLoadedRef.current) return;
    retakeLoadedRef.current = true;
    setLoadingRetake(true);
    fetch(`/api/reading/tests/${retakeTestId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load test.");
        const loaded = data.test as ReadingTestPublic;
        setTest(loaded);
        setMode(loaded.mode);
        setActivePassageNum(1);
        setAnswers({});
        setFlagged({});
        setHighlights([]);
        setElapsedSeconds(0);
        setTimerRunning(true);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load test.");
      })
      .finally(() => setLoadingRetake(false));
  }, [retakeTestId]);

  // Restore / persist local draft
  useEffect(() => {
    if (!test) return;
    window.localStorage.setItem(
      `${READING_DRAFT_PREFIX}${test.id}`,
      JSON.stringify({ answers, flagged, highlights })
    );
  }, [test, answers, flagged, highlights]);

  useEffect(() => {
    if (!timerRunning) return;
    const t = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [timerRunning]);

  // Track text selections on touch devices so mobile users can tap "Highlight"
  useEffect(() => {
    const onSelectionChange = () => {
      const sel = window.getSelection();
      const quote = sel?.toString().trim() ?? "";
      if (!quote || quote.length < 2 || !sel?.anchorNode) {
        setPendingSelection(null);
        return;
      }
      const el =
        sel.anchorNode instanceof Element
          ? sel.anchorNode
          : sel.anchorNode.parentElement;
      const paraEl = el?.closest("[data-para-label]");
      const label = paraEl?.getAttribute("data-para-label");
      if (label) {
        setPendingSelection({ paragraphLabel: label, quote });
      } else {
        setPendingSelection(null);
      }
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", onSelectionChange);
    };
  }, []);

  const targetSeconds = useMemo(() => {
    const activeMode = test?.mode ?? mode;
    if (activeMode === "full") return 60 * 60;
    if (activeMode === "drill") return 12 * 60;
    return 20 * 60;
  }, [test, mode]);

  async function handleGenerateTest(overrideMode?: ReadingMode) {
    const activeMode = overrideMode ?? mode;
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/reading/tests/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: activeMode,
          theme: theme || undefined,
          drillType: activeMode === "drill" ? drillType : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate reading test.");
      }

      const generated = data.test as ReadingTestPublic;
      setTest(generated);
      setMode(generated.mode);
      setActivePassageNum(1);
      setAnswers({});
      setFlagged({});
      setHighlights([]);
      setElapsedSeconds(0);
      setTimerRunning(true);
      setShowCustomForm(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to generate reading test."
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleCreateCustomTest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/reading/tests/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: customTitle,
          theme: customTheme.trim() || "Custom Passage",
          passageText: customPassageText,
          questionCount: customQuestionCount,
          drillType: customDrillType || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate questions for passage.");
      }
      const created = data.test as ReadingTestPublic;
      setTest(created);
      setMode(created.mode);
      setActivePassageNum(1);
      setAnswers({});
      setFlagged({});
      setHighlights([]);
      setElapsedSeconds(0);
      setTimerRunning(true);
      setShowCustomForm(false);
      setCustomTitle("");
      setCustomTheme("");
      setCustomPassageText("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to build custom reading test."
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleSubmit() {
    if (!test) return;
    setError(null);
    setSubmitting(true);
    setTimerRunning(false);

    try {
      const res = await fetch("/api/reading/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          testId: test.id,
          parentAttemptId: parentAttemptId ?? null,
          answers,
          highlights,
          durationSeconds: elapsedSeconds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to grade reading test.");
      }
      window.localStorage.removeItem(`${READING_DRAFT_PREFIX}${test.id}`);
      router.push(`/reading/attempts/${data.attemptId}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit reading test."
      );
      setSubmitting(false);
    }
  }

  function applyHighlight(paragraphLabel: string, quote: string) {
    setHighlights((prev) => [
      ...prev,
      {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        passageNumber: activePassageNum,
        paragraphLabel,
        quote,
        color: highlightColor,
      },
    ]);
    setPendingSelection(null);
    window.getSelection()?.removeAllRanges();
  }

  function handleHighlightSelection(paragraphLabel: string) {
    const sel = window.getSelection();
    const quote = sel?.toString().trim() ?? "";
    if (!quote || quote.length < 2) return;
    applyHighlight(paragraphLabel, quote);
  }

  function removeHighlight(id: string) {
    setHighlights((prev) => prev.filter((h) => h.id !== id));
  }

  function jumpToQuestion(q: ReadingPublicQuestion) {
    setMobilePane("questions");
    if (q.passageNumber !== activePassageNum) {
      setActivePassageNum(q.passageNumber);
    }
    setTimeout(() => {
      questionRefs.current[q.questionNumber]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 60);
  }

  const activePassage = useMemo(
    () =>
      test?.passages.find((p) => p.passageNumber === activePassageNum) ??
      test?.passages[0] ??
      null,
    [test, activePassageNum]
  );

  const activeQuestions = useMemo(
    () =>
      (test?.questions ?? []).filter(
        (q) => q.passageNumber === (activePassage?.passageNumber ?? 1)
      ),
    [test, activePassage]
  );

  // Group consecutive questions sharing identical instruction text
  const questionGroups = useMemo(() => {
    const groups: Array<{
      instruction: string;
      items: ReadingPublicQuestion[];
    }> = [];
    for (const q of activeQuestions) {
      const last = groups[groups.length - 1];
      if (last && last.instruction === q.instruction) {
        last.items.push(q);
      } else {
        groups.push({ instruction: q.instruction, items: [q] });
      }
    }
    return groups;
  }, [activeQuestions]);

  const answeredCount = useMemo(
    () =>
      (test?.questions ?? []).filter(
        (q) => (answers[String(q.questionNumber)] ?? "").trim().length > 0
      ).length,
    [test, answers]
  );

  const remaining = targetSeconds - elapsedSeconds;
  const displayedClock =
    remaining >= 0
      ? formatDuration(remaining)
      : `-${formatDuration(Math.abs(remaining))}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-5">
      {/* Control Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <div className="flex flex-wrap sm:inline-flex gap-1 rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
              {(
                [
                  { id: "single", label: "Single Passage (20m)" },
                  { id: "full", label: "Full Mock · 3 Passages (60m)" },
                  { id: "drill", label: "Type Drill" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`flex-1 sm:flex-none rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors text-center ${
                    mode === m.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {mode === "drill" ? (
              <select
                value={drillType}
                onChange={(e) =>
                  setDrillType(e.target.value as ReadingQuestionType)
                }
                aria-label="Question type drill"
                className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                {(
                  Object.entries(READING_QUESTION_TYPE_LABELS) as Array<
                    [ReadingQuestionType, string]
                  >
                ).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            ) : null}

            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              aria-label="Reading theme"
              className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Any theme</option>
              {READING_THEMES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <PlusCircle className="h-4 w-4" />
              Paste Custom Passage
            </button>

            <button
              type="button"
              disabled={generating || submitting}
              onClick={() => handleGenerateTest()}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate New Reading
                </>
              )}
            </button>
          </div>
        </div>

        {/* Custom Passage Drawer */}
        {showCustomForm ? (
          <form
            onSubmit={handleCreateCustomTest}
            className="mt-4 border-t border-slate-200 pt-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Passage Title
                </label>
                <input
                  type="text"
                  required
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g. Cambridge 18 — Urban Farming"
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Questions to Generate
                </label>
                <select
                  value={customQuestionCount}
                  onChange={(e) =>
                    setCustomQuestionCount(Number(e.target.value))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                >
                  {[6, 8, 10, 13].map((n) => (
                    <option key={n} value={n}>
                      {n} questions
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Question Focus (optional)
                </label>
                <select
                  value={customDrillType}
                  onChange={(e) => setCustomDrillType(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                >
                  <option value="">Mixed IELTS types</option>
                  {(
                    Object.entries(READING_QUESTION_TYPE_LABELS) as Array<
                      [ReadingQuestionType, string]
                    >
                  ).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Paste Passage Text (separate paragraphs with a blank line;
                optional A. / B. labels)
              </label>
              <textarea
                rows={6}
                required
                value={customPassageText}
                onChange={(e) => setCustomPassageText(e.target.value)}
                placeholder="Paste your Academic Reading passage here..."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <input
                type="text"
                value={customTheme}
                onChange={(e) => setCustomTheme(e.target.value)}
                placeholder="Theme tag (optional)"
                className="w-full sm:w-56 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCustomForm(false)}
                  className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {generating
                    ? "Generating Questions…"
                    : "Create Reading Test"}
                </button>
              </div>
            </div>
          </form>
        ) : null}
      </section>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <div>{error}</div>
        </div>
      ) : null}

      {loadingRetake ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-24 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading reading test…
        </div>
      ) : !test || !activePassage ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="mx-auto max-w-lg space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <BookOpen className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-semibold text-slate-900">
              IELTS Academic Reading Simulator
            </h1>
            <p className="text-sm text-slate-600">
              Practice with an authentic split-screen passage highlighter,
              True/False/Not Given, Matching Headings, and Gap Completion—or
              paste your own passage to generate custom IELTS questions.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => {
                  setMode("single");
                  handleGenerateTest("single");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                Start Single Passage (20m)
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => {
                  setMode("full");
                  handleGenerateTest("full");
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                Full Mock Test (3 Passages · 60m)
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Exam Top Status & Passage Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              {test.passages.map((p) => (
                <button
                  key={p.passageNumber}
                  type="button"
                  onClick={() => setActivePassageNum(p.passageNumber)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    activePassage.passageNumber === p.passageNumber
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  Passage {p.passageNumber}
                </button>
              ))}
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                {test.theme}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {answeredCount} / {test.totalQuestions} answered
              </span>

              <div
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold ${
                  remaining < 0
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-white text-slate-800"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {displayedClock}
              </div>

              <button
                type="button"
                onClick={() => setTimerRunning((p) => !p)}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                title={timerRunning ? "Pause timer" : "Resume timer"}
              >
                {timerRunning ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Mobile Passage / Questions Switcher */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 p-1 lg:hidden sticky top-[98px] z-20 backdrop-blur">
            <button
              type="button"
              onClick={() => setMobilePane("passage")}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                mobilePane === "passage"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Passage {activePassage.passageNumber}
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("questions")}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                mobilePane === "questions"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Questions ({answeredCount}/{test.totalQuestions})
            </button>
          </div>

          {/* Split-Screen Passage + Questions */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Passage */}
            <div
              className={`${
                mobilePane === "passage" ? "flex" : "hidden lg:flex"
              } lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-xs flex-col lg:max-h-[72vh]`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 sm:px-5 py-3">
                <div className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                  <Highlighter className="h-3.5 w-3.5 text-amber-600" />
                  <span>Select text to highlight</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {pendingSelection ? (
                    <button
                      type="button"
                      onClick={() =>
                        applyHighlight(
                          pendingSelection.paragraphLabel,
                          pendingSelection.quote
                        )
                      }
                      className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs hover:bg-amber-700"
                    >
                      Highlight Selection
                    </button>
                  ) : null}
                  {(["yellow", "green", "pink"] as const).map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setHighlightColor(color)}
                      aria-label={`Highlight ${color}`}
                      className={`h-5 w-5 rounded-full border transition-transform ${
                        color === "yellow"
                          ? "bg-yellow-300"
                          : color === "green"
                            ? "bg-emerald-300"
                            : "bg-pink-300"
                      } ${
                        highlightColor === color
                          ? "scale-110 ring-2 ring-slate-900 border-white"
                          : "border-slate-300"
                      }`}
                    />
                  ))}
                  {highlights.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setHighlights([])}
                      className="ml-1 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                      title="Clear all highlights"
                    >
                      <Eraser className="h-3 w-3" />
                      Clear
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="overflow-y-auto p-6 space-y-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 leading-snug">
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
                    const paraHighlights = highlights.filter(
                      (h) =>
                        h.passageNumber === activePassage.passageNumber &&
                        h.paragraphLabel === para.label
                    );
                    const resolved = resolveTextAnnotations(
                      para.text,
                      paraHighlights
                    );

                    const segments: Array<
                      | { type: "text"; text: string }
                      | {
                          type: "hl";
                          id: string;
                          hlId: string;
                          text: string;
                          color: ReadingHighlight["color"];
                        }
                    > = [];
                    let cursor = 0;
                    for (const sp of resolved.spans) {
                      if (sp.start > cursor) {
                        segments.push({
                          type: "text",
                          text: para.text.slice(cursor, sp.start),
                        });
                      }
                      segments.push({
                        type: "hl",
                        id: sp.id,
                        hlId: sp.annotation.id,
                        text: sp.matchedText,
                        color: sp.annotation.color,
                      });
                      cursor = sp.end;
                    }
                    if (cursor < para.text.length) {
                      segments.push({
                        type: "text",
                        text: para.text.slice(cursor),
                      });
                    }

                    return (
                      <div
                        key={para.label}
                        data-para-label={para.label}
                        onMouseUp={() => handleHighlightSelection(para.label)}
                        className="flex gap-3 text-[15px] leading-7 text-slate-800"
                      >
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-700 select-none">
                          {para.label}
                        </span>
                        <p className="flex-1">
                          {segments.map((seg, idx) =>
                            seg.type === "text" ? (
                              <span key={idx}>{seg.text}</span>
                            ) : (
                              <mark
                                key={seg.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  removeHighlight(seg.hlId);
                                }}
                                title="Click to remove highlight"
                                className={`cursor-pointer rounded px-0.5 ${HIGHLIGHT_STYLES[seg.color]}`}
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

            {/* Right: Questions */}
            <div
              className={`${
                mobilePane === "questions" ? "flex" : "hidden lg:flex"
              } lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-xs flex-col lg:max-h-[72vh]`}
            >
              <div className="border-b border-slate-200 bg-slate-50/70 px-4 sm:px-5 py-3 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Passage {activePassage.passageNumber} Questions (
                  {activeQuestions[0]?.questionNumber ?? 1}–
                  {activeQuestions[activeQuestions.length - 1]
                    ?.questionNumber ?? 1}
                  )
                </span>
                <span className="text-xs text-slate-500">
                  Check word limits carefully
                </span>
              </div>

              <div className="overflow-y-auto p-5 space-y-6">
                {questionGroups.map((group, gIdx) => (
                  <div key={gIdx} className="space-y-3">
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 text-xs font-medium text-indigo-950">
                      {group.instruction}
                    </div>

                    <div className="space-y-3">
                      {group.items.map((q) => {
                        const val = answers[String(q.questionNumber)] ?? "";
                        const isFlagged = Boolean(
                          flagged[String(q.questionNumber)]
                        );
                        const wordsUsed = countWords(val);
                        const overLimit =
                          q.wordLimit !== null &&
                          wordsUsed > (q.wordLimit ?? 99);

                        return (
                          <div
                            key={q.questionNumber}
                            ref={(el) => {
                              questionRefs.current[q.questionNumber] = el;
                            }}
                            className={`rounded-xl border p-4 space-y-3 ${
                              isFlagged
                                ? "border-amber-300 bg-amber-50/20"
                                : "border-slate-200 bg-white"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5">
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                                  {q.questionNumber}
                                </span>
                                <p className="text-sm font-medium text-slate-900 leading-relaxed">
                                  {q.prompt}
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setFlagged((prev) => ({
                                    ...prev,
                                    [String(q.questionNumber)]:
                                      !prev[String(q.questionNumber)],
                                  }))
                                }
                                title="Flag for review"
                                className={`rounded-lg p-1.5 transition-colors ${
                                  isFlagged
                                    ? "bg-amber-100 text-amber-700"
                                    : "text-slate-400 hover:bg-slate-100"
                                }`}
                              >
                                <Flag className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {q.type === "summary_completion" ||
                            q.type === "short_answer" ? (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  value={val}
                                  onChange={(e) =>
                                    setAnswers((prev) => ({
                                      ...prev,
                                      [String(q.questionNumber)]:
                                        e.target.value,
                                    }))
                                  }
                                  placeholder={
                                    q.wordLimit
                                      ? `Type up to ${q.wordLimit} word(s) from passage...`
                                      : "Type exact word(s) from passage..."
                                  }
                                  className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                                    overLimit
                                      ? "border-rose-400 bg-rose-50 text-rose-900"
                                      : "border-slate-200 focus:border-indigo-500"
                                  }`}
                                />
                                {q.wordLimit ? (
                                  <div
                                    className={`text-[11px] ${
                                      overLimit
                                        ? "text-rose-600 font-semibold"
                                        : "text-slate-400"
                                    }`}
                                  >
                                    {wordsUsed} / {q.wordLimit} max word(s)
                                  </div>
                                ) : null}
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 gap-1.5">
                                {q.options.map((opt) => {
                                  const selected = val === opt;
                                  return (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() =>
                                        setAnswers((prev) => ({
                                          ...prev,
                                          [String(q.questionNumber)]: opt,
                                        }))
                                      }
                                      className={`rounded-lg border px-3 py-2 text-left text-xs sm:text-sm transition-colors ${
                                        selected
                                          ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-900"
                                          : "border-slate-200 bg-slate-50/50 text-slate-700 hover:bg-slate-100"
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Bottom Question Navigator & Submit Bar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {test.questions.map((q) => {
                const isAnswered =
                  (answers[String(q.questionNumber)] ?? "").trim().length > 0;
                const isFlagged = Boolean(flagged[String(q.questionNumber)]);
                return (
                  <button
                    key={q.questionNumber}
                    type="button"
                    onClick={() => jumpToQuestion(q)}
                    className={`relative h-7 min-w-[28px] rounded-lg px-1.5 text-xs font-semibold transition-colors ${
                      isAnswered
                        ? "bg-indigo-600 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {q.questionNumber}
                    {isFlagged ? (
                      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 shrink-0"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Grading…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit Reading Test
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
