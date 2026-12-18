import type { CumulativeExamMode } from "@/lib/types";
import { ServiceContainer } from "@/services/ServiceContainer";

export async function GET(request: Request): Promise<Response> {
  const { httpHelper, cumulativeExamService } = ServiceContainer.getInstance();
  await httpHelper.ensureDynamicRequest();

  const url = new URL(request.url);
  const rawMode = url.searchParams.get("mode");
  const mode: CumulativeExamMode = rawMode === "full" ? "full" : "weighted";

  try {
    const payload = await cumulativeExamService.getCumulativeExam(mode);
    return httpHelper.jsonOk(payload);
  } catch (error) {
    console.error({ mode, error }, "Failed to load cumulative exam");
    return httpHelper.jsonError("Failed to load cumulative exam.", 500);
  }
}
