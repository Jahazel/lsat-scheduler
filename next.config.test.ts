import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "./next.config";

afterEach(() => vi.unstubAllEnvs());

async function productionRedirect() {
  vi.stubEnv("VERCEL_ENV", "production");
  const redirects = await nextConfig.redirects!();
  expect(redirects).toHaveLength(1);

  const redirect = redirects[0];
  const matchPath = getPathMatch(redirect.source, { removeUnnamedParams: true, strict: true });
  const targetOf = (pathname: string) => {
    const params = matchPath(pathname);
    return params && redirect.destination.replace(":path", params.path);
  };
  return { redirect, targetOf };
}

describe("production deployment redirects", () => {
  it("sends a deployment URL to the drillmap.xyz domain", async () => {
    const { redirect, targetOf } = await productionRedirect();

    const hostPattern = new RegExp(`^${redirect.has![0].value}$`);
    expect(hostPattern.test("lsat-scheduler-6rjow71sl-jahazels-projects.vercel.app")).toBe(true);
    expect(hostPattern.test("lsat-scheduler.vercel.app")).toBe(false);
    expect(targetOf("/")).toBe("https://drillmap.xyz/");
    expect(targetOf("/login")).toBe("https://drillmap.xyz/login");
    expect(targetOf("/api/auth/session")).toBe("https://drillmap.xyz/api/auth/session");
    expect(redirect.permanent).toBe(false);
  });

  it("lets Vercel Cron reach its jobs on the deployment URL", async () => {
    const { targetOf } = await productionRedirect();
    expect(targetOf("/api/cron/daily-cleanup")).toBeFalsy();
  });

  it("leaves preview deployments alone", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(await nextConfig.redirects!()).toEqual([]);
  });
});
