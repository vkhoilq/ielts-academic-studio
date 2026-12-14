import { NextResponse } from "next/server";
import { z } from "zod";
import { getLlmConfigSummary, synthesizeSpeechBuffer } from "@/lib/llm";

const TtsSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

export async function POST(req: Request) {
  try {
    const config = getLlmConfigSummary();
    if (!config.tts.configured) {
      return NextResponse.json(
        { error: "TTS_API_KEY is not configured; use browser speech synthesis." },
        { status: 501 }
      );
    }

    const body = await req.json();
    const parsed = TtsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid TTS text" }, { status: 400 });
    }

    const { audio, contentType } = await synthesizeSpeechBuffer({
      text: parsed.data.text,
    });

    return new NextResponse(new Uint8Array(audio), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(audio.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "TTS synthesis failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
