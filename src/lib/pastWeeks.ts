import { postgresActivityCheckIns } from "./activityCheckInRepository";
import { listPastWeekMonths, resolveProgressRoute } from "./progressHistory";
import { postgresCurrentWeekRepositories } from "./weeklyScheduleRepository";

export async function loadPastWeeks({
  studentId,
  thisWeekStart,
  requestedWeek,
}: {
  studentId: string;
  thisWeekStart: string;
  requestedWeek: string | undefined;
}) {
  const schedules = await postgresCurrentWeekRepositories.weeklySchedules.listBeforeWeek(studentId, thisWeekStart);
  const checkIns = await postgresActivityCheckIns.listForSchedules(schedules.map((schedule) => schedule.id));
  const weeks = { schedules, checkIns, currentWeekStartDate: thisWeekStart };
  const route = resolveProgressRoute({ ...weeks, requestedWeek });
  return {
    count: schedules.length,
    route,
    months: route.kind === "list" ? route.months : listPastWeekMonths(weeks),
  };
}
