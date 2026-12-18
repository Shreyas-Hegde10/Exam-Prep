import { ServiceContainer } from "@/services/ServiceContainer";

export async function GET(): Promise<Response> {
  const { httpHelper, chapterService } = ServiceContainer.getInstance();
  await httpHelper.ensureDynamicRequest();

  try {
    const payload = await chapterService.getChaptersSummary();
    return httpHelper.jsonOk(payload);
  } catch (error) {
    console.error({ error }, "Failed to load chapters");
    return httpHelper.jsonError("Failed to load chapters.", 500);
  }
}
