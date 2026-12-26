import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";

const script = path.resolve("scripts/check-doc-refs.mjs");
const folders = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

// A Git hook sets GIT_DIR and GIT_INDEX_FILE, which would point the fixture's Git at this repo.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));

function check(files) {
  const root = mkdtempSync(path.join(tmpdir(), "doc-refs-"));
  folders.push(root);
  const all = { "package.json": JSON.stringify({ scripts: { lint: "eslint" } }), ...files };
  for (const [file, text] of Object.entries(all)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  execFileSync("git", ["init", "--quiet"], { cwd: root, env });
  execFileSync("git", ["add", "--all"], { cwd: root, env });
  const result = spawnSync(process.execPath, [script, root], { encoding: "utf8", env });
  return { code: result.status, output: result.stdout + result.stderr };
}

it("passes docs whose paths, links, and npm scripts all exist", () => {
  const result = check({
    "src/lib/engine.ts": "",
    "docs/setup.md": "First npm run lint: it must pass. Run `npm run lint`. See [the guide](../GUIDE.md#start) and `src/lib/engine.ts:12`, or https://example.com.",
    "GUIDE.md": "# Start\n\nSee [above](#start). The engine lives in `src/lib/`. Name a branch `docs/<topic>`.",
  });
  expect(result).toEqual({ code: 0, output: expect.stringContaining("Checked 2 docs") });
});

it.each([
  ["a file path that is gone", "Edit `src/lib/gone.ts`.", "README.md:1: `src/lib/gone.ts` does not exist"],
  ["a link that is gone", "\n[plan](docs/plan.md)", "README.md:2: link `docs/plan.md` does not resolve"],
  ["a link with a bare percent sign", "[half](50%.md)", "README.md:1: link `50%.md` does not resolve"],
  ["a heading that is gone", "# Setup\n[later](#set-up)", "README.md:2: link `#set-up` names a heading that does not exist"],
  ["a root doc that is gone", "Read `CONTEXT.md`.", "README.md:1: `CONTEXT.md` does not exist"],
  ["an npm script that is gone", "```sh\nnpm run create-test-user\n```", "README.md:2: `npm run create-test-user` is not a script"],
])("fails a doc that names %s", (_name, text, problem) => {
  const result = check({ "README.md": text });
  expect(result.code).toBe(1);
  expect(result.output).toContain(problem);
});

it("leaves dated records alone, because they describe the repo on their date", () => {
  const stale = "See `src/models/User.ts` and [old](gone.md).";
  const result = check({
    "docs/security/issue-78-database-research.md": stale,
    "docs/design/research/payments/brief.md": stale,
    "docs/adr/0001-old.md": stale,
  });
  expect(result.code).toBe(0);
});
