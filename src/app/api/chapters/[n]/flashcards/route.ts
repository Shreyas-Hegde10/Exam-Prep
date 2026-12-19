import { ServiceContainer } from "@/services/ServiceContainer";

interface RouteParams {
  params: Promise<{ n: string }>;
}

export async function GET(
  request: Request,
  context: RouteParams
): Promise<Response> {
  const { authService, httpHelper, flashcardService } =
    ServiceContainer.getInstance();
  await httpHelper.ensureDynamicRequest();

  const courseSlug =
    new URL(request.url).searchParams.get("course")?.trim() || "2ga3";

  let chapterNumber: number | null = null;
  try {
    const user = await authService.requireUser();

    const { n } = await context.params;
    chapterNumber = httpHelper.parseChapterNumber(n);
    if (chapterNumber === null) {
      return httpHelper.jsonError("Invalid chapter number.", 400);
    }

    const payload = await flashcardService.getWorkspace(
      chapterNumber,
      user.id,
      courseSlug
    );
    if (!payload) {
      return httpHelper.jsonError(`Chapter ${chapterNumber} not found.`, 404);
    }

    return httpHelper.jsonOk(payload);
  } catch (error) {
    const authResponse = httpHelper.handleAuthError(error);
    if (authResponse) {
      return authResponse;
    }
    console.error(
      { courseSlug, chapterNumber, error },
      "Failed to load chapter flashcards"
    );
    return httpHelper.jsonError("Failed to load chapter flashcards.", 500);
  }
}
