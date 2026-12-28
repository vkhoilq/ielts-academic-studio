import { NextResponse } from "next/server";
import { connection } from "next/server";
import {
  deleteReadAloudAttemptById,
  getReadAloudAttemptById,
} from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  try {
    const { id } = await context.params;
    const detail = getReadAloudAttemptById(id);
    if (!detail) {
      return NextResponse.json(
        { error: "Read-aloud attempt not found." },
        { status: 404 }
      );
    }
    return NextResponse.json(detail);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch attempt";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = deleteReadAloudAttemptById(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Read-aloud attempt not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete attempt";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
