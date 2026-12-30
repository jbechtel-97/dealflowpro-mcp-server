// Runs from `npm version`: copies the new package.json version into the other files that carry it.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));

for (const file of ["manifest.json", "server.json", ".well-known/mcp/server-card.json"]) {
  const url = new URL(file, root);
  const text = readFileSync(url, "utf8");
  writeFileSync(url, text.replace(/("version":\s*")[^"]*(")/g, `$1${version}$2`));
}
