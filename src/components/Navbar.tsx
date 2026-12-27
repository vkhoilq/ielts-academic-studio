"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  History,
  LayoutGrid,
  Mic,
  PenLine,
} from "lucide-react";

interface HealthState {
  ok: boolean;
  llm?: {
    configured: boolean;
    baseUrlHost: string;
    model: string;
    stt?: { configured: boolean; model: string };
    tts?: { configured: boolean; model: string };
    audioEval?: { configured: boolean; mode: string; model: string };
  };
}

export function Navbar() {
  const pathname = usePathname();
  const [health, setHealth] = useState<HealthState | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => res.json())
      .then((data: HealthState) => {
        if (active) setHealth(data);
      })
      .catch(() => {
        if (active) setHealth({ ok: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const navLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-indigo-50 text-indigo-700"
        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;

  const isHome = pathname === "/";
  const isWriting = pathname.startsWith("/writing");
  const isSpeaking =
    pathname === "/speaking" || pathname === "/speaking/";
  const isReading =
    pathname === "/reading" || pathname === "/reading/";
  const isHistory =
    pathname.startsWith("/history") ||
    pathname.startsWith("/submissions") ||
    pathname.startsWith("/speaking/sessions") ||
    pathname.startsWith("/reading/attempts");

  const llm = health?.llm;
  const statusTooltip = llm
    ? [
        `Text: ${llm.configured ? `${llm.model} (${llm.baseUrlHost})` : "Not set"}`,
        `STT: ${llm.stt?.configured ? llm.stt.model : "Browser fallback"}`,
        `TTS: ${llm.tts?.configured ? llm.tts.model : "Browser speech"}`,
        `Pronunciation: ${llm.audioEval?.configured ? llm.audioEval.model : "Transcript-inferred"}`,
      ].join(" · ")
    : "";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <Link href="/" className="flex items-center gap-2 text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <BookOpenCheck className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight">
                IELTS Academic Studio
              </div>
              <div className="text-[11px] text-slate-500">
                Writing, Speaking &amp; Reading
              </div>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
            <Link href="/" className={navLinkClass(isHome)}>
              <LayoutGrid className="h-4 w-4" />
              <span className="hidden sm:inline">Studio</span>
            </Link>
            <Link href="/writing" className={navLinkClass(isWriting)}>
              <PenLine className="h-4 w-4" />
              Writing
            </Link>
            <Link href="/speaking" className={navLinkClass(isSpeaking)}>
              <Mic className="h-4 w-4" />
              Speaking
            </Link>
            <Link href="/reading" className={navLinkClass(isReading)}>
              <BookOpen className="h-4 w-4" />
              Reading
            </Link>
            <Link href="/history" className={navLinkClass(isHistory)}>
              <History className="h-4 w-4" />
              History
            </Link>
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-2">
          {llm ? (
            llm.configured ? (
              <div
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700"
                title={statusTooltip}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span className="max-w-[160px] truncate">{llm.model}</span>
                {llm.stt?.configured ? (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] font-semibold">
                    +STT
                  </span>
                ) : null}
                {llm.tts?.configured ? (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] font-semibold">
                    +TTS
                  </span>
                ) : null}
                {llm.audioEval?.configured ? (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] font-semibold">
                    +AudioEval
                  </span>
                ) : null}
              </div>
            ) : (
              <div
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800"
                title="Set OPENAI_API_KEY in .env.local to enable generation and grading"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>API key missing (.env.local)</span>
              </div>
            )
          ) : null}
        </div>
      </div>
    </header>
  );
}
