import { NextResponse } from "next/server";
import { deleteReadingAttemptById, getReadingAttemptDetailById } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const detail = getReadingAttemptDetailById(id);
    if (!detail) {
      return NextResponse.json(
        { error: "Reading attempt not found" },
        { status: 404 }
      );
    }
    return NextResponse.json(detail);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load reading attempt";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = deleteReadingAttemptById(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Reading attempt not found" },
        { status: 404 }
      );
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to delete reading attempt";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
