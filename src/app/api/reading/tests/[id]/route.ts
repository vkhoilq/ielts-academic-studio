import { NextResponse } from "next/server";
import { getReadingTestById } from "@/lib/db";
import { stripReadingAnswerKeys } from "@/lib/reading";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const test = getReadingTestById(id);
    if (!test) {
      return NextResponse.json(
        { error: "Reading test not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      test: {
        id: test.id,
        mode: test.mode,
        theme: test.theme,
        title: test.title,
        isCustom: test.isCustom,
        totalQuestions: test.totalQuestions,
        passages: test.passages,
        questions: stripReadingAnswerKeys(test.fullQuestions),
        createdAt: test.createdAt,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load reading test";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
