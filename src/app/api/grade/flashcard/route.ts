import { gradeFlashcardRequestSchema } from "@/lib/types";
import { ServiceContainer } from "@/services/ServiceContainer";

export async function POST(request: Request): Promise<Response> {
  const { authService, httpHelper, flashcardService } =
    ServiceContainer.getInstance();

  try {
    const user = await authService.requireUser();

    const parsed = await httpHelper.parseJsonBody(
      request,
      gradeFlashcardRequestSchema
    );
    if (!parsed.success) {
      return parsed.response;
    }

    const payload = await flashcardService.gradeFlashcard(parsed.data, user.id);
    if (!payload) {
      return httpHelper.jsonError(
        `Microconcept ${parsed.data.microconceptId} not found.`,
        404
      );
    }

    return httpHelper.jsonOk(payload);
  } catch (error) {
    const authResponse = httpHelper.handleAuthError(error);
    if (authResponse) {
      return authResponse;
    }
    return httpHelper.handleGradingError(error, "POST /api/grade/flashcard");
  }
}
