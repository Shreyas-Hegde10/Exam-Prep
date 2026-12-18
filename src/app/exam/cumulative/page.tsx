import { Suspense } from "react";
import CumulativeExamWorkspace from "@/components/CumulativeExamWorkspace";

function CumulativeExamFallback() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
        <div className="rounded-xl border border-slate-200 bg-white p-8">
          <div className="h-4 w-40 rounded bg-slate-200" />
          <div className="mt-3 h-7 w-72 rounded bg-slate-200" />
          <div className="mt-6 h-32 w-full rounded bg-slate-100" />
        </div>
      </div>
    </div>
  );
}

export default function CumulativeExamPage() {
  return (
    <Suspense fallback={<CumulativeExamFallback />}>
      <CumulativeExamWorkspace />
    </Suspense>
  );
}
