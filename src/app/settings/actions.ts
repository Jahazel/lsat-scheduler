"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dateInScheduleTimezone } from "@/lib/adminTestWorkspace";
import { enterStudentRequest } from "@/lib/studentEntry";
import { goalScoreError, parseStudySettings, type StudySettingsInput } from "@/lib/studentProfile";
import { findStudentByAccountId, updateStudySettings } from "@/lib/studentRepository";
import { listTestMonths } from "@/lib/testMonthRepository";
import { answerAction } from "@/lib/securityLog";
import type { FormState } from "@/lib/unexpectedFailure";

/** The weekly upload can raise the current score while Study settings is open, so the goal the form checked may no longer be above it. */
export type StudySettingsAnswer = FormState | { refused: "goalScore"; currentScore: number };

export async function saveStudySettings(input: StudySettingsInput): Promise<StudySettingsAnswer> {
  return answerAction("/settings", async () => {
    const entry = await enterStudentRequest();
    if (!entry) throw new Error("Not authenticated");

    const stored = entry.student;
    if (!stored) redirect("/onboarding");
    if (goalScoreError(stored.currentScore, input.goalScore)) {
      return { refused: "goalScore", currentScore: stored.currentScore };
    }

    const { settings, officialAttempts } = parseStudySettings(
      input, stored.currentScore, dateInScheduleTimezone(entry.clock.now), await listTestMonths(),
    );
    if (!(await updateStudySettings(entry.accountId, settings, officialAttempts))) {
      const raised = await findStudentByAccountId(entry.accountId);
      if (raised && goalScoreError(raised.currentScore, settings.goalScore)) {
        return { refused: "goalScore", currentScore: raised.currentScore };
      }
      throw new Error("Study settings were not saved: the student is gone or changed during the save.");
    }

    revalidatePath("/", "layout");
    return null;
  });
}
