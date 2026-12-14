import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  getSpeakingAudioDir,
  getSpeakingSessionById,
  getSpeakingTurnsForSession,
  saveSpeakingTurn,
} from "@/lib/db";
import {
  analyzeSpokenMetrics,
  buildPart3FollowUpPrompts,
} from "@/lib/ielts";
import {
  callStructuredJson,
  getLlmConfigSummary,
  transcribeAudioFile,
} from "@/lib/llm";
import { SpeakingFollowUpSchema, type SpeakingPart } from "@/lib/types";

function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a")) return "m4a";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();

    const sessionId = String(formData.get("sessionId") ?? "").trim();
    const partNum = Number(formData.get("part"));
    const turnIndex = Number(formData.get("turnIndex"));
    const questionText = String(formData.get("questionText") ?? "").trim();
    const userNotes = String(formData.get("userNotes") ?? "");
    const durationSecondsRaw = Number(formData.get("durationSeconds") ?? "0");
    const browserTranscript = String(
      formData.get("browserTranscriptFallback") ?? ""
    ).trim();
    const editedTranscript = String(
      formData.get("manualTranscriptOverride") ?? ""
    ).trim();
    const generateFollowUp =
      String(formData.get("generateFollowUp") ?? "false") === "true";

    if (!sessionId || ![1, 2, 3].includes(partNum) || !Number.isInteger(turnIndex)) {
      return NextResponse.json(
        { error: "Invalid sessionId, part, or turnIndex." },
        { status: 400 }
      );
    }

    const session = getSpeakingSessionById(sessionId);
    if (!session) {
      return NextResponse.json(
        { error: "Speaking session not found." },
        { status: 404 }
      );
    }

    const part = partNum as SpeakingPart;
    const turnId = crypto.randomUUID();
    const audioField = formData.get("audio");

    let audioPath: string | null = null;
    let mimeType = "audio/webm";

    if (audioField && audioField instanceof File && audioField.size > 0) {
      mimeType = audioField.type || "audio/webm";
      const ext = extensionFromMime(mimeType);
      const sessionAudioDir = path.join(getSpeakingAudioDir(), sessionId);
      fs.mkdirSync(sessionAudioDir, { recursive: true });
      audioPath = path.join(sessionAudioDir, `${turnId}.${ext}`);
      const buffer = Buffer.from(await audioField.arrayBuffer());
      fs.writeFileSync(audioPath, buffer);
    }

    const config = getLlmConfigSummary();
    let transcriptText = editedTranscript;
    let sttSource: "stt_api" | "browser" | "manual" = editedTranscript
      ? "manual"
      : "browser";
    let sttDuration: number | undefined;
    let sttWarning: string | null = null;

    if (!transcriptText && audioPath && config.stt.configured) {
      try {
        const stt = await transcribeAudioFile({
          filePath: audioPath,
          mimeType,
          promptHint: `IELTS Speaking Part ${part} response about ${session.theme}. Question: ${questionText}`,
        });
        transcriptText = stt.text;
        sttDuration = stt.durationSeconds;
        sttSource = "stt_api";
      } catch (err) {
        sttWarning =
          err instanceof Error
            ? `STT endpoint failed (${err.message}); used browser transcript fallback.`
            : "STT endpoint failed; used browser transcript fallback.";
        transcriptText = browserTranscript;
        sttSource = "browser";
      }
    } else if (!transcriptText) {
      transcriptText = browserTranscript;
      sttSource = "browser";
    }

    if (!transcriptText) {
      transcriptText = "[No speech transcribed]";
    }

    const durationSeconds = Math.max(
      1,
      Math.round(sttDuration ?? (Number.isFinite(durationSecondsRaw) ? durationSecondsRaw : 0))
    );
    const metrics = analyzeSpokenMetrics(transcriptText, durationSeconds);

    const turn = saveSpeakingTurn({
      id: turnId,
      sessionId,
      part,
      turnIndex,
      questionText,
      userNotes,
      transcriptText,
      audioPath,
      durationSeconds,
      wordCount: metrics.wordCount,
      wpm: metrics.wpm,
      fillerCount: metrics.fillerCount,
    });

    // Optional adaptive Part 3 follow-up based on what the user actually said
    let followUp: { examinerReaction: string; followUpQuestion: string } | null =
      null;
    if (
      generateFollowUp &&
      part === 3 &&
      transcriptText !== "[No speech transcribed]" &&
      config.configured
    ) {
      try {
        const existingTurns = getSpeakingTurnsForSession(sessionId);
        const existingQuestions = [
          ...session.questionsPlan.part3Questions,
          ...existingTurns.map((t) => t.questionText),
        ];
        const { systemPrompt, userPrompt } = buildPart3FollowUpPrompts({
          theme: session.theme,
          lastQuestion: questionText,
          lastTranscript: transcriptText,
          existingQuestions,
        });
        const topicModel = process.env.OPENAI_TOPIC_MODEL?.trim() || undefined;
        const { data } = await callStructuredJson({
          systemPrompt,
          userPrompt,
          schema: SpeakingFollowUpSchema,
          modelOverride: topicModel,
          temperature: 0.7,
        });
        followUp = data;
      } catch {
        // Non-fatal: continue smoothly with pre-planned questions
      }
    }

    return NextResponse.json({
      turn,
      sttSource,
      sttWarning,
      followUp,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save speaking turn";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
