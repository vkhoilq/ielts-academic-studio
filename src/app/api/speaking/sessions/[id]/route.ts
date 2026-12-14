import { NextResponse } from "next/server";
import {
  deleteSpeakingSessionById,
  getSpeakingSessionDetailById,
} from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const detail = getSpeakingSessionDetailById(id);
    if (!detail) {
      return NextResponse.json(
        { error: "Speaking session not found." },
        { status: 404 }
      );
    }
    return NextResponse.json(detail);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load speaking session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = deleteSpeakingSessionById(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Speaking session not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to delete speaking session";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
