"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { postgresActivityCheckIns } from "@/lib/activityCheckInRepository";
import { currentWeekInTimezone, scheduleActivityId } from "@/lib/currentWeeklySchedule";
import { DAY_ORDER } from "@/lib/engine";
import { SCHEDULE_TIMEZONE } from "@/lib/scheduleTimezone";
import { enterStudentRequest } from "@/lib/studentEntry";
import { findWeeklyScheduleForStudent } from "@/lib/weeklyScheduleRepository";
import { answerAction } from "@/lib/securityLog";
import type { ActivityCheckIn } from "@/lib/types";
import type { Answer } from "@/lib/unexpectedFailure";

const CheckInInput = z.object({
  scheduleId: z.uuid(),
  activityId: z.string().regex(/^(MONDAY|TUESDAY|WEDNESDAY|THURSDAY|FRIDAY|SATURDAY|SUNDAY):\d+$/),
  status: z.enum(["not_started", "completed"]),
});

export async function saveActivityCheckIn(input: z.input<typeof CheckInInput>): Promise<Answer<ActivityCheckIn>> {
  return answerAction("/dashboard", async () => {
    const parsed = CheckInInput.parse(input);
    const entry = await enterStudentRequest();
    if (!entry) throw new Error("Not authenticated");

    const { student } = entry;
    if (!student) throw new Error("Student record not found");
    const schedule = await findWeeklyScheduleForStudent(student.id, parsed.scheduleId);
    if (!schedule) throw new Error("Weekly schedule not found");
    const now = entry.clock.now;
    if (schedule.weekStartDate !== currentWeekInTimezone(now, SCHEDULE_TIMEZONE)) {
      throw new Error("Only this week's check-ins can change");
    }

    const [day, index] = parsed.activityId.split(":");
    const activityIndex = Number(index);
    const scheduleDay = DAY_ORDER.find((value) => value === day);
    const plan = scheduleDay ? schedule.schedule.days[scheduleDay] : undefined;
    if (!plan?.activities[activityIndex] || scheduleActivityId(plan.day, activityIndex) !== parsed.activityId) {
      throw new Error("Schedule activity not found");
    }

    const checkIn = await postgresActivityCheckIns.save({
      scheduleId: parsed.scheduleId,
      activityId: parsed.activityId,
      status: parsed.status,
    }, now);
    revalidatePath("/dashboard");
    return checkIn;
  });
}
