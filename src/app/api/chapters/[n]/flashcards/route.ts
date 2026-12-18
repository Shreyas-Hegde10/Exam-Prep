import { ServiceContainer } from "@/services/ServiceContainer";

interface RouteParams {
  params: Promise<{ n: string }>;
}

export async function GET(
  _request: Request,
  context: RouteParams
): Promise<Response> {
  const { httpHelper, flashcardService } = ServiceContainer.getInstance();
  await httpHelper.ensureDynamicRequest();

  const { n } = await context.params;
  const chapterNumber = httpHelper.parseChapterNumber(n);
  if (chapterNumber === null) {
    return httpHelper.jsonError("Invalid chapter number.", 400);
  }

  try {
    const payload = await flashcardService.getWorkspace(chapterNumber);
    if (!payload) {
      return httpHelper.jsonError(`Chapter ${chapterNumber} not found.`, 404);
    }

    return httpHelper.jsonOk(payload);
  } catch (error) {
    console.error({ chapterNumber, error }, "Failed to load chapter flashcards");
    return httpHelper.jsonError("Failed to load chapter flashcards.", 500);
  }
}
