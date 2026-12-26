import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const KIT = "docs/design/site-logo/kit/web";

it.each([
  ["src/app/favicon.ico", "favicon.ico"],
  ["src/app/icon.svg", "favicon.svg"],
  ["src/app/apple-icon.png", "apple-touch-icon.png"],
  ["public/icon-192.png", "icon-192.png"],
  ["public/icon-512.png", "icon-512.png"],
  ["public/maskable-512.png", "maskable-512.png"],
])("%s is the logo kit's %s", (served, kit) => {
  expect(readFileSync(path.join(root, served)).equals(readFileSync(path.join(root, KIT, kit)))).toBe(true);
});
