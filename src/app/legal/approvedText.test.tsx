// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AIDisclosurePage from "./ai-disclosure/page";
import PrivacyPage from "./privacy/page";

const RECORD = readFileSync(path.resolve(__dirname, "../../../docs/security/issue-76-decisions.md"), "utf8");

beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const plain = (text: string) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, "");

function approvedLines(heading: string): string[] {
  const [, after] = RECORD.split(`\n## ${heading}\n`);
  return after
    .split("\n## ")[0]
    .split("\n")
    .filter((line) => line.startsWith("> "))
    .map((line) => line.slice(2).replace(/^- /, "").replaceAll("**", ""));
}

it.each([
  ["Privacy Policy", "Approved privacy page text", PrivacyPage],
  ["AI disclosure", "Approved AI disclosure text", AIDisclosurePage],
])("the %s page shows the approved text, line by line", (_name, heading, Page) => {
  const { container } = render(<Page />);
  const shown = plain(container.textContent ?? "");
  const lines = approvedLines(heading);
  expect(lines.length).toBeGreaterThan(3);
  expect(lines.filter((line) => !shown.includes(plain(line)))).toEqual([]);
});

it("the Privacy Policy page adds no sentence that the owner did not approve", () => {
  const approved = plain(approvedLines("Approved privacy page text").join(""));
  const { container } = render(<PrivacyPage />);
  const said = [...container.querySelectorAll("section p, section li")].map((element) => element.textContent ?? "");
  expect(said.length).toBeGreaterThan(10);
  expect(said.filter((text) => !approved.includes(plain(text)))).toEqual([]);
});
