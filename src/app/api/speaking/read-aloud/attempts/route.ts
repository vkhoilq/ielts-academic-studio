import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  createReadAloudAttempt,
  getSpeakingAudioDir,
  listReadAloudAttempts,
} from "@/lib/db";
import { snapHalfBand } from "@/lib/ielts";
import {
  callMultimodalAudioEvaluation,
  callStructuredJson,
  getLlmConfigSummary,
  transcribeAudioFile,
} from "@/lib/llm";
import {
  alignSpokenToArticlePrefix,
  buildReadAloudGradingPrompts,
  splitArticleParagraphs,
  tokenizeArticleWords,
} from "@/lib/read-aloud";
import {
  ReadAloudEvaluationPayloadSchema,
  type PronunciationBasis,
} from "@/lib/types";

function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mp4") || lower.includes("m4a")) return "m4a";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  return "webm";
}

export async function GET(req: Request) {
  await connection();
  try {
    const url = new URL(req.url);
    const search = url.searchParams.get("search") || undefined;
    const limitParam = url.searchParams.get("limit");
    const limit = limitParam
      ? Math.min(Math.max(Number(limitParam) || 50, 1), 200)
      : 100;

    const data = listReadAloudAttempts({ search, limit });
    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to list read-aloud attempts";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();

    const title =
      String(formData.get("title") ?? "").trim() || "Read-Aloud Practice";
    const sourceUrlRaw = String(formData.get("sourceUrl") ?? "").trim();
    const sourceUrl = sourceUrlRaw || null;
    let sourceDomain = String(formData.get("sourceDomain") ?? "").trim();
    if (!sourceDomain && sourceUrl) {
      try {
        sourceDomain = new URL(sourceUrl).hostname.replace(/^www\./, "");
      } catch {
        sourceDomain = "";
      }
    }

    const articleText = String(formData.get("articleText") ?? "").trim();
    const durationSecondsRaw = Number(formData.get("durationSeconds") ?? "0");
    const browserTranscript = String(
      formData.get("browserTranscriptFallback") ?? ""
    ).trim();
    const manualTranscript = String(
      formData.get("manualTranscriptOverride") ?? ""
    ).trim();
    const stoppedAtRaw = Number(formData.get("stoppedAtWordIndex") ?? "0");
    const stoppedAtWordIndex =
      Number.isFinite(stoppedAtRaw) && stoppedAtRaw > 0
        ? Math.floor(stoppedAtRaw)
        : undefined;

    if (!articleText || articleText.length < 15) {
      return NextResponse.json(
        { error: "Article text must contain at least 15 characters." },
        { status: 400 }
      );
    }

    const paragraphs = splitArticleParagraphs(articleText);
    const allRefWords = tokenizeArticleWords(articleText);
    const totalWordCount = allRefWords.length;

    const attemptId = crypto.randomUUID();
    const audioField = formData.get("audio");

    let audioPath: string | null = null;
    let mimeType = "audio/webm";

    if (audioField && audioField instanceof File && audioField.size > 0) {
      mimeType = audioField.type || "audio/webm";
      const ext = extensionFromMime(mimeType);
      const dir = path.join(getSpeakingAudioDir(), "read-aloud");
      fs.mkdirSync(dir, { recursive: true });
      audioPath = path.join(dir, `${attemptId}.${ext}`);
      const buffer = Buffer.from(await audioField.arrayBuffer());
      fs.writeFileSync(audioPath, buffer);
    }

    const config = getLlmConfigSummary();
    let transcriptText = manualTranscript;
    let sttDuration: number | undefined;
    let sttWarning: string | null = null;

    if (!transcriptText && audioPath && config.stt.configured) {
      try {
        const stt = await transcribeAudioFile({
          filePath: audioPath,
          mimeType,
          promptHint: `Read aloud of English news article "${title}": ${allRefWords
            .slice(0, 60)
            .map((w) => w.display)
            .join(" ")}`,
        });
        transcriptText = stt.text;
        sttDuration = stt.durationSeconds;
      } catch (err) {
        sttWarning =
          err instanceof Error
            ? `STT endpoint failed (${err.message}); used browser transcript fallback.`
            : "STT endpoint failed; used browser transcript fallback.";
        transcriptText = browserTranscript;
      }
    } else if (!transcriptText) {
      transcriptText = browserTranscript;
    }

    if (!transcriptText) {
      transcriptText = "[No speech transcribed]";
    }

    const durationSeconds = Math.max(
      1,
      Math.round(
        sttDuration ??
          (Number.isFinite(durationSecondsRaw) ? durationSecondsRaw : 0)
      )
    );

    const alignment = alignSpokenToArticlePrefix(
      articleText,
      transcriptText,
      stoppedAtWordIndex
    );

    const spokenWordCount = transcriptText
      .split(/\s+/)
      .filter(Boolean).length;
    const wpm =
      durationSeconds > 0 && transcriptText !== "[No speech transcribed]"
        ? Math.round(((spokenWordCount / durationSeconds) * 60) * 10) / 10
        : 0;

    const evaluatedExcerpt = allRefWords
      .slice(0, alignment.evaluatedUpToIndex)
      .map((w) => w.display)
      .join(" ");

    const wantsAudioEval = config.audioEval.configured && Boolean(audioPath);
    let evaluationBasis: PronunciationBasis = wantsAudioEval
      ? "audio_model"
      : "transcript_inferred";

    let rawEval;
    let modelUsed;

    if (wantsAudioEval && audioPath) {
      try {
        const prompts = buildReadAloudGradingPrompts({
          title,
          sourceDomain,
          referenceExcerpt: evaluatedExcerpt,
          evaluatedWordCount: alignment.evaluatedUpToIndex,
          totalWordCount,
          transcriptText,
          durationSeconds,
          wpm,
          alignment,
          basis: "audio_model",
        });
        const res = await callMultimodalAudioEvaluation({
          systemPrompt: prompts.systemPrompt,
          userPrompt: prompts.userPrompt,
          audioClips: [
            { label: `Article Read-Aloud ("${title}")`, filePath: audioPath },
          ],
          schema: ReadAloudEvaluationPayloadSchema,
          temperature: 0.2,
        });
        rawEval = res.data;
        modelUsed = res.modelUsed;
      } catch {
        evaluationBasis = "transcript_inferred";
      }
    }

    if (!rawEval) {
      if (!config.configured) {
        if (audioPath) {
          try {
            fs.rmSync(audioPath, { force: true });
          } catch {
            // ignore cleanup error
          }
        }
        return NextResponse.json(
          {
            error:
              "No text or audio LLM key is configured. Set OPENAI_API_KEY (or AUDIO_EVAL_API_KEY) in .env.local.",
          },
          { status: 500 }
        );
      }

      const prompts = buildReadAloudGradingPrompts({
        title,
        sourceDomain,
        referenceExcerpt: evaluatedExcerpt,
        evaluatedWordCount: alignment.evaluatedUpToIndex,
        totalWordCount,
        transcriptText,
        durationSeconds,
        wpm,
        alignment,
        basis: "transcript_inferred",
      });
      const res = await callStructuredJson({
        systemPrompt: prompts.systemPrompt,
        userPrompt: prompts.userPrompt,
        schema: ReadAloudEvaluationPayloadSchema,
        temperature: 0.2,
      });
      rawEval = res.data;
      modelUsed = res.modelUsed;
    }

    const normalizedEval = {
      ...rawEval,
      overallScore: Math.max(0, Math.min(100, Math.round(rawEval.overallScore))),
      intonationScore: Math.max(
        0,
        Math.min(100, Math.round(rawEval.intonationScore))
      ),
      stressAndRhythmScore: Math.max(
        0,
        Math.min(100, Math.round(rawEval.stressAndRhythmScore))
      ),
      clarityAndArticulationScore: Math.max(
        0,
        Math.min(100, Math.round(rawEval.clarityAndArticulationScore))
      ),
      estimatedPronunciationBand: snapHalfBand(
        rawEval.estimatedPronunciationBand
      ),
    };

    createReadAloudAttempt({
      id: attemptId,
      title,
      sourceUrl,
      sourceDomain,
      articleText,
      paragraphs,
      evaluatedWordCount: alignment.evaluatedUpToIndex,
      totalWordCount,
      transcriptText,
      audioPath,
      durationSeconds,
      wpm,
      accuracyPercent: alignment.accuracyPercent,
      overallScore: normalizedEval.overallScore,
      pronunciationBand: normalizedEval.estimatedPronunciationBand,
      evaluationBasis,
      modelName: modelUsed ?? "unknown",
      alignment,
      evaluation: normalizedEval,
    });

    return NextResponse.json(
      {
        attemptId,
        sttWarning,
        evaluationBasis,
      },
      { status: 201 }
    );
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to grade read-aloud recording.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
