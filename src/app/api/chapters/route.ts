import { ServiceContainer } from "@/services/ServiceContainer";

export async function GET(request: Request): Promise<Response> {
  const { authService, httpHelper, chapterService } =
    ServiceContainer.getInstance();
  await httpHelper.ensureDynamicRequest();

  const courseSlug =
    new URL(request.url).searchParams.get("course")?.trim() || "2ga3";

  try {
    const user = await authService.requireUser();
    const payload = await chapterService.getChaptersSummary(
      user.id,
      courseSlug
    );
    if (!payload) {
      return httpHelper.jsonError(`Course "${courseSlug}" not found.`, 404);
    }
    return httpHelper.jsonOk(payload);
  } catch (error) {
    const authResponse = httpHelper.handleAuthError(error);
    if (authResponse) {
      return authResponse;
    }
    console.error({ courseSlug, error }, "Failed to load chapters");
    return httpHelper.jsonError("Failed to load chapters.", 500);
  }
}
