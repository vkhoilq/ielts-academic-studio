import { Suspense } from "react";
import { PracticeWorkspace } from "@/components/PracticeWorkspace";

export default function WritingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading writing studio…
        </div>
      }
    >
      <PracticeWorkspace />
    </Suspense>
  );
}
