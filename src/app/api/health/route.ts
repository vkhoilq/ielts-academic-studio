import { NextResponse, connection } from "next/server";
import { getDb } from "@/lib/db";
import { getLlmConfigSummary } from "@/lib/llm";

export async function GET() {
  await connection();
  try {
    const db = getDb();
    db.prepare("SELECT 1").get();
    const llm = getLlmConfigSummary();
    return NextResponse.json({
      ok: true,
      db: "connected",
      llm,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown health check error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
