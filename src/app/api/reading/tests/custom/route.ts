import { NextResponse } from "next/server";
import { z } from "zod";
import { createReadingTest } from "@/lib/db";
import { callStructuredJson } from "@/lib/llm";
import {
  buildReadingQuestionsFromCustomPassagePrompts,
  normalizePassageBundle,
  parseCustomPassageParagraphs,
  stripReadingAnswerKeys,
} from "@/lib/reading";
import {
  ReadingPassageBundleSchema,
  ReadingQuestionSchema,
  ReadingQuestionTypeSchema,
} from "@/lib/types";

const CustomReadingSchema = z.object({
  title: z.string().trim().min(3, "Passage title must be at least 3 characters."),
  theme: z.string().trim().optional().default("Custom Passage"),
  passageText: z
    .string()
    .trim()
    .min(100, "Paste at least a couple of paragraphs (100+ characters)."),
  questionCount: z.number().int().min(3).max(16).optional().default(10),
  drillType: ReadingQuestionTypeSchema.optional(),
  customQuestions: z.array(ReadingQuestionSchema).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = CustomReadingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid custom passage" },
        { status: 400 }
      );
    }

    const { title, theme, passageText, questionCount, drillType, customQuestions } =
      parsed.data;

    const paragraphs = parseCustomPassageParagraphs(passageText);
    if (paragraphs.length < 2) {
      return NextResponse.json(
        {
          error:
            "Please separate the passage into at least 2 paragraphs (blank line between paragraphs).",
        },
        { status: 400 }
      );
    }

    let finalPassage = {
      passageNumber: 1,
      title,
      subtitle: "",
      paragraphs,
    };
    let finalQuestions = customQuestions ?? [];

    if (finalQuestions.length === 0) {
      const { systemPrompt, userPrompt } =
        buildReadingQuestionsFromCustomPassagePrompts({
          title,
          theme: theme || "Custom Passage",
          paragraphs,
          questionCount,
          drillType,
        });

      const topicModel = process.env.OPENAI_TOPIC_MODEL?.trim() || undefined;
      const { data } = await callStructuredJson({
        systemPrompt,
        userPrompt,
        schema: ReadingPassageBundleSchema,
        modelOverride: topicModel,
        temperature: 0.4,
      });

      const normalized = normalizePassageBundle(
        {
          ...data,
          passage: finalPassage,
        },
        1,
        1
      );
      finalPassage = {
        ...normalized.passage,
        subtitle: normalized.passage.subtitle ?? "",
      };
      finalQuestions = normalized.questions;
    }

    const test = createReadingTest({
      mode: drillType ? "drill" : "single",
      theme: theme || "Custom Passage",
      title,
      isCustom: true,
      passages: [finalPassage],
      questions: finalQuestions,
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
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to prepare custom reading test";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
