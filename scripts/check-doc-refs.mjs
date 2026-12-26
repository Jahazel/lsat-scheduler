import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");

// Dated records describe the repo as it was on their date, so their old paths stay.
const RECORDS = [/^docs\/security\/issue-/, /^docs\/design\/research\//, /^docs\/adr\//];

const ROOT_FOLDERS = "src|scripts|docs|tests|migrations|sql|public|\\.agents|\\.github|\\.githooks|\\.factory";
const CODE_PATH = new RegExp("`((?:" + ROOT_FOLDERS + ")/[^`\\s]+)`", "g");
const ROOT_DOC = /`([A-Z_]+\.md)`/g;
const LINK = /\]\(([^)\s]+)\)/g;
const NPM_RUN = /\bnpm run ([a-z](?:[\w:-]*\w)?)/g;
const PLACEHOLDER = /[<>*{}…$]|\.\.\./;

const docs = execFileSync("git", ["ls-files", "-z", "*.md"], { cwd: root, encoding: "utf8" })
  .split("\0")
  .filter((file) => file && existsSync(path.join(root, file)) && !RECORDS.some((record) => record.test(file)));
const npmScripts = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).scripts ?? {};

const withoutPosition = (target) => target.replace(/#.*$/, "").replace(/(:\d+)+(-\d+)?$/, "").replace(/[.,;:]+$/, "");

function decoded(target) {
  try {
    return decodeURIComponent(target);
  } catch {
    return target;
  }
}

// https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax#section-links
function anchorsOf(text) {
  const seen = new Map();
  const anchors = new Set([...text.matchAll(/<a (?:id|name)="([^"]+)"/g)].map((match) => match[1]));
  let fenced = false;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = fenced ? null : line.match(/^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!heading) continue;
    const slug = heading[1].replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase().replace(/[^\p{L}\p{N}\p{M} _-]/gu, "").replace(/ /g, "-");
    const times = seen.get(slug) ?? 0;
    seen.set(slug, times + 1);
    anchors.add(times === 0 ? slug : `${slug}-${times}`);
  }
  return anchors;
}

const problems = [];
for (const doc of docs) {
  const lines = readFileSync(path.join(root, doc), "utf8").split("\n");
  let fenced = false;
  lines.forEach((line, index) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const report = (what) => problems.push(`${doc}:${index + 1}: ${what}`);
    for (const [, command] of line.matchAll(NPM_RUN)) {
      if (!(command in npmScripts)) report(`\`npm run ${command}\` is not a script in package.json`);
    }
    if (fenced) return;
    for (const [, raw] of line.matchAll(CODE_PATH)) {
      const target = withoutPosition(raw);
      if (!PLACEHOLDER.test(target) && !existsSync(path.join(root, target))) report(`\`${target}\` does not exist`);
    }
    for (const [, name] of line.matchAll(ROOT_DOC)) {
      if (!existsSync(path.join(root, name)) && !existsSync(path.join(root, path.dirname(doc), name))) report(`\`${name}\` does not exist`);
    }
    for (const [, raw] of line.matchAll(LINK)) {
      if (/^([a-z][a-z0-9+.-]*:|\/)/i.test(raw) || PLACEHOLDER.test(raw)) continue;
      const target = decoded(withoutPosition(raw));
      const linked = target ? path.join(root, path.dirname(doc), target) : path.join(root, doc);
      const anchor = raw.match(/#(.+)$/)?.[1];
      if (!existsSync(linked)) report(`link \`${raw}\` does not resolve`);
      else if (anchor && linked.endsWith(".md") && !anchorsOf(readFileSync(linked, "utf8")).has(decoded(anchor))) report(`link \`${raw}\` names a heading that does not exist`);
    }
  });
}

if (problems.length > 0) {
  console.error(`${problems.length} doc reference${problems.length === 1 ? "" : "s"} point at nothing. Fix the path, or delete the sentence when the code already says it.\n`);
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Checked ${docs.length} docs: every file path, link, heading, and npm script exists.`);
