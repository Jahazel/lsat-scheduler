// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SECTION_NAME } from "@/lib/analyticsReview";
import type { ExtractReply } from "@/lib/screenshotUpload";
import type { AnalyticsExtractedRow, AnalyticsSection } from "@/lib/types";
import { testMonthOptions } from "@/lib/testMonths";
import { SEEDED_TEST_MONTHS } from "@/lib/testMonthsFixture";
import type { FailureCode } from "@/lib/unexpectedFailure";
import { FailureToastProvider } from "@/components/FailureNotice";
import Wizard from "./OnboardingWizard";
import { TopBarStepCount } from "./StepCount";

const upcomingTestMonths = (today: string) => testMonthOptions(SEEDED_TEST_MONTHS, today);

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const extractClient = vi.hoisted(() => ({ extractScreenshot: vi.fn(), real: undefined as unknown as Extract }));
vi.mock("@/lib/screenshotUpload", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/screenshotUpload")>();
  extractClient.real = real.extractScreenshot;
  return { ...real, extractScreenshot: extractClient.extractScreenshot };
});

function OnboardingWizard({ extract = extractClient.real, ...props }: React.ComponentProps<typeof Wizard> & { extract?: Extract }) {
  extractClient.extractScreenshot.mockImplementation((file: File, section: AnalyticsSection) => extract(file, section));
  return <Wizard {...props} />;
}
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/onboarding" }));

let topBar: HTMLElement;

beforeEach(() => {
  topBar = render(<TopBarStepCount first="goal" />).container;
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = vi.fn(() => "blob:screenshot");
      static revokeObjectURL = vi.fn();
    },
  );
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1200, height: 900, close() {} }));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  router.push.mockClear();
  router.refresh.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

function continueButton() {
  return screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
}

const student = { accountId: "account-dana", firstName: "Dana", today: "2026-10-19" };
const countText = (text: string) => (_: string, el: Element | null) => el?.tagName === "P" && el.textContent === text;
const stepCount = (text: string) => screen.getByText(countText(text));
const queryStepCount = (text: string) => screen.queryByText(countText(text));
const road = () => within(screen.getByRole("complementary", { name: "Road to test day" }));

const screenshot = new File(["png"], "lr-analytics.png", { type: "image/png" });
const rcScreenshot = new File(["png"], "rc-analytics.png", { type: "image/png" });
const rows: ExtractReply = {
  kind: "rows",
  rows: [
    { type: "Strengthen", category: "regular", accuracy: 68 },
    { type: "Causal reasoning", category: "restricted", isTopPriority: true },
  ],
};
const rcRows: ExtractReply = {
  kind: "rows",
  showsPassageTypes: true,
  rows: [
    { type: "Law", category: "passage", accuracy: 58 },
    { type: "Comparative", category: "passage", accuracy: 70 },
    { type: "Science", category: "passage", accuracy: 64 },
    { type: "Humanities", category: "passage", accuracy: 81 },
    { type: "Art", category: "passage", accuracy: 77 },
  ],
};

type Extract = (file: File, section: AnalyticsSection) => Promise<ExtractReply>;
const FAILED = { unexpectedFailure: "3f9a01c2" as FailureCode };
const TOAST_TEXT = "Something went wrong. Try again.Error code 3f9a01c2";

const bySection = (lr: ExtractReply = rows, rc: ExtractReply = rcRows) =>
  vi.fn<Extract>(async (_file, section) => (section === "LR" ? lr : rc));

describe("OnboardingWizard · frame and Goal", () => {
  const options = upcomingTestMonths("2026-10-18");

  it("moves the top bar's step count on with the wizard's step", async () => {
    await fillGoalAndWeek();

    expect(topBar.contains(stepCount("Step 3 of 4 · Analytics"))).toBe(true);
  });

  it("shows an Admin's step count at the top of the question column, since an Admin's top bar has no count", () => {
    cleanup();
    render(<OnboardingWizard {...student} admin goalTestDateOptions={options} onSave={vi.fn()} />);

    const count = stepCount("Step 1 of 4 · Goal");
    expect(count.closest("[data-page-section]")?.textContent).toMatch(/^Step 1 of 4 · Goal/);
    expect(count.closest("[data-onboarding-step]")).toBeNull();
  });

  it.each([
    ["there", "Hi there, set your goal score"],
    ["J", "Hi J, set your goal score"],
    ["美玲", "Hi 美玲, set your goal score"],
  ])("greets %s by first name", (firstName, heading) => {
    render(<OnboardingWizard {...student} firstName={firstName} goalTestDateOptions={options} onSave={vi.fn()} />);

    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeDefined();
    expect(road().getByText(`Hi ${firstName} · standard time`)).toBeDefined();
  });

  it("shows the gain under the goal and the weeks under the date, and the field error in place of the gain", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} goalTestDateOptions={options} onSave={vi.fn()} />);

    expect(screen.queryByText(/from your current score/)).toBeNull();
    expect(screen.queryByText(/weeks? away/)).toBeNull();
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    expect(screen.getByText("+15 from your current score")).toBeDefined();
    expect(screen.getByLabelText("Goal score").getAttribute("aria-invalid")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Goal test date"), "January 2027");
    expect(screen.getByText("About 11 weeks away")).toBeDefined();

    await user.clear(screen.getByLabelText("Goal score"));
    await user.type(screen.getByLabelText("Goal score"), "140");
    await user.tab();
    expect(screen.queryByText(/from your current score/)).toBeNull();
    expect(screen.getByText("Your goal must be higher than your current score, 150.")).toBeDefined();
  });

  it("gives every Goal and Week field a name or id, so browsers can autofill and name it", async () => {
    const user = userEvent.setup();
    const { container } = render(<OnboardingWizard {...student} goalTestDateOptions={options} onSave={vi.fn()} />);
    const unnamed = () => [...container.querySelectorAll("input, select, textarea")].filter((field) => !field.id && !field.getAttribute("name"));

    expect(unnamed()).toEqual([]);
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    await user.selectOptions(screen.getByLabelText("Goal test date"), "January 2027");
    await user.click(continueButton());
    expect(screen.getByLabelText("Sunday study time")).toBeDefined();
    expect(unnamed()).toEqual([]);
  });

  it("keeps score boxes to three digits and lists past attempts by short month", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} goalTestDateOptions={options} onSave={vi.fn()} />);

    await user.type(screen.getByLabelText("Current PT score"), "1505");
    expect((screen.getByLabelText("Current PT score") as HTMLInputElement).value).toBe("150");
    await user.click(screen.getByLabelText("I've taken it"));
    expect(within(screen.getByLabelText("Attempt 1 month and year")).getByRole("option", { name: "Oct 2026" })).toBeDefined();
  });

  it("says no drilling days are left, not to add analytics, once analytics are in on a week with no drill day left", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} today="2026-10-25" goalTestDateOptions={options} onSave={vi.fn()} extract={bySection()} />);
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    await user.selectOptions(screen.getByLabelText("Goal test date"), "January 2027");
    await user.click(continueButton());
    await user.click(screen.getByLabelText("Practice test on Sunday"));
    await user.selectOptions(screen.getByLabelText("Sunday study time"), "3 h");
    await user.click(continueButton());
    expect(road().getByText("Drills fill in after you add analytics.")).toBeDefined();

    await upload(user);
    await upload(user, rcScreenshot, "RC");
    await enabledContinue();
    await waitFor(() => expect(road().getByText("No drilling days left this week.")).toBeDefined());
  });

  it("heads the reveal's drills This week's drills when no drilling day is left", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} today="2026-10-25" goalTestDateOptions={options} onSave={vi.fn(async () => {})} extract={bySection()} />);
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    await user.selectOptions(screen.getByLabelText("Goal test date"), "January 2027");
    await user.click(continueButton());
    await user.click(screen.getByLabelText("Practice test on Sunday"));
    await user.selectOptions(screen.getByLabelText("Sunday study time"), "3 h");
    await user.click(continueButton());
    await upload(user);
    await upload(user, rcScreenshot, "RC");
    await user.click(await enabledContinue());
    await user.click(screen.getByLabelText("I reviewed these values and they match my screenshots."));
    await user.click(screen.getByLabelText("These screenshots show my latest 7Sage analytics."));
    await user.click(screen.getByRole("button", { name: "Confirm snapshot" }));

    expect(await screen.findByRole("heading", { name: "This week's drills" })).toBeDefined();
    expect(screen.getByText("No drilling days left this week.")).toBeDefined();
  });

  it("shows Test time as a labelled choice", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} goalTestDateOptions={options} onSave={vi.fn()} />);

    expect(screen.getByText("Your approved accommodation, if any.")).toBeDefined();
    await user.click(within(screen.getByRole("radiogroup", { name: "Test time" })).getByLabelText("2× time"));
    expect(road().getByText("Hi Dana · 2× time")).toBeDefined();
  });
});

describe("OnboardingWizard · Week step", () => {
  const options = upcomingTestMonths("2026-10-18");
  async function openWeek() {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} goalTestDateOptions={options} onSave={vi.fn()} />);
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    await user.selectOptions(screen.getByLabelText("Goal test date"), "January 2027");
    await user.click(continueButton());
    return user;
  }
  const time = (day: string) => screen.getByLabelText(`${day} study time`) as HTMLSelectElement;
  const less = (day: string) => screen.getByRole("button", { name: `15 min less on ${day}` }) as HTMLButtonElement;
  const more = (day: string) => screen.getByRole("button", { name: `15 min more on ${day}` }) as HTMLButtonElement;

  it("steps a day by 15 minutes and stops at 30 min and 8 h, with the select showing the same time", async () => {
    const user = await openWeek();
    expect(screen.getByRole("columnheader", { name: "Practice test" })).toBeDefined();
    expect(time("Monday").selectedOptions[0].textContent).toBe("1 h 30");

    await user.click(more("Monday"));
    expect(time("Monday").selectedOptions[0].textContent).toBe("1 h 45");
    expect(screen.getByText("10 h 45")).toBeDefined();

    await user.selectOptions(time("Monday"), "45 min");
    await user.click(less("Monday"));
    expect(time("Monday").selectedOptions[0].textContent).toBe("30 min");
    expect(less("Monday").disabled).toBe(true);

    await user.selectOptions(time("Monday"), "7 h 45");
    expect(more("Monday").disabled).toBe(false);
    await user.click(more("Monday"));
    expect(time("Monday").selectedOptions[0].textContent).toBe("8 h");
    expect(more("Monday").disabled).toBe(true);
    expect(less("Monday").disabled).toBe(false);
  });

  it("sets every day with the All row and Apply", async () => {
    const user = await openWeek();
    await user.click(more("all days"));
    await user.click(more("all days"));
    expect(time("Monday").selectedOptions[0].textContent).toBe("1 h 30");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) {
      expect(time(day).selectedOptions[0].textContent).toBe("2 h");
    }
    expect(screen.getByText("14 h")).toBeDefined();
    expect(road().getByText("· 14 h", { exact: false })).toBeDefined();
  });

  it("blocks Continue with today's reason under the total until a practice-test day is picked", async () => {
    const user = await openWeek();
    const reason = screen.getByText("Pick a practice-test day to continue.");
    expect(continueButton().disabled).toBe(true);
    expect(continueButton().getAttribute("aria-describedby")).toBe(reason.id);

    await user.click(screen.getByLabelText("Practice test on Saturday"));
    expect(screen.queryByText("Pick a practice-test day to continue.")).toBeNull();
  });

  it("puts the short practice-test day message on that day's row and clears it once the day has the time", async () => {
    const user = await openWeek();
    await user.click(screen.getByLabelText("Practice test on Saturday"));

    const message = "Saturday needs at least 2 h 30 for a full practice test. Add time or pick another day.";
    expect(screen.getByRole("radio", { name: "Practice test on Saturday", description: message })).toBeDefined();
    expect(continueButton().disabled).toBe(true);
    expect(continueButton().getAttribute("aria-describedby")).toBe(screen.getByText(message).id);
    expect(screen.queryByText(/A full practice test takes/)).toBeNull();

    for (let i = 0; i < 4; i += 1) await user.click(more("Saturday"));
    expect(screen.queryByText(message)).toBeNull();
    expect(screen.getByText(countText("Saturday has 2 h 30. A full practice test takes 2 h 30 with standard time."))).toBeDefined();
    expect(continueButton().disabled).toBe(false);
  });
});

function openWizard(onSave = vi.fn(async () => {}), extract: Extract = bySection(), admin = false, freeWeekLeft = false) {
  if (admin) cleanup();
  const user = userEvent.setup();
  render(
    <OnboardingWizard
      {...student} goalTestDateOptions={upcomingTestMonths("2026-10-18")} onSave={onSave} extract={extract} admin={admin}
      revealOpensThisWeek={admin || freeWeekLeft}
    />,
    { wrapper: FailureToastProvider },
  );
  return { user, onSave, extract };
}

const enter = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pick = (label: string, text: string) =>
  enter(label, within(screen.getByLabelText(label)).getByText<HTMLOptionElement>(text).value);

async function fillGoalAndWeek(...args: Parameters<typeof openWizard>) {
  const steps = openWizard(...args);
  enter("Current PT score", "150");
  enter("Goal score", "165");
  pick("Goal test date", "November 2026");
  fireEvent.click(screen.getByLabelText("1.5× time"));
  fireEvent.click(screen.getByText("Continue"));
  pick("All days study time", "2 h 30");
  fireEvent.click(screen.getByText("Apply"));
  pick("Friday study time", "3 h 15");
  fireEvent.click(screen.getByLabelText("Practice test on Friday"));
  await steps.user.click(screen.getByText("Continue"));

  expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();
  return steps;
}

async function walkGoalAndWeek() {
  const { user, onSave } = openWizard();

  expect(stepCount("Step 1 of 4 · Goal")).toBeDefined();
  expect(continueButton().disabled).toBe(true);
  await user.type(screen.getByLabelText("Current PT score"), "150");
  await user.type(screen.getByLabelText("Goal score"), "148");
  await user.tab();
  expect(screen.getByText("Your goal must be higher than your current score, 150.")).toBeDefined();
  await user.clear(screen.getByLabelText("Goal score"));
  await user.type(screen.getByLabelText("Goal score"), "165");
  await user.selectOptions(screen.getByLabelText("Goal test date"), "November 2026");
  await user.click(screen.getByLabelText("1.5× time"));
  await user.click(continueButton());

  expect(stepCount("Step 2 of 4 · Week")).toBeDefined();
  expect(continueButton().disabled).toBe(true);
  expect(screen.getByText("Pick a practice-test day to continue.")).toBeDefined();
  await user.selectOptions(screen.getByLabelText("All days study time"), "2 h 30");
  await user.click(screen.getByRole("button", { name: "Apply" }));
  await user.selectOptions(screen.getByLabelText("Friday study time"), "1 h");
  await user.click(screen.getByLabelText("Practice test on Friday"));
  expect(screen.getByText("Friday needs at least 3 h 15 for a full practice test. Add time or pick another day.")).toBeDefined();
  expect(continueButton().disabled).toBe(true);
  await user.selectOptions(screen.getByLabelText("Friday study time"), "3 h 15");
  expect(screen.queryByText(/for a full practice test/)).toBeNull();
  expect(screen.getByText(countText("Friday has 3 h 15. A full practice test takes 3 h 8 with 1.5× time."))).toBeDefined();
  expect(screen.queryByRole("status")).toBeNull();
  await user.click(continueButton());

  expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();
  return { user, onSave };
}

async function enabledContinue() {
  await waitFor(() => expect(continueButton().disabled).toBe(false));
  return continueButton();
}

const dropArea = (section: AnalyticsSection) => screen.getByRole("group", { name: new RegExp(SECTION_NAME[section]) });

async function findInArea(section: AnalyticsSection, text: string) {
  return within(await screen.findByRole("group", { name: new RegExp(SECTION_NAME[section]) })).findByText(text);
}

async function upload(user: ReturnType<typeof userEvent.setup>, file = screenshot, section: AnalyticsSection = "LR") {
  await user.upload(screen.getByLabelText(`${SECTION_NAME[section]} screenshot file`), file);
}

describe("OnboardingWizard", () => {
  it("walks Goal → Week → Skip for now and saves the profile without analytics", async () => {
    const { user, onSave } = await walkGoalAndWeek();

    await user.click(screen.getByRole("button", { name: "Skip for now" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      currentScore: 150,
      goalScore: 165,
      goalTestDate: "2026-11-01",
      accommodationMultiplier: 1.5,
      dailyCapacityMinutes: { MONDAY: 150, TUESDAY: 150, WEDNESDAY: 150, THURSDAY: 150, FRIDAY: 195, SATURDAY: 150, SUNDAY: 150 },
      preferredPracticeTestDay: "FRIDAY",
      officialAttempts: [],
      analyticsRows: [],
      analyticsApproval: null,
    });
  });

  describe("Week reveal", () => {
    const tile = (name: RegExp) => screen.getByRole("listitem", { name });

    it("shows the week saved after Skip for now, with no drills, and Choose your plan opens Plan choice for an email that used its free week", async () => {
      const { user } = await fillGoalAndWeek();
      await user.click(screen.getByRole("button", { name: "Skip for now" }));

      expect(await screen.findByRole("heading", { level: 1, name: "Your first week is ready" })).toBeDefined();
      expect(stepCount("Done · Week reveal")).toBeDefined();
      expect(screen.getByText("Here is the week DrillMap made for you.")).toBeDefined();
      expect(screen.getByText("November 2026 LSAT · 2 weeks away")).toBeDefined();
      expect(screen.getByText("150 → 165")).toBeDefined();
      expect(screen.getByText("+15 to go")).toBeDefined();
      expect(screen.getByText("18 h 15 · practice test Friday")).toBeDefined();
      expect(tile(/^Monday, 2 h 30$/)).toBeDefined();
      expect(tile(/^Friday, 3 h 15, practice test$/)).toBeDefined();
      expect(within(tile(/^Friday/)).getByText("PT")).toBeDefined();
      expect(screen.getByRole("heading", { name: "Monday's drills" })).toBeDefined();
      expect(screen.getByText("Drills fill in after you add your analytics.")).toBeDefined();
      expect(road().queryByText(/Drills fill in after you add analytics/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Go to This week" })).toBeNull();

      await user.click(screen.getByRole("button", { name: "Choose your plan" }));
      expect(router.refresh).toHaveBeenCalledTimes(1);
      expect(router.push).not.toHaveBeenCalled();
    });

    it("ends onboarding at the Week reveal for a student with a free week: Go to This week opens This week", async () => {
      const { user } = await fillGoalAndWeek(undefined, undefined, false, true);
      await user.click(screen.getByRole("button", { name: "Skip for now" }));

      await user.click(await screen.findByRole("button", { name: "Go to This week" }));
      expect(screen.queryByRole("button", { name: "Choose your plan" })).toBeNull();
      expect(router.push).toHaveBeenCalledWith("/dashboard");
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });

    it("gives an admin Go to This week instead of Plan choice, and refreshes the header there", async () => {
      const { user } = await fillGoalAndWeek(undefined, undefined, true);
      await user.click(screen.getByRole("button", { name: "Skip for now" }));

      await user.click(await screen.findByRole("button", { name: "Go to This week" }));
      expect(screen.queryByRole("button", { name: "Choose your plan" })).toBeNull();
      expect(router.push).toHaveBeenCalledWith("/dashboard");
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });
  });

  describe("Step 1 · Official LSAT attempts", () => {
    async function goal(onSave = vi.fn(async () => {})) {
      const user = userEvent.setup();
      render(<OnboardingWizard {...student} goalTestDateOptions={upcomingTestMonths("2026-10-18")} onSave={onSave} extract={bySection()} />);
      await user.type(screen.getByLabelText("Current PT score"), "150");
      await user.type(screen.getByLabelText("Goal score"), "165");
      await user.selectOptions(screen.getByLabelText("Goal test date"), "November 2026");
      return { user, onSave };
    }

    it("hides the rows for None yet and shows one row and Add another attempt for I've taken it", async () => {
      const { user } = await goal();

      expect(screen.getByText("For your record. It does not change your plan.")).toBeDefined();
      expect((screen.getByLabelText("None yet") as HTMLInputElement).checked).toBe(true);
      expect(screen.queryByLabelText("Attempt 1 score")).toBeNull();
      expect(continueButton().disabled).toBe(false);

      await user.click(screen.getByLabelText("I've taken it"));
      expect(screen.getByLabelText("Attempt 1 score")).toBeDefined();
      expect(screen.queryByLabelText("Attempt 2 score")).toBeNull();
      expect(screen.queryByRole("button", { name: "Remove attempt 1" })).toBeNull();
      expect(screen.getByRole("button", { name: "Add another attempt" })).toBeDefined();
      expect(continueButton().disabled).toBe(true);
      expect(screen.getByText("Enter a score and month for each attempt to continue.")).toBeDefined();

      await user.click(screen.getByLabelText("None yet"));
      expect(screen.queryByLabelText("Attempt 1 score")).toBeNull();
      expect(continueButton().disabled).toBe(false);
    });

    it("shows each attempt's error under its row once focus leaves the row, and keeps Continue off", async () => {
      const { user } = await goal();
      await user.click(screen.getByLabelText("I've taken it"));

      await user.type(screen.getByLabelText("Attempt 1 score"), "190");
      expect(screen.queryByText("LSAT scores go from 120 to 180. Check this attempt's score.")).toBeNull();
      await user.tab();

      const score = screen.getByLabelText("Attempt 1 score");
      expect(score.getAttribute("aria-invalid")).toBe("true");
      expect(document.getElementById(score.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
        "LSAT scores go from 120 to 180. Check this attempt's score.",
      );
      expect(continueButton().disabled).toBe(true);
      expect(screen.getByText("Fix your attempts above to continue.")).toBeDefined();

      await user.selectOptions(screen.getByLabelText("Attempt 1 month and year"), "Jun 2025");
      await user.clear(score);
      await user.type(score, "152");
      await user.click(screen.getByRole("button", { name: "Add another attempt" }));
      await user.type(screen.getByLabelText("Attempt 2 score"), "149");
      await user.tab();
      expect(screen.queryByText("Pick the month of this attempt.")).toBeNull();
      await user.click(screen.getByLabelText("Goal score"));
      const month = screen.getByLabelText("Attempt 2 month and year");
      expect(month.getAttribute("aria-invalid")).toBe("true");
      expect(screen.getByText("Pick the month of this attempt.")).toBeDefined();
      expect(continueButton().disabled).toBe(true);
    });

    it("removes a row and saves two attempts with the profile", async () => {
      const { user, onSave } = await goal();
      await user.click(screen.getByLabelText("I've taken it"));
      await user.type(screen.getByLabelText("Attempt 1 score"), "152");
      await user.selectOptions(screen.getByLabelText("Attempt 1 month and year"), "Jun 2025");
      await user.click(screen.getByRole("button", { name: "Add another attempt" }));
      await user.type(screen.getByLabelText("Attempt 2 score"), "140");
      await user.click(screen.getByRole("button", { name: "Add another attempt" }));
      await user.type(screen.getByLabelText("Attempt 3 score"), "149");
      await user.selectOptions(screen.getByLabelText("Attempt 3 month and year"), "Jan 2026");
      await user.click(screen.getByRole("button", { name: "Remove attempt 2" }));

      expect((screen.getByLabelText("Attempt 2 score") as HTMLInputElement).value).toBe("149");
      expect(screen.queryByLabelText("Attempt 3 score")).toBeNull();
      await user.click(continueButton());
      await user.click(screen.getByLabelText("Practice test on Saturday"));
      await user.selectOptions(screen.getByLabelText("Saturday study time"), "2 h 30");
      await user.click(continueButton());
      await user.click(screen.getByRole("button", { name: "Skip for now" }));

      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
        officialAttempts: [
          { score: 152, month: "2025-06" },
          { score: 149, month: "2026-01" },
        ],
      }));
    });
  });

  it("keeps every value on Back", async () => {
    const { user } = await fillGoalAndWeek();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText("Practice test on Friday") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Monday study time") as HTMLSelectElement).value).toBe("150");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText("Goal score") as HTMLInputElement).value).toBe("165");
    expect((screen.getByLabelText("1.5× time") as HTMLInputElement).checked).toBe(true);
  });

  it("shows Saving while the save runs and lets a failed save be pressed again", async () => {
    let failSave: (error: Error) => void = () => {};
    const onSave = vi.fn()
      .mockImplementationOnce(() => new Promise<void>((_, reject) => { failSave = reject; }))
      .mockResolvedValueOnce(undefined);
    const { user } = await fillGoalAndWeek(onSave);

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    const saving = screen.getByRole("button", { name: "Saving…" });
    expect(saving.getAttribute("aria-disabled")).toBe("true");
    expect(saving.textContent).toBe("Saving…");
    expect(screen.getByText((_, el) => el?.textContent === "Saving… · Your schedule starts after you add both.")).toBeDefined();
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Saving your plan. This takes a few seconds.")).toBeDefined();

    failSave(new Error("Server Action failed"));
    expect(await screen.findByText("We couldn't save your plan. Press Skip for now again.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("shows the connection message in the failure toast when Skip for now never reaches the server, and stays on Analytics", async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(undefined);
    const { user } = await fillGoalAndWeek(onSave);

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect((await screen.findByRole("alert")).textContent).toBe("No connection. Check your signal and try again.");
    expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();
    expect(screen.queryByText(/We couldn't save your plan/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("shows a failed save in the failure toast, stays on Analytics, and closes the toast when Skip for now saves", async () => {
    const onSave = vi.fn().mockResolvedValueOnce(FAILED).mockResolvedValueOnce(undefined);
    const { user } = await fillGoalAndWeek(onSave);

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect((await screen.findByRole("alert")).textContent).toBe(TOAST_TEXT);
    expect(screen.getAllByText("Something went wrong. Try again.")).toHaveLength(1);
    expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();
    expect(screen.queryByText(/We couldn't save your plan/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText("Practice test on Friday") as HTMLInputElement).checked).toBe(true);
    await user.click(continueButton());
    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave.mock.calls[1]).toEqual(onSave.mock.calls[0]);
  });

  it("shows the server's refusal under Skip for now, not in the failure toast, and lets Skip be pressed again", async () => {
    const refusal = "You've saved your analytics 5 times today. Try again tomorrow, after midnight Central time.";
    const onSave = vi.fn().mockResolvedValue({ error: refusal });
    const { user } = await fillGoalAndWeek(onSave);

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    const note = await screen.findByText(refusal);
    expect(note.getAttribute("role")).toBe("status");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it("ties each out-of-range score box to its own message", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} goalTestDateOptions={upcomingTestMonths("2026-10-18")} onSave={vi.fn()} />);

    await user.type(screen.getByLabelText("Current PT score"), "15");
    await user.type(screen.getByLabelText("Goal score"), "19");
    await user.tab();

    expect(screen.getByLabelText("Current PT score").getAttribute("aria-describedby")).toBe("current-score-message");
    expect(document.getElementById("current-score-message")?.textContent).toBe("LSAT scores go from 120 to 180. Check your current score.");
    expect(screen.getByLabelText("Goal score").getAttribute("aria-describedby")).toBe("goal-score-message");
    expect(document.getElementById("goal-score-message")?.textContent).toBe("LSAT scores go from 120 to 180. Check your goal score.");
  });

  it("moves focus to the step heading on Continue and on Back", async () => {
    const { user } = await fillGoalAndWeek();

    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Add your 7Sage analytics" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Hi Dana, set your goal score" }));
  });

  describe("Step 3 · Analytics", () => {
    it("opens the file picker from the drop zone with Enter or Space", async () => {
      const { user } = await fillGoalAndWeek();
      const picker = screen.getByLabelText("Logical Reasoning screenshot file") as HTMLInputElement;
      const openPicker = vi.spyOn(picker, "click");

      const zone = screen.getByRole("button", { name: /Logical Reasoning screenshot/ });
      zone.focus();
      await user.keyboard("{Enter}");
      await user.keyboard(" ");

      expect(openPicker).toHaveBeenCalledTimes(2);
    });

    it("shows one drop zone per section and the steps to find each screenshot", async () => {
      await fillGoalAndWeek();

      expect(screen.getByRole("button", { name: /Logical Reasoning screenshot/ })).toBeDefined();
      expect(screen.getByRole("button", { name: /Reading Comprehension screenshot/ })).toBeDefined();
      expect(screen.getByText(/Show every passage type it lists\./)).toBeDefined();
      expect(screen.getByText(/Your schedule starts after you add both\./)).toBeDefined();
    });

    it("reads each screenshot on its own and moves to Step 4 once both are read", async () => {
      let finishRead: (reply: ExtractReply) => void = () => {};
      const extract = vi.fn<Extract>((_file, section) =>
        section === "LR" ? new Promise<ExtractReply>((resolve) => { finishRead = resolve; }) : Promise.resolve(rcRows));
      const { user } = await fillGoalAndWeek(undefined, extract);
      expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);

      await upload(user);
      expect(within(dropArea("LR")).getByText("Reading your screenshot…")).toBeDefined();
      expect(screen.getByRole("progressbar", { name: "Reading your Logical Reasoning screenshot" })).toBeDefined();
      expect(continueButton().disabled).toBe(true);
      expect(screen.getByRole("button", { name: "Skip for now" })).toBeDefined();

      finishRead(rows);
      expect(await findInArea("LR", "2 question types found")).toBeDefined();
      expect(within(dropArea("LR")).getByText("lr-analytics.png")).toBeDefined();
      expect(within(dropArea("LR")).getByRole("button", { name: "Replace" })).toBeDefined();
      expect(screen.queryByRole("table")).toBeNull();
      expect(screen.getByText("PNG, JPG, or WEBP · 4 MB or less each.")).toBeDefined();
      expect(continueButton().disabled).toBe(true);

      await upload(user, rcScreenshot, "RC");
      expect(await findInArea("RC", "5 passage types found")).toBeDefined();
      expect(screen.getByText("Next, you check each value. Nothing counts until you confirm.")).toBeDefined();
      await user.click(continueButton());

      expect(stepCount("Step 4 of 4 · Review")).toBeDefined();
      await user.click(screen.getByRole("button", { name: "Back" }));
      expect(within(dropArea("LR")).getByText("2 question types found")).toBeDefined();
      expect(extract).toHaveBeenCalledWith(screenshot, "LR");
      expect(extract).toHaveBeenCalledWith(rcScreenshot, "RC");
    });

    it("keeps the file on a lost connection and resends it with Try again", async () => {
      const extract = vi.fn<Extract>()
        .mockResolvedValueOnce({ kind: "connection-lost" })
        .mockResolvedValueOnce(rows);
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user);
      expect(await findInArea("LR", "Connection lost. Your file is still here.")).toBeDefined();
      expect(screen.queryByRole("alert")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Try again" }));

      expect(await findInArea("LR", "2 question types found")).toBeDefined();
      expect(extract).toHaveBeenCalledTimes(2);
      expect(extract.mock.calls[1][0]).toBe(screenshot);
    });

    it("shows a failed read in the failure toast, keeps Try again on its row, and closes the toast when the retry reads", async () => {
      let finishRetry: (reply: ExtractReply) => void = () => {};
      const extract = vi.fn<Extract>()
        .mockResolvedValueOnce({ kind: "failed", failure: FAILED })
        .mockImplementationOnce(() => new Promise<ExtractReply>((resolve) => { finishRetry = resolve; }));
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user);
      expect((await screen.findByRole("alert")).textContent).toBe(TOAST_TEXT);
      expect(screen.getAllByText("Something went wrong. Try again.")).toHaveLength(1);
      expect(screen.getByRole("group", { name: "Logical Reasoning · not read" })).toBeDefined();
      expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();

      await user.click(screen.getByRole("button", { name: "Try again" }));
      expect(await findInArea("LR", "Reading your screenshot…")).toBeDefined();
      expect(screen.getByRole("alert")).toBeDefined();
      finishRetry(rows);
      expect(await findInArea("LR", "2 question types found")).toBeDefined();
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(extract.mock.calls[1][0]).toBe(screenshot);
    });

    it("says the sign-in expired and links to sign in, with no Try again", async () => {
      const { user } = await fillGoalAndWeek(undefined, vi.fn(async (): Promise<ExtractReply> => ({ kind: "signed-out" })));

      await upload(user);

      expect(await screen.findByText(/Your sign-in expired\. Sign in again, then upload your screenshot again\./)).toBeDefined();
      expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe("/login");
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    });

    it("asks for a sharper screenshot when the server cannot read it", async () => {
      const { user } = await fillGoalAndWeek(undefined, vi.fn(async (): Promise<ExtractReply> => ({ kind: "cannot-read" })));

      await upload(user);

      expect(await screen.findByText(/Couldn't read that screenshot\. Try again or a clearer image\./)).toBeDefined();
      expect(screen.getByRole("button", { name: "Choose a sharper screenshot" })).toBeDefined();
      expect(continueButton().disabled).toBe(true);
    });

    it("shows the right part of 7Sage when a read finds zero rows, and never reaches Review", async () => {
      const extract = vi.fn<Extract>()
        .mockResolvedValueOnce({ kind: "rows", rows: [] })
        .mockResolvedValueOnce(rows)
        .mockResolvedValueOnce(rcRows);
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user, new File(["png"], "progress-chart.png", { type: "image/png" }));

      expect(await screen.findByText(/We found no LR question types in that screenshot\. Choose your Logical Reasoning screenshot\./)).toBeDefined();
      expect(screen.getByText("Capture this part of 7Sage Analytics")).toBeDefined();
      expect(screen.getByText("Logical Reasoning question types")).toBeDefined();
      expect(continueButton().disabled).toBe(true);
      await user.click(continueButton());
      expect(queryStepCount("Step 4 of 4 · Review")).toBeNull();

      await upload(user);
      expect(await findInArea("LR", "2 question types found")).toBeDefined();
      expect(screen.getByText(/lr-analytics\.png/)).toBeDefined();

      await upload(user, rcScreenshot, "RC");
      expect(await findInArea("RC", "5 passage types found")).toBeDefined();
      expect(continueButton().disabled).toBe(false);
    });

    it("rejects a wrong type before any upload", async () => {
      const { extract } = await fillGoalAndWeek();

      fireEvent.drop(screen.getByRole("button", { name: /Logical Reasoning screenshot/ }), {
        dataTransfer: { files: [new File(["%PDF"], "study-notes.pdf", { type: "application/pdf" })] },
      });
      expect(screen.getByRole("alert").textContent).toBe("That file is not a PNG, JPG, or WEBP. Choose a screenshot in one of those types.");
      expect(extract).not.toHaveBeenCalled();
    });

    it("returns focus to the drop zone when the server rejects the file", async () => {
      const message = "That file is not a PNG, JPG, or WEBP. Choose a screenshot in one of those types.";
      let reject: (reply: ExtractReply) => void = () => {};
      const extract = vi.fn(() => new Promise<ExtractReply>((resolve) => { reject = resolve; }));
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user);
      screen.getByRole("button", { name: "Replace" }).focus();
      reject({ kind: "rejected", message });

      expect((await screen.findByRole("alert")).textContent).toBe(message);
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: /Logical Reasoning screenshot/ })));
    });

    it("leaves focus where the student moved it when the server rejects the file", async () => {
      let reject: (reply: ExtractReply) => void = () => {};
      const extract = vi.fn(() => new Promise<ExtractReply>((resolve) => { reject = resolve; }));
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user);
      const skip = screen.getByRole("button", { name: "Skip for now" });
      skip.focus();
      reject({ kind: "rejected", message: "That file is 4.2 MB. Choose one that is 4 MB or less." });

      await screen.findByRole("alert");
      expect(document.activeElement).toBe(skip);
    });

    it("shows Drop to add it while a file is dragged over the zone", async () => {
      await fillGoalAndWeek();
      const zone = screen.getByRole("button", { name: /Reading Comprehension screenshot/ });

      fireEvent.dragOver(zone);
      expect(zone.textContent).toContain("Drop to add it");
      expect(screen.getByRole("button", { name: /Logical Reasoning screenshot/ }).textContent).not.toContain("Drop to add it");
      fireEvent.dragLeave(zone);
      expect(zone.textContent).toContain("Click to browse, or drop a file here.");
    });

    it("drops a late reply for a screenshot that was replaced", async () => {
      const replies: ((reply: ExtractReply) => void)[] = [];
      const extract = vi.fn(() => new Promise<ExtractReply>((resolve) => { replies.push(resolve); }));
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user, new File(["png"], "first.png", { type: "image/png" }));
      await upload(user);
      expect(within(dropArea("LR")).getByText("Waiting to read")).toBeDefined();
      expect(extract).toHaveBeenCalledOnce();
      replies[0]({ kind: "cannot-read" });
      await waitFor(() => expect(extract).toHaveBeenCalledTimes(2));
      replies[1](rows);

      expect(await findInArea("LR", "2 question types found")).toBeDefined();
      expect(screen.queryByText(/Couldn't read that screenshot\. Try again or a clearer image\./)).toBeNull();
    });

    it("reads the RC screenshot only after the LR read ends", async () => {
      let finishLr: (reply: ExtractReply) => void = () => {};
      const extract = vi.fn<Extract>((_file, section) =>
        section === "LR" ? new Promise<ExtractReply>((resolve) => { finishLr = resolve; }) : Promise.resolve(rcRows));
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user);
      await upload(user, rcScreenshot, "RC");
      expect(within(dropArea("RC")).getByText("Waiting to read")).toBeDefined();
      expect(extract).toHaveBeenCalledOnce();

      finishLr(rows);
      expect(await findInArea("RC", "5 passage types found")).toBeDefined();
      expect(extract).toHaveBeenCalledTimes(2);
    });

    it("stops the waiting screenshot at the monthly scan limit and offers no Try again", async () => {
      const message = "You've read 40 screenshots this month. You can scan again on Nov 1.";
      let refuse: (reply: ExtractReply) => void = () => {};
      const extract = vi.fn<Extract>(() => new Promise<ExtractReply>((resolve) => { refuse = resolve; }));
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user);
      await upload(user, rcScreenshot, "RC");
      refuse({ kind: "refused", refused: "monthly-limit", message });

      expect(await screen.findAllByText(message)).toHaveLength(2);
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
      expect(screen.getAllByRole("button", { name: "Type them instead" })).toHaveLength(2);
      expect(extract).toHaveBeenCalledOnce();
    });

    it("offers Type them instead at the daily read limit and switches to the typed path", async () => {
      const message = "You've read 10 screenshots today. You can scan again tomorrow, after midnight Central time.";
      const { user, extract } = await fillGoalAndWeek(undefined, vi.fn<Extract>(async () => ({ kind: "refused", refused: "daily-limit", message })));

      await upload(user);
      expect(await findInArea("LR", message)).toBeDefined();
      expect(screen.getByRole("group", { name: "Logical Reasoning · not read" })).toBeDefined();
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
      await user.click(screen.getByRole("button", { name: "Type them instead" }));

      expect((screen.getByLabelText("Type them") as HTMLInputElement).checked).toBe(true);
      expect(screen.getByRole("button", { name: "Add a question type" })).toBeDefined();
      expect(screen.getByText("Type the values from your 7Sage Analytics page. They tell us what to drill first.")).toBeDefined();
      expect(extract).toHaveBeenCalledOnce();
    });

    it("keeps the end of a long file name in the read pill", async () => {
      const { user } = await fillGoalAndWeek();

      await upload(user, new File(["png"], "Screenshot 2026-10-19 at 9.41.07 Logical Reasoning.png", { type: "image/png" }));

      expect(await findInArea("LR", "2 question types found")).toBeDefined();
      expect(within(dropArea("LR")).getByText("Reasoning.png")).toBeDefined();
      expect(within(dropArea("LR")).getByTitle("Screenshot 2026-10-19 at 9.41.07 Logical Reasoning.png")).toBeDefined();
    });

    it("keeps a read screenshot and shows today's message when its replacement is the wrong type", async () => {
      const { user, extract } = await fillGoalAndWeek();
      await upload(user);
      expect(await findInArea("LR", "2 question types found")).toBeDefined();

      fireEvent.drop(dropArea("LR"), { dataTransfer: { files: [new File(["%PDF"], "study-notes.pdf", { type: "application/pdf" })] } });

      expect(screen.getByRole("alert").textContent).toBe("That file is not a PNG, JPG, or WEBP. Choose a screenshot in one of those types.");
      expect(within(dropArea("LR")).getByText("2 question types found")).toBeDefined();
      expect(extract).toHaveBeenCalledOnce();
    });

    it("says a read stopped after 30 seconds and sends one new read on Try again", async () => {
      const extract = vi.fn<Extract>().mockResolvedValueOnce({ kind: "timed-out" }).mockResolvedValueOnce(rows);
      const { user } = await fillGoalAndWeek(undefined, extract);

      await upload(user);
      expect(await findInArea("LR", "Reading took too long and stopped. Try again.")).toBeDefined();
      await user.click(screen.getByRole("button", { name: "Try again" }));

      expect(await findInArea("LR", "2 question types found")).toBeDefined();
      expect(extract).toHaveBeenCalledTimes(2);
    });
  });

  describe("Step 4 · Review", () => {
    const read: ExtractReply = {
      kind: "rows",
      rows: [
        { type: "Strengthen", category: "regular", accuracy: 68 },
        { type: "Necessary assumption", category: "regular", accuracy: 71 },
        { type: "Causal reasoning", category: "restricted", isTopPriority: true, priorityTier: "highest" },
        { type: "Link assumption", category: "restricted", isTopPriority: false, priorityTier: "medium" },
      ],
    };

    async function openReview(onSave = vi.fn(async () => {}), reply = read, rcReply = rcRows) {
      const steps = await fillGoalAndWeek(onSave, bySection(reply, rcReply));
      await upload(steps.user);
      await upload(steps.user, rcScreenshot, "RC");
      await steps.user.click(await enabledContinue());
      expect(stepCount("Step 4 of 4 · Review")).toBeDefined();
      return steps;
    }

    const box = (type: string) => screen.getByLabelText(`${type} accuracy`) as HTMLInputElement;
    const flag = (type: string) => screen.getByRole("switch", { name: type }) as HTMLInputElement;
    const tierOf = (type: string) => document.getElementById(flag(type).getAttribute("aria-describedby") ?? "")?.textContent;
    const rowOf = (type: string) => within(box(type).closest("div")!);
    const confirmButton = () => screen.getByRole("button", { name: "Confirm snapshot" });
    const statements = ["I reviewed these values and they match my screenshots.", "These screenshots show my latest 7Sage analytics."];

    it("drops a refused Skip for now message when the student moves on to Review", async () => {
      const refusal = "You've saved your analytics 5 times today. Try again tomorrow, after midnight Central time.";
      const steps = await fillGoalAndWeek(vi.fn().mockResolvedValue({ error: refusal }), bySection(read));
      await steps.user.click(screen.getByRole("button", { name: "Skip for now" }));
      expect(await screen.findByText(refusal)).toBeDefined();

      await upload(steps.user);
      await upload(steps.user, rcScreenshot, "RC");
      await steps.user.click(await enabledContinue());

      expect(stepCount("Step 4 of 4 · Review")).toBeDefined();
      expect(screen.queryByText(refusal)).toBeNull();
    });

    it("does not ask the student to press Confirm snapshot again after a failed Skip for now", async () => {
      const steps = await fillGoalAndWeek(vi.fn().mockRejectedValueOnce(new Error("Server Action failed")), bySection(read));
      await steps.user.click(screen.getByRole("button", { name: "Skip for now" }));
      expect(await screen.findByText("We couldn't save your plan. Press Skip for now again.")).toBeDefined();

      await upload(steps.user);
      await upload(steps.user, rcScreenshot, "RC");
      await steps.user.click(await enabledContinue());

      expect(stepCount("Step 4 of 4 · Review")).toBeDefined();
      expect(screen.queryByText(/We couldn't save your plan/)).toBeNull();
    });

    it("ticks a scanned High row on Step 4", async () => {
      const highRead: ExtractReply = {
        kind: "rows",
        rows: [{ type: "Sampling", category: "restricted", isTopPriority: true, priorityTier: "high" }],
      };
      const steps = await fillGoalAndWeek(undefined, bySection(highRead));
      await upload(steps.user);
      await upload(steps.user, rcScreenshot, "RC");
      await steps.user.click(await enabledContinue());
      expect(flag("Sampling").checked).toBe(true);
      expect(tierOf("Sampling")).toBe("High on 7Sage");
    });

    it("walks Goal → Week → Analytics → Review → Confirm and sends the edited values and ticked flags", async () => {
      const { user, onSave } = await openReview();

      expect(screen.getByText("Same order as your screenshot · grey shows the value we read before you changed it")).toBeDefined();
      const accuracyBoxes = screen.getAllByRole("textbox").map((input) => input.getAttribute("aria-label"));
      expect(accuracyBoxes).toEqual(["Strengthen accuracy", "Necessary assumption accuracy", ...["Law", "Comparative", "Science", "Humanities", "Art"].map((type) => `${type} accuracy`)]);
      expect(box("Strengthen").value).toBe("68");
      expect(screen.getByText("Priority flags · switched-on flags go first")).toBeDefined();
      expect(flag("Causal reasoning").checked).toBe(true);
      expect(tierOf("Causal reasoning")).toBe("Highest on 7Sage");
      expect(flag("Link assumption").checked).toBe(false);
      expect(tierOf("Link assumption")).toBe("Medium on 7Sage");
      expect(screen.queryByText(/^Was /)).toBeNull();
      expect(confirmButton().getAttribute("aria-disabled")).toBe("true");
      expect(screen.getByText("Tick both statements to confirm.")).toBeDefined();

      await user.clear(box("Necessary assumption"));
      await user.type(box("Necessary assumption"), "76");
      expect(rowOf("Necessary assumption").getByText("Was 71%")).toBeDefined();
      expect(screen.getAllByText(/^Was /)).toHaveLength(1);
      await user.clear(box("Necessary assumption"));
      await user.type(box("Necessary assumption"), "71");
      expect(screen.queryByText(/^Was /)).toBeNull();
      await user.clear(box("Necessary assumption"));
      await user.type(box("Necessary assumption"), "76");
      await user.click(flag("Causal reasoning"));
      await user.click(flag("Link assumption"));
      await user.click(screen.getByRole("button", { name: "Remove Strengthen" }));
      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      expect(confirmButton().getAttribute("aria-disabled")).toBeNull();
      await user.click(confirmButton());

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
        currentScore: 150,
        goalScore: 165,
        preferredPracticeTestDay: "FRIDAY",
        analyticsRows: [
          { type: "Necessary assumption", category: "regular", accuracy: 76 },
          { type: "Causal reasoning", category: "restricted", isTopPriority: false, priorityTier: "highest" },
          { type: "Link assumption", category: "restricted", isTopPriority: true, priorityTier: "medium" },
          ...(rcRows.kind === "rows" ? rcRows.rows : []),
        ],
        analyticsApproval: {
          extraction: { source: "7sage_screenshot", extractedAt: expect.any(String) },
          confirmation: { extractedValuesMatch: true, isLatestAnalytics: true, confirmedAt: expect.any(String) },
        },
      }));
    });

    it("locks Confirm on a wrong value and moves focus to that box on a press", async () => {
      const { user, onSave } = await openReview();

      await user.clear(box("Necessary assumption"));
      await user.type(box("Necessary assumption"), "104");
      await user.tab();
      expect(screen.getByText("Enter a percentage from 0 to 100.")).toBeDefined();
      await user.clear(box("Strengthen"));
      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      expect(screen.getByText("Fix 2 values above to confirm.")).toBeDefined();

      await user.click(confirmButton());
      expect(onSave).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(box("Strengthen"));
      expect(screen.getByText("Enter the percentage, or remove this row with ×.")).toBeDefined();
      expect(box("Strengthen").getAttribute("aria-invalid")).toBe("true");
      await user.type(box("Strengthen"), "-5");
      await user.tab();
      expect(box("Strengthen").value).toBe("-5");
      const message = document.getElementById(box("Strengthen").getAttribute("aria-describedby") ?? "");
      expect(message?.textContent).toBe("Enter a percentage from 0 to 100.");
      await user.clear(box("Strengthen"));
      await user.type(box("Strengthen"), "9.5");
      await user.clear(box("Necessary assumption"));
      await user.type(box("Necessary assumption"), "76");
      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      await user.click(confirmButton());
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
        analyticsRows: expect.arrayContaining([
          { type: "Strengthen", category: "regular", accuracy: 9.5 },
          { type: "Necessary assumption", category: "regular", accuracy: 76 },
        ]),
      }));
    });

    it("adds a missed type from the search with the keyboard", async () => {
      const { user } = await openReview();
      const link = () => screen.getByRole("button", { name: "Add a type the screenshot missed" });

      await user.click(link());
      const search = screen.getByRole("combobox");
      expect(document.activeElement).toBe(search);
      await user.type(search, "su");
      expect(screen.getByRole("option", { name: /Most strongly supported/ }).getAttribute("aria-selected")).toBe("true");
      await user.keyboard("{ArrowDown}{Enter}");
      expect(box("Sufficient assumption").value).toBe("");
      expect(document.activeElement).toBe(box("Sufficient assumption"));
      expect(screen.getByText("Fix Sufficient assumption above to confirm.")).toBeDefined();

      await user.click(link());
      await user.type(screen.getByRole("combobox"), "link");
      expect(screen.getByText('No accuracy types match "link"')).toBeDefined();
      expect(screen.getByText('No priority flags match "link"')).toBeDefined();
      await user.clear(screen.getByRole("combobox"));
      await user.type(screen.getByRole("combobox"), "causal ch");
      await user.keyboard("{Enter}");
      expect(flag("Causal chain").checked).toBe(false);
      expect(document.activeElement).toBe(link());

      await user.click(link());
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("combobox")).toBeNull();
      expect(document.activeElement).toBe(link());
    });

    it("locks Confirm when nothing would count and moves focus to the add-type link on a press", async () => {
      const { user, onSave } = await openReview();

      await user.click(screen.getByRole("button", { name: "Remove Strengthen" }));
      await user.click(screen.getByRole("button", { name: "Remove Necessary assumption" }));
      await user.click(flag("Causal reasoning"));
      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      expect(screen.getByText("Add an accuracy value or tick a flag to confirm.")).toBeDefined();

      await user.click(confirmButton());
      expect(onSave).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add a type the screenshot missed" }));
    });

    it("says so in one line when the read found no priority flags", async () => {
      await openReview(undefined, { kind: "rows", rows: [{ type: "Strengthen", category: "regular", accuracy: 68 }] });

      expect(screen.getByText("We didn't find priority flags in your LR screenshot. If 7Sage shows any, add them with the link below.")).toBeDefined();
    });

    it("shows Saving, then keeps every value and tick when the save fails", async () => {
      let failSave: (error: Error) => void = () => {};
      const onSave = vi.fn()
        .mockImplementationOnce(() => new Promise<void>((_, reject) => { failSave = reject; }))
        .mockResolvedValueOnce(undefined);
      const { user } = await openReview(onSave);
      for (const statement of statements) await user.click(screen.getByLabelText(statement));

      await user.click(confirmButton());
      expect(screen.getByRole("button", { name: "Saving…" })).toBeDefined();
      expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
      expect(screen.getByText("Saving your plan. This takes a few seconds.")).toBeDefined();

      failSave(new Error("Server Action failed"));
      expect(await screen.findByText("We couldn't save your plan. Press Confirm snapshot again.")).toBeDefined();
      expect((screen.getByLabelText(statements[1]) as HTMLInputElement).checked).toBe(true);
      await user.click(confirmButton());
      expect(onSave).toHaveBeenCalledTimes(2);
    });

    it("shows a failed Confirm snapshot in the failure toast, keeps every tick, and closes the toast when the retry saves", async () => {
      const onSave = vi.fn().mockResolvedValueOnce(FAILED).mockResolvedValueOnce(undefined);
      const { user } = await openReview(onSave);
      for (const statement of statements) await user.click(screen.getByLabelText(statement));

      await user.click(confirmButton());
      expect((await screen.findByRole("alert")).textContent).toBe(TOAST_TEXT);
      expect(screen.getAllByText("Something went wrong. Try again.")).toHaveLength(1);
      expect(stepCount("Step 4 of 4 · Review")).toBeDefined();
      expect((screen.getByLabelText(statements[1]) as HTMLInputElement).checked).toBe(true);
      expect(box("Strengthen").value).toBe("68");

      await user.click(confirmButton());
      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
      expect(onSave).toHaveBeenCalledTimes(2);
    });

    it("shows the server's refusal and keeps every tick when the snapshot save limit is reached", async () => {
      const refusal = "You've saved your analytics 5 times today. Try again tomorrow, after midnight Central time.";
      const onSave = vi.fn().mockResolvedValue({ error: refusal });
      const { user } = await openReview(onSave);
      for (const statement of statements) await user.click(screen.getByLabelText(statement));

      await user.click(confirmButton());
      expect(await screen.findByText(refusal)).toBeDefined();
      expect(screen.queryByRole("alert")).toBeNull();
      expect((screen.getByLabelText(statements[1]) as HTMLInputElement).checked).toBe(true);
      expect((confirmButton() as HTMLButtonElement).disabled).toBe(false);
    });

    it("shows the Week reveal with the first drilling day's drills from the confirmed values", async () => {
      const { user } = await openReview();
      await user.clear(box("Strengthen"));
      await user.type(box("Strengthen"), "40");
      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      await user.click(confirmButton());

      expect(await screen.findByRole("heading", { level: 1, name: "Your first week is ready" })).toBeDefined();
      const drills = within(screen.getByRole("heading", { name: "Thursday's drills" }).closest("div")!).getAllByRole("listitem");
      expect(drills.map((row) => row.textContent)).toEqual([
        "43 min2 RC Passages Law L2, Science L458% accuracy",
        "1 h 15 min1 Full LR Section",
        "38 minStrengthen + Weaken40% accuracy",
      ]);
      expect(screen.queryByText("Drills fill in after you add your analytics.")).toBeNull();
      expect(road().queryByText(/^Thursday:/)).toBeNull();
    });

    it("opens each uploaded screenshot inline with Show screenshot", async () => {
      const { user } = await openReview();
      expect(screen.queryByRole("img", { name: /screenshot/ })).toBeNull();

      const toggle = screen.getByRole("button", { name: "Show screenshot of Logical Reasoning" });
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      await user.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(toggle.textContent).toBe("Hide screenshot of Logical Reasoning");
      const inline = within(document.getElementById(toggle.getAttribute("aria-controls") ?? "")!);
      const image = await inline.findByRole("img", { name: "Your 7Sage Logical Reasoning screenshot" });
      expect([image.getAttribute("src"), image.getAttribute("width"), image.getAttribute("height")]).toEqual(["blob:screenshot", "1200", "900"]);
      expect(URL.createObjectURL).toHaveBeenCalledWith(screenshot);
      await user.click(toggle);
      expect(screen.queryByRole("img", { name: "Your 7Sage Logical Reasoning screenshot" })).toBeNull();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:screenshot");

      await user.click(screen.getByRole("button", { name: "Show screenshot of Reading Comprehension" }));
      expect(URL.createObjectURL).toHaveBeenCalledWith(rcScreenshot);
    });

    it("shows the 5 passage types with the lowest marked Goes first and no remove button", async () => {
      const { user } = await openReview();

      expect(screen.getByText("The lowest passage type, in dark blue, goes first in your plan")).toBeDefined();
      for (const type of ["Law", "Comparative", "Science", "Humanities", "Art"]) expect(box(type)).toBeDefined();
      expect(rowOf("Law").getByText("Goes first")).toBeDefined();
      expect(screen.queryByRole("button", { name: "Remove Law" })).toBeNull();

      await user.clear(box("Law"));
      await user.type(box("Law"), "90");
      expect(rowOf("Science").getByText("Goes first")).toBeDefined();
      expect(screen.getAllByText("Goes first")).toHaveLength(1);

      await user.clear(box("Science"));
      await user.type(box("Science"), "40");
      expect(rowOf("Science").getByText("Goes first")).toBeDefined();
    });

    it("marks a type the student added, and shows Was only on a changed value", async () => {
      const { user } = await openReview();
      await user.click(screen.getByRole("button", { name: "Add a type the screenshot missed" }));
      await user.type(screen.getByRole("combobox"), "Diagram");
      await user.keyboard("{Enter}");
      await user.type(box("Diagram"), "47");

      expect(rowOf("Diagram").getByText("Added by you")).toBeDefined();
      expect(rowOf("Diagram").queryByText(/^Was /)).toBeNull();
      await user.clear(box("Law"));
      await user.type(box("Law"), "90");
      expect(rowOf("Law").getByText("Was 58%")).toBeDefined();
      expect(rowOf("Strengthen").queryByText(/^Was |Added by you/)).toBeNull();
    });

    it("saves only the passage types with a value when the RC screenshot misses some", async () => {
      const missingArt: ExtractReply = { kind: "rows", showsPassageTypes: true, rows: rcRows.kind === "rows" ? rcRows.rows.slice(0, 4) : [] };
      const { user, onSave } = await openReview(undefined, read, missingArt);
      expect(box("Art").value).toBe("");
      expect(screen.queryByText("Added by you")).toBeNull();
      expect(screen.queryByText("not found")).toBeNull();
      expect(screen.queryByText(/Enter/)).toBeNull();

      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      await user.click(confirmButton());
      const [[profile]] = onSave.mock.calls as unknown as [[{ analyticsRows: AnalyticsExtractedRow[] }]];
      const saved = profile.analyticsRows.filter(({ category }) => category === "passage");
      expect(saved.map(({ type }) => type)).toEqual(["Law", "Comparative", "Science", "Humanities", "Art"]);
      expect(saved.find(({ type }) => type === "Art")?.accuracy).toBeUndefined();
    });

    it("approves an RC screenshot with no passage-type percentage", async () => {
      const { user, onSave } = await openReview(undefined, read, { kind: "rows", showsPassageTypes: true, rows: [] });
      for (const type of ["Law", "Comparative", "Science", "Humanities", "Art"]) expect(box(type).value).toBe("");
      expect(screen.queryByText("Goes first")).toBeNull();
      expect(screen.queryByText("Added by you")).toBeNull();

      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      await user.click(confirmButton());
      expect(onSave).toHaveBeenCalled();
    });

    it("blocks a typed RC value outside 0 to 100 with its error", async () => {
      const missingArt: ExtractReply = { kind: "rows", showsPassageTypes: true, rows: rcRows.kind === "rows" ? rcRows.rows.slice(0, 4) : [] };
      const { user, onSave } = await openReview(undefined, read, missingArt);
      await user.type(box("Art"), "177");
      for (const statement of statements) await user.click(screen.getByLabelText(statement));
      expect(screen.getByText("Fix Art above to confirm.")).toBeDefined();

      await user.click(confirmButton());
      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByText("Enter a percentage from 0 to 100.")).toBeDefined();
    });
  });

  it("draws Road to test day from each step, Review included", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} goalTestDateOptions={upcomingTestMonths("2026-10-18")} onSave={vi.fn()} extract={bySection()} />);

    expect(road().getByText("Hi Dana · standard time")).toBeDefined();
    expect(road().getByRole("heading", { name: "Your road to test day" })).toBeDefined();
    expect(road().getByText("set on the next step", { exact: false })).toBeDefined();
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    await user.selectOptions(screen.getByLabelText("Goal test date"), "January 2027");
    await user.click(screen.getByLabelText("1.5× time"));
    expect(road().getByText("Hi Dana · 1.5× time")).toBeDefined();
    expect(road().getByRole("heading", { name: "11 weeks to the January 2027 LSAT" })).toBeDefined();
    expect(road().getByRole("img", { name: "From 150 now to 165 by test day" })).toBeDefined();
    await user.click(continueButton());

    expect(road().getByText("· 10 h 30", { exact: false })).toBeDefined();
    await user.click(screen.getByLabelText("Practice test on Saturday"));
    await user.selectOptions(screen.getByLabelText("Saturday study time"), "4 h 30");
    expect(road().getByText("· 13 h 30 · practice test Sat", { exact: false })).toBeDefined();
    expect(road().getByText("Drills fill in after you add analytics.")).toBeDefined();
    await user.click(continueButton());

    await upload(user);
    expect(await road().findByText("Monday:")).toBeDefined();
    await upload(user, rcScreenshot, "RC");
    await user.click(await enabledContinue());

    expect(stepCount("Step 4 of 4 · Review")).toBeDefined();
    expect(road().getByText("· 13 h 30 · practice test Sat", { exact: false })).toBeDefined();
    expect(road().getByText("Monday:")).toBeDefined();
    expect(screen.queryByRole("complementary", { name: "Preview of This week" })).toBeNull();
  });

  it("says drills fill in after analytics again when Back leaves Analytics with a draft", async () => {
    const { user } = await fillGoalAndWeek();
    await upload(user);
    expect(await road().findByText("Thursday:")).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Back" }));

    await waitFor(() => expect(stepCount("Step 2 of 4 · Week")).toBeDefined());
    expect(road().getByText("Drills fill in after you add analytics.")).toBeDefined();
    expect(road().queryByText("Thursday:")).toBeNull();
  });
});

it("leaves the real URL in place after a test", () => {
  vi.unstubAllGlobals();
  expect("createObjectURL" in URL && vi.isMockFunction(URL.createObjectURL)).toBe(false);
});

describe("OnboardingWizard · scanning off", () => {
  it("opens Type them on Step 3 with the scanning-off note and Screenshots turned off", async () => {
    const user = userEvent.setup();
    render(<OnboardingWizard {...student} goalTestDateOptions={upcomingTestMonths("2026-10-18")} scanningOff onSave={vi.fn()} extract={bySection()} />);
    expect(screen.queryByText("Scanning is off right now. Enter your analytics by hand.")).toBeNull();
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    await user.selectOptions(screen.getByLabelText("Goal test date"), "November 2026");
    await user.click(continueButton());
    await user.click(screen.getByLabelText("Practice test on Friday"));
    await user.selectOptions(screen.getByLabelText("Friday study time"), "2 h 30");
    expect(road().getByText("Drills fill in after you add analytics.")).toBeDefined();
    await user.click(continueButton());

    expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();
    expect(screen.getByText("Scanning is off right now. Enter your analytics by hand.")).toBeDefined();
    expect(screen.getByText("Type them below. Your first weekly schedule works the same way as with screenshots.")).toBeDefined();
    expect((screen.getByLabelText("Type them") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Screenshots") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("Type the values from your 7Sage Analytics page. They tell us what to drill first.")).toBeDefined();
    expect(screen.getByText("No question types yet.")).toBeDefined();
    expect(screen.queryByLabelText("Logical Reasoning screenshot file")).toBeNull();
  });
  it("switches Step 3 to Type them with the scanning-off note when scanning turns off mid-session", async () => {
    const off: ExtractReply = { kind: "refused", refused: "scanning-off", message: "Scanning is off right now. Enter your analytics by hand." };
    const extract = bySection(rows, off);
    const { user } = await fillGoalAndWeek(undefined, extract);

    await upload(user);
    expect(await findInArea("LR", "2 question types found")).toBeDefined();
    await upload(user, rcScreenshot, "RC");

    expect(await screen.findByText("Type them below. Your first weekly schedule works the same way as with screenshots.")).toBeDefined();
    expect(screen.getAllByText("Scanning is off right now. Enter your analytics by hand.")).toHaveLength(1);
    expect((screen.getByLabelText("Type them") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Screenshots") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Add a question type" })).toBeDefined();
    expect(screen.queryByLabelText("Logical Reasoning screenshot file")).toBeNull();
    expect(extract).toHaveBeenCalledTimes(2);
  });
});

describe("OnboardingWizard · Type them", () => {
  const box = (type: string) => screen.getByLabelText(`${type} accuracy`) as HTMLInputElement;

  async function addType(user: ReturnType<typeof userEvent.setup>, search: string) {
    await user.click(screen.getByRole("button", { name: "Add a question type" }));
    await user.type(screen.getByRole("combobox", { name: "Search question types" }), search);
    await user.keyboard("{Enter}");
  }

  it("types analytics on Step 3, checks them on Step 4, and saves them as manual_entry", async () => {
    const extract = bySection();
    const { user, onSave } = await fillGoalAndWeek(vi.fn(async () => {}), extract);

    await user.click(screen.getByLabelText("Type them"));
    expect(screen.getByText("No question types yet.")).toBeDefined();
    for (const type of ["Law", "Comparative", "Science", "Humanities", "Art"]) expect(box(type).value).toBe("");
    expect(screen.queryByText("Goes first")).toBeNull();
    expect(continueButton().disabled).toBe(true);
    expect(screen.getByText("Add a Logical Reasoning type to continue.")).toBeDefined();

    await addType(user, "Diagram");
    await user.type(box("Diagram"), "64");
    await addType(user, "Causal reasoning");
    expect(continueButton().disabled).toBe(true);
    await user.click(within(screen.getByRole("radiogroup", { name: "Causal reasoning tier" })).getByLabelText("High"));
    await user.type(box("Law"), "58");
    await user.click(continueButton());

    expect(stepCount("Step 4 of 4 · Review")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Check your analytics" })).toBeDefined();
    expect(box("Diagram").value).toBe("64");
    expect(within(box("Law").closest("div")!).getByText("Goes first")).toBeDefined();
    expect(screen.queryByText(/^Was |Added by you/)).toBeNull();
    const confirm = screen.getByRole("button", { name: "Confirm snapshot" });
    for (const statement of ["I copied these values from my 7Sage Analytics page.", "These are my latest 7Sage analytics."]) {
      await user.click(screen.getByLabelText(statement));
    }
    await user.click(confirm);

    expect(extract).not.toHaveBeenCalled();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      analyticsRows: [
        { type: "Law", category: "passage", accuracy: 58 },
        { type: "Comparative", category: "passage" },
        { type: "Science", category: "passage" },
        { type: "Humanities", category: "passage" },
        { type: "Art", category: "passage" },
        { type: "Diagram", category: "regular", accuracy: 64 },
        { type: "Causal reasoning", category: "restricted", priorityTier: "high", isTopPriority: true },
      ],
      analyticsApproval: {
        extraction: { source: "manual_entry", extractedAt: expect.any(String) },
        confirmation: { extractedValuesMatch: true, isLatestAnalytics: true, confirmedAt: expect.any(String) },
      },
    }));
  });

  it("shows each field error on its row", async () => {
    const { user } = await fillGoalAndWeek();

    await user.click(screen.getByLabelText("Type them"));
    await addType(user, "Necessary assumption");
    await user.type(box("Necessary assumption"), "104");
    await user.tab();
    expect(screen.getByText("Enter a percentage from 0 to 100.")).toBeDefined();
    expect(box("Necessary assumption").getAttribute("aria-invalid")).toBe("true");
    await addType(user, "Sufficient assumption");
    await user.click(box("Sufficient assumption"));
    await user.tab();
    expect(screen.getByText("Type the percentage, or remove this row.")).toBeDefined();
    await addType(user, "Causal reasoning");
    expect(screen.queryByText("Pick the tier 7Sage shows, or remove this row.")).toBeNull();
    await user.click(box("Law"));
    expect(screen.getByText("Pick the tier 7Sage shows, or remove this row.")).toBeDefined();
    expect(continueButton().disabled).toBe(true);
    expect(screen.getByText("Fix 3 values above to continue.")).toBeDefined();
  });

  it("shows no screenshot on the typed check page, even after one was uploaded", async () => {
    const { user } = await fillGoalAndWeek();
    await upload(user, rcScreenshot, "RC");
    await findInArea("RC", "5 passage types found");

    await user.click(screen.getByLabelText("Type them"));
    await addType(user, "Diagram");
    await user.type(box("Diagram"), "64");
    await user.click(continueButton());

    expect(screen.getByRole("heading", { name: "Check your analytics" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /Show screenshot/ })).toBeNull();
    expect(screen.queryByRole("img", { name: /screenshot/ })).toBeNull();
  });

  it("says a type is already on the list instead of offering it twice", async () => {
    const { user } = await fillGoalAndWeek();
    await user.click(screen.getByLabelText("Type them"));
    await addType(user, "Necessary assumption");
    await user.click(screen.getByRole("button", { name: "Add a question type" }));
    await user.type(screen.getByRole("combobox", { name: "Search question types" }), "assum");

    const options = within(screen.getByRole("listbox", { name: "Question types" }));
    expect(options.queryByRole("option", { name: "Necessary assumption" })).toBeNull();
    expect(options.getByRole("option", { name: /Sufficient assumption/ })).toBeDefined();
    expect(screen.getByText("Necessary assumption is already on your list.").closest("[role=status]")).not.toBeNull();
  });

  it("keeps typed values when the student switches to screenshots and back", async () => {
    const { user } = await fillGoalAndWeek();

    await user.click(screen.getByLabelText("Type them"));
    await user.type(box("Law"), "58");
    await user.click(screen.getByLabelText("Screenshots"));
    expect(screen.getByLabelText("Logical Reasoning screenshot file")).toBeDefined();
    await user.click(screen.getByLabelText("Type them"));
    expect(box("Law").value).toBe("58");
  });
});

describe("OnboardingWizard · screenshot notice", () => {
  const NOTICE = "Your screenshot is sent to Anthropic to read your analytics. Anthropic keeps it for up to 30 days. DrillMap does not store it. Crop out anything you do not want to share.";

  it("shows the notice on Step 3 before a screenshot is sent and while either can be replaced", async () => {
    const { user, extract } = await fillGoalAndWeek();
    expect(screen.getByText(NOTICE)).toBeDefined();
    expect(extract).not.toHaveBeenCalled();

    await upload(user);
    expect(screen.getByText(NOTICE)).toBeDefined();
  });

  it("hides the notice when the student types the analytics", async () => {
    const { user } = await fillGoalAndWeek();
    await user.click(screen.getByLabelText("Type them"));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe("OnboardingWizard · step slide", () => {
  type Running = { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void };
  let live: Running[] = [];
  let all: Running[] = [];
  let reduced = false;

  function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    let finish!: () => void;
    let reject!: (error: Error) => void;
    const finished = new Promise<void>((resolve, fail) => { finish = resolve; reject = fail; });
    finished.catch(() => {});
    const running: Running = { el: this, keyframes, options, finish };
    const animation = { finished, cancel: () => { live = live.filter((a) => a !== running); reject(new Error("AbortError")); } };
    live.push(running);
    all.push(running);
    if (options.fill !== "forwards") finish();
    return animation;
  }
  const finishExits = () => live.filter((a) => a.options.fill === "forwards").forEach((a) => a.finish());
  const stepRegion = () => screen.getByRole("heading", { level: 1 }).closest<HTMLElement>("[data-onboarding-step]")!;

  async function onAnalyticsWithMotion() {
    const steps = await fillGoalAndWeek();
    const tokens = document.documentElement.style;
    tokens.setProperty("--duration-fast", "120ms");
    tokens.setProperty("--duration-base", "200ms");
    tokens.setProperty("--ease-standard", "cubic-bezier(0.2, 0, 0, 1)");
    tokens.setProperty("--ease-out-strong", "cubic-bezier(0.23, 1, 0.32, 1)");
    Element.prototype.animate = animate as unknown as Element["animate"];
    Element.prototype.getAnimations = function (this: Element) { return live.filter((a) => a.el === this).map((a) => ({ cancel: () => { live = live.filter((b) => b !== a); } })) as unknown as Animation[]; };
    window.matchMedia = ((query: string) => ({ matches: reduced && query.includes("reduce") })) as typeof window.matchMedia;
    // jsdom computes no opacity for unstyled elements; a browser reports 1.
    stepRegion().style.opacity = "1";
    return steps;
  }

  beforeEach(() => {
    live = [];
    all = [];
    reduced = false;
  });
  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "animate");
    Reflect.deleteProperty(Element.prototype, "getAnimations");
    Reflect.deleteProperty(window, "matchMedia");
    document.documentElement.removeAttribute("style");
  });

  it("Back slides the step out to the right, then the previous step in from the left, and only the step moves", async () => {
    const { user } = await onAnalyticsWithMotion();
    const region = stepRegion();

    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(all.map((a) => a.el)).toEqual([region]);
    expect(region.contains(stepCount("Step 3 of 4 · Analytics"))).toBe(false);
    expect(all[0].keyframes.at(-1)).toEqual({ opacity: 0, transform: "translateX(8px)" });
    expect(all[0].options).toMatchObject({ duration: 120, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" });
    expect(region.hasAttribute("inert")).toBe(true);
    expect(region.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("heading", { name: "Add your 7Sage analytics" })).toBeDefined();

    finishExits();
    await waitFor(() => expect(stepCount("Step 2 of 4 · Week")).toBeDefined());
    expect(all.map((a) => a.el)).toEqual([region, region]);
    expect(all[1].keyframes).toEqual([{ opacity: 0, transform: "translateX(-8px)" }, { opacity: 1, transform: "none" }]);
    expect(all[1].options).toMatchObject({ duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    expect(region.hasAttribute("inert")).toBe(false);
    expect(region.hasAttribute("aria-busy")).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Pick your study days" }));
  });

  it("Continue slides the step out to the left, then the next step in from the right", async () => {
    const { user } = await onAnalyticsWithMotion();
    await user.click(screen.getByRole("button", { name: "Back" }));
    finishExits();
    await waitFor(() => expect(stepCount("Step 2 of 4 · Week")).toBeDefined());
    all = [];

    await user.click(continueButton());
    expect(all[0].keyframes.at(-1)).toEqual({ opacity: 0, transform: "translateX(-8px)" });
    finishExits();

    await waitFor(() => expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined());
    expect(all[1].keyframes[0]).toEqual({ opacity: 0, transform: "translateX(8px)" });
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Add your 7Sage analytics" }));
  });

  it("a second press during the slide continues from the current frame", async () => {
    const { user } = await onAnalyticsWithMotion();
    await user.click(screen.getByRole("button", { name: "Back" }));
    finishExits();
    await waitFor(() => expect(stepCount("Step 2 of 4 · Week")).toBeDefined());
    all = [];

    const region = stepRegion();
    Object.assign(region.style, { opacity: "0.5", transform: "translateX(-4px)" });
    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(all[0].keyframes).toEqual([{ opacity: "0.5", transform: "translateX(-4px)" }, { opacity: 0, transform: "translateX(8px)" }]);
    expect(all[0].options.duration).toBe(60);
  });

  it("with reduced motion, shows the next step at once and fades it in over 120 ms with no movement", async () => {
    reduced = true;
    const { user } = await onAnalyticsWithMotion();

    await user.click(screen.getByRole("button", { name: "Back" }));

    expect(stepCount("Step 2 of 4 · Week")).toBeDefined();
    expect(all).toHaveLength(1);
    expect(all[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(all[0].options.duration).toBe(120);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Pick your study days" }));
  });
});

describe("OnboardingWizard · reload", () => {
  const options = upcomingTestMonths("2026-10-18");
  let page: ReturnType<typeof render>;
  const open = (props: Partial<Parameters<typeof OnboardingWizard>[0]> = {}) => {
    page = render(<OnboardingWizard {...student} goalTestDateOptions={options} onSave={vi.fn(async () => {})} {...props} />);
  };
  const reload = (props: Partial<Parameters<typeof OnboardingWizard>[0]> = {}) => {
    page.unmount();
    open(props);
  };

  async function fillGoalAndWeek(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText("Current PT score"), "150");
    await user.type(screen.getByLabelText("Goal score"), "165");
    await user.selectOptions(screen.getByLabelText("Goal test date"), "January 2027");
    await user.click(continueButton());
    await user.click(screen.getByLabelText("Practice test on Sunday"));
    await user.selectOptions(screen.getByLabelText("Sunday study time"), "3 h");
  }

  it("brings back the step and the answers after a reload", async () => {
    const user = userEvent.setup();
    open();
    await fillGoalAndWeek(user);

    reload();

    await waitFor(() => expect(stepCount("Step 2 of 4 · Week")).toBeDefined());
    expect((screen.getByLabelText("Practice test on Sunday") as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText("Current PT score") as HTMLInputElement).value).toBe("150");
  });

  it("shows another account an empty form in the same tab", async () => {
    const user = userEvent.setup();
    open();
    await fillGoalAndWeek(user);

    reload({ accountId: "account-lee" });

    expect(stepCount("Step 1 of 4 · Goal")).toBeDefined();
    expect((screen.getByLabelText("Current PT score") as HTMLInputElement).value).toBe("");
  });

  it("forgets the draft once the profile saves", async () => {
    const user = userEvent.setup();
    open();
    await fillGoalAndWeek(user);
    await user.click(continueButton());
    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(sessionStorage.getItem("drillmap:onboardingDraft:account-dana")).toBeNull());

    reload();

    expect(stepCount("Step 1 of 4 · Goal")).toBeDefined();
    expect((screen.getByLabelText("Current PT score") as HTMLInputElement).value).toBe("");
  });

  it("works as before when storage is blocked", async () => {
    const blocked = () => {
      throw new DOMException("Storage is blocked", "SecurityError");
    };
    vi.stubGlobal("sessionStorage", { getItem: blocked, setItem: blocked, removeItem: blocked, clear() {} });
    const user = userEvent.setup();
    open();
    await fillGoalAndWeek(user);
    await user.click(continueButton());

    expect(stepCount("Step 3 of 4 · Analytics")).toBeDefined();
  });
});
