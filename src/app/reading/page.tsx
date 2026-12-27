import { Suspense } from "react";
import { ReadingWorkspace } from "@/components/ReadingWorkspace";

export default function ReadingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading reading simulator…
        </div>
      }
    >
      <ReadingWorkspace />
    </Suspense>
  );
}
