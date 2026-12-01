import { PageArrival } from "@/components/PagePlaceholder";
import { PageCue } from "@/components/SiteMotion";
import { PAGE_COLUMN, cx } from "@/components/ui/classes";
import { listApprovedAnalyticsSnapshots } from "@/lib/analyticsSnapshotRepository";
import { currentWeekInTimezone, localDateInTimezone } from "@/lib/currentWeeklySchedule";
import { newestApprovedSnapshots, performanceTrend } from "@/lib/nextWeekInputs";
import { readScanningOff } from "@/lib/scanSpending";
import { SCHEDULE_TIMEZONE } from "@/lib/scheduleTimezone";
import { copiedInputs, presetInputs, readLabLink, type CopiedStudent, type LabInputs } from "@/lib/scheduleLab";
import { displayName } from "@/lib/studentList";
import { findStudentWithOwner } from "@/lib/studentRepository";
import { listTestMonths } from "@/lib/testMonthRepository";
import { requireAdmin } from "../requireAdmin";
import { ScheduleLab } from "./ScheduleLab";

async function copyStudent(id: string, thisWeek: string) {
  const record = await findStudentWithOwner(id);
  if (!record) return null;
  const snapshots = await listApprovedAnalyticsSnapshots(record.id);
  const [newest] = newestApprovedSnapshots(snapshots);
  const copied: CopiedStudent = {
    id: record.id,
    name: displayName(record) ?? record.email,
    uploadedOn: newest ? localDateInTimezone(new Date(newest.approvedAt), SCHEDULE_TIMEZONE) : null,
    trend: snapshots.length > 0 ? performanceTrend(snapshots, thisWeek).analytics : null,
  };
  return { record, copied };
}

type LabLink = Awaited<PageProps<"/admin/lab">["searchParams"]>;

async function labStart(link: LabLink, thisWeek: string, testMonths: readonly string[])
  : Promise<{ inputs: LabInputs; copied: CopiedStudent | null }> {
  const steady = { inputs: presetInputs("steady", thisWeek, testMonths), copied: null };
  if (typeof link.student === "string") {
    const found = await copyStudent(link.student, thisWeek);
    return found ? { inputs: copiedInputs(found.record, found.copied, thisWeek, testMonths), copied: found.copied } : steady;
  }
  const inputs = typeof link.lab === "string" ? readLabLink(link.lab, thisWeek) : null;
  if (!inputs) return steady;
  if (inputs.copiedFrom === null) return { inputs, copied: null };
  const found = await copyStudent(inputs.copiedFrom, thisWeek);
  if (!found || (inputs.analytics.kind === "student" && !found.copied.trend)) return steady;
  return { inputs, copied: found.copied };
}

export default async function ScheduleLabPage({ searchParams }: PageProps<"/admin/lab">) {
  await requireAdmin();
  const thisWeek = currentWeekInTimezone(new Date(), SCHEDULE_TIMEZONE);
  const testMonths = await listTestMonths();
  const [{ inputs, copied }, scanningOff] = await Promise.all([labStart(await searchParams, thisWeek, testMonths), readScanningOff(new Date(), "lab")]);
  return (
    <div data-page-fade className={cx(PAGE_COLUMN, "pt-6 pb-12 md:pt-10")}>
      <PageCue page="admin" />
      <PageArrival page="Schedule lab" />
      <ScheduleLab thisWeek={thisWeek} testMonths={testMonths} start={inputs} copied={copied} scanningOff={scanningOff.analytics} />
    </div>
  );
}
