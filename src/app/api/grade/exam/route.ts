import { gradeExamRequestSchema } from "@/lib/types";
import { ServiceContainer } from "@/services/ServiceContainer";

export async function POST(request: Request): Promise<Response> {
  const { httpHelper, chapterExamService } = ServiceContainer.getInstance();

  const parsed = await httpHelper.parseJsonBody(
    request,
    gradeExamRequestSchema
  );
  if (!parsed.success) {
    return parsed.response;
  }

  try {
    const result = await chapterExamService.gradeExamQuestion(parsed.data);
    if (result.status === "not_found") {
      return httpHelper.jsonError(result.message, 404);
    }
    if (result.status === "invalid_question") {
      return httpHelper.jsonError(result.message, 400);
    }

    return httpHelper.jsonOk(result.data);
  } catch (error) {
    return httpHelper.handleGradingError(error, "POST /api/grade/exam");
  }
}
