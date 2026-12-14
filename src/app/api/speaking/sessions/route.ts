import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createSpeakingSession,
  getRecentSpeakingThemes,
  getSpeakingSessionById,
  listSpeakingSessions,
} from "@/lib/db";
import { buildSpeakingSessionPrompts } from "@/lib/ielts";
import { callStructuredJson } from "@/lib/llm";
import { SpeakingModeSchema, SpeakingPlanSchema } from "@/lib/types";

const CreateSessionSchema = z.object({
  mode: SpeakingModeSchema.default("full"),
  theme: z.string().optional(),
  retakeFromSessionId: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const modeParam = searchParams.get("mode");
    const mode =
      modeParam === "full" ||
      modeParam === "part1" ||
      modeParam === "part2" ||
      modeParam === "part3"
        ? modeParam
        : "all";
    const search = searchParams.get("search") ?? undefined;
    const limitParam = Number(searchParams.get("limit") || "100");
    const limit = Number.isFinite(limitParam)
      ? Math.max(1, Math.min(200, limitParam))
      : 100;

    const sessions = listSpeakingSessions({ mode, search, limit });
    const scored = sessions.filter((s) => s.overallBand !== null);
    const averageBand =
      scored.length > 0
        ? Math.round(
            (scored.reduce((sum, s) => sum + (s.overallBand ?? 0), 0) /
              scored.length) *
              10
          ) / 10
        : null;
    const bestBand =
      scored.length > 0
        ? Math.max(...scored.map((s) => s.overallBand ?? 0))
        : null;

    return NextResponse.json({
      sessions,
      stats: {
        totalCount: sessions.length,
        completedCount: scored.length,
        averageBand,
        bestBand,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load speaking sessions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = CreateSessionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const { mode, theme, retakeFromSessionId } = parsed.data;

    // Retake mode: clone exact cue card & questions from an earlier attempt
    if (retakeFromSessionId) {
      const prior = getSpeakingSessionById(retakeFromSessionId);
      if (!prior) {
        return NextResponse.json(
          { error: "Previous speaking session not found" },
          { status: 404 }
        );
      }
      const session = createSpeakingSession({
        mode: prior.mode,
        theme: prior.theme,
        cueCard: prior.cueCard,
        questionsPlan: prior.questionsPlan,
        parentSessionId: prior.id,
      });
      return NextResponse.json({ session, modelUsed: "retake" });
    }

    const recentThemes = getRecentSpeakingThemes(10);
    const { systemPrompt, userPrompt } = buildSpeakingSessionPrompts({
      mode,
      theme,
      recentThemes,
    });

    const topicModel = process.env.OPENAI_TOPIC_MODEL?.trim() || undefined;
    const { data: plan, modelUsed } = await callStructuredJson({
      systemPrompt,
      userPrompt,
      schema: SpeakingPlanSchema,
      modelOverride: topicModel,
      temperature: 0.8,
    });

    const session = createSpeakingSession({
      mode,
      theme: plan.theme,
      cueCard: plan.cueCard ?? null,
      questionsPlan: plan,
    });

    return NextResponse.json({ session, modelUsed });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to create speaking session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
