/**
 * Renders the marketing videos to MP4: opens each page with ?render, steps
 * the timeline frame by frame (exact, not real time), and pipes the frames
 * to ffmpeg (H.264, 1920×1080, 30 fps), with the app's music track (from
 * footage.mjs: trimmed to the video, faded in and out, and normalized to
 * about -16 LUFS). Also saves a poster frame.
 *
 *   node marketing/videos/render.mjs [family|team|focus ...]
 *   node marketing/videos/render.mjs family --frames 2,9,14.5   (PNG stills, for checking)
 *   node marketing/videos/render.mjs --publish [family|team|focus ...]
 *     (no rendering: puts the web-sized video, a JPEG poster, and the
 *     landing page's screenshots in each app's public/landing/)
 *
 * Needs ffmpeg on the PATH and Microsoft Edge (Playwright's "msedge").
 * Output: out/trevana-<app>.mp4 and out/trevana-<app>-poster.png.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(new URL("../../apps/focus-web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "out");
mkdirSync(OUT, { recursive: true });
const FPS = 30;
/** Where each video's poster frame is taken (seconds): the cold open's line, over the app. */
const POSTER_AT = 5.6;
/** Where each track starts (seconds), skipping any quiet lead-in. */
const MUSIC_FROM = { family: 1.4, team: 0, focus: 0 };
const FADE_OUT = 2.5;

const args = process.argv.slice(2);
const framesArg = args.includes("--frames") ? args[args.indexOf("--frames") + 1] : null;
const names = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--frames");

/** Each app's web folder, and the screenshots its landing page shows (from shots/). */
const APPS = {
  family: {
    dir: "web",
    shots: {
      "family-today-kid": 0,
      "family-chores": 0,
      "family-review": 0,
      "family-progress-kid": 0,
    },
  },
  team: {
    dir: "team-web",
    shots: { "team-today": 0, "team-board-phone": "team-board", "team-task": 0 },
  },
  focus: { dir: "focus-web", shots: { "focus-today": 0, "focus-goal": 0, "focus-new-goal": 0 } },
};

const ffmpegRun = (args) => {
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${args.join(" ")}`);
};

if (args.includes("--publish")) {
  for (const name of names.length ? names : Object.keys(APPS)) {
    const app = APPS[name];
    const dest = join(here, "..", "..", "apps", app.dir, "public", "landing");
    mkdirSync(dest, { recursive: true });
    // Web size: about 6–8 MB (Cloudflare Pages allows 25 MB a file), starts playing before it's all loaded.
    ffmpegRun([
      "-i",
      join(OUT, `trevana-${name}.mp4`),
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "27",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-movflags",
      "+faststart",
      join(dest, `trevana-${name}.mp4`),
    ]);
    ffmpegRun([
      "-i",
      join(OUT, `trevana-${name}-poster.png`),
      "-vf",
      "scale=1280:-2",
      "-q:v",
      "4",
      join(dest, `trevana-${name}-poster.jpg`),
    ]);
    for (const [shot, as] of Object.entries(app.shots)) {
      ffmpegRun([
        "-i",
        join(here, "shots", `${shot}.png`),
        "-vf",
        "scale=520:-2",
        "-q:v",
        "4",
        join(dest, `${as || shot}.jpg`),
      ]);
    }
    console.log(`${name}: published to ${dest}`);
  }
  process.exit(0);
}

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
    const music = join(here, "music", `${name}.mp3`);
    const seconds = duration / 1000;
    const audio = existsSync(music)
      ? [
          "-ss",
          String(MUSIC_FROM[name] ?? 0),
          "-i",
          music,
          "-filter_complex",
          // Normalize first, then fade: loudnorm would lift a fade back up.
          `[1:a]atrim=0:${seconds},asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-1.5:LRA=11,` +
            `afade=t=in:st=0:d=0.6,afade=t=out:st=${seconds - FADE_OUT}:d=${FADE_OUT}[a]`,
          "-map",
          "0:v",
          "-map",
          "[a]",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          "-ar",
          "48000",
          "-shortest",
        ]
      : [];
    if (!audio.length) console.warn(`${name}: no music (run footage.mjs); rendering without sound`);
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
        ...audio,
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
