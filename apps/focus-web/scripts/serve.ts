/**
 * Serves the exported web app (dist/) the way the production static host
 * does, for end-to-end tests and trying a build locally:
 *
 *   - real files when they exist (bundles, icons, sw.js, the manifest);
 *   - index.html for every other path (the single-page-app fallback that
 *     public/_redirects gives Cloudflare Pages), so deep links such as
 *     /go/<token> or /chore/<id> open in a fresh browser;
 *   - the headers from public/_headers (path patterns with a trailing *).
 *
 * Usage: `pnpm --filter @trevana/focus-web serve` (port 8083; PORT overrides it).
 * Run `export:web` first.
 */
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../dist/", import.meta.url)));
const port = Number(process.env.PORT ?? 8083);

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

/** Parses _headers: a path pattern line, then indented "Name: value" lines. */
function readHeaderRules(): { pattern: string; headers: [string, string][] }[] {
  const file = join(root, "_headers");
  if (!existsSync(file)) return [];
  const rules: { pattern: string; headers: [string, string][] }[] = [];
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      rules.push({ pattern: line.trim(), headers: [] });
    } else {
      const [name, ...value] = line.trim().split(":");
      if (name && value.length > 0) rules.at(-1)?.headers.push([name, value.join(":").trim()]);
    }
  }
  return rules;
}

const rules = readHeaderRules();
const matches = (pattern: string, path: string) =>
  pattern.endsWith("*") ? path.startsWith(pattern.slice(0, -1)) : path === pattern;

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
  for (const rule of rules) {
    if (matches(rule.pattern, path)) for (const [k, v] of rule.headers) res.setHeader(k, v);
  }
  // Only files inside dist/; anything else falls back to the app.
  const candidate = normalize(join(root, path));
  const isFile =
    candidate.startsWith(root) && existsSync(candidate) && statSync(candidate).isFile();
  const file = isFile ? candidate : join(root, "index.html");
  res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
}).listen(port, () => {
  console.log(`Serving ${root} on http://localhost:${port}`);
});
