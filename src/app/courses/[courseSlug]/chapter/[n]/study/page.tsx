import { Suspense } from "react";
import StudyWorkspace from "@/components/StudyWorkspace";

function StudyWorkspaceFallback() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
        <div className="rounded-xl border border-slate-200 bg-white p-8">
          <p className="text-sm font-medium text-slate-600">
            Loading chapter study workspace...
          </p>
        </div>
      </div>
    </div>
  );
}

export default function CourseChapterStudyPage() {
  return (
    <Suspense fallback={<StudyWorkspaceFallback />}>
      <StudyWorkspace />
    </Suspense>
  );
}
