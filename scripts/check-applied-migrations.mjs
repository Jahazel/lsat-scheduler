import { execFileSync } from "node:child_process";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const base = git("merge-base", "HEAD", process.argv[2] ?? "origin/main").trim();

const problems = git("diff", "--name-status", "--no-renames", base, "HEAD", "--", "migrations/*.sql")
  .split("\n")
  .filter((line) => line && !line.startsWith("A"))
  .map((line) => `${line.split("\t")[1]} changed or is gone`);

const journal = "migrations/meta/_journal.json";
const entriesAt = (commit) => JSON.parse(git("show", `${commit}:${journal}`)).entries.map((entry) => JSON.stringify(entry));
const now = entriesAt("HEAD");
entriesAt(base).forEach((entry, index) => {
  if (now[index] !== entry) problems.push(`${journal} entry ${index} changed: ${entry}`);
});

if (problems.length > 0) {
  console.error(`Databases already ran the migrations on main. Restore them, and put the change in a new migration after the last one.\n\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("Migrations on main are unchanged.");
