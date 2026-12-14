import { NextResponse } from "next/server";
import { getTopicById } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const topic = getTopicById(id);
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }
    return NextResponse.json({ topic });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load topic";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
