"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Mic,
  Newspaper,
  Send,
  Sparkles,
  Volume2,
  ArrowRight,
  FastForward,
} from "lucide-react";
import { SPEAKING_THEMES, formatDuration } from "@/lib/ielts";
import type {
  SpeakingMode,
  SpeakingPart,
  SpeakingSessionRecord,
  SpeakingTurnRecord,
} from "@/lib/types";
import { AudioRecorder } from "./AudioRecorder";

interface TurnPromptItem {
  part: SpeakingPart;
  questionText: string;
}

function buildQueueFromSession(session: SpeakingSessionRecord): TurnPromptItem[] {
  const queue: TurnPromptItem[] = [];
  const plan = session.questionsPlan;

  if (session.mode === "full" || session.mode === "part1") {
    for (const q of plan.part1Questions) {
      queue.push({ part: 1, questionText: q });
    }
  }
  if (
    (session.mode === "full" || session.mode === "part2") &&
    session.cueCard
  ) {
    const cueSummary = `${session.cueCard.topicTitle}\n${session.cueCard.instructions}\n${session.cueCard.bulletPoints
      .map((b) => `- ${b}`)
      .join("\n")}`;
    queue.push({ part: 2, questionText: cueSummary });
  }
  if (session.mode === "full" || session.mode === "part3") {
    for (const q of plan.part3Questions) {
      queue.push({ part: 3, questionText: q });
    }
  }
  return queue;
}

export function SpeakingWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const retakeFromId = searchParams.get("retakeFrom");
  const modeParam = searchParams.get("mode");
  const initialMode: SpeakingMode =
    modeParam === "part1" || modeParam === "part2" || modeParam === "part3"
      ? modeParam
      : "full";

  const [mode, setMode] = useState<SpeakingMode>(initialMode);
  const [theme, setTheme] = useState<string>("");
  const [audioOnlyMode, setAudioOnlyMode] = useState<boolean>(false);
  const [questionRevealed, setQuestionRevealed] = useState<boolean>(true);
  const [ttsConfigured, setTtsConfigured] = useState<boolean>(false);
  const [sttConfigured, setSttConfigured] = useState<boolean>(false);

  const [session, setSession] = useState<SpeakingSessionRecord | null>(null);
  const [queue, setQueue] = useState<TurnPromptItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [savedTurns, setSavedTurns] = useState<Record<number, SpeakingTurnRecord>>({});

  // Part 2 preparation state (60s prep + notes)
  const [part2PrepDone, setPart2PrepDone] = useState<boolean>(false);
  const [prepRemaining, setPrepRemaining] = useState<number>(60);
  const [part2Notes, setPart2Notes] = useState<string>("");

  // Per-turn recording & transcription state
  const [pendingAudio, setPendingAudio] = useState<{
    blob: Blob;
    durationSeconds: number;
    browserTranscript: string;
  } | null>(null);
  const [manualTranscript, setManualTranscript] = useState<string>("");
  const [textFallbackMode, setTextFallbackMode] = useState<boolean>(false);
  const [examinerReaction, setExaminerReaction] = useState<string | null>(null);
  const [sttWarning, setSttWarning] = useState<string | null>(null);

  const [creatingSession, setCreatingSession] = useState(false);
  const [savingTurn, setSavingTurn] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [speakingTts, setSpeakingTts] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const retakeHandledRef = useRef(false);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        setTtsConfigured(Boolean(data?.llm?.tts?.configured));
        setSttConfigured(Boolean(data?.llm?.stt?.configured));
      })
      .catch(() => {});
  }, []);

  // Handle ?retakeFrom=<sessionId>
  useEffect(() => {
    if (!retakeFromId || retakeHandledRef.current) return;
    retakeHandledRef.current = true;
    startNewSession({ retakeFromSessionId: retakeFromId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retakeFromId]);

  const currentPrompt = queue[currentIdx] ?? null;
  const currentSavedTurn = savedTurns[currentIdx] ?? null;

  // Part 2 prep countdown
  useEffect(() => {
    if (!session || !currentPrompt || currentPrompt.part !== 2 || part2PrepDone) {
      return;
    }
    const t = setTimeout(() => {
      if (prepRemaining <= 1) {
        setPrepRemaining(0);
        setPart2PrepDone(true);
      } else {
        setPrepRemaining((p) => p - 1);
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [session, currentPrompt, part2PrepDone, prepRemaining]);

  async function playExaminerVoice(text: string) {
    if (!text.trim()) return;
    setSpeakingTts(true);

    try {
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }

      if (ttsConfigured) {
        const res = await fetch("/api/speaking/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          ttsAudioRef.current = audio;
          audio.onended = () => {
            setSpeakingTts(false);
            URL.revokeObjectURL(url);
          };
          audio.onerror = () => {
            setSpeakingTts(false);
            URL.revokeObjectURL(url);
          };
          await audio.play();
          return;
        }
      }

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "en-GB";
        utter.rate = 0.96;
        utter.onend = () => setSpeakingTts(false);
        utter.onerror = () => setSpeakingTts(false);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingTts(false);
      }
    } catch {
      setSpeakingTts(false);
    }
  }

  async function startNewSession(opts?: {
    overrideMode?: SpeakingMode;
    retakeFromSessionId?: string;
  }) {
    setError(null);
    setCreatingSession(true);
    try {
      const targetMode = opts?.overrideMode ?? mode;
      const res = await fetch("/api/speaking/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: targetMode,
          theme: theme || undefined,
          retakeFromSessionId: opts?.retakeFromSessionId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start session.");

      const created = data.session as SpeakingSessionRecord;
      const builtQueue = buildQueueFromSession(created);

      setSession(created);
      setMode(created.mode);
      setQueue(builtQueue);
      setCurrentIdx(0);
      setSavedTurns({});
      setPendingAudio(null);
      setManualTranscript("");
      setTextFallbackMode(false);
      setPart2Notes("");
      setPart2PrepDone(false);
      setPrepRemaining(60);
      setExaminerReaction(null);
      setSttWarning(null);
      setQuestionRevealed(!audioOnlyMode || builtQueue[0]?.part === 2);

      if (builtQueue[0] && builtQueue[0].part !== 2) {
        playExaminerVoice(builtQueue[0].questionText);
      } else if (created.cueCard) {
        playExaminerVoice(
          `Now I am going to give you a topic. ${created.cueCard.topicTitle}. You have one minute to prepare.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to start speaking test."
      );
    } finally {
      setCreatingSession(false);
    }
  }

  async function handleSaveTurn(opts?: { generateFollowUp?: boolean }) {
    if (!session || !currentPrompt) return;
    if (!pendingAudio && !manualTranscript.trim()) return;
    setError(null);
    setSttWarning(null);
    setSavingTurn(true);

    try {
      const formData = new FormData();
      formData.append("sessionId", session.id);
      formData.append("part", String(currentPrompt.part));
      formData.append("turnIndex", String(currentIdx));
      formData.append("questionText", currentPrompt.questionText);
      formData.append(
        "userNotes",
        currentPrompt.part === 2 ? part2Notes : ""
      );
      const estimatedDuration =
        pendingAudio?.durationSeconds ??
        Math.max(
          5,
          Math.round((manualTranscript.trim().split(/\s+/).length / 130) * 60)
        );
      formData.append("durationSeconds", String(estimatedDuration));
      formData.append(
        "browserTranscriptFallback",
        pendingAudio?.browserTranscript ?? ""
      );
      if (manualTranscript.trim()) {
        formData.append("manualTranscriptOverride", manualTranscript.trim());
      }
      formData.append(
        "generateFollowUp",
        opts?.generateFollowUp ? "true" : "false"
      );

      if (pendingAudio) {
        const mimeLower = pendingAudio.blob.type.toLowerCase();
        const ext = mimeLower.includes("wav")
          ? "wav"
          : mimeLower.includes("mp4")
            ? "m4a"
            : "webm";
        formData.append("audio", pendingAudio.blob, `turn-${currentIdx}.${ext}`);
      }

      const res = await fetch("/api/speaking/turns", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save recording.");

      const saved = data.turn as SpeakingTurnRecord;
      setSavedTurns((prev) => ({ ...prev, [currentIdx]: saved }));
      setPendingAudio(null);
      setTextFallbackMode(false);
      setManualTranscript(saved.transcriptText);
      if (data.sttWarning) setSttWarning(data.sttWarning);

      // Inject dynamic examiner follow-up into Part 3 queue if requested
      if (data.followUp?.followUpQuestion) {
        setExaminerReaction(data.followUp.examinerReaction || null);
        setQueue((prev) => {
          const next = [...prev];
          next.splice(currentIdx + 1, 0, {
            part: 3,
            questionText: data.followUp.followUpQuestion,
          });
          return next;
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload speaking turn."
      );
    } finally {
      setSavingTurn(false);
    }
  }

  function moveToNextTurn() {
    if (currentIdx + 1 >= queue.length) return;
    const nextIdx = currentIdx + 1;
    const nextPrompt = queue[nextIdx];
    setCurrentIdx(nextIdx);
    setPendingAudio(null);
    setTextFallbackMode(false);
    setManualTranscript(savedTurns[nextIdx]?.transcriptText ?? "");
    setExaminerReaction(null);
    setSttWarning(null);
    setQuestionRevealed(!audioOnlyMode || nextPrompt.part === 2);

    if (nextPrompt.part === 2) {
      setPart2PrepDone(false);
      setPrepRemaining(60);
      if (session?.cueCard) {
        playExaminerVoice(
          `Now let's move to Part 2. ${session.cueCard.topicTitle}. You have one minute to prepare.`
        );
      }
    } else {
      playExaminerVoice(nextPrompt.questionText);
    }
  }

  async function handleFinishAndEvaluate() {
    if (!session) return;
    setError(null);
    setEvaluating(true);
    try {
      const res = await fetch(`/api/speaking/sessions/${session.id}/evaluate`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to evaluate session.");
      router.push(`/speaking/sessions/${session.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to evaluate speaking test."
      );
      setEvaluating(false);
    }
  }

  const completedTurnCount = useMemo(
    () => Object.keys(savedTurns).length,
    [savedTurns]
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
      {/* Control Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <div className="grid grid-cols-2 sm:inline-flex gap-1 rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
              {(
                [
                  { id: "full", label: "Full Mock (1–3)" },
                  { id: "part1", label: "Part 1" },
                  { id: "part2", label: "Part 2" },
                  { id: "part3", label: "Part 3" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`rounded-lg px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors text-center ${
                    mode === m.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              aria-label="Speaking theme"
              className="w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Any theme</option>
              {SPEAKING_THEMES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/speaking/read-aloud"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
            >
              <Newspaper className="h-3.5 w-3.5" />
              News Read-Aloud
            </Link>

            <button
              type="button"
              onClick={() => {
                setAudioOnlyMode((prev) => {
                  const next = !prev;
                  if (currentPrompt && currentPrompt.part !== 2) {
                    setQuestionRevealed(!next);
                  }
                  return next;
                });
              }}
              title="Hide Part 1 & Part 3 question text so you practice listening to the examiner first"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                audioOnlyMode
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {audioOnlyMode ? (
                <EyeOff className="h-3.5 w-3.5" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              Audio-Only {audioOnlyMode ? "ON" : "OFF"}
            </button>

            <button
              type="button"
              disabled={creatingSession || evaluating}
              onClick={() => startNewSession()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60 transition-colors"
            >
              {creatingSession ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Preparing Test…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  New Speaking Test
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <div>{error}</div>
        </div>
      ) : null}

      {!session || !currentPrompt ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="mx-auto max-w-lg space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Mic className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-semibold text-slate-900">
              IELTS Speaking Mock &amp; Coaching
            </h1>
            <p className="text-sm text-slate-600">
              Practice Part 1 interviews, Part 2 cue cards (with 1-minute prep
              notes), and adaptive Part 3 discussions. All recordings and
              transcripts are saved locally so you can replay your voice, review
              band scores, and retake prompts to compare progress.
            </p>
            <div className="text-xs text-slate-500">
              Active STT:{" "}
              <strong>{sttConfigured ? "Configured API" : "Browser fallback"}</strong>{" "}
              · Examiner Voice:{" "}
              <strong>{ttsConfigured ? "Configured TTS" : "Browser speech"}</strong>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                disabled={creatingSession}
                onClick={() => startNewSession({ overrideMode: "full" })}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                Start Full Speaking Mock (Parts 1–3)
              </button>
              <button
                type="button"
                disabled={creatingSession}
                onClick={() => startNewSession({ overrideMode: "part2" })}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                Practice Part 2 Cue Card
              </button>
              <Link
                href="/speaking/read-aloud"
                className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Newspaper className="h-4 w-4" />
                News Read-Aloud (Karaoke)
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Progress Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                Part {currentPrompt.part}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {session.theme}
              </span>
              {session.attemptNumber > 1 ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  Retake Attempt #{session.attemptNumber}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span>
                Question <strong>{currentIdx + 1}</strong> of{" "}
                <strong>{queue.length}</strong>
              </span>
              <span>·</span>
              <span>
                Recorded: <strong>{completedTurnCount}</strong>
              </span>
            </div>
          </div>

          {/* Examiner Question / Cue Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            {examinerReaction ? (
              <div className="rounded-xl bg-indigo-50 px-3.5 py-2 text-xs italic text-indigo-800">
                Examiner: “{examinerReaction}”
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {currentPrompt.part === 2
                  ? "Part 2 Cue Card (1–2 min talk)"
                  : currentPrompt.part === 1
                    ? "Part 1 Interview Question"
                    : "Part 3 Discussion Question"}
              </span>

              <div className="flex items-center gap-2">
                {currentPrompt.part !== 2 ? (
                  <button
                    type="button"
                    onClick={() =>
                      playExaminerVoice(currentPrompt.questionText)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Volume2
                      className={`h-3.5 w-3.5 ${
                        speakingTts ? "text-indigo-600 animate-pulse" : ""
                      }`}
                    />
                    {speakingTts ? "Speaking…" : "Play Examiner Voice"}
                  </button>
                ) : null}

                {audioOnlyMode && currentPrompt.part !== 2 ? (
                  <button
                    type="button"
                    onClick={() => setQuestionRevealed((p) => !p)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    {questionRevealed ? "Hide Text" : "Reveal Text"}
                  </button>
                ) : null}
              </div>
            </div>

            {currentPrompt.part === 2 && session.cueCard ? (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-3">
                <h2 className="text-lg font-semibold text-slate-900">
                  {session.cueCard.topicTitle}
                </h2>
                <p className="text-sm font-medium text-slate-700">
                  {session.cueCard.instructions}
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-800">
                  {session.cueCard.bulletPoints.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            ) : questionRevealed ? (
              <p className="text-lg font-medium leading-relaxed text-slate-900">
                {currentPrompt.questionText}
              </p>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
                Audio-Only Mode: Listen to the examiner prompt above, or click{" "}
                <button
                  type="button"
                  onClick={() => setQuestionRevealed(true)}
                  className="font-semibold text-indigo-600 underline"
                >
                  Reveal Text
                </button>
                .
              </div>
            )}

            {/* Part 2 1-Minute Prep Timer + Notes */}
            {currentPrompt.part === 2 && !part2PrepDone ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                    <Clock className="h-4 w-4 text-amber-600" />
                    Preparation Time: {formatDuration(prepRemaining)}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPart2PrepDone(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <FastForward className="h-3.5 w-3.5" />
                    Skip Prep &amp; Start Speaking
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={part2Notes}
                  onChange={(e) => setPart2Notes(e.target.value)}
                  placeholder="Jot down quick bullet notes (saved with your session for review)..."
                  className="w-full rounded-lg border border-amber-200 bg-white p-3 text-sm text-slate-800 focus:border-amber-500 focus:outline-none"
                />
              </div>
            ) : null}

            {/* Recorder */}
            {currentPrompt.part !== 2 || part2PrepDone ? (
              <div className="space-y-4">
                {currentPrompt.part === 2 && part2Notes.trim() ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <div className="font-semibold text-slate-600 mb-1">
                      Your Prep Notes:
                    </div>
                    <div className="whitespace-pre-wrap">{part2Notes}</div>
                  </div>
                ) : null}

                <AudioRecorder
                  key={`${session.id}-${currentIdx}`}
                  minSeconds={currentPrompt.part === 2 ? 60 : undefined}
                  maxSeconds={currentPrompt.part === 2 ? 120 : 90}
                  disabled={savingTurn || evaluating}
                  onRecordingComplete={(res) => {
                    setPendingAudio(res);
                    setTextFallbackMode(false);
                    if (!sttConfigured && res.browserTranscript) {
                      setManualTranscript(res.browserTranscript);
                    }
                  }}
                />

                {!pendingAudio ? (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setTextFallbackMode((p) => !p)}
                      className="text-xs font-medium text-slate-500 underline hover:text-slate-800"
                    >
                      {textFallbackMode
                        ? "Hide text answer box"
                        : "No microphone? Type spoken answer instead"}
                    </button>
                  </div>
                ) : null}

                {pendingAudio || textFallbackMode ? (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                    {!sttConfigured || textFallbackMode ? (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">
                          {textFallbackMode && !pendingAudio
                            ? "Type your spoken response (text-only fallback)"
                            : "Transcript (STT API not set — edit browser transcript if needed)"}
                        </label>
                        <textarea
                          rows={3}
                          value={manualTranscript}
                          onChange={(e) => setManualTranscript(e.target.value)}
                          placeholder="Type what you would say aloud..."
                          className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    ) : (
                      <div className="text-xs text-indigo-900">
                        Recording ready (
                        {formatDuration(pendingAudio?.durationSeconds ?? 0)}).
                        Save to transcribe via your STT service.
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={
                          savingTurn ||
                          (!pendingAudio && !manualTranscript.trim())
                        }
                        onClick={() => handleSaveTurn({ generateFollowUp: false })}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        {savingTurn ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Saving…
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {pendingAudio
                              ? "Save & Transcribe Answer"
                              : "Save Typed Answer"}
                          </>
                        )}
                      </button>

                      {currentPrompt.part === 3 ? (
                        <button
                          type="button"
                          disabled={
                            savingTurn ||
                            (!pendingAudio && !manualTranscript.trim())
                          }
                          onClick={() => handleSaveTurn({ generateFollowUp: true })}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-60"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Save + Ask Follow-up Question
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {sttWarning ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {sttWarning}
                  </div>
                ) : null}

                {/* Saved Turn Transcript Preview */}
                {currentSavedTurn ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Saved Turn
                      </span>
                      <span className="font-mono text-slate-600">
                        {currentSavedTurn.wordCount} words ·{" "}
                        {currentSavedTurn.wpm} WPM ·{" "}
                        {currentSavedTurn.fillerCount} fillers ·{" "}
                        {formatDuration(currentSavedTurn.durationSeconds)}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-800">
                      {currentSavedTurn.transcriptText}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Footer Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <div className="flex items-center gap-2">
                {currentIdx > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const prev = currentIdx - 1;
                      setCurrentIdx(prev);
                      setPendingAudio(null);
                      setQuestionRevealed(true);
                    }}
                    className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Previous
                  </button>
                ) : null}

                {currentIdx + 1 < queue.length ? (
                  <button
                    type="button"
                    onClick={moveToNextTurn}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Next Question
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <button
                type="button"
                disabled={completedTurnCount === 0 || evaluating || savingTurn}
                onClick={handleFinishAndEvaluate}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                {evaluating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Scoring Speaking Test…
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Finish &amp; Get IELTS Feedback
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
