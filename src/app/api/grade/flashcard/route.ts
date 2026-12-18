import { gradeFlashcardRequestSchema } from "@/lib/types";
import { ServiceContainer } from "@/services/ServiceContainer";

export async function POST(request: Request): Promise<Response> {
  const { httpHelper, flashcardService } = ServiceContainer.getInstance();

  const parsed = await httpHelper.parseJsonBody(
    request,
    gradeFlashcardRequestSchema
  );
  if (!parsed.success) {
    return parsed.response;
  }

  try {
    const payload = await flashcardService.gradeFlashcard(parsed.data);
    if (!payload) {
      return httpHelper.jsonError(
        `Microconcept ${parsed.data.microconceptId} not found.`,
        404
      );
    }

    return httpHelper.jsonOk(payload);
  } catch (error) {
    return httpHelper.handleGradingError(error, "POST /api/grade/flashcard");
  }
}
