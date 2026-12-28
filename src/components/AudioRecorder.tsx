"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  RotateCcw,
  Square,
  Upload,
  Volume2,
} from "lucide-react";
import { formatDuration } from "@/lib/ielts";
import { convertBlobToWav, convertBlobToWavWithDuration } from "@/lib/wav";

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

export function AudioRecorder({
  maxSeconds,
  minSeconds,
  disabled,
  onRecordingComplete,
}: {
  maxSeconds?: number;
  minSeconds?: number;
  disabled?: boolean;
  onRecordingComplete: (result: {
    blob: Blob;
    durationSeconds: number;
    browserTranscript: string;
  }) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [processingFile, setProcessingFile] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [volume, setVolume] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startTimeRef = useRef<number>(0);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const finalTranscriptRef = useRef<string>("");

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const inputs = all.filter((d) => d.kind === "audioinput");
      setDevices(inputs);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.enumerateDevices) return;
    let active = true;

    const loadInputs = () => {
      md.enumerateDevices()
        .then((all) => {
          if (active) {
            setDevices(all.filter((d) => d.kind === "audioinput"));
          }
        })
        .catch(() => {});
    };

    loadInputs();
    md.addEventListener?.("devicechange", loadInputs);
    return () => {
      active = false;
      md.removeEventListener?.("devicechange", loadInputs);
    };
  }, []);

  function cleanupAudioGraph() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (animRef.current !== null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setVolume(0);
  }

  useEffect(() => {
    return () => {
      cleanupAudioGraph();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function acquireAudioStream(): Promise<MediaStream> {
    const primary: MediaStreamConstraints = selectedDeviceId
      ? { audio: { deviceId: { exact: selectedDeviceId } } }
      : { audio: true };

    try {
      return await navigator.mediaDevices.getUserMedia(primary);
    } catch (firstErr) {
      const name = firstErr instanceof Error ? firstErr.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        throw firstErr;
      }

      // Fallback 1: disable WebRTC echoCancellation/noiseSuppression (fixes some 1-ch USB mics on macOS)
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: selectedDeviceId
            ? {
                deviceId: { ideal: selectedDeviceId },
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
              }
            : {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
              },
        });
      } catch {
        // Fallback 2: enumerate every available audioinput and try each explicitly
        if (navigator.mediaDevices.enumerateDevices) {
          const inputs = (await navigator.mediaDevices.enumerateDevices()).filter(
            (d) => d.kind === "audioinput" && d.deviceId
          );
          for (const input of inputs) {
            try {
              return await navigator.mediaDevices.getUserMedia({
                audio: {
                  deviceId: { exact: input.deviceId },
                  echoCancellation: false,
                },
              });
            } catch {
              // keep trying remaining inputs
            }
          }
        }
        throw firstErr;
      }
    }
  }

  async function startRecording() {
    setMicError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    finalTranscriptRef.current = "";
    setLiveTranscript("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError(
        "Microphone capture is unavailable in this browser context. Open via https:// (Caddy) or http://localhost."
      );
      return;
    }

    try {
      const stream = await acquireAudioStream();
      streamRef.current = stream;
      refreshDevices();

      const mimeType = getSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const duration = Math.max(
          1,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        );
        const rawBlob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        cleanupAudioGraph();
        const wavBlob = await convertBlobToWav(rawBlob, 16000);
        const url = URL.createObjectURL(wavBlob);
        setPreviewUrl(url);
        setRecording(false);
        onRecordingComplete({
          blob: wavBlob,
          durationSeconds: duration,
          browserTranscript: finalTranscriptRef.current.trim(),
        });
      };

      // Live volume meter via Web Audio API
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const updateMeter = () => {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          setVolume(Math.min(100, Math.round((avg / 128) * 100)));
          animRef.current = requestAnimationFrame(updateMeter);
        };
        animRef.current = requestAnimationFrame(updateMeter);
      }

      // Optional browser speech recognition fallback in parallel
      const win = window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = "en-US";
          rec.onresult = (event) => {
            let finalText = "";
            let interimText = "";
            for (let i = 0; i < event.results.length; i++) {
              const res = event.results[i];
              const txt = res[0]?.transcript ?? "";
              if (res.isFinal) finalText += `${txt} `;
              else interimText += txt;
            }
            finalTranscriptRef.current = finalText.trim();
            setLiveTranscript(`${finalText}${interimText}`.trim());
          };
          rec.onerror = () => {};
          rec.start();
          recognitionRef.current = rec;
        } catch {
          // Non-fatal fallback
        }
      }

      startTimeRef.current = Date.now();
      setElapsed(0);
      setRecording(true);
      recorder.start(250);

      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startTimeRef.current) / 1000);
        setElapsed(secs);
        if (maxSeconds && secs >= maxSeconds) {
          if (mediaRecorderRef.current?.state === "recording") {
            mediaRecorderRef.current.stop();
          }
        }
      }, 250);
    } catch (err) {
      cleanupAudioGraph();
      const name = err instanceof Error ? err.name : "";
      if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        let detected = "0 audioinput devices visible to browser";
        try {
          const inputs = (
            await navigator.mediaDevices.enumerateDevices()
          ).filter((d) => d.kind === "audioinput");
          if (inputs.length > 0) {
            detected = `${inputs.length} input(s) seen: ${inputs
              .map((d, i) => d.label || `device #${i + 1}`)
              .join(", ")}`;
          }
        } catch {
          // ignore
        }
        setMicError(
          `Browser could not open microphone (${detected}). If your USB mic (e.g. MCP01) is active in macOS Sound Settings, check browser site microphone settings (chrome://settings/content/microphone), check macOS Privacy & Security → Microphone, or restart the browser.`
        );
      } else if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setMicError(
          "Microphone permission was denied. Allow mic access for this site in your browser and macOS Privacy & Security → Microphone."
        );
      } else {
        setMicError(
          err instanceof Error
            ? `Microphone error: ${err.message}`
            : "Could not access microphone."
        );
      }
    }
  }

  function stopRecording() {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === "recording"
    ) {
      mediaRecorderRef.current.stop();
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setMicError(null);
    setProcessingFile(true);
    try {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      const { blob: wavBlob, durationSeconds } =
        await convertBlobToWavWithDuration(file, 16000);
      const url = URL.createObjectURL(wavBlob);
      setPreviewUrl(url);
      setElapsed(durationSeconds ?? 15);
      onRecordingComplete({
        blob: wavBlob,
        durationSeconds: durationSeconds ?? 15,
        browserTranscript: "",
      });
    } catch (err) {
      setMicError(
        err instanceof Error ? err.message : "Failed to load audio file."
      );
    } finally {
      setProcessingFile(false);
    }
  }

  const reachedMin = minSeconds ? elapsed >= minSeconds : true;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
      {micError ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 leading-relaxed">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{micError}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {!recording ? (
            <button
              type="button"
              disabled={disabled || processingFile}
              onClick={startRecording}
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50 transition-colors"
            >
              {previewUrl ? (
                <>
                  <RotateCcw className="h-4 w-4" />
                  Re-record
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" />
                  Start Speaking
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-slate-800 transition-colors"
            >
              <Square className="h-4 w-4 fill-current text-rose-400" />
              Stop Recording
            </button>
          )}

          {!recording ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                type="button"
                disabled={disabled || processingFile}
                onClick={() => fileInputRef.current?.click()}
                title="Upload a pre-recorded audio clip (m4a, mp3, wav, webm)"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {processingFile ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Converting…
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Upload Audio
                  </>
                )}
              </button>
            </>
          ) : null}

          <div className="flex items-center gap-2">
            {recording ? (
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
            ) : null}
            <span className="font-mono text-sm font-semibold text-slate-800">
              {formatDuration(elapsed)}
              {maxSeconds ? ` / ${formatDuration(maxSeconds)}` : ""}
            </span>
            {minSeconds && recording ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  reachedMin
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {reachedMin
                  ? "Minimum 1:00 reached"
                  : `Aim for ${formatDuration(minSeconds)}+`}
              </span>
            ) : null}
          </div>
        </div>

        {/* Mic Selector + Live Volume Meter */}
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
                className="h-full rounded-full bg-indigo-600 transition-all duration-75"
                style={{ width: `${volume}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {recording && liveTranscript ? (
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          <span className="font-semibold text-slate-600">Live preview: </span>
          {liveTranscript}
        </div>
      ) : null}

      {!recording && previewUrl ? (
        <div className="pt-1">
          <audio controls src={previewUrl} className="w-full h-9" />
        </div>
      ) : null}
    </div>
  );
}
