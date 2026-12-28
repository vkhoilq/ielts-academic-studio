"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Clock,
  FileText,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  PlusCircle,
  AlertCircle,
  Check,
} from "lucide-react";
import {
  ACADEMIC_THEMES,
  TASK1_CHART_TYPES,
  TASK2_QUESTION_TYPES,
  countWords,
  formatDuration,
} from "@/lib/ielts";
import type { SubmissionDetail, TaskType, TopicRecord } from "@/lib/types";
import { TaskChart } from "./TaskChart";

const DRAFT_KEY_PREFIX = "ielts-draft:";
const ACTIVE_TOPIC_STORAGE_KEY = "ielts-active-topic-id";

export function PracticeWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryTopicId = searchParams.get("topicId");
  const reviseFromId = searchParams.get("reviseFrom");
  const taskParam = searchParams.get("task");

  const [taskType, setTaskType] = useState<TaskType>(
    taskParam === "task1" ? "task1" : "task2"
  );
  const [questionType, setQuestionType] = useState<string>("");
  const [theme, setTheme] = useState<string>("");

  const [topic, setTopic] = useState<TopicRecord | null>(null);
  const [parentSubmissionId, setParentSubmissionId] = useState<string | null>(
    null
  );
  const [essayText, setEssayText] = useState<string>("");
  const [examMode, setExamMode] = useState<boolean>(true);

  // Timer state (tracks elapsed active writing seconds; optional countdown target)
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [countdownMode, setCountdownMode] = useState<boolean>(true);

  // Custom prompt panel
  const [showCustomForm, setShowCustomForm] = useState<boolean>(false);
  const [customPromptText, setCustomPromptText] = useState<string>("");
  const [customTheme, setCustomTheme] = useState<string>("");

  const [generating, setGenerating] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [loadingTopic, setLoadingTopic] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const initializedRef = useRef(false);

  const minWords = (topic?.taskType ?? taskType) === "task1" ? 150 : 250;
  const targetDurationSeconds =
    (topic?.taskType ?? taskType) === "task1" ? 20 * 60 : 40 * 60;
  const wordCount = useMemo(() => countWords(essayText), [essayText]);

  // Load topic from query params (?reviseFrom=... or ?topicId=...) or restore last topic
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    async function loadInitial() {
      if (reviseFromId) {
        setLoadingTopic(true);
        try {
          const res = await fetch(`/api/submissions/${reviseFromId}`);
          if (res.ok) {
            const detail = (await res.json()) as SubmissionDetail;
            setTopic(detail.topic);
            setTaskType(detail.topic.taskType);
            setParentSubmissionId(detail.submission.id);
            setEssayText(detail.submission.essayText);
            setElapsedSeconds(0);
            setTimerRunning(false);
            return;
          }
        } catch {
          // ignore
        } finally {
          setLoadingTopic(false);
        }
      }

      const idToLoad =
        queryTopicId ||
        (typeof window !== "undefined"
          ? window.localStorage.getItem(ACTIVE_TOPIC_STORAGE_KEY)
          : null);

      if (idToLoad) {
        setLoadingTopic(true);
        try {
          const res = await fetch(`/api/topics/${idToLoad}`);
          if (res.ok) {
            const data = (await res.json()) as { topic: TopicRecord };
            setTopic(data.topic);
            setTaskType(data.topic.taskType);
            const savedDraft = window.localStorage.getItem(
              `${DRAFT_KEY_PREFIX}${data.topic.id}`
            );
            if (savedDraft) setEssayText(savedDraft);
          }
        } catch {
          // ignore
        } finally {
          setLoadingTopic(false);
        }
      }
    }

    loadInitial();
  }, [queryTopicId, reviseFromId]);

  // Persist active topic and essay draft in localStorage
  useEffect(() => {
    if (!topic) return;
    window.localStorage.setItem(ACTIVE_TOPIC_STORAGE_KEY, topic.id);
    if (!reviseFromId) {
      window.localStorage.setItem(
        `${DRAFT_KEY_PREFIX}${topic.id}`,
        essayText
      );
    }
  }, [topic, essayText, reviseFromId]);

  // Timer tick
  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning]);

  async function handleGenerateTopic(overrideTask?: TaskType) {
    const activeTask = overrideTask ?? taskType;
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/topics/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType: activeTask,
          questionType: questionType || undefined,
          theme: theme || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate topic.");
      }

      setTopic(data.topic as TopicRecord);
      setParentSubmissionId(null);
      setEssayText("");
      setElapsedSeconds(0);
      setTimerRunning(true);
      setShowCustomForm(false);
      if (reviseFromId || queryTopicId) {
        router.replace("/writing");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate topic.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveCustomPrompt(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch("/api/topics/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskType,
          questionType: "Custom Prompt",
          theme: customTheme.trim() || "General Academic",
          promptText: customPromptText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save custom prompt.");
      }
      setTopic(data.topic as TopicRecord);
      setParentSubmissionId(null);
      setEssayText("");
      setElapsedSeconds(0);
      setTimerRunning(true);
      setShowCustomForm(false);
      setCustomPromptText("");
      setCustomTheme("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save custom prompt."
      );
    }
  }

  async function handleSubmitEssay() {
    if (!topic) return;
    setError(null);
    setSubmitting(true);
    setTimerRunning(false);

    try {
      const res = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topicId: topic.id,
          parentSubmissionId,
          essayText,
          durationSeconds: elapsedSeconds,
          examMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to evaluate essay.");
      }

      window.localStorage.removeItem(`${DRAFT_KEY_PREFIX}${topic.id}`);
      router.push(`/submissions/${data.submissionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit essay.");
      setSubmitting(false);
    }
  }

  function handleEssayChange(value: string) {
    setEssayText(value);
    if (!timerRunning && topic && value.length > 0 && elapsedSeconds === 0) {
      setTimerRunning(true);
    }
  }

  const remaining = targetDurationSeconds - elapsedSeconds;
  const displayedTimer = countdownMode
    ? remaining >= 0
      ? formatDuration(remaining)
      : `-${formatDuration(Math.abs(remaining))}`
    : formatDuration(elapsedSeconds);

  const availableQuestionTypes =
    taskType === "task1" ? TASK1_CHART_TYPES : TASK2_QUESTION_TYPES;

  const wordStatusColor =
    wordCount >= minWords
      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
      : wordCount >= Math.floor(minWords * 0.7)
        ? "text-amber-700 bg-amber-50 border-amber-200"
        : "text-slate-600 bg-slate-100 border-slate-200";

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-5">
      {/* Control Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <div className="grid grid-cols-2 sm:inline-flex gap-1 rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setTaskType("task2");
                  setQuestionType("");
                }}
                className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors text-center ${
                  taskType === "task2"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Task 2 · Essay
              </button>
              <button
                type="button"
                onClick={() => {
                  setTaskType("task1");
                  setQuestionType("");
                }}
                className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors text-center ${
                  taskType === "task1"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Task 1 · Chart / Table
              </button>
            </div>

            <div className="grid grid-cols-1 sm:flex gap-2 w-full sm:w-auto">
              <select
                value={questionType}
                onChange={(e) => setQuestionType(e.target.value)}
                aria-label="Question type"
                className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Any format</option>
                {availableQuestionTypes.map((qt) => (
                  <option key={qt} value={qt}>
                    {qt}
                  </option>
                ))}
              </select>

              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                aria-label="Topic theme"
                className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Any theme</option>
                {ACADEMIC_THEMES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <PlusCircle className="h-4 w-4" />
              Custom Prompt
            </button>

            <button
              type="button"
              disabled={generating || submitting}
              onClick={() => handleGenerateTopic()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60 transition-colors"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Generate New Topic
                </>
              )}
            </button>
          </div>
        </div>

        {/* Custom Prompt Drawer */}
        {showCustomForm ? (
          <form
            onSubmit={handleSaveCustomPrompt}
            className="mt-4 border-t border-slate-200 pt-4 space-y-3"
          >
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="sm:w-64">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Theme (optional)
                </label>
                <input
                  type="text"
                  value={customTheme}
                  onChange={(e) => setCustomTheme(e.target.value)}
                  placeholder="e.g. Cambridge 18 Test 2"
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Paste your IELTS Academic {taskType === "task1" ? "Task 1" : "Task 2"} prompt
                </label>
                <textarea
                  rows={3}
                  required
                  value={customPromptText}
                  onChange={(e) => setCustomPromptText(e.target.value)}
                  placeholder="Paste the exact prompt text here..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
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
                className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Use This Prompt
              </button>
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

      {parentSubmissionId ? (
        <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-800">
          <span>
            <strong>Revision mode:</strong> You are revising a previous attempt
            for this prompt. Your new submission will be tracked as a new
            attempt.
          </span>
          <button
            type="button"
            onClick={() => {
              setParentSubmissionId(null);
              router.replace("/writing");
            }}
            className="text-xs font-semibold underline hover:text-indigo-950"
          >
            Exit revision
          </button>
        </div>
      ) : null}

      {/* Main Split Workspace */}
      {loadingTopic ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-24 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading topic…
        </div>
      ) : !topic ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="mx-auto max-w-lg space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <FileText className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-semibold text-slate-900">
              Ready for an IELTS Academic Writing Session?
            </h1>
            <p className="text-sm text-slate-600">
              Generate an authentic Task 2 essay prompt or a Task 1 data chart /
              table. Write under exam conditions, then receive band-calibrated
              scoring, inline highlights, and Band 8+ rewrites of your own
              ideas.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => {
                  setTaskType("task2");
                  handleGenerateTopic("task2");
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                Start Academic Task 2 (40m)
              </button>
              <button
                type="button"
                disabled={generating}
                onClick={() => {
                  setTaskType("task1");
                  handleGenerateTopic("task1");
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-indigo-600" />
                Start Academic Task 1 (20m)
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Prompt + Chart */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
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

              <div className="rounded-xl bg-slate-50 p-4 border border-slate-200/80">
                <p className="text-[15px] leading-relaxed font-medium text-slate-900 whitespace-pre-line">
                  {topic.promptText}
                </p>
              </div>

              {topic.chartSpec ? <TaskChart spec={topic.chartSpec} /> : null}

              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>
                  Recommended time:{" "}
                  <strong className="text-slate-700">
                    {topic.taskType === "task1" ? "20 minutes" : "40 minutes"}
                  </strong>
                </span>
                <span>
                  Minimum length:{" "}
                  <strong className="text-slate-700">{minWords} words</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Right: Writing Editor */}
          <div className="lg:col-span-7 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${wordStatusColor}`}
                >
                  {wordCount >= minWords ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : null}
                  {wordCount} / {minWords}+ words
                </span>

                <button
                  type="button"
                  onClick={() => setExamMode((prev) => !prev)}
                  title="Exam Mode disables browser spellcheck and autocomplete"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    examMode
                      ? "border-slate-300 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Exam Mode {examMode ? "ON" : "OFF"}
                </button>
              </div>

              {/* Timer Controls */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCountdownMode((prev) => !prev)}
                  title="Click to toggle Countdown vs Elapsed Stopwatch"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold ${
                    countdownMode && remaining < 0
                      ? "border-rose-200 bg-rose-50 text-rose-700"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {displayedTimer}
                </button>
                <button
                  type="button"
                  onClick={() => setTimerRunning((prev) => !prev)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                  title={timerRunning ? "Pause timer" : "Start timer"}
                >
                  {timerRunning ? (
                    <Pause className="h-3.5 w-3.5" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setElapsedSeconds(0);
                  }}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                  title="Reset timer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Textarea */}
            <textarea
              value={essayText}
              onChange={(e) => handleEssayChange(e.target.value)}
              disabled={submitting}
              spellCheck={!examMode}
              autoComplete={examMode ? "off" : "on"}
              autoCorrect={examMode ? "off" : "on"}
              autoCapitalize={examMode ? "off" : "sentences"}
              placeholder={
                topic.taskType === "task1"
                  ? "Write your Academic Task 1 report here...\n\nTip: Include a brief paraphrase of the prompt, a clear Overview paragraph of key trends/comparisons, and 2 body paragraphs with specific data."
                  : "Write your Academic Task 2 essay here...\n\nTip: Aim for a clear thesis in the introduction, 2 well-developed body paragraphs with specific reasoning/examples, and a concise conclusion."
              }
              className="min-h-[280px] sm:min-h-[440px] w-full flex-1 resize-y bg-white p-4 sm:p-5 text-[15px] leading-7 text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:bg-slate-50"
            />

            {/* Footer Submit Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3">
              <div className="text-xs text-slate-500">
                Draft auto-saved locally · Time tracked:{" "}
                <span className="font-mono font-medium text-slate-700">
                  {formatDuration(elapsedSeconds)}
                </span>
              </div>

              <button
                type="button"
                disabled={submitting || wordCount < 10}
                onClick={handleSubmitEssay}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Scoring &amp; Analyzing Essay…
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Submit for IELTS Feedback
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
