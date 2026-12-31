// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FailureToastProvider } from "@/components/FailureNotice";
import { planChoiceOffer, type PlanChoicePlace, type PlanName } from "@/lib/planChoice";
import type { Answer, FailureCode } from "@/lib/unexpectedFailure";
import PlanChoice from "./PlanChoice";
import { TopBarStepCount } from "./StepCount";

vi.mock("next/navigation", () => ({ usePathname: () => "/onboarding" }));

const PRICES = { weeklyCents: 1000, monthlyCents: 2999 };
const WEDNESDAY = new Date("2026-11-11T15:00:00Z");
const LAST_SATURDAY = new Date("2026-11-21T18:00:00Z");
const FREE_WEEK_ENDS = new Date("2026-11-23T06:00:00Z");
const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/cs_test_1";

const assign = vi.fn();
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("location", { ...window.location, assign });
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
});
afterEach(() => {
  cleanup();
  assign.mockReset();
  vi.unstubAllGlobals();
});

function renderPlanChoice({
  place = "onboarding" as PlanChoicePlace,
  freeWeekEndsAt = null as Date | null,
  realNow = WEDNESDAY,
  prices = PRICES,
  cameBackWithoutCard = false,
  initialPlan = "weekly" as PlanName,
  openCheckout = vi.fn(async (): Promise<Answer<{ checkoutUrl: string }>> => ({ checkoutUrl: CHECKOUT_URL })),
} = {}) {
  render(
    <PlanChoice
      place={place}
      offer={planChoiceOffer(prices, freeWeekEndsAt, realNow)}
      cameBackWithoutCard={cameBackWithoutCard}
      initialPlan={initialPlan}
      openCheckout={openCheckout}
    />,
    { wrapper: FailureToastProvider },
  );
  return { user: userEvent.setup(), openCheckout };
}

const facts = () => Object.fromEntries(
  Array.from(document.querySelectorAll("dl > div"), (row) => [row.querySelector("dt")?.textContent, row.querySelector("dd")?.textContent]),
);
const card = (name: string) => screen.getByRole("radio", { name: new RegExp(name) });

it("shows both plans with prices, the charge today, and the renewal terms, with Weekly picked", () => {
  const topBar = render(<TopBarStepCount first="goal" />).container;
  renderPlanChoice();

  expect(within(topBar).getByText("Last step").closest("p")?.textContent).toBe("Last step · Plan");
  expect(screen.queryByText(/Step \d of/)).toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Pick your plan" })).toBeDefined();
  expect((card("Weekly") as HTMLInputElement).checked).toBe(true);
  expect(within(card("Weekly").closest("label")!).getByText("$10")).toBeDefined();
  expect(within(card("Monthly").closest("label")!).getByText("$29.99")).toBeDefined();
  expect(within(card("Monthly").closest("label")!).getByText("about 31% less")).toBeDefined();
  expect(facts()).toEqual({ "Today": "$10", "Renews": "Wed, Nov 18" });
  expect(screen.getByText("Cancel anytime. You keep access until your paid week or month ends. No refunds for unused time.")).toBeDefined();
  expect(screen.getByText("By continuing, you agree your plan renews each week until you cancel.")).toBeDefined();
  expect(screen.getByRole("button", { name: "Add card on Stripe" })).toBeDefined();
});

it("puts the consent line, the pay button, and its caption together in the pinned bar", async () => {
  const { user } = renderPlanChoice();
  const bar = () => within(document.querySelector<HTMLElement>("[data-pinned-bar]")!);

  expect(bar().getByText("By continuing, you agree your plan renews each week until you cancel.")).toBeDefined();
  expect(bar().getByRole("button", { name: "Add card on Stripe" })).toBeDefined();
  expect(bar().getByText("You add your card on Stripe, then come back here.")).toBeDefined();
  await user.click(card("Monthly"));
  expect(bar().getByText("By continuing, you agree your plan renews each month until you cancel.")).toBeDefined();
});

it("shows Plan choice on the free week's last weekend: the free week ends Sunday, the price, the charge today, and the renewal date", async () => {
  const { user } = renderPlanChoice({ place: "weekly_upload", freeWeekEndsAt: FREE_WEEK_ENDS, realNow: LAST_SATURDAY });

  expect(screen.queryByText("Last step")).toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Pick a plan" })).toBeDefined();
  expect(screen.getByText(/Your free week ends/).textContent)
    .toBe("Your free week ends Sunday, Nov 22. You pay today, and your weekly upload opens right after.");
  expect(within(card("Weekly").closest("label")!).getByText("$10")).toBeDefined();
  expect(facts()).toEqual({ "Today": "$10", "Renews": "Sat, Nov 28" });
  const preview = within(screen.getByRole("complementary", { name: "What happens next" }));
  expect(preview.getByText("$10 today")).toBeDefined();
  expect(preview.getByText("Then $10 a week starting Sat, Nov 28")).toBeDefined();

  await user.click(card("Monthly"));

  expect(facts()).toEqual({ "Today": "$29.99", "Renews": "Mon, Dec 21" });
  expect(screen.getByText("By continuing, you agree your plan renews each month until you cancel.")).toBeDefined();
  expect(preview.getByText("DrillMap Monthly")).toBeDefined();
  expect(preview.getByText("Then $29.99 a month starting Mon, Dec 21")).toBeDefined();
});

it("returns a student on the last weekend who closed Stripe Checkout to Plan choice with their plan still picked", () => {
  renderPlanChoice({ place: "weekly_upload", freeWeekEndsAt: FREE_WEEK_ENDS, realNow: LAST_SATURDAY, cameBackWithoutCard: true, initialPlan: "monthly" });

  expect(within(screen.getByRole("region", { name: "Checkout" })).getByText("You didn’t add a card.")).toBeDefined();
  expect(screen.getByText(/Your free week ends/).textContent).toMatch(/^Your free week ends Sunday, Nov 22\./);
  expect((card("Monthly") as HTMLInputElement).checked).toBe(true);
});

it("says the plan starts today, with today's charge and the renewal date, for an email that already had a free week", async () => {
  const { user } = renderPlanChoice({ freeWeekEndsAt: null });

  expect(screen.getByText("Your plan starts today. This email already had a free week.")).toBeDefined();
  expect(facts()).toEqual({ "Today": "$10", "Renews": "Wed, Nov 18" });
  await user.click(card("Monthly"));
  expect(facts()).toEqual({ "Today": "$29.99", "Renews": "Fri, Dec 11" });
  expect(screen.getByText("Then $29.99 a month starting Fri, Dec 11")).toBeDefined();
});

it("shows a lapsed student plan choice in place of the weekly upload: no onboarding step, no free week, and the charge today", async () => {
  const { user } = renderPlanChoice({ place: "weekly_upload", freeWeekEndsAt: null });

  expect(screen.queryByText("Last step")).toBeNull();
  expect(document.querySelector("[data-pinned-bar]")).toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Pick a plan" })).toBeDefined();
  expect(screen.getByText("Your weekly schedules are paused. A new plan starts today, and your weekly upload opens right after.")).toBeDefined();
  expect(screen.queryByText(/free week/)).toBeNull();
  expect((card("Weekly") as HTMLInputElement).checked).toBe(true);
  expect(facts()).toEqual({ "Today": "$10", "Renews": "Wed, Nov 18" });
  const preview = within(screen.getByRole("complementary", { name: "What happens next" }));
  expect(preview.getByText("$10 today")).toBeDefined();
  expect(preview.getByText("Then $10 a week starting Wed, Nov 18")).toBeDefined();
  await user.click(card("Monthly"));
  expect(facts()).toEqual({ "Today": "$29.99", "Renews": "Fri, Dec 11" });
  expect(screen.getByText("By continuing, you agree your plan renews each month until you cancel.")).toBeDefined();
});

it("tells a lapsed student back from Stripe without a card to pick a plan, keeping the plan they picked", () => {
  renderPlanChoice({ place: "weekly_upload", freeWeekEndsAt: null, cameBackWithoutCard: true, initialPlan: "monthly" });

  const note = within(screen.getByRole("region", { name: "Checkout" }));
  expect(note.getByText("You didn’t add a card.")).toBeDefined();
  expect(note.getByText("Pick a plan to continue.")).toBeDefined();
  expect(screen.getByRole("heading", { level: 1, name: "Pick a plan" })).toBeDefined();
  expect((card("Monthly") as HTMLInputElement).checked).toBe(true);
});

it.each([
  { where: "the free week's last weekend", place: "weekly_upload" as PlanChoicePlace, freeWeekEndsAt: FREE_WEEK_ENDS },
  { where: "onboarding without a free week", place: "onboarding" as PlanChoicePlace, freeWeekEndsAt: null },
  { where: "the lapsed plan choice", place: "weekly_upload" as PlanChoicePlace, freeWeekEndsAt: null },
])("says prices are plus sales tax in $where, for Weekly and Monthly", async ({ place, freeWeekEndsAt }) => {
  const { user } = renderPlanChoice({ place, freeWeekEndsAt });
  const plusTax = "Plus any sales tax. Stripe shows the total before you pay.";

  expect(screen.getByText(plusTax)).toBeDefined();
  await user.click(card("Monthly"));
  expect(screen.getByText(plusTax)).toBeDefined();
});

it("shows no saving line when Monthly saves less than 1%", () => {
  renderPlanChoice({ prices: { weeklyCents: 1000, monthlyCents: 4500 } });

  expect(screen.queryByText(/% less/)).toBeNull();
});

it.each([
  { paid: "Nov 30, 2026, 8 pm", realNow: "2026-12-01T02:00:00Z", weekly: "Mon, Dec 7", monthly: "Thu, Dec 31" },
  { paid: "Dec 15, 2026, noon", realNow: "2026-12-15T18:00:00Z", weekly: "Tue, Dec 22", monthly: "Fri, Jan 15" },
  { paid: "Jan 30, 2027, 8 pm", realNow: "2027-01-31T02:00:00Z", weekly: "Sat, Feb 6", monthly: "Sat, Feb 27" },
  { paid: "Jan 31, 2027, noon", realNow: "2027-01-31T18:00:00Z", weekly: "Sun, Feb 7", monthly: "Sun, Feb 28" },
  { paid: "Feb 28, 2027, 8 pm", realNow: "2027-03-01T02:00:00Z", weekly: "Sun, Mar 7", monthly: "Wed, Mar 31" },
])("shows Stripe's renewal dates for a payment on $paid Central", async ({ realNow, weekly, monthly }) => {
  const { user } = renderPlanChoice({ realNow: new Date(realNow) });

  expect(facts().Renews).toBe(weekly);
  await user.click(card("Monthly"));
  expect(facts().Renews).toBe(monthly);
  expect(screen.getByText(`Then $29.99 a month starting ${monthly}`)).toBeDefined();
});

it("tells a student back from Stripe without a card to pick a plan, keeping the plan they picked", () => {
  renderPlanChoice({ cameBackWithoutCard: true, initialPlan: "monthly" });

  const note = within(screen.getByRole("region", { name: "Checkout" }));
  expect(note.getByText("You didn’t add a card.")).toBeDefined();
  expect(note.getByText("Pick a plan to continue.")).toBeDefined();
  expect((card("Monthly") as HTMLInputElement).checked).toBe(true);
});

it("opens Stripe Checkout for the picked plan, with the button waiting as Opening Stripe…", async () => {
  let answer: (value: { checkoutUrl: string }) => void = () => {};
  const openCheckout = vi.fn(() => new Promise<{ checkoutUrl: string }>((resolve) => { answer = resolve; }));
  const { user } = renderPlanChoice({ openCheckout });

  await user.click(card("Monthly"));
  await user.click(screen.getByRole("button", { name: "Add card on Stripe" }));

  expect(openCheckout).toHaveBeenCalledWith("monthly");
  const waiting = screen.getByRole("button", { name: "Opening Stripe…" });
  expect(waiting.getAttribute("aria-disabled")).toBe("true");
  await user.click(waiting);
  expect(openCheckout).toHaveBeenCalledTimes(1);
  answer({ checkoutUrl: CHECKOUT_URL });
  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(CHECKOUT_URL));
});

it("shows the failure toast and keeps the picked plan when the server cannot start Checkout", async () => {
  const openCheckout = vi.fn(async () => ({ unexpectedFailure: "7f3a91c2" as FailureCode }));
  const { user } = renderPlanChoice({ openCheckout });

  await user.click(card("Monthly"));
  await user.click(screen.getByRole("button", { name: "Add card on Stripe" }));

  expect((await screen.findByRole("alert")).textContent).toBe("Something went wrong. Try again.Error code 7f3a91c2");
  expect(screen.getByRole("button", { name: "Add card on Stripe" })).toBeDefined();
  expect((card("Monthly") as HTMLInputElement).checked).toBe(true);
  expect(assign).not.toHaveBeenCalled();
});
