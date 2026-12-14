import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSubmissionWithEvaluation,
  getTopicById,
  listSubmissions,
} from "@/lib/db";
import {
  buildGradingPrompts,
  calculateOverallBand,
  countWords,
  snapHalfBand,
} from "@/lib/ielts";
import { callStructuredJson } from "@/lib/llm";
import { EvaluationPayloadSchema } from "@/lib/types";

const SubmitSchema = z.object({
  topicId: z.string().min(1),
  parentSubmissionId: z.string().nullable().optional(),
  essayText: z.string().trim().min(20, "Please write at least a few sentences before submitting."),
  durationSeconds: z.number().int().min(0).max(86400).default(0),
  examMode: z.boolean().default(true),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const taskTypeParam = searchParams.get("taskType");
    const taskType =
      taskTypeParam === "task1" || taskTypeParam === "task2"
        ? taskTypeParam
        : "all";
    const search = searchParams.get("search") ?? undefined;
    const limitParam = Number(searchParams.get("limit") || "100");
    const limit = Number.isFinite(limitParam)
      ? Math.max(1, Math.min(200, limitParam))
      : 100;

    const submissions = listSubmissions({ taskType, search, limit });

    const totalCount = submissions.length;
    const averageBand =
      totalCount > 0
        ? Math.round(
            (submissions.reduce((sum, s) => sum + s.overallBand, 0) /
              totalCount) *
              10
          ) / 10
        : null;
    const bestBand =
      totalCount > 0
        ? Math.max(...submissions.map((s) => s.overallBand))
        : null;

    return NextResponse.json({
      submissions,
      stats: {
        totalCount,
        averageBand,
        bestBand,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load submissions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SubmitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid submission" },
        { status: 400 }
      );
    }

    const { topicId, parentSubmissionId, essayText, durationSeconds, examMode } =
      parsed.data;

    const topic = getTopicById(topicId);
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const wordCount = countWords(essayText);
    const { systemPrompt, userPrompt } = buildGradingPrompts({
      taskType: topic.taskType,
      questionType: topic.questionType,
      promptText: topic.promptText,
      chartSpec: topic.chartSpec,
      essayText,
      wordCount,
    });

    const { data: rawEval, modelUsed } = await callStructuredJson({
      systemPrompt,
      userPrompt,
      schema: EvaluationPayloadSchema,
      temperature: 0.2,
    });

    // Snap each criterion strictly to 0.5 bands and compute official IELTS overall band
    const taTrBand = snapHalfBand(rawEval.taskAchievementOrResponse.band);
    const ccBand = snapHalfBand(rawEval.coherenceAndCohesion.band);
    const lrBand = snapHalfBand(rawEval.lexicalResource.band);
    const graBand = snapHalfBand(rawEval.grammaticalRangeAndAccuracy.band);
    const overallBand = calculateOverallBand([
      taTrBand,
      ccBand,
      lrBand,
      graBand,
    ]);

    const normalizedPayload = {
      ...rawEval,
      taskAchievementOrResponse: {
        ...rawEval.taskAchievementOrResponse,
        band: taTrBand,
      },
      coherenceAndCohesion: {
        ...rawEval.coherenceAndCohesion,
        band: ccBand,
      },
      lexicalResource: {
        ...rawEval.lexicalResource,
        band: lrBand,
      },
      grammaticalRangeAndAccuracy: {
        ...rawEval.grammaticalRangeAndAccuracy,
        band: graBand,
      },
    };

    const { submissionId } = createSubmissionWithEvaluation({
      topicId: topic.id,
      parentSubmissionId,
      essayText,
      wordCount,
      durationSeconds,
      examMode,
      modelName: modelUsed,
      overallBand,
      taTrBand,
      ccBand,
      lrBand,
      graBand,
      evaluationPayload: normalizedPayload,
    });

    return NextResponse.json({
      submissionId,
      overallBand,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to grade essay";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
