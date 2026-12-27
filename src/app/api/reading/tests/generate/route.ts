import { NextResponse } from "next/server";
import { z } from "zod";
import { createReadingTest, getRecentReadingThemes } from "@/lib/db";
import { callStructuredJson } from "@/lib/llm";
import {
  buildReadingPassagePrompts,
  normalizePassageBundle,
  stripReadingAnswerKeys,
} from "@/lib/reading";
import {
  ReadingModeSchema,
  ReadingPassageBundleSchema,
  ReadingQuestionTypeSchema,
  type ReadingPassage,
  type ReadingQuestion,
} from "@/lib/types";

const RequestSchema = z.object({
  mode: ReadingModeSchema.default("single"),
  theme: z.string().optional(),
  drillType: ReadingQuestionTypeSchema.optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { mode, theme, drillType } = parsed.data;
    const recentThemes = getRecentReadingThemes(10);
    const topicModel = process.env.OPENAI_TOPIC_MODEL?.trim() || undefined;

    const specs =
      mode === "full"
        ? [
            { passageNumber: 1, questionCount: 13 },
            { passageNumber: 2, questionCount: 13 },
            { passageNumber: 3, questionCount: 14 },
          ]
        : mode === "drill"
          ? [{ passageNumber: 1, questionCount: 7 }]
          : [{ passageNumber: 1, questionCount: 13 }];

    const generatedBundles = await Promise.all(
      specs.map((spec, idx) => {
        const startQ = specs
          .slice(0, idx)
          .reduce((acc, s) => acc + s.questionCount, 1);
        const { systemPrompt, userPrompt } = buildReadingPassagePrompts({
          mode,
          passageNumber: spec.passageNumber,
          questionCount: spec.questionCount,
          startingQuestionNumber: startQ,
          theme:
            mode === "full" && !theme
              ? undefined
              : theme,
          drillType: mode === "drill" ? drillType ?? "tfng" : undefined,
          recentThemes,
        });

        return callStructuredJson({
          systemPrompt,
          userPrompt,
          schema: ReadingPassageBundleSchema,
          modelOverride: topicModel,
          temperature: 0.7,
        });
      })
    );

    const passages: ReadingPassage[] = [];
    const questions: ReadingQuestion[] = [];
    let runningQuestionNum = 1;

    generatedBundles.forEach((res, idx) => {
      const normalized = normalizePassageBundle(
        res.data,
        idx + 1,
        runningQuestionNum
      );
      passages.push(normalized.passage);
      questions.push(...normalized.questions);
      runningQuestionNum += normalized.questions.length;
    });

    const combinedTheme =
      theme?.trim() ||
      generatedBundles[0]?.data.theme ||
      "Academic Reading";
    const title =
      passages.length === 1
        ? passages[0].title
        : `Full Academic Test: ${passages.map((p) => p.title).join(" / ")}`;

    const test = createReadingTest({
      mode,
      theme: combinedTheme,
      title,
      isCustom: false,
      passages,
      questions,
    });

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
      modelUsed: generatedBundles[0]?.modelUsed ?? "unknown",
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate reading test";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
