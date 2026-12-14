import { NextResponse } from "next/server";
import { z } from "zod";
import { createTopic, getRecentTopicPrompts } from "@/lib/db";
import { buildTopicGenerationPrompts } from "@/lib/ielts";
import { callStructuredJson } from "@/lib/llm";
import { GeneratedTopicSchema, TaskTypeSchema } from "@/lib/types";

const RequestSchema = z.object({
  taskType: TaskTypeSchema,
  questionType: z.string().optional(),
  theme: z.string().optional(),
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

    const { taskType, questionType, theme } = parsed.data;
    const recentPrompts = getRecentTopicPrompts(taskType, 10);
    const { systemPrompt, userPrompt } = buildTopicGenerationPrompts({
      taskType,
      questionType,
      theme,
      recentPrompts,
    });

    const topicModel = process.env.OPENAI_TOPIC_MODEL?.trim() || undefined;
    const { data, modelUsed } = await callStructuredJson({
      systemPrompt,
      userPrompt,
      schema: GeneratedTopicSchema,
      modelOverride: topicModel,
      temperature: 0.8,
    });

    // Normalize Task 1 chart series lengths if model drifted slightly
    let chartSpec = taskType === "task1" ? (data.chartSpec ?? null) : null;
    if (chartSpec) {
      const targetLen = chartSpec.categories.length;
      chartSpec = {
        ...chartSpec,
        series: chartSpec.series.map((s) => ({
          name: s.name,
          values:
            s.values.length >= targetLen
              ? s.values.slice(0, targetLen)
              : [
                  ...s.values,
                  ...Array(targetLen - s.values.length).fill(0),
                ],
        })),
      };
    }

    const topic = createTopic({
      taskType,
      questionType: data.questionType,
      theme: data.theme,
      promptText: data.promptText,
      chartSpec,
      isCustom: false,
    });

    return NextResponse.json({ topic, modelUsed });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to generate topic";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
