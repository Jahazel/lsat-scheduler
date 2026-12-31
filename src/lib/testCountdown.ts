export type TestCountdown = { days: number } | null;

function localDate(now: Date, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function testCountdown(goalTestDate: string, now: Date, timezone: string): TestCountdown {
  const goal = Date.parse(`${goalTestDate.slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(goal)) return null;
  const today = Date.parse(`${localDate(now, timezone)}T00:00:00.000Z`);
  const days = Math.round((goal - today) / 86_400_000);
  return days > 0 ? { days } : null;
}

export function testCountdownLabel(countdown: TestCountdown) {
  if (!countdown) return null;
  return `${countdown.days} ${countdown.days === 1 ? "day" : "days"} to test`;
}
