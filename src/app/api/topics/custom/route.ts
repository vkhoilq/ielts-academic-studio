import { NextResponse } from "next/server";
import { z } from "zod";
import { createTopic } from "@/lib/db";
import { TaskTypeSchema } from "@/lib/types";

const CustomTopicSchema = z.object({
  taskType: TaskTypeSchema,
  questionType: z.string().trim().min(1).default("Custom Prompt"),
  theme: z.string().trim().min(1).default("General Academic"),
  promptText: z.string().trim().min(15, "Prompt text must be at least 15 characters."),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = CustomTopicSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid custom prompt" },
        { status: 400 }
      );
    }

    const topic = createTopic({
      taskType: parsed.data.taskType,
      questionType: parsed.data.questionType,
      theme: parsed.data.theme,
      promptText: parsed.data.promptText,
      chartSpec: null,
      isCustom: true,
    });

    return NextResponse.json({ topic });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save custom topic";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
