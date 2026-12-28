import { Suspense } from "react";
import { ReadAloudWorkspace } from "@/components/ReadAloudWorkspace";

export default function ReadAloudPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading Read-Aloud Karaoke Coach…
        </div>
      }
    >
      <ReadAloudWorkspace />
    </Suspense>
  );
}
