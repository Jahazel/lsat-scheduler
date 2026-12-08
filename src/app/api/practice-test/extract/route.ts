import { NextRequest, NextResponse } from "next/server";
import { isAdminUser } from "@/lib/accessControl";
import { refuseLabRead, scanWithLimits } from "@/lib/scanGuard";
import { extractPracticeTestSection } from "@/lib/screenshotExtractor";
import { readScreenshotForm } from "@/lib/screenshotRequest";
import { answerRequest } from "@/lib/securityLog";
import { PLAN_REFUSAL } from "@/lib/planStatus";
import { enterStudentRequest } from "@/lib/studentEntry";

export async function POST(request: NextRequest) {
  return answerRequest("/api/practice-test/extract", async () => {
    const entry = await enterStudentRequest();
    if (!entry) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const lab = request.nextUrl.searchParams.get("for") === "lab";
    if (lab && !isAdminUser(entry.user)) return refuseLabRead(entry.accountId, "practice-test-section");
    if (!lab && !(await entry.mayStartUpload())) {
      return NextResponse.json({ error: PLAN_REFUSAL }, { status: 402 });
    }

    const read = await readScreenshotForm(request);
    if ("refusal" in read) return read.refusal;

    return scanWithLimits(entry.accountId, "practice-test-section", async (recordCost) => ({
      reading: await extractPracticeTestSection(read.screenshot.bytes, read.screenshot.mediaType, recordCost),
    }), lab ? "lab" : "student");
  });
}
