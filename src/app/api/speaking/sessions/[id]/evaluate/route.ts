import { NextResponse } from "next/server";
import {
  getSpeakingSessionById,
  getSpeakingTurnsForSession,
  saveSpeakingEvaluation,
} from "@/lib/db";
import {
  buildSpeakingGradingPrompts,
  calculateOverallBand,
  snapHalfBand,
} from "@/lib/ielts";
import {
  callMultimodalAudioEvaluation,
  callStructuredJson,
  getLlmConfigSummary,
} from "@/lib/llm";
import {
  SpeakingEvaluationPayloadSchema,
  type PronunciationBasis,
} from "@/lib/types";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const session = getSpeakingSessionById(id);
    if (!session) {
      return NextResponse.json(
        { error: "Speaking session not found." },
        { status: 404 }
      );
    }

    const turns = getSpeakingTurnsForSession(id);
    if (turns.length === 0) {
      return NextResponse.json(
        { error: "Record at least one spoken answer before evaluating." },
        { status: 400 }
      );
    }

    const config = getLlmConfigSummary();
    const audioClips = turns
      .filter((t) => Boolean(t.audioPath))
      .map((t) => ({
        label: `TurnIndex ${t.turnIndex} (Part ${t.part})`,
        filePath: t.audioPath as string,
      }));

    const wantsAudioEval =
      config.audioEval.configured && audioClips.length > 0;

    let pronunciationBasis: PronunciationBasis = wantsAudioEval
      ? "audio_model"
      : "transcript_inferred";

    const buildPrompts = (basis: PronunciationBasis) =>
      buildSpeakingGradingPrompts({
        mode: session.mode,
        theme: session.theme,
        cueCardTitle: session.cueCard?.topicTitle ?? null,
        pronunciationBasis: basis,
        turns: turns.map((t) => ({
          turnIndex: t.turnIndex,
          part: t.part,
          questionText: t.questionText,
          transcriptText: t.transcriptText,
          durationSeconds: t.durationSeconds,
          wordCount: t.wordCount,
          wpm: t.wpm,
          fillerCount: t.fillerCount,
        })),
      });

    let rawEval;
    let modelUsed;

    if (wantsAudioEval) {
      try {
        const prompts = buildPrompts("audio_model");
        const res = await callMultimodalAudioEvaluation({
          systemPrompt: prompts.systemPrompt,
          userPrompt: prompts.userPrompt,
          audioClips,
          schema: SpeakingEvaluationPayloadSchema,
          temperature: 0.2,
        });
        rawEval = res.data;
        modelUsed = res.modelUsed;
      } catch (err) {
        console.warn(
          "[speaking/evaluate] Multimodal audio evaluation failed; falling back to transcript_inferred:",
          err instanceof Error ? err.message : err
        );
        // Fallback to transcript-based evaluation if audio endpoint rejects payload/format
        pronunciationBasis = "transcript_inferred";
        const prompts = buildPrompts("transcript_inferred");
        const res = await callStructuredJson({
          systemPrompt: prompts.systemPrompt,
          userPrompt: prompts.userPrompt,
          schema: SpeakingEvaluationPayloadSchema,
          temperature: 0.2,
        });
        rawEval = res.data;
        modelUsed = res.modelUsed;
      }
    } else {
      const prompts = buildPrompts("transcript_inferred");
      const res = await callStructuredJson({
        systemPrompt: prompts.systemPrompt,
        userPrompt: prompts.userPrompt,
        schema: SpeakingEvaluationPayloadSchema,
        temperature: 0.2,
      });
      rawEval = res.data;
      modelUsed = res.modelUsed;
    }

    const fcBand = snapHalfBand(rawEval.fluencyAndCoherence.band);
    const lrBand = snapHalfBand(rawEval.lexicalResource.band);
    const graBand = snapHalfBand(rawEval.grammaticalRangeAndAccuracy.band);
    const prBand = snapHalfBand(rawEval.pronunciation.band);
    const overallBand = calculateOverallBand([fcBand, lrBand, graBand, prBand]);

    const normalizedPayload = {
      ...rawEval,
      fluencyAndCoherence: { ...rawEval.fluencyAndCoherence, band: fcBand },
      lexicalResource: { ...rawEval.lexicalResource, band: lrBand },
      grammaticalRangeAndAccuracy: {
        ...rawEval.grammaticalRangeAndAccuracy,
        band: graBand,
      },
      pronunciation: { ...rawEval.pronunciation, band: prBand },
    };

    const evaluationId = saveSpeakingEvaluation({
      sessionId: id,
      modelName: modelUsed,
      overallBand,
      fcBand,
      lrBand,
      graBand,
      prBand,
      pronunciationBasis,
      payload: normalizedPayload,
    });

    return NextResponse.json({
      sessionId: id,
      evaluationId,
      overallBand,
      pronunciationBasis,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to evaluate speaking session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
