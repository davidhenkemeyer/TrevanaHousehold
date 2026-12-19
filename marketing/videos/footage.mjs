/**
 * Downloads the stock footage the videos use and prepares it for rendering.
 *
 *   node marketing/videos/footage.mjs
 *
 * The clips are from Mixkit, each under the Mixkit Stock Video Free License
 * (commercial use, no credit needed; https://mixkit.co/license/#videoFree).
 * Check a clip's license on its page before adding it: Mixkit also has a
 * Restricted License that rules out advertising.
 *
 * Each clip is re-encoded to 1920×1080, 30 fps, no sound, with a keyframe
 * every 6 frames, so the renderer can seek to any frame quickly. The files
 * go in footage/ (not in git: the license doesn't allow passing the clips on
 * by themselves).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const DIR = join(here, "footage");
mkdirSync(DIR, { recursive: true });

/** name → [Mixkit page, file URL]. */
export const CLIPS = {
  "family-vacuum": [
    "https://mixkit.co/free-stock-video/mom-and-daughter-with-vacuum-cleaners-cleaning-a-room-8727/",
    "https://assets.mixkit.co/videos/8727/8727-1080.mp4",
  ],
  "family-sweeping": [
    "https://mixkit.co/free-stock-video/mother-and-daughter-cleaning-their-house-8722/",
    "https://assets.mixkit.co/videos/8722/8722-1080.mp4",
  ],
  "team-laptop": [
    "https://mixkit.co/free-stock-video/team-collaboration-in-a-colorful-workspace-100319/",
    "https://assets.mixkit.co/active_storage/video_items/100319/1722990360/100319-video-1080.mp4",
  ],
  "team-meeting": [
    "https://mixkit.co/free-stock-video/presentation-during-a-work-team-meeting-42666/",
    "https://assets.mixkit.co/videos/42666/42666-1080.mp4",
  ],
  "focus-home": [
    "https://mixkit.co/free-stock-video/woman-exercising-in-her-living-room-42898/",
    "https://assets.mixkit.co/videos/42898/42898-1080.mp4",
  ],
  "focus-rest": [
    "https://mixkit.co/free-stock-video/woman-on-a-strength-training-machine-100522/",
    "https://assets.mixkit.co/active_storage/video_items/100522/1725383001/100522-video-1080.mp4",
  ],
};

for (const [name, [, url]] of Object.entries(CLIPS)) {
  const out = join(DIR, `${name}.mp4`);
  if (existsSync(out)) {
    console.log(`${name}: already there`);
    continue;
  }
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!res.ok) throw new Error(`${name}: download failed (${res.status})`);
  const raw = join(DIR, `${name}.download.mp4`);
  writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
  const ff = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-loglevel",
      "error",
      "-i",
      raw,
      "-an",
      "-vf",
      "scale=1920:1080:flags=lanczos,fps=30",
      "-c:v",
      "libx264",
      "-crf",
      "19",
      "-g",
      "6",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      out,
    ],
    { stdio: "inherit" },
  );
  rmSync(raw);
  if (ff.status !== 0) throw new Error(`${name}: ffmpeg failed`);
  console.log(`${name}: ready`);
}
