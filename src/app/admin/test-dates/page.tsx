import { PageArrival } from "@/components/PagePlaceholder";
import { PageCue } from "@/components/SiteMotion";
import { PAGE_COLUMN, cx } from "@/components/ui/classes";
import { dateInScheduleTimezone } from "@/lib/scheduleDates";
import { listTestMonthsWithStudents } from "@/lib/testMonthRepository";
import { requireAdmin } from "../requireAdmin";
import { TestDates } from "./TestDates";

export default async function TestDatesPage() {
  await requireAdmin();
  const today = dateInScheduleTimezone(new Date());
  return (
    <div data-page-fade className={cx(PAGE_COLUMN, "pt-6 pb-12 md:pt-10")}>
      <PageCue page="admin" />
      <PageArrival page="Test dates" />
      <TestDates months={await listTestMonthsWithStudents()} today={today} />
    </div>
  );
}
