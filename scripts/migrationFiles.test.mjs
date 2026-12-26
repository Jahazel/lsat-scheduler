import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const sqlFiles = readdirSync("migrations").filter((name) => name.endsWith(".sql")).map((name) => name.replace(/\.sql$/, "")).sort();
const { entries } = JSON.parse(readFileSync("migrations/meta/_journal.json", "utf8"));

it("lists every migration file once in the journal, in number order", () => {
  expect(entries.map((entry) => entry.tag)).toEqual(sqlFiles);
  expect(entries.map((entry) => entry.idx)).toEqual(entries.map((_, index) => index));
});

it("gives each migration a later `when` than the one before it, because Drizzle skips an older one", () => {
  const late = entries.filter((entry, index) => index > 0 && entry.when <= entries[index - 1].when).map((entry) => entry.tag);
  expect(late).toEqual([]);
});

it("names every table in the app role's grants file, so a new table's rights are a decision", () => {
  const sql = sqlFiles.map((name) => readFileSync(`migrations/${name}.sql`, "utf8")).join("\n");
  const dropped = new Set([...sql.matchAll(/^\s*DROP TABLE (?:IF EXISTS )?(?:public\.)?"?(\w+)/gim)].map((match) => match[1]));
  const created = [...sql.matchAll(/^\s*CREATE TABLE (?:IF NOT EXISTS )?(?:public\.)?"?(\w+)/gim)].map((match) => match[1]);
  expect(created.length).toBeGreaterThan(15);
  const grants = readFileSync("sql/app-role-grants.sql", "utf8");
  expect(created.filter((table) => !dropped.has(table) && !new RegExp(`public\\.${table}\\b`).test(grants))).toEqual([]);
});
