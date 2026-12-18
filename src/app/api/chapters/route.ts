import { ServiceContainer } from "@/services/ServiceContainer";

export async function GET(): Promise<Response> {
  const { authService, httpHelper, chapterService } =
    ServiceContainer.getInstance();
  await httpHelper.ensureDynamicRequest();

  try {
    const user = await authService.requireUser();
    const payload = await chapterService.getChaptersSummary(user.id);
    return httpHelper.jsonOk(payload);
  } catch (error) {
    const authResponse = httpHelper.handleAuthError(error);
    if (authResponse) {
      return authResponse;
    }
    console.error({ error }, "Failed to load chapters");
    return httpHelper.jsonError("Failed to load chapters.", 500);
  }
}
