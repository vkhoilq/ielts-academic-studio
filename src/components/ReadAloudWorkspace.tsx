"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Edit3,
  FileText,
  Gauge,
  Globe,
  Loader2,
  Mic,
  Newspaper,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatDuration } from "@/lib/ielts";
import { convertBlobToWavWithDuration } from "@/lib/wav";
import type { ExtractedArticle } from "@/lib/read-aloud";

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

interface ClientWordRef {
  index: number;
  paragraphIndex: number;
  display: string;
  normalized: string;
}

function normalizeClientWord(token: string): string {
  return token
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "")
    .replace(/'s$/, "s");
}

function splitParagraphsClient(text: string): string[] {
  return text
    .split(/\n{2,}|\r?\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);
}

function advanceClientKaraokeCursor(
  articleWords: string[],
  currentCursor: number,
  spokenText: string
): number {
  const spoken = spokenText
    .split(/\s+/)
    .map(normalizeClientWord)
    .filter(Boolean);
  if (spoken.length === 0 || articleWords.length === 0) return currentCursor;

  let cursor = Math.max(0, Math.min(currentCursor, articleWords.length - 1));
  const tail = spoken.slice(-8);

  for (const w of tail) {
    const windowEnd = Math.min(articleWords.length, cursor + 10);
    for (let i = cursor; i < windowEnd; i++) {
      if (articleWords[i] === w) {
        cursor = Math.min(articleWords.length - 1, i + 1);
        break;
      }
    }
  }
  return cursor;
}

function getSupportedMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return "";
}

const SAMPLE_ARTICLE = {
  title: "Cities Rethink Urban Trees as Extreme Summer Heat Intensifies",
  domain: "sample.ielts.practice",
  text: `As global temperatures continue to climb, municipal planners across the world are rethinking how urban streets are designed and shaded. Once viewed primarily as decorative features, mature street trees are now recognized as vital public infrastructure capable of lowering neighborhood surface temperatures by several degrees.

In recent trials across Mediterranean and East Asian cities, expanding canopy cover along busy commuter corridors noticeably reduced heat exhaustion complaints and cut afternoon electricity demand for air conditioning. However, arborists warn that planting saplings alone is rarely enough unless councils also invest in permeable soil, drought-tolerant native species, and long-term irrigation plans.

Economists studying urban resilience note that every dollar spent maintaining healthy greenery yields measurable returns in public health and energy savings. The challenge ahead lies in prioritizing lower-income districts, which historically possess far less shade yet face the steepest summer utility burdens.`,
};

const SPEED_PRESETS = [
  { label: "0.75×", wpm: 105, rate: 0.75 },
  { label: "1.0×", wpm: 140, rate: 1.0 },
  { label: "1.25×", wpm: 175, rate: 1.25 },
  { label: "1.5×", wpm: 210, rate: 1.5 },
] as const;

export function ReadAloudWorkspace() {
  const router = useRouter();

  // Article source state
  const [urlInput, setUrlInput] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [showPasteEditor, setShowPasteEditor] = useState(false);
  const [articleTitle, setArticleTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceDomain, setSourceDomain] = useState("");
  const [articleText, setArticleText] = useState("");

  // Karaoke & Speed state
  const [karaokeMode, setKaraokeMode] = useState<"voice" | "timed">("voice");
  const [targetWpm, setTargetWpm] = useState<number>(140);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [cursorIndex, setCursorIndex] = useState<number>(0);
  const [furthestReadIndex, setFurthestReadIndex] = useState<number>(0);
  const [timedRunning, setTimedRunning] = useState<boolean>(false);

  // Audio recording & preview state
  const [recording, setRecording] = useState(false);
  const [processingAudio, setProcessingAudio] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [volume, setVolume] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [pendingAudio, setPendingAudio] = useState<{
    blob: Blob;
    durationSeconds: number;
    browserTranscript: string;
    stoppedAtWordIndex: number;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [micError, setMicError] = useState<string | null>(null);

  // Model voice TTS preview
  const [ttsConfigured, setTtsConfigured] = useState(false);
  const [ttsPlaying, setTtsPlaying] = useState(false);

  // Submission / grading state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startTimeRef = useRef<number>(0);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const finalTranscriptRef = useRef<string>("");
  const liveTranscriptRef = useRef<string>("");
  const cursorIndexRef = useRef<number>(0);
  const furthestReadRef = useRef<number>(0);
  const activeWordRef = useRef<HTMLButtonElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        setTtsConfigured(Boolean(data?.llm?.tts?.configured));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (timedTimerRef.current) clearInterval(timedTimerRef.current);
      if (animRef.current) cancelAnimationFrame(animRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
      recognitionRef.current?.stop();
      if (ttsAudioRef.current) ttsAudioRef.current.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Apply playbackRate whenever preview audio speed changes
  useEffect(() => {
    if (previewAudioRef.current) {
      previewAudioRef.current.playbackRate = playbackRate;
    }
    if (ttsAudioRef.current) {
      ttsAudioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, previewUrl]);

  const paragraphs = useMemo(() => splitParagraphsClient(articleText), [articleText]);

  const { wordRefs, normalizedWords, wordsByParagraph } = useMemo(() => {
    const refs: ClientWordRef[] = [];
    const byPara: ClientWordRef[][] = paragraphs.map(() => []);
    let idx = 0;

    paragraphs.forEach((para, pIdx) => {
      const tokens = para.split(/\s+/).filter(Boolean);
      for (const tok of tokens) {
        const normalized = normalizeClientWord(tok);
        const ref: ClientWordRef = {
          index: idx,
          paragraphIndex: pIdx,
          display: tok,
          normalized,
        };
        refs.push(ref);
        byPara[pIdx].push(ref);
        if (normalized) {
          idx += 1;
        }
      }
    });

    const normOnly = refs
      .filter((r) => r.normalized.length > 0)
      .map((r) => r.normalized);

    return {
      wordRefs: refs,
      normalizedWords: normOnly,
      wordsByParagraph: byPara,
    };
  }, [paragraphs]);

  const totalWordCount = normalizedWords.length;

  // Timed Karaoke pacing interval
  useEffect(() => {
    if (timedTimerRef.current) {
      clearInterval(timedTimerRef.current);
      timedTimerRef.current = null;
    }
    if (!timedRunning || totalWordCount === 0) return;

    const intervalMs = Math.max(180, Math.round(60_000 / Math.max(60, targetWpm)));
    timedTimerRef.current = setInterval(() => {
      setCursorIndex((prev) => {
        const next = Math.min(totalWordCount - 1, prev + 1);
        cursorIndexRef.current = next;
        if (next + 1 > furthestReadRef.current) {
          furthestReadRef.current = next + 1;
          setFurthestReadIndex(next + 1);
        }
        if (next >= totalWordCount - 1) {
          setTimedRunning(false);
        }
        return next;
      });
    }, intervalMs);

    return () => {
      if (timedTimerRef.current) {
        clearInterval(timedTimerRef.current);
        timedTimerRef.current = null;
      }
    };
  }, [timedRunning, targetWpm, totalWordCount]);

  // Smoothly keep the current karaoke word visible inside the reader box
  useEffect(() => {
    if (recording || timedRunning) {
      activeWordRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [cursorIndex, recording, timedRunning]);

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setDevices(all.filter((d) => d.kind === "audioinput"));
    } catch {
      // ignore
    }
  }

  function resetReaderState(text: string, title: string, url: string | null, domain: string) {
    setArticleText(text);
    setArticleTitle(title);
    setSourceUrl(url);
    setSourceDomain(domain);
    setCursorIndex(0);
    cursorIndexRef.current = 0;
    setFurthestReadIndex(0);
    furthestReadRef.current = 0;
    setTimedRunning(false);
    setPendingAudio(null);
    setLiveTranscript("");
    liveTranscriptRef.current = "";
    finalTranscriptRef.current = "";
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setError(null);
  }

  async function handleFetchUrl(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!urlInput.trim()) return;
    setError(null);
    setFetchingUrl(true);

    try {
      const res = await fetch("/api/speaking/read-aloud/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to extract article.");
      }
      const article = data.article as ExtractedArticle;
      resetReaderState(
        article.fullText,
        article.title,
        article.url,
        article.domain
      );
      setShowPasteEditor(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load this article URL."
      );
      setShowPasteEditor(true);
    } finally {
      setFetchingUrl(false);
    }
  }

  function handleLoadSample() {
    resetReaderState(
      SAMPLE_ARTICLE.text,
      SAMPLE_ARTICLE.title,
      null,
      SAMPLE_ARTICLE.domain
    );
    setShowPasteEditor(false);
  }

  function handleSpeedPreset(wpm: number, rate: number) {
    setTargetWpm(wpm);
    setPlaybackRate(rate);
  }

  function stopTts() {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setTtsPlaying(false);
  }

  async function handleListenModel() {
    if (!articleText.trim()) return;
    if (ttsPlaying) {
      stopTts();
      return;
    }

    stopTts();
    setTtsPlaying(true);

    // Speak from current paragraph/word window up to 1800 chars so TTS endpoint stays within limit
    const excerpt = wordRefs
      .slice(cursorIndex, cursorIndex + 220)
      .map((w) => w.display)
      .join(" ")
      .slice(0, 1800);

    if (ttsConfigured) {
      try {
        const res = await fetch("/api/speaking/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: excerpt }),
        });
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audio.playbackRate = playbackRate;
          ttsAudioRef.current = audio;
          audio.onended = () => {
            URL.revokeObjectURL(url);
            setTtsPlaying(false);
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            setTtsPlaying(false);
          };
          await audio.play();
          return;
        }
      } catch {
        // Fallback to browser synthesis
      }
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(excerpt);
      utter.lang = "en-US";
      utter.rate = playbackRate;
      utter.onend = () => setTtsPlaying(false);
      utter.onerror = () => setTtsPlaying(false);
      window.speechSynthesis.speak(utter);
    } else {
      setTtsPlaying(false);
    }
  }

  function startSpeechRecognition() {
    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) return;

    try {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscriptRef.current =
              `${finalTranscriptRef.current} ${transcript}`.trim();
          } else {
            interim += transcript;
          }
        }
        const combined = `${finalTranscriptRef.current} ${interim}`.trim();
        liveTranscriptRef.current = combined;
        setLiveTranscript(combined);

        if (karaokeMode === "voice") {
          const nextCursor = advanceClientKaraokeCursor(
            normalizedWords,
            cursorIndexRef.current,
            `${transcriptTailForTrack(event)}`
          );
          if (nextCursor > cursorIndexRef.current) {
            cursorIndexRef.current = nextCursor;
            setCursorIndex(nextCursor);
            const reached = Math.min(totalWordCount, nextCursor + 1);
            if (reached > furthestReadRef.current) {
              furthestReadRef.current = reached;
              setFurthestReadIndex(reached);
            }
          }
        }
      };
      rec.onerror = () => {};
      rec.start();
      recognitionRef.current = rec;
    } catch {
      // ignore SpeechRecognition failure
    }
  }

  function transcriptTailForTrack(event: SpeechRecognitionEventLike): string {
    const startIdx = Math.max(0, event.results.length - 3);
    const parts: string[] = [];
    for (let i = startIdx; i < event.results.length; i++) {
      parts.push(event.results[i][0].transcript);
    }
    return parts.join(" ").trim();
  }

  async function startRecording() {
    if (totalWordCount === 0) return;
    setMicError(null);
    setError(null);
    stopTts();
    setPendingAudio(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setLiveTranscript("");
    liveTranscriptRef.current = "";
    finalTranscriptRef.current = "";

    // Reset cursor to 0 if finished, otherwise keep user's chosen starting word
    if (cursorIndexRef.current >= totalWordCount - 1) {
      cursorIndexRef.current = 0;
      setCursorIndex(0);
    }
    furthestReadRef.current = Math.max(1, cursorIndexRef.current + 1);
    setFurthestReadIndex(furthestReadRef.current);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError(
        "Microphone capture is unavailable in this browser/context. Use Audio File Upload or HTTPS."
      );
      return;
    }

    try {
      const audioConstraints: MediaTrackConstraints | boolean = selectedDeviceId
        ? { deviceId: { exact: selectedDeviceId } }
        : true;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
        });
      } catch (firstErr) {
        const name = (firstErr as { name?: string })?.name ?? "";
        if (selectedDeviceId && (name === "NotFoundError" || name === "OverconstrainedError")) {
          setSelectedDeviceId("");
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw firstErr;
        }
      }

      streamRef.current = stream;
      refreshDevices();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const updateVolume = () => {
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setVolume(Math.min(100, Math.round((avg / 128) * 100)));
        animRef.current = requestAnimationFrame(updateVolume);
      };
      updateVolume();

      const mimeType = getSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        if (recordTimerRef.current) clearInterval(recordTimerRef.current);
        if (animRef.current) cancelAnimationFrame(animRef.current);
        setVolume(0);
        setTimedRunning(false);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        audioCtxRef.current?.close().catch(() => {});
        try {
          recognitionRef.current?.stop();
        } catch {
          // ignore
        }

        const durationSec = Math.max(
          1,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        );
        const rawBlob = new Blob(chunksRef.current, {
          type: mimeType || "audio/webm",
        });

        let finalBlob = rawBlob;
        let finalDurationSec = durationSec;
        try {
          const converted = await convertBlobToWavWithDuration(
            rawBlob,
            durationSec
          );
          finalBlob = converted.blob;
          if (converted.durationSeconds && converted.durationSeconds > 0) {
            finalDurationSec = converted.durationSeconds;
          }
        } catch {
          finalBlob = rawBlob;
        }

        const url = URL.createObjectURL(finalBlob);
        setPreviewUrl(url);

        const spoken =
          finalTranscriptRef.current.trim() || liveTranscriptRef.current.trim();

        setPendingAudio({
          blob: finalBlob,
          durationSeconds: finalDurationSec,
          browserTranscript: spoken,
          stoppedAtWordIndex: furthestReadRef.current,
        });
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      startTimeRef.current = Date.now();
      setElapsed(0);
      setRecording(true);
      if (karaokeMode === "timed") {
        setTimedRunning(true);
      }
      startSpeechRecognition();

      recordTimerRef.current = setInterval(() => {
        setElapsed(Math.round((Date.now() - startTimeRef.current) / 1000));
      }, 250);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Microphone access failed.";
      setMicError(
        `Microphone error: ${msg}. Try picking a device or upload an audio file instead.`
      );
    }
  }

  function stopRecordingEarlyOrComplete() {
    setTimedRunning(false);
    if (mediaRecorderRef.current && recording) {
      setRecording(false);
      mediaRecorderRef.current.stop();
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProcessingAudio(true);
    setMicError(null);
    setError(null);

    try {
      const buf = await file.arrayBuffer();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      const durationSec = Math.max(1, Math.round(decoded.duration));
      await ctx.close().catch(() => {});

      const converted = await convertBlobToWavWithDuration(file, durationSec);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(converted.blob));
      setPendingAudio({
        blob: converted.blob,
        durationSeconds: converted.durationSeconds ?? durationSec,
        browserTranscript: "",
        stoppedAtWordIndex: furthestReadIndex > 0 ? furthestReadIndex : 0,
      });
    } catch (err) {
      setMicError(
        err instanceof Error
          ? `Could not decode audio file: ${err.message}`
          : "Unsupported audio file."
      );
    } finally {
      setProcessingAudio(false);
      e.target.value = "";
    }
  }

  async function handleSubmitEvaluation() {
    if (!pendingAudio || !articleText.trim()) return;
    setSubmitting(true);
    setError(null);

    try {
      const form = new FormData();
      form.append("audio", pendingAudio.blob, "read-aloud.wav");
      form.append("title", articleTitle.trim() || "Read-Aloud Article");
      form.append("sourceUrl", sourceUrl ?? "");
      form.append("sourceDomain", sourceDomain);
      form.append("articleText", articleText);
      form.append("durationSeconds", String(pendingAudio.durationSeconds));
      form.append("browserTranscriptFallback", pendingAudio.browserTranscript);
      form.append(
        "stoppedAtWordIndex",
        String(pendingAudio.stoppedAtWordIndex)
      );

      const res = await fetch("/api/speaking/read-aloud/attempts", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to evaluate read-aloud recording.");
      }
      router.push(`/speaking/read-aloud/${data.attemptId}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to grade read-aloud recording."
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-5">
      {/* Header & Back link */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/speaking"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to IELTS Speaking
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Newspaper className="h-5 w-5 text-indigo-600" />
            News Read-Aloud &amp; Karaoke Coach
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            Paste any newspaper link (or text), read aloud with live karaoke
            highlighting, stop whenever you want on long articles, and get feedback
            on word accuracy, accent clarity, and intonation.
          </p>
        </div>
      </div>

      {/* Step 1: URL Loader + Paste Fallback */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <form
          onSubmit={handleFetchUrl}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste newspaper or article link (https://...)"
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              disabled={fetchingUrl || !urlInput.trim()}
              className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
            >
              {fetchingUrl ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Fetching…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Load Article
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowPasteEditor((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
                showPasteEditor
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              Paste / Edit Text
            </button>

            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              <FileText className="h-3.5 w-3.5" />
              Try Sample
            </button>
          </div>
        </form>

        {showPasteEditor ? (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <input
              type="text"
              value={articleTitle}
              onChange={(e) => setArticleTitle(e.target.value)}
              placeholder="Article headline / title"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            <textarea
              rows={6}
              value={articleText}
              onChange={(e) => {
                setArticleText(e.target.value);
                setCursorIndex(0);
                cursorIndexRef.current = 0;
                setFurthestReadIndex(0);
                furthestReadRef.current = 0;
              }}
              placeholder="Paste or edit the newspaper paragraphs here (works great for paywalled sites)..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm leading-6 text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowPasteEditor(false)}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Done Editing
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <div>{error}</div>
        </div>
      ) : null}

      {totalWordCount === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <div className="mx-auto max-w-md space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Newspaper className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-semibold text-slate-900">
              Load a Newspaper Article to Begin
            </h2>
            <p className="text-sm text-slate-600">
              Paste a link from BBC, The Guardian, Reuters, or any English news
              site—or click <strong>Try Sample</strong> to test the karaoke reader
              and pronunciation coach immediately.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Speed & Karaoke Control Strip */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              {/* Highlight Mode Toggle */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="grid grid-cols-2 sm:inline-flex gap-1 rounded-xl bg-slate-100 p-1 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setKaraokeMode("voice");
                      setTimedRunning(false);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      karaokeMode === "voice"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Voice-Follow Karaoke
                  </button>
                  <button
                    type="button"
                    onClick={() => setKaraokeMode("timed")}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      karaokeMode === "timed"
                        ? "bg-white text-slate-900 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Timed Teleprompter
                  </button>
                </div>

                {karaokeMode === "timed" && !recording ? (
                  <button
                    type="button"
                    onClick={() => setTimedRunning((p) => !p)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    {timedRunning ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        Pause Scroll
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        Preview Scroll
                      </>
                    )}
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={handleListenModel}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    ttsPlaying
                      ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {ttsPlaying ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      Stop Model Voice
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      Listen Model ({playbackRate}×)
                    </>
                  )}
                </button>
              </div>

              {/* Speed Control (WPM + Audio Rate Presets) */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Gauge className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Speed:</span>
                </div>

                <div className="inline-flex rounded-lg bg-slate-100 p-0.5">
                  {SPEED_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleSpeedPreset(preset.wpm, preset.rate)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                        playbackRate === preset.rate
                          ? "bg-white text-indigo-700 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={80}
                    max={230}
                    step={5}
                    value={targetWpm}
                    aria-label="Karaoke reading speed in words per minute"
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setTargetWpm(val);
                      setPlaybackRate(Math.round((val / 140) * 100) / 100);
                    }}
                    className="w-24 sm:w-28 accent-indigo-600"
                  />
                  <span className="font-mono text-xs font-semibold text-slate-700 min-w-[60px]">
                    {targetWpm} WPM
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Karaoke Article Text Box */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="border-b border-slate-200 bg-slate-50/70 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  {articleTitle || "Untitled Article"}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                  {sourceDomain ? <span>{sourceDomain}</span> : null}
                  <span>·</span>
                  <span>{totalWordCount} words</span>
                  <span>·</span>
                  <span className="font-medium text-indigo-700">
                    Cursor: {Math.min(totalWordCount, cursorIndex + 1)} /{" "}
                    {totalWordCount}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCursorIndex(0);
                  cursorIndexRef.current = 0;
                  setFurthestReadIndex(0);
                  furthestReadRef.current = 0;
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Highlight
              </button>
            </div>

            <div className="max-h-[52vh] lg:max-h-[56vh] overflow-y-auto px-4 py-5 sm:px-6 space-y-4">
              {wordsByParagraph.map((paraWords, pIdx) => (
                <p
                  key={pIdx}
                  className="text-base sm:text-[17px] leading-8 sm:leading-9 text-slate-800"
                >
                  {paraWords.map((w, localIdx) => {
                    const isNormalized = w.normalized.length > 0;
                    const isCurrent = isNormalized && w.index === cursorIndex;
                    const isSpoken = isNormalized && w.index < cursorIndex;

                    return (
                      <span key={`${pIdx}-${localIdx}`}>
                        <button
                          type="button"
                          ref={isCurrent ? activeWordRef : undefined}
                          onClick={() => {
                            if (!isNormalized) return;
                            setCursorIndex(w.index);
                            cursorIndexRef.current = w.index;
                            if (w.index + 1 > furthestReadRef.current) {
                              furthestReadRef.current = w.index + 1;
                              setFurthestReadIndex(w.index + 1);
                            }
                          }}
                          className={`inline rounded px-0.5 transition-colors cursor-pointer ${
                            isCurrent
                              ? "bg-indigo-600 text-white font-semibold px-1 shadow-xs"
                              : isSpoken
                                ? "bg-emerald-50 text-emerald-900"
                                : "hover:bg-slate-100"
                          }`}
                        >
                          {w.display}
                        </button>{" "}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>
          </section>

          {/* Recorder & Early-Stop Controls */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            {micError ? (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{micError}</span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {!recording ? (
                  <button
                    type="button"
                    disabled={submitting || processingAudio}
                    onClick={startRecording}
                    className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
                  >
                    <Mic className="h-4 w-4" />
                    {pendingAudio ? "Re-record Aloud" : "Start Reading Aloud"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecordingEarlyOrComplete}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-slate-800"
                  >
                    <Square className="h-4 w-4 fill-current text-rose-400" />
                    Stop Reading Here
                  </button>
                )}

                {!recording ? (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={submitting || processingAudio}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {processingAudio ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      Upload Audio
                    </button>
                  </>
                ) : null}

                <span
                  className={`font-mono text-sm font-semibold ${
                    recording ? "text-rose-600" : "text-slate-600"
                  }`}
                >
                  {formatDuration(
                    pendingAudio && !recording
                      ? pendingAudio.durationSeconds
                      : elapsed
                  )}
                </span>
              </div>

              {/* Mic selector + Volume bar */}
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                {devices.length > 0 && !recording ? (
                  <select
                    value={selectedDeviceId}
                    onChange={(e) => setSelectedDeviceId(e.target.value)}
                    aria-label="Microphone input device"
                    className="w-full sm:w-auto sm:max-w-[180px] rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">Default Mic</option>
                    {devices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Microphone ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                ) : null}

                <div className="flex flex-1 sm:flex-initial items-center gap-2 min-w-[110px]">
                  <Volume2 className="h-4 w-4 text-slate-400" />
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-75"
                      style={{ width: `${volume}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {recording && liveTranscript ? (
              <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 border border-slate-200/70">
                <span className="font-semibold text-slate-500">Hearing: </span>
                {liveTranscript}
              </div>
            ) : null}

            {pendingAudio && previewUrl && !recording ? (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <audio
                    ref={previewAudioRef}
                    controls
                    src={previewUrl}
                    className="w-full h-9"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-medium text-slate-500">
                      Playback:
                    </span>
                    {SPEED_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setPlaybackRate(p.rate)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${
                          playbackRate === p.rate
                            ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                            : "border-slate-200 bg-white text-slate-600"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    Ready to grade{" "}
                    {pendingAudio.stoppedAtWordIndex > 0 &&
                    pendingAudio.stoppedAtWordIndex < totalWordCount ? (
                      <span>
                        portion read (stopped around word{" "}
                        <strong>{pendingAudio.stoppedAtWordIndex}</strong> of{" "}
                        {totalWordCount} — unread text will not be penalized)
                      </span>
                    ) : (
                      <span>your recorded reading</span>
                    )}
                    .
                  </div>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitEvaluation}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Analyzing Pronunciation &amp; Intonation…
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        Save &amp; Get Pronunciation Feedback
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Tip: On long articles, press{" "}
                <strong>Stop Reading Here</strong> anytime you want to finish
                early — we only grade up to where you stopped.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
