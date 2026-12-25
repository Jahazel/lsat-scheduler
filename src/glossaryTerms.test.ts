import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = __dirname;
const GLOSSARY = readFileSync(path.join(SRC, "../GLOSSARY.md"), "utf8");

// Each of these words also has a plain meaning that the app uses, so only a reader can judge it.
const MORE_THAN_ONE_MEANING = new Set([
  "checkout", "error", "expired", "history", "inactive", "locked", "preview", "PT score", "settings", "subscription", "task", "test date", "test day", "tier",
]);

// Old wording that still ships. Delete a line when its text is fixed; add none.
const STILL_TO_FIX = [
  "app/account/DeletionCard.tsx: profile",
  "app/account/loading.tsx: profile",
  "components/nav/StudentNav.tsx: analytics upload",
  "lib/adminScheduleState.ts: dashboard",
];

// Its strings are instructions to the model that reads 7Sage pages, and 7Sage calls its page a dashboard.
const NOT_SHOWN = new Set(["lib/claudeExtract.ts"]);

const avoided = [...new Set([...GLOSSARY.matchAll(/^_Avoid_: (.+)$/gm)].flatMap(([, terms]) => terms.split(", ")))]
  .filter((term) => !MORE_THAN_ONE_MEANING.has(term));

function shownText(source: string, fileName: string): string[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) found.push(node.text);
    if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) && /\s/.test(node.text.trim())) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found.map((text) => text.replace(/\s+/g, " "));
}

function avoidedTermsIn(source: string, fileName = "inline.tsx"): string[] {
  const shown = shownText(source, fileName);
  return avoided.filter((term) => {
    const word = new RegExp(`(?<![\\w-])${term.replace(/[+?().]/g, "\\$&")}(?![\\w-])`, "i");
    return shown.some((text) => word.test(text));
  });
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("glossary terms", () => {
  it("finds an avoided term in page text, but not in code names or in part of a word", () => {
    expect(avoidedTermsIn(`const node = <p>Start your free trial</p>;`)).toEqual(["trial", "free trial"]);
    expect(avoidedTermsIn("const message = `Your ${plan} paywall is up`;")).toEqual(["paywall"]);
    expect(avoidedTermsIn(`import x from "@/app/dashboard/page"; const profile = <p>Industrial profiles</p>;`)).toEqual([]);
  });

  it("are the only names the app shows for the glossary's ideas", () => {
    const offenders = sourceFiles(SRC).flatMap((file) => {
      const name = path.relative(SRC, file);
      return NOT_SHOWN.has(name) ? [] : avoidedTermsIn(readFileSync(file, "utf8"), name).map((term) => `${name}: ${term}`);
    });
    expect(offenders.toSorted()).toEqual(STILL_TO_FIX);
  });
});
