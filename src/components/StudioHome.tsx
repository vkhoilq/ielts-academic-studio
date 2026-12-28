"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Highlighter,
  Mic,
  Newspaper,
  PenLine,
  Sparkles,
  Volume2,
} from "lucide-react";
import type {
  ReadAloudAttemptSummary,
  ReadingAttemptSummary,
  SpeakingSessionSummary,
  SubmissionSummary,
} from "@/lib/types";
import { BandBadge } from "./BandBadge";

interface HealthSummary {
  llm?: {
    configured: boolean;
    model: string;
    stt?: { configured: boolean; model: string };
    tts?: { configured: boolean; model: string };
    audioEval?: { configured: boolean; mode: string; model: string };
  };
}

export function StudioHome() {
  const [writingItems, setWritingItems] = useState<SubmissionSummary[]>([]);
  const [speakingItems, setSpeakingItems] = useState<SpeakingSessionSummary[]>(
    []
  );
  const [readAloudItems, setReadAloudItems] = useState<
    ReadAloudAttemptSummary[]
  >([]);
  const [readingItems, setReadingItems] = useState<ReadingAttemptSummary[]>([]);
  const [writingAvg, setWritingAvg] = useState<number | null>(null);
  const [speakingAvg, setSpeakingAvg] = useState<number | null>(null);
  const [readingAvg, setReadingAvg] = useState<number | null>(null);
  const [health, setHealth] = useState<HealthSummary | null>(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/submissions?limit=5").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/speaking/sessions?limit=5").then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/speaking/read-aloud/attempts?limit=5").then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/reading/attempts?limit=5").then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/health").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([wData, sData, raData, rData, hData]) => {
        if (wData) {
          setWritingItems(wData.submissions ?? []);
          setWritingAvg(wData.stats?.averageBand ?? null);
        }
        if (sData) {
          setSpeakingItems(sData.sessions ?? []);
          setSpeakingAvg(sData.stats?.averageBand ?? null);
        }
        if (raData) {
          setReadAloudItems(raData.attempts ?? []);
        }
        if (rData) {
          setReadingItems(rData.attempts ?? []);
          setReadingAvg(rData.stats?.averageBand ?? null);
        }
        if (hData) setHealth(hData);
      })
      .catch(() => {});
  }, []);

  const recentCombined = useMemo(() => {
    const items: Array<{
      key: string;
      kind: "writing" | "speaking" | "reading";
      title: string;
      meta: string;
      band: number | null;
      href: string;
      createdAt: string;
    }> = [];

    for (const w of writingItems) {
      items.push({
        key: `w-${w.id}`,
        kind: "writing",
        title: w.promptText,
        meta: `${w.taskType === "task1" ? "Task 1" : "Task 2"} · ${w.wordCount} words`,
        band: w.overallBand,
        href: `/submissions/${w.id}`,
        createdAt: w.createdAt,
      });
    }

    for (const s of speakingItems) {
      items.push({
        key: `s-${s.id}`,
        kind: "speaking",
        title: s.titlePreview,
        meta: `${s.mode === "full" ? "Full Mock" : s.mode.toUpperCase()} · ${s.turnCount} turns · ${s.avgWpm} WPM`,
        band: s.overallBand,
        href: `/speaking/sessions/${s.id}`,
        createdAt: s.createdAt,
      });
    }

    for (const ra of readAloudItems) {
      items.push({
        key: `ra-${ra.id}`,
        kind: "speaking",
        title: ra.title,
        meta: `Read-Aloud · ${ra.accuracyPercent}% match · ${ra.wpm} WPM`,
        band: ra.pronunciationBand,
        href: `/speaking/read-aloud/${ra.id}`,
        createdAt: ra.createdAt,
      });
    }

    for (const r of readingItems) {
      items.push({
        key: `r-${r.id}`,
        kind: "reading",
        title: r.title,
        meta: `${r.mode === "full" ? "Full Mock" : r.mode === "drill" ? "Type Drill" : "Single Passage"} · ${r.rawScore}/${r.totalQuestions}`,
        band: r.estimatedBand,
        href: `/reading/attempts/${r.id}`,
        createdAt: r.createdAt,
      });
    }

    items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return items.slice(0, 6);
  }, [writingItems, speakingItems, readAloudItems, readingItems]);

  const llm = health?.llm;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {/* Header */}
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Academic IELTS Personal Trainer
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Choose Your Practice Mode
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Train <strong>Academic Writing</strong>, <strong>Speaking</strong>,
            and <strong>Reading</strong> with calibrated IELTS band scoring,
            evidence-linked explanations, audio replay, and Band 8+ upgrades.
          </p>
        </div>

        <Link
          href="/history"
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50"
        >
          <History className="h-4 w-4 text-slate-500" />
          View Full History
        </Link>
      </section>

      {/* Three Skill Cards */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Writing Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <PenLine className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Academic Writing
                  </h2>
                  <p className="text-xs text-slate-500">
                    Task 1 Reports &amp; Task 2 Essays
                  </p>
                </div>
              </div>
              {writingAvg !== null ? (
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-500">
                    Avg
                  </div>
                  <BandBadge score={writingAvg} size="sm" />
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-indigo-600" />
                  Task 2 · Essay (40m · 250+ words)
                </div>
                <p>Opinion, Discussion, Adv/Disadv, Problem/Solution</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <BarChart3 className="h-3.5 w-3.5 text-indigo-600" />
                  Task 1 · Chart / Table (20m · 150+ words)
                </div>
                <p>SVG charts, inline annotations &amp; Band 8+ rewrites</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <Link
              href="/writing?task=task2"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
            >
              Task 2 Essay
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/writing?task=task1"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Task 1 Report
            </Link>
          </div>
        </div>

        {/* Speaking Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <Mic className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Academic Speaking
                  </h2>
                  <p className="text-xs text-slate-500">
                    Parts 1, 2 &amp; 3 with Audio Replay
                  </p>
                </div>
              </div>
              {speakingAvg !== null ? (
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-500">
                    Avg
                  </div>
                  <BandBadge score={speakingAvg} size="sm" />
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                  Full Mock (Parts 1–3)
                </div>
                <p>Interview + Cue Card (60s prep) + adaptive Part 3</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-emerald-600" />
                  Pronunciation &amp; WPM Analysis
                </div>
                <p>Replay recordings with Band 8+ spoken upgrades</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <Link
              href="/speaking?mode=full"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              Full Speaking Mock
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/speaking?mode=part2"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Part 2 Cue Card
            </Link>
            <Link
              href="/speaking/read-aloud"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Newspaper className="h-3.5 w-3.5" />
              News Read-Aloud
            </Link>
          </div>
        </div>

        {/* Reading Card */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
                  <BookOpen className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Academic Reading
                  </h2>
                  <p className="text-xs text-slate-500">
                    Single Passages, Full 40Q &amp; Drills
                  </p>
                </div>
              </div>
              {readingAvg !== null ? (
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-500">
                    Avg
                  </div>
                  <BandBadge score={readingAvg} size="sm" />
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Highlighter className="h-3.5 w-3.5 text-amber-600" />
                  Exam Split-Pane + Text Highlighter
                </div>
                <p>TFNG, Matching Headings, MCQ &amp; Gap Completion</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 border border-slate-100 space-y-1">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-amber-600" />
                  Instant Band &amp; Evidence Jump
                </div>
                <p>Click any question to locate exact passage evidence</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <Link
              href="/reading?mode=single"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700"
            >
              Single Passage (20m)
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/reading?mode=full"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Full Mock (40Q)
            </Link>
          </div>
        </div>
      </section>

      {/* Active AI Engines & Recent Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Recent Practice Sessions
            </h3>
            <Link
              href="/history"
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              See all →
            </Link>
          </div>

          {recentCombined.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
              No completed sessions yet. Pick Writing, Speaking, or Reading
              above to start!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentCombined.map((item) => (
                <Link
                  key={item.key}
                  href={item.href}
                  className="flex items-center justify-between gap-4 py-3 hover:bg-slate-50/80 rounded-xl px-2 -mx-2 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          item.kind === "writing"
                            ? "bg-indigo-50 text-indigo-700"
                            : item.kind === "speaking"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {item.kind === "writing"
                          ? "Writing"
                          : item.kind === "speaking"
                            ? "Speaking"
                            : "Reading"}
                      </span>
                      <span className="text-xs text-slate-500 truncate">
                        {item.meta}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {item.title}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {item.band !== null ? (
                      <BandBadge score={item.band} size="sm" />
                    ) : (
                      <span className="text-xs text-amber-700 font-medium">
                        Unscored
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Configured AI Pipeline
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="font-medium text-slate-600">Text &amp; Grader</span>
              <span className="font-mono font-semibold text-slate-900 truncate max-w-[160px]">
                {llm?.configured ? llm.model : "Not configured"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="font-medium text-slate-600">Speech-to-Text</span>
              <span className="font-mono font-semibold text-slate-900 truncate max-w-[160px]">
                {llm?.stt?.configured ? llm.stt.model : "Browser fallback"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="font-medium text-slate-600">Examiner Voice</span>
              <span className="font-mono font-semibold text-slate-900 truncate max-w-[160px]">
                {llm?.tts?.configured ? llm.tts.model : "Browser speech"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="font-medium text-slate-600">Pronunciation</span>
              <span className="font-mono font-semibold text-slate-900 truncate max-w-[160px]">
                {llm?.audioEval?.configured
                  ? llm.audioEval.model
                  : "Transcript-inferred"}
              </span>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Each service can be tuned independently in <code>.env.local</code>.
          </p>
        </div>
      </section>
    </div>
  );
}
