#!/usr/bin/env node
import assert from "node:assert/strict";
import { drive } from "./browser.mjs";

const directory = process.argv[2];
if (!directory || process.argv.length !== 3) throw new Error("Usage: layout.mjs .verification/evidence/<run-name>");

const WIDTHS = [320, 390, 768, 1024, 1440];
const STUDENT = "layout-student@example.test";
const NEW_STUDENT = "layout-new@example.test";
const WEEK_STUDENT = "layout-week@example.test";
const ADMIN = "layout-admin@example.test";
const LONG_NAME_STUDENT = "layout-student-with-a-very-long-address-that-cannot-break@long-subdomain.example.test";

const PAGES = [
  [null, ["/", "/login", "/signup", "/forgot-password", "/legal/terms", "/legal/privacy", "/legal/ai-disclosure"]],
  [NEW_STUDENT, ["/onboarding"]],
  [STUDENT, ["/dashboard/upload", "/progress", "/settings", "/account"]],
  [WEEK_STUDENT, ["/dashboard"]],
  [ADMIN, ["/admin", "/admin/test-dates", "/admin/lab"]],
];

const wideElements = () => {
  const limit = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= limit) return [];
  return [...document.querySelectorAll("body *")]
    .filter((element) => element.getBoundingClientRect().right > limit + 1)
    .slice(0, 5)
    .map((element) => `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 80)}`);
};

const focusRing = () => {
  const element = document.activeElement;
  if (!element || element === document.body || element.localName === "nextjs-portal") return null;
  const controlParentAndChildStyles = [getComputedStyle(element, "::after"), ...[element.parentElement, element, ...element.querySelectorAll("*")].map((part) => getComputedStyle(part))];
  return {
    name: `${element.tagName.toLowerCase()} "${(element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 40)}"`,
    shown: controlParentAndChildStyles.some((style) => style.outlineStyle === "solid" && Number.parseFloat(style.outlineWidth) >= 2),
  };
};

const problems = [];
const result = await drive(directory, "layout", async ({ page, goto, signInAs, local, capture }) => {
  local("seed", "student", NEW_STUDENT, "--not-onboarded");
  for (const email of [STUDENT, WEEK_STUDENT, LONG_NAME_STUDENT]) local("seed", "student", email);
  local("seed", "week", WEEK_STUDENT);
  local("seed", "admin", ADMIN);

  for (const [account, paths] of PAGES) {
    if (account) await signInAs(account);
    for (const path of paths) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await goto(path);
      await page.waitForLoadState("networkidle");
      assert.equal(new URL(page.url()).pathname, path, `${path} opened another page.`);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted))));
        const wide = await page.evaluate(wideElements);
        if (wide.length > 0) problems.push(`${path} scrolls sideways at ${width} px: ${wide.join(", ")}`);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      for (let press = 0; press < 12; press++) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(30);
        const ring = await page.evaluate(focusRing);
        if (ring && !ring.shown) problems.push(`${path} shows no 2 px focus ring on ${ring.name}`);
      }
    }
  }
  await capture("last-page");
});

const headerEdges = () => { const { left, right } = document.querySelector("header").getBoundingClientRect(); return [left, right]; };

await drive(directory, "layout-dialog", async ({ page, goto, signInAs }) => {
  await signInAs(WEEK_STUDENT);
  await page.setViewportSize({ width: 1280, height: 700 });
  await goto("/dashboard");
  await page.waitForLoadState("networkidle");
  const before = await page.evaluate(headerEdges);
  await page.locator('button[aria-haspopup="dialog"][aria-label^="Set up"]').first().click();
  await page.locator("dialog[open]").waitFor();
  const during = await page.evaluate(headerEdges);
  if (String(during) !== String(before)) problems.push(`/dashboard moves sideways from ${before} to ${during} when a dialog opens`);
}, { showScrollbars: true });

assert.deepEqual([...new Set(problems)], []);
console.log(`Passed: no sideways scroll at ${WIDTHS.join(", ")} px and a focus ring on the first controls of ${PAGES.flatMap(([, paths]) => paths).length} pages. Evidence: ${result.out}`);
