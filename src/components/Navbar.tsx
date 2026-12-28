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
    `inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 sm:px-3 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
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
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-3 py-2.5 sm:px-6 md:flex-row md:items-center md:justify-between md:py-3">
        <div className="flex items-center justify-between gap-3 md:justify-start md:gap-6">
          <Link href="/" className="flex items-center gap-2 text-slate-900 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
              <BookOpenCheck className="h-4 w-4" />
            </span>
            <div className="leading-tight min-w-0">
              <div className="text-sm font-semibold tracking-tight truncate">
                IELTS Academic Studio
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Writing, Speaking &amp; Reading
              </div>
            </div>
          </Link>

          {/* Mobile compact LLM warning/badge */}
          <div className="flex md:hidden items-center shrink-0">
            {llm && !llm.configured ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                title="Set OPENAI_API_KEY in .env.local"
              >
                <AlertTriangle className="h-3 w-3" />
                No key
              </span>
            ) : llm?.configured ? (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
                title={statusTooltip}
              >
                <CheckCircle2 className="h-3 w-3" />
                <span className="max-w-[90px] truncate">{llm.model}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 md:flex-1">
          <nav className="flex w-full md:w-auto flex-wrap items-center gap-1">
            <Link href="/" className={navLinkClass(isHome)}>
              <LayoutGrid className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Studio</span>
            </Link>
            <Link href="/writing" className={navLinkClass(isWriting)}>
              <PenLine className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Writing
            </Link>
            <Link href="/speaking" className={navLinkClass(isSpeaking)}>
              <Mic className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Speaking
            </Link>
            <Link href="/reading" className={navLinkClass(isReading)}>
              <BookOpen className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              Reading
            </Link>
            <Link href="/history" className={navLinkClass(isHistory)}>
              <History className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              History
            </Link>
          </nav>

          <div className="hidden md:flex items-center gap-2 shrink-0">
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
      </div>
    </header>
  );
}
