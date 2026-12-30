import { NextRequest } from "next/server";
import { mockRules } from "@/lib/mockData";
import { extractAnalyticsRows } from "@/lib/screenshotExtractor";
import { answerScreenshotRead } from "@/lib/screenshotRead";
import { answerRequest } from "@/lib/securityLog";

export async function POST(request: NextRequest) {
  return answerRequest("/api/analytics/extract", () =>
    answerScreenshotRead(request, "analytics", (form) => {
      const section = form.get("section");
      if (section !== "LR" && section !== "RC") return { refusal: "Say which section the screenshot shows: LR or RC" };
      return ({ bytes, mediaType }, recordCost) => extractAnalyticsRows(bytes, mediaType, mockRules, section, recordCost);
    }));
}
