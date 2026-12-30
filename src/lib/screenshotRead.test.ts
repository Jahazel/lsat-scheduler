import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScanKind } from "./scanSpending";
import { png, screenshotRequest } from "./screenshotFixtures/files";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  loadAccountPlan: vi.fn(),
  takeScanPlace: vi.fn(),
  freeScanPlace: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("./billingRepository", () => ({ loadAccountPlan: mocks.loadAccountPlan }));
vi.mock("./scanPlaces", () => ({ takeScanPlace: mocks.takeScanPlace, freeScanPlace: mocks.freeScanPlace }));

import { answerScreenshotRead } from "./screenshotRead";

const image = new File([new Uint8Array(png(40, 30))], "shot.png", { type: "image/png" });
const student = { user: { id: "student-account", role: "student" } };

describe.each<ScanKind>(["analytics", "practice-test-section"])("answerScreenshotRead for %s", (kind) => {
  const reader = vi.fn();
  const chooseReader = vi.fn();

  async function send({ lab = false, file = true } = {}) {
    const request = await screenshotRequest(`http://localhost/read${lab ? "?for=lab" : ""}`, file ? { image, note: "kept" } : {});
    const response = await answerScreenshotRead(request, kind, chooseReader);
    return { status: response.status, body: await response.json(), bodyRead: request.bodyUsed };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.auth.mockResolvedValue(null);
    mocks.loadAccountPlan.mockResolvedValue({ kind: "lapsed", reason: "cancelled" });
    mocks.takeScanPlace.mockResolvedValue({ refused: "daily-limit", message: "No scans left" });
    mocks.freeScanPlace.mockResolvedValue(undefined);
    chooseReader.mockReturnValue({ refusal: "Name the section" });
    reader.mockResolvedValue({ rows: [] });
  });

  it("answers with the first failing check, in order, and reads only when every check passes", async () => {
    expect(await send({ lab: true, file: false })).toEqual({ status: 401, body: { error: "Not signed in" }, bodyRead: false });

    mocks.auth.mockResolvedValue(student);
    expect(await send({ lab: true, file: false })).toEqual({ status: 403, body: { error: "Admin access required." }, bodyRead: false });
    expect(await send({ file: false })).toEqual({
      status: 402, body: { error: "Pick a plan to get new weekly schedules." }, bodyRead: false,
    });

    mocks.loadAccountPlan.mockResolvedValue({ kind: "paid", plan: "weekly" });
    expect(await send({ file: false })).toMatchObject({ status: 400, body: { error: "No image provided" } });
    expect(chooseReader).not.toHaveBeenCalled();

    expect(await send()).toMatchObject({ status: 400, body: { error: "Name the section" } });
    expect(chooseReader.mock.lastCall?.[0].get("note")).toBe("kept");
    expect(mocks.takeScanPlace).not.toHaveBeenCalled();

    chooseReader.mockReturnValue(reader);
    expect(await send()).toMatchObject({ status: 429, body: { reason: "daily-limit" } });
    expect(reader).not.toHaveBeenCalled();

    mocks.takeScanPlace.mockResolvedValue({ subject: "student-account", kind, startedAt: new Date() });
    expect(await send()).toMatchObject({ status: 200, body: { rows: [] } });
    expect(reader).toHaveBeenCalledOnce();
    expect(reader.mock.calls[0][0]).toEqual({ bytes: png(40, 30), mediaType: "image/png" });
    expect(mocks.takeScanPlace).toHaveBeenLastCalledWith("student-account", kind, expect.any(Date), "student");
  });

  it("reads for an admin's Schedule lab without a plan, and counts it as a lab read", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "admin-account", role: "admin" } });
    mocks.takeScanPlace.mockResolvedValue({ subject: "admin-account", kind, startedAt: new Date() });
    chooseReader.mockReturnValue(reader);

    expect((await send({ lab: true })).status).toBe(200);
    expect(mocks.loadAccountPlan).not.toHaveBeenCalled();
    expect(mocks.takeScanPlace).toHaveBeenCalledWith("admin-account", kind, expect.any(Date), "lab");
  });
});

it.each([["analytics", 200], ["practice-test-section", 402]] as const)(
  "answers a %s read with %i while the student is still in onboarding", async (kind, status) => {
    mocks.auth.mockResolvedValue(student);
    mocks.loadAccountPlan.mockResolvedValue({ kind: "no_plan" });
    mocks.takeScanPlace.mockResolvedValue({ subject: "student-account", kind, startedAt: new Date() });
    mocks.freeScanPlace.mockResolvedValue(undefined);

    const response = await answerScreenshotRead(await screenshotRequest("http://localhost/read", { image }), kind, () => async () => ({}));

    expect(response.status).toBe(status);
  },
);
