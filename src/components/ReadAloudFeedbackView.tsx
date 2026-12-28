"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Gauge,
  Mic,
  Newspaper,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatDuration } from "@/lib/ielts";
import type { ReadAloudAttemptDetail, ReadAloudWordToken } from "@/lib/types";
import { BandBadge } from "./BandBadge";

const PLAYBACK_RATES = [0.75, 1.0, 1.25, 1.5] as const;

const ISSUE_LABELS: Record<string, string> = {
  mispronunciation: "Pronunciation",
  word_stress: "Word Stress",
  ending_sound: "Ending Sound",
  intonation: "Intonation",
  pacing: "Pacing",
  skipped_or_inserted: "Skipped / Extra",
};

export function ReadAloudFeedbackView({
  detail,
}: {
  detail: ReadAloudAttemptDetail;
}) {
  const router = useRouter();
  const { attempt } = detail;
  const { alignment, evaluation } = attempt;

  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [speakingText, setSpeakingText] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ttsRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
    if (ttsRef.current) {
      ttsRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    return () => {
      if (ttsRef.current) ttsRef.current.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  async function handleDelete() {
    if (!confirm("Delete this saved read-aloud recording and feedback?")) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/speaking/read-aloud/attempts/${attempt.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        router.push("/history");
      }
    } finally {
      setDeleting(false);
    }
  }

  async function playNativeDrill(text: string) {
    if (speakingText === text) {
      if (ttsRef.current) {
        ttsRef.current.pause();
        ttsRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingText(null);
      return;
    }

    if (ttsRef.current) {
      ttsRef.current.pause();
      ttsRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    setSpeakingText(text);
    try {
      const res = await fetch("/api/speaking/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.slice(0, 1800) }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.playbackRate = playbackRate;
        ttsRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setSpeakingText(null);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setSpeakingText(null);
        };
        await audio.play();
        return;
      }
    } catch {
      // fallback to browser synthesis
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "en-US";
      utter.rate = playbackRate;
      utter.onend = () => setSpeakingText(null);
      utter.onerror = () => setSpeakingText(null);
      window.speechSynthesis.speak(utter);
    } else {
      setSpeakingText(null);
    }
  }

  const selectedToken: ReadAloudWordToken | null =
    alignment.tokens.find((t) => t.id === selectedTokenId) ?? null;

  const isPartialArticle = attempt.evaluatedWordCount < attempt.totalWordCount;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Link
            href="/history"
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            History
          </Link>
          <span className="text-slate-300">/</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
            <Newspaper className="h-3.5 w-3.5" />
            Read-Aloud Practice
          </span>
          {attempt.sourceUrl ? (
            <a
              href={attempt.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
            >
              {attempt.sourceDomain || "Source link"}
              <ExternalLink className="h-3 w-3" />
            </a>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/speaking/read-aloud"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Mic className="h-3.5 w-3.5" />
            New Read-Aloud
          </Link>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDelete}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      </div>

      {/* Overview & Score Cards */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  attempt.evaluationBasis === "audio_model"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-amber-50 text-amber-800 border border-amber-200"
                }`}
              >
                {attempt.evaluationBasis === "audio_model"
                  ? "Direct Audio Accent & Intonation Analysis"
                  : "Transcript-Inferred Pronunciation Review"}
              </span>
              {isPartialArticle ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  Stopped early: graded {attempt.evaluatedWordCount} of{" "}
                  {attempt.totalWordCount} words
                </span>
              ) : null}
            </div>

            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-snug">
              {attempt.title}
            </h1>
            <p className="text-sm text-slate-700 leading-relaxed">
              {evaluation.overview}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>Duration: {formatDuration(attempt.durationSeconds)}</span>
              <span>·</span>
              <span>Pace: {attempt.wpm} WPM</span>
              <span>·</span>
              <span>Model: {attempt.modelName}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Word Match
              </div>
              <div className="text-2xl font-extrabold text-slate-900">
                {attempt.accuracyPercent}%
              </div>
            </div>
            <BandBadge
              score={attempt.pronunciationBand}
              size="lg"
            />
          </div>
        </div>

        {/* Subscore Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 border-t border-slate-100 pt-4">
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">Overall Score</div>
            <div className="text-xl font-bold text-slate-900">
              {evaluation.overallScore}
              <span className="text-xs font-normal text-slate-400"> / 100</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">Intonation &amp; Flow</div>
            <div className="text-xl font-bold text-indigo-700">
              {evaluation.intonationScore}
              <span className="text-xs font-normal text-slate-400"> / 100</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">Stress &amp; Rhythm</div>
            <div className="text-xl font-bold text-emerald-700">
              {evaluation.stressAndRhythmScore}
              <span className="text-xs font-normal text-slate-400"> / 100</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <div className="text-xs text-slate-500">Clarity &amp; Accent</div>
            <div className="text-xl font-bold text-amber-700">
              {evaluation.clarityAndArticulationScore}
              <span className="text-xs font-normal text-slate-400"> / 100</span>
            </div>
          </div>
        </div>

        {/* Audio Replay with Speed Control */}
        {attempt.audioPath ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <audio
              ref={audioRef}
              controls
              src={`/api/speaking/read-aloud/audio/${attempt.id}`}
              className="w-full h-9"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <Gauge className="h-3.5 w-3.5 text-slate-500" />
              {PLAYBACK_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                    playbackRate === rate
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 bg-white text-slate-600"
                  }`}
                >
                  {rate}×
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      {/* Word-by-Word Accuracy Diff */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Word-by-Word Reading Accuracy
            </h2>
            <p className="text-xs text-slate-500">
              Tap any highlighted mismatch to see what the recognizer heard vs.
              the article text.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
              Matched: {alignment.matchedCount}
            </span>
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
              Misread/Sub: {alignment.substitutedCount}
            </span>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700">
              Skipped: {alignment.missedCount}
            </span>
            {alignment.extraCount > 0 ? (
              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 font-semibold text-sky-700">
                Extra: {alignment.extraCount}
              </span>
            ) : null}
          </div>
        </div>

        <div className="text-base leading-8 text-slate-800">
          {alignment.tokens.map((tok) => {
            if (tok.status === "matched") {
              return (
                <span key={tok.id} className="text-slate-800">
                  {tok.expectedDisplay}{" "}
                </span>
              );
            }
            if (tok.status === "substituted") {
              return (
                <button
                  key={tok.id}
                  type="button"
                  onClick={() => setSelectedTokenId(tok.id)}
                  title={`Expected "${tok.expectedDisplay}" · Heard "${tok.heardWord ?? ""}"`}
                  className="inline rounded bg-amber-100 px-1 font-medium text-amber-950 underline decoration-amber-500 decoration-wavy cursor-pointer mx-0.5"
                >
                  {tok.expectedDisplay}
                </button>
              );
            }
            if (tok.status === "missed") {
              return (
                <button
                  key={tok.id}
                  type="button"
                  onClick={() => setSelectedTokenId(tok.id)}
                  title={`Skipped word: "${tok.expectedDisplay}"`}
                  className="inline rounded bg-rose-100 px-1 text-rose-800 line-through cursor-pointer mx-0.5"
                >
                  {tok.expectedDisplay}
                </button>
              );
            }
            return (
              <button
                key={tok.id}
                type="button"
                onClick={() => setSelectedTokenId(tok.id)}
                title={`Extra spoken word: "${tok.heardWord ?? tok.expectedDisplay}"`}
                className="inline rounded bg-sky-100 px-1 text-sky-800 text-sm cursor-pointer mx-0.5"
              >
                +{tok.heardWord ?? tok.expectedDisplay}
              </button>
            );
          })}
        </div>

        {selectedToken ? (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs sm:text-sm text-indigo-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              {selectedToken.status === "substituted" ? (
                <>
                  <strong>Expected:</strong> &ldquo;{selectedToken.expectedDisplay}&rdquo; ·{" "}
                  <strong>Recognized as:</strong> &ldquo;{selectedToken.heardWord ?? "(unclear)"}&rdquo;
                </>
              ) : selectedToken.status === "missed" ? (
                <>
                  <strong>Skipped word:</strong> &ldquo;{selectedToken.expectedDisplay}&rdquo;
                </>
              ) : (
                <>
                  <strong>Inserted extra word:</strong> &ldquo;
                  {selectedToken.heardWord ?? selectedToken.expectedDisplay}&rdquo;
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => playNativeDrill(selectedToken.expectedDisplay)}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
            >
              <Volume2 className="h-3.5 w-3.5" />
              Hear Correct Word
            </button>
          </div>
        ) : null}
      </section>

      {/* Intonation & Accent Coaching */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Intonation + Pacing */}
        <section className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Intonation, Stress &amp; Phrasing
            </h2>
            <p className="text-sm text-slate-700 leading-relaxed">
              {evaluation.intonationFeedback.summary}
            </p>
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-slate-900">
                Pausing &amp; Thought Groups
              </div>
              <p>{evaluation.intonationFeedback.pausingAndChunking}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-slate-900">
                Pitch &amp; Sentence Emphasis
              </div>
              <p>{evaluation.intonationFeedback.pitchAndEmphasis}</p>
            </div>
            <div className="rounded-xl bg-indigo-50/70 p-3 text-xs text-indigo-950 space-y-1">
              <div className="font-semibold">Pacing Check ({attempt.wpm} WPM)</div>
              <p>{evaluation.pacingNote}</p>
            </div>

            {evaluation.intonationFeedback.strengths.length > 0 ? (
              <div className="space-y-1 pt-1">
                <div className="text-xs font-semibold text-emerald-700">
                  Strengths
                </div>
                <ul className="space-y-1 text-xs text-slate-700">
                  {evaluation.intonationFeedback.strengths.map((s, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 mt-0.5 shrink-0" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {evaluation.intonationFeedback.weaknesses.length > 0 ? (
              <div className="space-y-1 pt-1">
                <div className="text-xs font-semibold text-amber-800">
                  Focus Areas
                </div>
                <ul className="space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {evaluation.intonationFeedback.weaknesses.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Guided Repeat Drills ({playbackRate}×)
            </h2>
            <div className="space-y-2">
              {evaluation.practiceDrills.map((drill, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs sm:text-sm text-slate-800"
                >
                  <span>{drill}</span>
                  <button
                    type="button"
                    onClick={() => playNativeDrill(drill)}
                    className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-indigo-600 hover:bg-indigo-50"
                    title="Listen at selected speed"
                  >
                    {speakingText === drill ? (
                      <VolumeX className="h-3.5 w-3.5" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pronunciation & Accent Issues List */}
        <section className="lg:col-span-7 space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            Pronunciation &amp; Word Accuracy Breakdown (
            {evaluation.pronunciationIssues.length})
          </h2>

          {evaluation.pronunciationIssues.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 text-sm text-emerald-900">
              Clean delivery — no major word or pronunciation errors flagged!
            </div>
          ) : (
            evaluation.pronunciationIssues.map((item, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {ISSUE_LABELS[item.issueType] ?? item.issueType}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {item.expectedWord}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => playNativeDrill(item.expectedWord)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Volume2 className="h-3 w-3" />
                    Listen
                  </button>
                </div>

                <div className="text-xs text-slate-600">
                  <strong>Observed:</strong> {item.heardOrObserved}
                </div>
                <div className="rounded-lg bg-amber-50/70 border border-amber-200/70 px-3 py-2 text-xs text-amber-950">
                  <strong>Fix / Tip:</strong> {item.phoneticTip}
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <span>
                    <strong>Drill:</strong> {item.practiceSentence}
                  </span>
                  <button
                    type="button"
                    onClick={() => playNativeDrill(item.practiceSentence)}
                    className="shrink-0 text-indigo-600 hover:text-indigo-800"
                    title="Hear drill sentence"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
