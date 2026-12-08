import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { extractAnalyticsRows } from "@/lib/screenshotExtractor";
import { mockRules } from "@/lib/mockData";
import { isAdminUser } from "@/lib/accessControl";
import { refuseLabRead, scanWithLimits } from "@/lib/scanGuard";
import { readScreenshotForm } from "@/lib/screenshotRequest";
import { answerRequest } from "@/lib/securityLog";
import { loadAccountPlan } from "@/lib/billingRepository";
import { findStudentByAccountId } from "@/lib/studentRepository";
import { planCoversWeek } from "@/lib/planCoverage";
import { PLAN_REFUSAL, weeklyUploadWeek } from "@/lib/planStatus";

export async function POST(request: NextRequest) {
  return answerRequest("/api/analytics/extract", async () => {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const lab = request.nextUrl.searchParams.get("for") === "lab";
    if (lab && !isAdminUser(session.user)) return refuseLabRead(session.user.id, "analytics");
    if (!lab) {
      const plan = await loadAccountPlan(session.user.id);
      const stillOnboarding = plan.status.kind === "no_plan" && !(await findStudentByAccountId(session.user.id));
      if (!planCoversWeek(plan, weeklyUploadWeek(new Date()), "start_upload") && !stillOnboarding) return NextResponse.json({ error: PLAN_REFUSAL }, { status: 402 });
    }

    const read = await readScreenshotForm(request);
    if ("refusal" in read) return read.refusal;
    const section = read.form.get("section");
    if (section !== "LR" && section !== "RC") {
      return NextResponse.json({ error: "Say which section the screenshot shows: LR or RC" }, { status: 400 });
    }

    return scanWithLimits(session.user.id, "analytics", (recordCost) =>
      extractAnalyticsRows(read.screenshot.bytes, read.screenshot.mediaType, mockRules, section, recordCost), lab ? "lab" : "student");
  });
}
