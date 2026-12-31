import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { png as pngOf, screenshotRequest } from "@/lib/screenshotFixtures/files";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  extractor: vi.fn(),
  takeScanPlace: vi.fn(),
  freeScanPlace: vi.fn(),
  loadAccountPlan: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/billingRepository", () => ({ loadAccountPlan: mocks.loadAccountPlan }));
vi.mock("@/lib/scanPlaces", () => ({ takeScanPlace: mocks.takeScanPlace, freeScanPlace: mocks.freeScanPlace }));
vi.mock("@/lib/screenshotExtractor", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/screenshotExtractor")>();
  mocks.extractor.mockImplementation(original.extractPracticeTestSection);
  return { ...original, extractPracticeTestSection: mocks.extractor };
});

const fixture = (name: string) => readFileSync(path.resolve(__dirname, "../../../../lib/practiceTestFixtures", name));

function imageRequest(file: File | null = new File([new Uint8Array(pngOf(40, 30))], "section.png", { type: "image/png" })) {
  return screenshotRequest("http://localhost/api/practice-test/extract", file ? { image: file } : {});
}

describe("POST /api/practice-test/extract", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.extractor.mockClear();
    mocks.freeScanPlace.mockReset().mockResolvedValue(undefined);
    mocks.takeScanPlace.mockReset().mockImplementation(async (subject: string, kind: string, startedAt: Date) => ({ subject, kind, startedAt }));
    mocks.auth.mockResolvedValue({ user: { id: "student-account", role: "student" } });
    mocks.loadAccountPlan.mockReset().mockResolvedValue({ kind: "paid", plan: "weekly" });
    vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads a sample section screenshot with the fake extractor", async () => {
    const { POST } = await import("./route");
    const response = await POST(await imageRequest(new File([fixture("pt158-s1.png")], "pt158-s1.png", { type: "image/png" })));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      reading: { page: "section_review", prepTest: 158, section: 1, kind: "RC", score: -9, reachesEnd: true },
    });
    expect(mocks.extractor).toHaveBeenCalledOnce();
  });

  it("says an unknown screenshot shows another page", async () => {
    const { POST } = await import("./route");
    const response = await POST(await imageRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reading: { page: "other" } });
  });

  it("refuses a request from someone who is not signed in", async () => {
    mocks.auth.mockResolvedValue(null);
    const { POST } = await import("./route");
    const response = await POST(await imageRequest());

    expect(response.status).toBe(401);
    expect(mocks.extractor).not.toHaveBeenCalled();
  });

  it.each(["lapsed", "no_plan"])("refuses a %s student with the plan refusal before reading the screenshot", async (kind) => {
    mocks.loadAccountPlan.mockResolvedValue({ kind });
    const { POST } = await import("./route");
    const response = await POST(await imageRequest());

    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "Pick a plan to get new weekly schedules." });
    expect(mocks.takeScanPlace).not.toHaveBeenCalled();
    expect(mocks.extractor).not.toHaveBeenCalled();
  });

  it("refuses a request without an image", async () => {
    const { POST } = await import("./route");
    const response = await POST(await imageRequest(null));

    expect(response.status).toBe(400);
    expect(mocks.extractor).not.toHaveBeenCalled();
  });

  it.each([
    ["a broken PNG", new File([new Uint8Array(pngOf(40, 30).subarray(0, 40))], "cut.png", { type: "image/png" }), 415, "wrong-type"],
  ])("refuses %s without counting a scan or running the extractor", async (_case, file, status, reason) => {
    const { POST } = await import("./route");
    const response = await POST(await imageRequest(file));

    expect(response.status).toBe(status);
    expect((await response.json()).reason).toBe(reason);
    expect(mocks.extractor).not.toHaveBeenCalled();
    expect(mocks.takeScanPlace).not.toHaveBeenCalled();
  });

  it("returns the plain failure when the extractor fails", async () => {
    vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake-failure");
    const { POST } = await import("./route");
    const response = await POST(await imageRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Couldn't read that screenshot" });
  });

  it("frees the running-scan place after a failed read", async () => {
    vi.stubEnv("SCREENSHOT_EXTRACTOR", "fake-failure");
    const { POST } = await import("./route");
    await POST(await imageRequest());

    expect(mocks.takeScanPlace).toHaveBeenCalledWith("student-account", "practice-test-section", expect.any(Date), "student");
    expect(mocks.freeScanPlace).toHaveBeenCalledWith(await mocks.takeScanPlace.mock.results[0].value, null);
  });

  describe("a Schedule lab read", () => {
    const labRequest = () => screenshotRequest("http://localhost/api/practice-test/extract?for=lab", {
      image: new File([fixture("pt158-s1.png")], "pt158-s1.png", { type: "image/png" }),
    });

    it("reads for an admin without an active plan and counts it as a lab read", async () => {
      mocks.auth.mockResolvedValue({ user: { id: "admin-account", role: "admin" } });
      mocks.loadAccountPlan.mockResolvedValue({ kind: "no_plan" });
      const { POST } = await import("./route");
      const response = await POST(await labRequest());

      expect(response.status).toBe(200);
      expect((await response.json()).reading).toMatchObject({ page: "section_review", prepTest: 158, section: 1 });
      expect(mocks.loadAccountPlan).not.toHaveBeenCalled();
      expect(mocks.takeScanPlace).toHaveBeenCalledWith("admin-account", "practice-test-section", expect.any(Date), "lab");
    });

    it("passes on the refusal once lab spending would pass the warning level", async () => {
      mocks.auth.mockResolvedValue({ user: { id: "admin-account", role: "admin" } });
      mocks.takeScanPlace.mockResolvedValue({ refused: "scanning-off", message: "Scanning is off right now. Enter your analytics by hand." });
      const { POST } = await import("./route");
      const response = await POST(await labRequest());

      expect(response.status).toBe(429);
      expect(await response.json()).toEqual({ error: "Scanning is off right now. Enter your analytics by hand.", reason: "scanning-off" });
      expect(mocks.extractor).not.toHaveBeenCalled();
    });

    it("refuses a student before reading the screenshot", async () => {
      const { POST } = await import("./route");
      const response = await POST(await labRequest());

      expect(response.status).toBe(403);
      expect(mocks.takeScanPlace).not.toHaveBeenCalled();
      expect(mocks.extractor).not.toHaveBeenCalled();
    });
  });
});
