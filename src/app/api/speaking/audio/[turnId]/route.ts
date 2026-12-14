import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSpeakingTurnById } from "@/lib/db";

function mimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".m4a" || ext === ".mp4") return "audio/mp4";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".mp3") return "audio/mpeg";
  return "audio/webm";
}

export async function GET(
  req: Request,
  context: { params: Promise<{ turnId: string }> }
) {
  try {
    const { turnId } = await context.params;
    const turn = getSpeakingTurnById(turnId);
    if (!turn || !turn.audioPath || !fs.existsSync(turn.audioPath)) {
      return NextResponse.json(
        { error: "Audio recording not found." },
        { status: 404 }
      );
    }

    const stat = fs.statSync(turn.audioPath);
    const total = stat.size;
    const contentType = mimeFromPath(turn.audioPath);
    const rangeHeader = req.headers.get("range");

    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= 0 && start <= end && start < total) {
          const chunk = fs.readFileSync(turn.audioPath).subarray(start, end + 1);
          return new NextResponse(chunk, {
            status: 206,
            headers: {
              "Content-Type": contentType,
              "Content-Range": `bytes ${start}-${end}/${total}`,
              "Accept-Ranges": "bytes",
              "Content-Length": String(chunk.length),
            },
          });
        }
      }
    }

    const fullBuffer = fs.readFileSync(turn.audioPath);
    return new NextResponse(fullBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(total),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to stream audio";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
