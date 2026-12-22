import { NextRequest, NextResponse } from "next/server";
import { extractAnalyticsRows } from "@/lib/screenshotExtractor";
import { mockRules } from "@/lib/mockData";
import { isAdminUser } from "@/lib/accessControl";
import { refuseLabRead, scanWithLimits } from "@/lib/scanGuard";
import { readScreenshotForm } from "@/lib/screenshotRequest";
import { answerRequest } from "@/lib/securityLog";
import { enterStudentRequest } from "@/lib/studentEntry";

export async function POST(request: NextRequest) {
  return answerRequest("/api/analytics/extract", async () => {
    const entry = await enterStudentRequest();
    if (!entry) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const lab = request.nextUrl.searchParams.get("for") === "lab";
    if (lab && !isAdminUser(entry.user)) return refuseLabRead(entry.accountId, "analytics");
    const refusal = await entry.uploadRefusal(lab ? "lab_read" : "analytics_read");
    if (refusal) return NextResponse.json({ error: refusal }, { status: 402 });

    const read = await readScreenshotForm(request);
    if ("refusal" in read) return read.refusal;
    const section = read.form.get("section");
    if (section !== "LR" && section !== "RC") {
      return NextResponse.json({ error: "Say which section the screenshot shows: LR or RC" }, { status: 400 });
    }

    return scanWithLimits(entry.accountId, "analytics", (recordCost) =>
      extractAnalyticsRows(read.screenshot.bytes, read.screenshot.mediaType, mockRules, section, recordCost), lab ? "lab" : "student");
  });
}
