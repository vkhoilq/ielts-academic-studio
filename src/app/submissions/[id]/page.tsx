import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, AlertCircle } from "lucide-react";
import { connection } from "next/server";
import { FeedbackView } from "@/components/FeedbackView";
import { getSubmissionDetailById } from "@/lib/db";

async function FeedbackContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const detail = getSubmissionDetailById(id);

  if (!detail) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="h-5 w-5" />
            Submission not found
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

  return <FeedbackView detail={detail} />;
}

export default function SubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading submission…
        </div>
      }
    >
      <FeedbackContent params={params} />
    </Suspense>
  );
}
