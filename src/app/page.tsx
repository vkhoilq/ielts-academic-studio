import { Suspense } from "react";
import { PracticeWorkspace } from "@/components/PracticeWorkspace";
import { StudioHome } from "@/components/StudioHome";

async function HomeContent({
  searchParams,
}: {
  searchParams: Promise<{ topicId?: string; reviseFrom?: string }>;
}) {
  const params = await searchParams;
  if (params.topicId || params.reviseFrom) {
    return <PracticeWorkspace />;
  }
  return <StudioHome />;
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ topicId?: string; reviseFrom?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-slate-500 sm:px-6">
          Loading studio…
        </div>
      }
    >
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
