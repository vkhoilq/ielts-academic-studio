import { Suspense } from "react";
import { SpeakingWorkspace } from "@/components/SpeakingWorkspace";

export default function SpeakingPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading speaking studio…
        </div>
      }
    >
      <SpeakingWorkspace />
    </Suspense>
  );
}
