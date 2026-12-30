import { NextRequest, NextResponse } from "next/server";
import { isAdminUser } from "./accessControl";
import type { RecordCost } from "./claudeExtract";
import { refuseLabRead, scanWithLimits } from "./scanGuard";
import type { ScanKind } from "./scanSpending";
import { readScreenshotForm, type Screenshot } from "./screenshotRequest";
import { enterStudentRequest, type UploadPurpose } from "./studentEntry";

const UPLOAD_PURPOSE: Record<ScanKind, UploadPurpose> = {
  analytics: "analytics_read",
  "practice-test-section": "practice_test_read",
};

type ScreenshotReader = (screenshot: Screenshot, recordCost: RecordCost) => Promise<object>;

export async function answerScreenshotRead(
  request: NextRequest, kind: ScanKind, chooseReader: (form: FormData) => ScreenshotReader | { refusal: string },
): Promise<NextResponse> {
  const entry = await enterStudentRequest();
  if (!entry) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const lab = request.nextUrl.searchParams.get("for") === "lab";
  if (lab && !isAdminUser(entry.user)) return refuseLabRead(entry.accountId, kind);
  const planRefusal = await entry.uploadRefusal(lab ? "lab_read" : UPLOAD_PURPOSE[kind]);
  if (planRefusal) return NextResponse.json({ error: planRefusal }, { status: 402 });

  const upload = await readScreenshotForm(request);
  if ("refusal" in upload) return upload.refusal;
  const reader = chooseReader(upload.form);
  if ("refusal" in reader) return NextResponse.json({ error: reader.refusal }, { status: 400 });

  return scanWithLimits(entry.accountId, kind, (recordCost) => reader(upload.screenshot, recordCost), lab ? "lab" : "student");
}
