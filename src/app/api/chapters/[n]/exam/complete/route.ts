import { ServiceContainer } from "@/services/ServiceContainer";

interface RouteParams {
  params: Promise<{ n: string }>;
}

export async function POST(
  request: Request,
  context: RouteParams
): Promise<Response> {
  const { authService, httpHelper, chapterExamService } =
    ServiceContainer.getInstance();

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

    const result = await chapterExamService.completeExam(
      chapterNumber,
      user.id,
      courseSlug
    );
    if (!result) {
      return httpHelper.jsonError(`Chapter ${chapterNumber} not found.`, 404);
    }

    return httpHelper.jsonOk(result);
  } catch (error) {
    const authResponse = httpHelper.handleAuthError(error);
    if (authResponse) {
      return authResponse;
    }
    console.error(
      { courseSlug, chapterNumber, error },
      "Failed to complete chapter exam"
    );
    return httpHelper.jsonError("Failed to complete chapter exam.", 500);
  }
}
