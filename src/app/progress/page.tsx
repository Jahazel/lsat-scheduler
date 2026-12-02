import { redirect } from "next/navigation";
import { enterStudentPage } from "@/lib/studentEntry";
import { currentWeekInTimezone } from "@/lib/currentWeeklySchedule";
import { SCHEDULE_TIMEZONE } from "@/lib/scheduleTimezone";
import { loadPastWeeks } from "@/lib/pastWeeks";
import PastWeekView from "./PastWeekView";
import { ProgressScreen } from "./ProgressMotion";
import ProgressOverview from "./ProgressOverview";
import { planProblemNote } from "@/lib/planNotes";
import { isHeldWeek } from "@/lib/planStatus";
import { PlanNotice } from "@/components/PlanNotes";

export default async function ProgressPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string | string[] }>;
}) {
  const { week } = await searchParams;
  const requestedWeek = Array.isArray(week) ? week[0] : week;
  const { student, plan: { status, record }, clock } = await enterStudentPage({ noPlan: "onboarding" });

  const thisWeekStart = currentWeekInTimezone(clock.now, SCHEDULE_TIMEZONE);
  const { route } = await loadPastWeeks({
    studentId: student.id, isHeld: (weekStartDate) => isHeldWeek(record, weekStartDate), thisWeekStart, requestedWeek,
  });

  const lapsedNote = status.kind === "lapsed" && planProblemNote(status);

  switch (route.kind) {
    case "this_week": redirect("/dashboard");
    case "week": return (
      <ProgressScreen week={route.week.weekStartDate} requested={requestedWeek}>
        <PastWeekView schedule={route.schedule} checkIns={route.checkIns} week={route.week} older={route.older} newer={route.newer} />
      </ProgressScreen>
    );
    case "list": return (
      <ProgressScreen requested={requestedWeek}>
        <ProgressOverview months={route.months} notice={lapsedNote && <PlanNotice note={lapsedNote} />} />
      </ProgressScreen>
    );
  }
}
