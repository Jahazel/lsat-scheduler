"use server";

import { dateInScheduleTimezone } from "@/lib/adminTestWorkspace";
import { enterStudentRequest } from "@/lib/studentEntry";
import { redirect } from "next/navigation";
import { createStudent } from "@/lib/studentRepository";
import { SnapshotApprovalError, SnapshotSaveLimitReached, snapshotWeekOptions, prepareApprovedSnapshot, summarizeApprovedRows, type SnapshotApprovalMetadata } from "@/lib/analyticsSnapshots";
import { answerAction, recordSecurityEvent } from "@/lib/securityLog";
import { isPlanName, PLAN_CHOICE_PATHS } from "@/lib/planChoice";
import { startCheckout } from "@/lib/stripeCheckout";
import { parseOfficialAttempts, parseStudentProfile, type OfficialAttempt, type StudentProfileInput } from "@/lib/studentProfile";
import { listTestMonths } from "@/lib/testMonthRepository";
import type { AnalyticsExtractedRow } from "@/lib/types";
import type { Answer } from "@/lib/unexpectedFailure";

export async function createStudentProfile(
  input: StudentProfileInput & {
    officialAttempts: OfficialAttempt[];
    analyticsRows: AnalyticsExtractedRow[];
    analyticsApproval: SnapshotApprovalMetadata | null;
  }
): Promise<Answer<{ error: string } | void>> {
  return answerAction("/onboarding", async () => {
    const entry = await enterStudentRequest();
    if (!entry) {
      throw new Error("Not authenticated");
    }

    const { officialAttempts, analyticsRows, analyticsApproval, ...profile } = input;
    const { clock, accountId } = entry;
    const today = dateInScheduleTimezone(clock.now);
    const studentFields = parseStudentProfile(profile, today, await listTestMonths());
    const attempts = parseOfficialAttempts(officialAttempts, today);

    if (entry.student) {
      redirect("/dashboard");
    }

    let student;
    try {
      const approvedSnapshot =
        analyticsRows.length > 0 && analyticsApproval
          ? prepareApprovedSnapshot({ ...summarizeApprovedRows(analyticsRows), ...analyticsApproval }, clock.now, clock.real, snapshotWeekOptions(clock))
          : null;
      student = await createStudent(accountId, studentFields, {
        snapshot: approvedSnapshot && { values: approvedSnapshot, realNow: clock.real },
        officialAttempts: attempts,
        realNow: clock.real,
      });
    } catch (error) {
      if (error instanceof SnapshotSaveLimitReached) {
        await recordSecurityEvent({ event: "limit_refused", result: "analyticsSnapshotSave", route: "/onboarding", who: { account: accountId } });
      }
      if (error instanceof SnapshotApprovalError) return { error: error.message };
      throw error;
    }
    if (!student) redirect("/dashboard");
  });
}

export async function openStripeCheckout(plan: unknown): Promise<Answer<{ checkoutUrl: string }>> {
  return answerAction("/onboarding", async () => {
    const entry = await enterStudentRequest();
    if (!entry) redirect("/login");
    if (!isPlanName(plan)) throw new Error("Unknown plan");
    if (!entry.student) redirect("/onboarding");
    const start = await startCheckout(entry.accountId, plan, new Date());
    if (start.kind === "refused") redirect("/dashboard");
    if (start.kind === "starting") redirect(`${PLAN_CHOICE_PATHS[start.place]}?checkout=done`);
    return { checkoutUrl: start.url };
  });
}

export async function hasPlanStarted(): Promise<Answer<boolean>> {
  return answerAction("/onboarding", async () => {
    const entry = await enterStudentRequest();
    if (!entry) redirect("/login");
    return entry.mayStartUpload();
  });
}
