import Link from "next/link";
import { Suspense } from "react";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { connection } from "next/server";
import { ReadingReviewView } from "@/components/ReadingReviewView";
import { getReadingAttemptDetailById } from "@/lib/db";

async function ReadingReviewContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const detail = getReadingAttemptDetailById(id);

  if (!detail) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-5 w-5" />
            Reading attempt not found
          </div>
          <Link
            href="/history"
            className="inline-flex items-center gap-1.5 text-sm font-medium underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to History
          </Link>
        </div>
      </div>
    );
  }

  return <ReadingReviewView detail={detail} />;
}

export default function ReadingAttemptDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading reading review…
        </div>
      }
    >
      <ReadingReviewContent params={params} />
    </Suspense>
  );
}
