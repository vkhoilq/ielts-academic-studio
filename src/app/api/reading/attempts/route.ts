import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createReadingAttempt,
  getReadingTestById,
  listReadingAttempts,
} from "@/lib/db";
import { gradeReadingSubmission } from "@/lib/reading";
import { ReadingHighlightSchema } from "@/lib/types";

const SubmitAttemptSchema = z.object({
  testId: z.string().min(1),
  parentAttemptId: z.string().nullable().optional(),
  answers: z.record(z.string(), z.string()).default({}),
  highlights: z.array(ReadingHighlightSchema).default([]),
  durationSeconds: z.number().int().min(0).max(86400).default(0),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const modeParam = searchParams.get("mode");
    const mode =
      modeParam === "full" || modeParam === "single" || modeParam === "drill"
        ? modeParam
        : "all";
    const search = searchParams.get("search") ?? undefined;
    const limitParam = Number(searchParams.get("limit") || "100");
    const limit = Number.isFinite(limitParam)
      ? Math.max(1, Math.min(200, limitParam))
      : 100;

    const attempts = listReadingAttempts({ mode, search, limit });
    const totalCount = attempts.length;
    const averageBand =
      totalCount > 0
        ? Math.round(
            (attempts.reduce((sum, a) => sum + a.estimatedBand, 0) /
              totalCount) *
              10
          ) / 10
        : null;
    const bestBand =
      totalCount > 0
        ? Math.max(...attempts.map((a) => a.estimatedBand))
        : null;

    return NextResponse.json({
      attempts,
      stats: {
        totalCount,
        averageBand,
        bestBand,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load reading attempts";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SubmitAttemptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid attempt payload" },
        { status: 400 }
      );
    }

    const { testId, parentAttemptId, answers, highlights, durationSeconds } =
      parsed.data;
    const test = getReadingTestById(testId);
    if (!test) {
      return NextResponse.json(
        { error: "Reading test not found" },
        { status: 404 }
      );
    }

    const graded = gradeReadingSubmission(test.fullQuestions, answers);
    const { attemptId } = createReadingAttempt({
      testId: test.id,
      parentAttemptId,
      answers,
      highlights,
      rawScore: graded.rawScore,
      totalQuestions: graded.totalQuestions,
      estimatedBand: graded.estimatedBand,
      breakdown: graded.breakdown,
      results: graded.results,
      durationSeconds,
    });

    return NextResponse.json({
      attemptId,
      rawScore: graded.rawScore,
      totalQuestions: graded.totalQuestions,
      estimatedBand: graded.estimatedBand,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to grade reading test";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
