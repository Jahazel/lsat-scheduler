import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const silent = ["curl", "gh", "vercel", "pbcopy", "pbpaste", "open", "xdg-open", "sleep"];

/** Runs a Stage 7 wizard for real from one step, with stand-in provider commands and typed answers. */
export function runStage7Wizard({ wizard, issue, from, values, files = {}, commands = {}, answers = [], cwd }) {
  const home = mkdtempSync(path.join(tmpdir(), "stage7-run-"));
  const bin = path.join(home, "bin");
  const runDir = path.join(home, `.drillmap-issue-${issue}-run`);
  mkdirSync(bin);
  mkdirSync(runDir);
  for (const name of silent) {
    const file = path.join(bin, name);
    writeFileSync(file, `#!/usr/bin/env bash\n${commands[name] ?? "exit 0"}\n`);
    chmodSync(file, 0o755);
  }
  writeFileSync(path.join(runDir, "values.env"), Object.entries(values).map(([key, value]) => `${key}='${value}'\n`).join(""));
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(runDir, name), text);
  try {
    const run = spawnSync("bash", [wizard, "--from", from], {
      cwd,
      encoding: "utf8",
      env: { HOME: home, PATH: `${bin}:${process.env.PATH}`, TERM: "dumb" },
      input: answers.map((answer) => `${answer}\n`).join(""),
      timeout: 30_000,
    });
    return { code: run.status, output: run.stdout + run.stderr };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
