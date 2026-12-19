import type { CumulativeExamMode } from "@/lib/types";
import { ServiceContainer } from "@/services/ServiceContainer";

export async function GET(request: Request): Promise<Response> {
  const { authService, httpHelper, cumulativeExamService } =
    ServiceContainer.getInstance();
  await httpHelper.ensureDynamicRequest();

  const url = new URL(request.url);
  const rawMode = url.searchParams.get("mode");
  const mode: CumulativeExamMode = rawMode === "full" ? "full" : "weighted";
  const courseSlug = url.searchParams.get("course")?.trim() || "2ga3";

  try {
    const user = await authService.requireUser();
    const payload = await cumulativeExamService.getCumulativeExam(
      mode,
      user.id,
      courseSlug
    );
    if (!payload) {
      return httpHelper.jsonError(
        `Cumulative exam not available for course "${courseSlug}".`,
        404
      );
    }
    return httpHelper.jsonOk(payload);
  } catch (error) {
    const authResponse = httpHelper.handleAuthError(error);
    if (authResponse) {
      return authResponse;
    }
    console.error(
      { courseSlug, mode, error },
      "Failed to load cumulative exam"
    );
    return httpHelper.jsonError("Failed to load cumulative exam.", 500);
  }
}
