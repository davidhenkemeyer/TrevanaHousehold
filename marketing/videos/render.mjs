/**
 * Renders the marketing videos to MP4: opens each page with ?render, steps
 * the timeline frame by frame (exact, not real time), and pipes the frames
 * to ffmpeg (H.264, 1920×1080, 30 fps). Also saves a poster frame.
 *
 *   node marketing/videos/render.mjs [family|team|focus ...]
 *   node marketing/videos/render.mjs family --frames 2,9,14.5   (PNG stills, for checking)
 *
 * Needs ffmpeg on the PATH and Microsoft Edge (Playwright's "msedge").
 * Output: out/trevana-<app>.mp4 and out/trevana-<app>-poster.png.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(new URL("../../apps/focus-web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "out");
mkdirSync(OUT, { recursive: true });
const FPS = 30;
/** Where each video's poster frame is taken (seconds): the scene with its caption. */
const POSTER_AT = 9;

const args = process.argv.slice(2);
const framesArg = args.includes("--frames") ? args[args.indexOf("--frames") + 1] : null;
const names = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--frames");

const browser = await chromium.launch({ channel: "msedge" });
try {
  for (const name of names.length ? names : ["family", "team", "focus"]) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.goto(`${pathToFileURL(join(here, `${name}.html`)).href}?render`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 30_000 });
    const duration = await page.evaluate(() => window.__duration);
    const seek = (ms) => page.evaluate((t) => window.__seek(t), ms);
    // Let SVG images and fonts paint once before the first frame.
    await seek(0);
    await page.waitForTimeout(800);

    if (framesArg) {
      for (const s of framesArg.split(",").map(Number)) {
        await seek(s * 1000);
        const path = join(OUT, `${name}-${String(s).replace(".", "_")}s.png`);
        await page.screenshot({ path });
        console.log(path);
      }
      await page.close();
      continue;
    }

    const file = join(OUT, `trevana-${name}.mp4`);
    const ffmpeg = spawn(
      "ffmpeg",
      [
        "-y",
        "-loglevel",
        "error",
        "-f",
        "image2pipe",
        "-framerate",
        String(FPS),
        "-c:v",
        "mjpeg",
        "-i",
        "-",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        file,
      ],
      { stdio: ["pipe", "inherit", "inherit"] },
    );
    const done = new Promise((resolve, reject) =>
      ffmpeg.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`)),
      ),
    );
    const frames = Math.floor((duration / 1000) * FPS);
    const started = Date.now();
    for (let f = 0; f < frames; f++) {
      await seek((f * 1000) / FPS);
      const jpeg = await page.screenshot({ type: "jpeg", quality: 94 });
      if (!ffmpeg.stdin.write(jpeg)) await new Promise((r) => ffmpeg.stdin.once("drain", r));
      if (f % (FPS * 5) === 0)
        process.stdout.write(`\r${name}: ${Math.round((f / frames) * 100)}%  `);
    }
    ffmpeg.stdin.end();
    await done;
    await seek(POSTER_AT * 1000);
    await page.screenshot({ path: join(OUT, `trevana-${name}-poster.png`) });
    console.log(
      `\r${name}: ${file} (${(duration / 1000).toFixed(1)} s, rendered in ${Math.round((Date.now() - started) / 1000)} s)`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
