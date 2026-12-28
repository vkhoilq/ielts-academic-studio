import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getReadAloudAttemptById } from "@/lib/db";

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
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const detail = getReadAloudAttemptById(id);
    const audioPath = detail?.attempt.audioPath;

    if (!audioPath || !fs.existsSync(audioPath)) {
      return NextResponse.json(
        { error: "Audio recording not found." },
        { status: 404 }
      );
    }

    const stat = fs.statSync(audioPath);
    const total = stat.size;
    const contentType = mimeFromPath(audioPath);
    const rangeHeader = req.headers.get("range");

    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
        if (start >= 0 && start <= end && start < total) {
          const chunk = fs.readFileSync(audioPath).subarray(start, end + 1);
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

    const fullBuffer = fs.readFileSync(audioPath);
    return new NextResponse(fullBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(total),
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to stream audio";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
