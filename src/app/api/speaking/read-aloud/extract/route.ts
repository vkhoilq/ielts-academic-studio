import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchAndExtractArticle } from "@/lib/read-aloud";

const ExtractSchema = z.object({
  url: z.string().trim().min(4).max(2048),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = ExtractSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid article URL." },
        { status: 400 }
      );
    }

    const article = await fetchAndExtractArticle(parsed.data.url);
    return NextResponse.json({ article }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to fetch article from the provided URL.";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
