"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Loader2,
  Mic,
  Newspaper,
  PenLine,
  Search,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { formatDuration } from "@/lib/ielts";
import type {
  ReadAloudAttemptSummary,
  ReadingAttemptSummary,
  ReadingMode,
  SpeakingMode,
  SpeakingSessionSummary,
  SubmissionSummary,
  TaskType,
} from "@/lib/types";
import { BandBadge, formatBand } from "./BandBadge";

type SkillTab = "all" | "writing" | "speaking" | "read_aloud" | "reading";

interface TrendPoint {
  id: string;
  band: number;
  createdAt: string;
  label: string;
  kind: "writing" | "speaking" | "read_aloud" | "reading";
}

function ScoreTrendChart({ points }: { points: TrendPoint[] }) {
  const ordered = [...points]
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )
    .slice(-20);
  if (ordered.length < 2) return null;

  const width = 680;
  const height = 160;
  const pad = { top: 16, right: 20, bottom: 26, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const minBand = 4;
  const maxBand = 9;
  const yPos = (band: number) =>
    pad.top +
    plotH -
    ((Math.max(minBand, Math.min(maxBand, band)) - minBand) /
      (maxBand - minBand)) *
      plotH;
  const stepX = plotW / (ordered.length - 1);

  const pts = ordered.map((s, idx) => ({
    x: pad.left + idx * stepX,
    y: yPos(s.band),
    band: s.band,
    kind: s.kind,
    label: s.label,
  }));

  const d = pts
    .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <TrendingUp className="h-4 w-4 text-indigo-600" />
          Band Score Trend (last {ordered.length} sessions)
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
            Writing
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            Speaking
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
            Reading
          </span>
        </div>
      </div>
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[340px] sm:min-w-[440px]">
          {[4, 5, 6, 7, 8, 9].map((b) => {
            const y = yPos(b);
            return (
              <g key={b}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={y}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={b === 4 ? undefined : "3 3"}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                >
                  {b}.0
                </text>
              </g>
            );
          })}
          <path
            d={d}
            fill="none"
            stroke="#64748b"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {pts.map((p, idx) => (
            <g key={idx}>
              <circle
                cx={p.x}
                cy={p.y}
                r={4.5}
                fill="#ffffff"
                stroke={
                  p.kind === "speaking" || p.kind === "read_aloud"
                    ? "#059669"
                    : p.kind === "reading"
                      ? "#d97706"
                      : "#4f46e5"
                }
                strokeWidth={2.5}
              />
              <text
                x={p.x}
                y={p.y - 8}
                textAnchor="middle"
                className="fill-slate-700 text-[10px] font-semibold"
              >
                {formatBand(p.band)}
              </text>
              {idx === 0 || idx === pts.length - 1 || idx % 3 === 0 ? (
                <text
                  x={p.x}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-400 text-[10px]"
                >
                  {p.label}
                </text>
              ) : null}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

export function HistoryView() {
  const [skillTab, setSkillTab] = useState<SkillTab>("all");
  const [writingItems, setWritingItems] = useState<SubmissionSummary[]>([]);
  const [speakingItems, setSpeakingItems] = useState<SpeakingSessionSummary[]>(
    []
  );
  const [readAloudItems, setReadAloudItems] = useState<
    ReadAloudAttemptSummary[]
  >([]);
  const [readingItems, setReadingItems] = useState<ReadingAttemptSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [writingFilter, setWritingFilter] = useState<TaskType | "all">("all");
  const [speakingFilter, setSpeakingFilter] = useState<SpeakingMode | "all">(
    "all"
  );
  const [readingFilter, setReadingFilter] = useState<ReadingMode | "all">("all");
  const [search, setSearch] = useState("");
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  useEffect(() => {
    const handle = setTimeout(async () => {
      setLoading(true);
      try {
        const wParams = new URLSearchParams();
        if (writingFilter !== "all") wParams.set("taskType", writingFilter);
        if (search.trim()) wParams.set("search", search.trim());

        const sParams = new URLSearchParams();
        if (speakingFilter !== "all") sParams.set("mode", speakingFilter);
        if (search.trim()) sParams.set("search", search.trim());

        const rParams = new URLSearchParams();
        if (readingFilter !== "all") rParams.set("mode", readingFilter);
        if (search.trim()) rParams.set("search", search.trim());

        const raParams = new URLSearchParams();
        if (search.trim()) raParams.set("search", search.trim());

        const [wRes, sRes, raRes, rRes] = await Promise.all([
          fetch(`/api/submissions?${wParams.toString()}`),
          fetch(`/api/speaking/sessions?${sParams.toString()}`),
          fetch(`/api/speaking/read-aloud/attempts?${raParams.toString()}`),
          fetch(`/api/reading/attempts?${rParams.toString()}`),
        ]);
        if (wRes.ok) {
          const wData = await wRes.json();
          setWritingItems(wData.submissions ?? []);
        }
        if (sRes.ok) {
          const sData = await sRes.json();
          setSpeakingItems(sData.sessions ?? []);
        }
        if (raRes.ok) {
          const raData = await raRes.json();
          setReadAloudItems(raData.attempts ?? []);
        }
        if (rRes.ok) {
          const rData = await rRes.json();
          setReadingItems(rData.attempts ?? []);
        }
      } finally {
        setLoading(false);
      }
    }, 150);
    return () => clearTimeout(handle);
  }, [writingFilter, speakingFilter, readingFilter, search]);

  async function handleDeleteWriting(id: string) {
    if (!window.confirm("Delete this writing submission from history?")) return;
    setDeletingKey(`w-${id}`);
    try {
      const res = await fetch(`/api/submissions/${id}`, { method: "DELETE" });
      if (res.ok) {
        setWritingItems((prev) => prev.filter((item) => item.id !== id));
      }
    } finally {
      setDeletingKey(null);
    }
  }

  async function handleDeleteSpeaking(id: string) {
    if (
      !window.confirm(
        "Delete this speaking session and its saved audio recordings?"
      )
    )
      return;
    setDeletingKey(`s-${id}`);
    try {
      const res = await fetch(`/api/speaking/sessions/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSpeakingItems((prev) => prev.filter((item) => item.id !== id));
      }
    } finally {
      setDeletingKey(null);
    }
  }

  async function handleDeleteReading(id: string) {
    if (!window.confirm("Delete this reading attempt from history?")) return;
    setDeletingKey(`r-${id}`);
    try {
      const res = await fetch(`/api/reading/attempts/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setReadingItems((prev) => prev.filter((item) => item.id !== id));
      }
    } finally {
      setDeletingKey(null);
    }
  }

  async function handleDeleteReadAloud(id: string) {
    if (
      !window.confirm(
        "Delete this read-aloud recording and pronunciation review?"
      )
    )
      return;
    setDeletingKey(`ra-${id}`);
    try {
      const res = await fetch(`/api/speaking/read-aloud/attempts/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setReadAloudItems((prev) => prev.filter((item) => item.id !== id));
      }
    } finally {
      setDeletingKey(null);
    }
  }

  const unifiedList = useMemo(() => {
    const entries: Array<
      | { kind: "writing"; createdAt: string; item: SubmissionSummary }
      | { kind: "speaking"; createdAt: string; item: SpeakingSessionSummary }
      | { kind: "read_aloud"; createdAt: string; item: ReadAloudAttemptSummary }
      | { kind: "reading"; createdAt: string; item: ReadingAttemptSummary }
    > = [];

    if (skillTab === "all" || skillTab === "writing") {
      for (const item of writingItems) {
        entries.push({ kind: "writing", createdAt: item.createdAt, item });
      }
    }
    if (skillTab === "all" || skillTab === "speaking") {
      for (const item of speakingItems) {
        entries.push({ kind: "speaking", createdAt: item.createdAt, item });
      }
    }
    if (skillTab === "all" || skillTab === "read_aloud") {
      for (const item of readAloudItems) {
        entries.push({ kind: "read_aloud", createdAt: item.createdAt, item });
      }
    }
    if (skillTab === "all" || skillTab === "reading") {
      for (const item of readingItems) {
        entries.push({ kind: "reading", createdAt: item.createdAt, item });
      }
    }

    entries.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return entries;
  }, [skillTab, writingItems, speakingItems, readAloudItems, readingItems]);

  const trendPoints = useMemo<TrendPoint[]>(() => {
    const pts: TrendPoint[] = [];
    for (const entry of unifiedList) {
      const label = new Date(entry.createdAt).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
      if (entry.kind === "writing") {
        pts.push({
          id: entry.item.id,
          band: entry.item.overallBand,
          createdAt: entry.createdAt,
          label,
          kind: "writing",
        });
      } else if (entry.kind === "speaking" && entry.item.overallBand !== null) {
        pts.push({
          id: entry.item.id,
          band: entry.item.overallBand,
          createdAt: entry.createdAt,
          label,
          kind: "speaking",
        });
      } else if (entry.kind === "read_aloud") {
        pts.push({
          id: entry.item.id,
          band: entry.item.pronunciationBand,
          createdAt: entry.createdAt,
          label,
          kind: "read_aloud",
        });
      } else if (entry.kind === "reading") {
        pts.push({
          id: entry.item.id,
          band: entry.item.estimatedBand,
          createdAt: entry.createdAt,
          label,
          kind: "reading",
        });
      }
    }
    return pts;
  }, [unifiedList]);

  const stats = useMemo(() => {
    const scoredWriting = writingItems.map((w) => w.overallBand);
    const scoredSpeaking = speakingItems
      .filter((s) => s.overallBand !== null)
      .map((s) => s.overallBand as number);
    const scoredReadAloud = readAloudItems.map((ra) => ra.pronunciationBand);
    const scoredReading = readingItems.map((r) => r.estimatedBand);

    const activeScores =
      skillTab === "writing"
        ? scoredWriting
        : skillTab === "speaking"
          ? scoredSpeaking
          : skillTab === "read_aloud"
            ? scoredReadAloud
            : skillTab === "reading"
              ? scoredReading
              : [
                  ...scoredWriting,
                  ...scoredSpeaking,
                  ...scoredReadAloud,
                  ...scoredReading,
                ];

    const avg =
      activeScores.length > 0
        ? Math.round(
            (activeScores.reduce((a, b) => a + b, 0) / activeScores.length) *
              10
          ) / 10
        : null;
    const best = activeScores.length > 0 ? Math.max(...activeScores) : null;

    const formatAvg = (arr: number[]) =>
      arr.length > 0
        ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)
        : "—";

    return {
      total: unifiedList.length,
      avg,
      best,
      writingAvg: formatAvg(scoredWriting),
      speakingAvg: formatAvg(scoredSpeaking),
      readingAvg: formatAvg(scoredReading),
    };
  }, [
    skillTab,
    writingItems,
    speakingItems,
    readAloudItems,
    readingItems,
    unifiedList.length,
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Practice History &amp; Progress
          </h1>
          <p className="text-sm text-slate-500">
            Review Writing, Speaking, and Reading bands, replay recordings, or
            retake earlier tests.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/writing"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <PenLine className="h-4 w-4" />
            New Writing
          </Link>
          <Link
            href="/speaking"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Mic className="h-4 w-4" />
            New Speaking
          </Link>
          <Link
            href="/reading"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-amber-700"
          >
            <BookOpen className="h-4 w-4" />
            New Reading
          </Link>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Total Sessions
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {stats.total}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Average Band</div>
          <div className="mt-1 text-2xl font-bold text-indigo-700">
            {stats.avg !== null ? stats.avg.toFixed(1) : "—"}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Best Band</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {stats.best !== null ? formatBand(stats.best) : "—"}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">
            Skill Averages
          </div>
          <div className="mt-1.5 text-xs font-semibold text-slate-800 space-y-0.5">
            <div>Writing: {stats.writingAvg}</div>
            <div>Speaking: {stats.speakingAvg}</div>
            <div>Reading: {stats.readingAvg}</div>
          </div>
        </div>
      </div>

      <ScoreTrendChart points={trendPoints} />

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="grid grid-cols-2 sm:inline-flex gap-1 w-full sm:w-auto rounded-xl bg-slate-200/70 p-1">
            {(
              [
                { id: "all", label: "All Skills" },
                { id: "writing", label: "Writing" },
                { id: "speaking", label: "Speaking" },
                { id: "read_aloud", label: "Read Aloud" },
                { id: "reading", label: "Reading" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSkillTab(tab.id)}
                className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition-colors ${
                  skillTab === tab.id
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {skillTab === "writing" ? (
            <select
              value={writingFilter}
              onChange={(e) =>
                setWritingFilter(e.target.value as TaskType | "all")
              }
              className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Tasks</option>
              <option value="task2">Task 2 (Essays)</option>
              <option value="task1">Task 1 (Reports)</option>
            </select>
          ) : null}

          {skillTab === "speaking" ? (
            <select
              value={speakingFilter}
              onChange={(e) =>
                setSpeakingFilter(e.target.value as SpeakingMode | "all")
              }
              className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Modes</option>
              <option value="full">Full Mock (1–3)</option>
              <option value="part1">Part 1</option>
              <option value="part2">Part 2</option>
              <option value="part3">Part 3</option>
            </select>
          ) : null}

          {skillTab === "reading" ? (
            <select
              value={readingFilter}
              onChange={(e) =>
                setReadingFilter(e.target.value as ReadingMode | "all")
              }
              className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Modes</option>
              <option value="single">Single Passage</option>
              <option value="full">Full Mock (40Q)</option>
              <option value="drill">Type Drill</option>
            </select>
          ) : null}
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search prompts, titles, or themes…"
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Unified History List */}
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading history…
        </div>
      ) : unifiedList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center space-y-3">
          <p className="text-sm text-slate-600">
            No saved sessions match your filter yet.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link
              href="/writing"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Start Writing
            </Link>
            <Link
              href="/speaking"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Start Speaking
            </Link>
            <Link
              href="/reading"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              Start Reading
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {unifiedList.map((entry) => {
            if (entry.kind === "writing") {
              const item = entry.item;
              return (
                <div
                  key={`w-${item.id}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-slate-300 transition-colors"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          Writing · {item.taskType === "task1" ? "Task 1" : "Task 2"}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {item.questionType}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                          {item.theme}
                        </span>
                        {item.attemptNumber > 1 ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            Attempt #{item.attemptNumber}
                          </span>
                        ) : null}
                        <span className="text-xs text-slate-400">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>

                      <Link
                        href={`/submissions/${item.id}`}
                        className="block text-sm font-medium text-slate-900 hover:text-indigo-700 line-clamp-2"
                      >
                        {item.promptText}
                      </Link>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span>{item.wordCount} words</span>
                        <span>·</span>
                        <span>{formatDuration(item.durationSeconds)}</span>
                        <span>·</span>
                        <span className="font-mono text-[11px]">
                          {item.taskType === "task1" ? "TA" : "TR"}:{" "}
                          {formatBand(item.taTrBand)} | CC:{" "}
                          {formatBand(item.ccBand)} | LR:{" "}
                          {formatBand(item.lrBand)} | GRA:{" "}
                          {formatBand(item.graBand)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                      <BandBadge score={item.overallBand} size="md" />
                      <Link
                        href={`/submissions/${item.id}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Review
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        disabled={deletingKey === `w-${item.id}`}
                        onClick={() => handleDeleteWriting(item.id)}
                        title="Delete submission"
                        className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            if (entry.kind === "speaking") {
              const item = entry.item;
              return (
                <div
                  key={`s-${item.id}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-slate-300 transition-colors"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Speaking ·{" "}
                          {item.mode === "full"
                            ? "Full Mock"
                            : item.mode.toUpperCase()}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                          {item.theme}
                        </span>
                        {item.attemptNumber > 1 ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            Attempt #{item.attemptNumber}
                          </span>
                        ) : null}
                        <span className="text-xs text-slate-400">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>

                      <Link
                        href={`/speaking/sessions/${item.id}`}
                        className="block text-sm font-medium text-slate-900 hover:text-indigo-700 line-clamp-2"
                      >
                        {item.titlePreview}
                      </Link>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span>{item.turnCount} turns</span>
                        <span>·</span>
                        <span>{formatDuration(item.totalDurationSeconds)}</span>
                        <span>·</span>
                        <span>{item.avgWpm} WPM</span>
                        <span>·</span>
                        <span>{item.totalFillers} fillers</span>
                        {item.overallBand !== null ? (
                          <>
                            <span>·</span>
                            <span className="font-mono text-[11px]">
                              FC: {formatBand(item.fcBand ?? 0)} | LR:{" "}
                              {formatBand(item.lrBand ?? 0)} | GRA:{" "}
                              {formatBand(item.graBand ?? 0)} | PR:{" "}
                              {formatBand(item.prBand ?? 0)}
                            </span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                      {item.overallBand !== null ? (
                        <BandBadge score={item.overallBand} size="md" />
                      ) : (
                        <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
                          Unscored
                        </span>
                      )}
                      <Link
                        href={`/speaking/sessions/${item.id}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Review
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        disabled={deletingKey === `s-${item.id}`}
                        onClick={() => handleDeleteSpeaking(item.id)}
                        title="Delete speaking session"
                        className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            if (entry.kind === "read_aloud") {
              const item = entry.item;
              return (
                <div
                  key={`ra-${item.id}`}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-slate-300 transition-colors"
                >
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                          <Newspaper className="h-3 w-3" />
                          Read Aloud
                        </span>
                        {item.sourceDomain ? (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                            {item.sourceDomain}
                          </span>
                        ) : null}
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            item.evaluationBasis === "audio_model"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.evaluationBasis === "audio_model"
                            ? "Audio Graded"
                            : "Transcript Graded"}
                        </span>
                        <span className="text-xs text-slate-400">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>

                      <Link
                        href={`/speaking/read-aloud/${item.id}`}
                        className="block text-sm font-medium text-slate-900 hover:text-indigo-700 line-clamp-2"
                      >
                        {item.title}
                      </Link>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span>
                          Word match:{" "}
                          <strong className="text-slate-700">
                            {item.accuracyPercent}%
                          </strong>
                        </span>
                        <span>·</span>
                        <span>
                          {item.evaluatedWordCount}/{item.totalWordCount} words
                        </span>
                        <span>·</span>
                        <span>{item.wpm} WPM</span>
                        <span>·</span>
                        <span>{formatDuration(item.durationSeconds)}</span>
                        <span>·</span>
                        <span>Score: {item.overallScore}/100</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                      <BandBadge score={item.pronunciationBand} size="md" />
                      <Link
                        href={`/speaking/read-aloud/${item.id}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Review
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                      <button
                        type="button"
                        disabled={deletingKey === `ra-${item.id}`}
                        onClick={() => handleDeleteReadAloud(item.id)}
                        title="Delete read-aloud attempt"
                        className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            const item = entry.item;
            return (
              <div
                key={`r-${item.id}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                        Reading ·{" "}
                        {item.mode === "full"
                          ? "Full Mock"
                          : item.mode === "drill"
                            ? "Drill"
                            : "Single"}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                        {item.theme}
                      </span>
                      {item.isCustom ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                          Custom
                        </span>
                      ) : null}
                      {item.attemptNumber > 1 ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                          Attempt #{item.attemptNumber}
                        </span>
                      ) : null}
                      <span className="text-xs text-slate-400">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <Link
                      href={`/reading/attempts/${item.id}`}
                      className="block text-sm font-medium text-slate-900 hover:text-indigo-700 line-clamp-2"
                    >
                      {item.title}
                    </Link>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span>
                        Score:{" "}
                        <strong className="text-slate-700">
                          {item.rawScore}/{item.totalQuestions}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>{formatDuration(item.durationSeconds)}</span>
                      {item.breakdown.length > 0 ? (
                        <>
                          <span>·</span>
                          <span className="font-mono text-[11px]">
                            {item.breakdown
                              .map((b) => `${b.type.toUpperCase()}: ${b.correct}/${b.total}`)
                              .join(" | ")}
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 shrink-0">
                    <BandBadge score={item.estimatedBand} size="md" />
                    <Link
                      href={`/reading/attempts/${item.id}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Review
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      disabled={deletingKey === `r-${item.id}`}
                      onClick={() => handleDeleteReading(item.id)}
                      title="Delete reading attempt"
                      className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
