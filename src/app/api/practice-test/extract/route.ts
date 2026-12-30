import { NextRequest } from "next/server";
import { extractPracticeTestSection } from "@/lib/screenshotExtractor";
import { answerScreenshotRead } from "@/lib/screenshotRead";
import { answerRequest } from "@/lib/securityLog";

export async function POST(request: NextRequest) {
  return answerRequest("/api/practice-test/extract", () =>
    answerScreenshotRead(request, "practice-test-section", () => async ({ bytes, mediaType }, recordCost) => ({
      reading: await extractPracticeTestSection(bytes, mediaType, recordCost),
    })));
}
