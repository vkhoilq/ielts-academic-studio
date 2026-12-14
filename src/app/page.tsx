import { Suspense } from "react";
import { PracticeWorkspace } from "@/components/PracticeWorkspace";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading workspace…
        </div>
      }
    >
      <PracticeWorkspace />
    </Suspense>
  );
}
