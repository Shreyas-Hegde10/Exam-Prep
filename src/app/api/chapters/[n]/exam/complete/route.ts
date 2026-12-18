import { ServiceContainer } from "@/services/ServiceContainer";

interface RouteParams {
  params: Promise<{ n: string }>;
}

export async function POST(
  _request: Request,
  context: RouteParams
): Promise<Response> {
  const { httpHelper, chapterExamService } = ServiceContainer.getInstance();

  const { n } = await context.params;
  const chapterNumber = httpHelper.parseChapterNumber(n);
  if (chapterNumber === null) {
    return httpHelper.jsonError("Invalid chapter number.", 400);
  }

  try {
    const result = await chapterExamService.completeExam(chapterNumber);
    if (!result) {
      return httpHelper.jsonError(`Chapter ${chapterNumber} not found.`, 404);
    }

    return httpHelper.jsonOk(result);
  } catch (error) {
    console.error({ chapterNumber, error }, "Failed to complete chapter exam");
    return httpHelper.jsonError("Failed to complete chapter exam.", 500);
  }
}
