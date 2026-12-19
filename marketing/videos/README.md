# Product videos

Three ~48-second product videos, one per app, 1920×1080 at 30 fps:
`out/trevana-family.mp4`, `out/trevana-team.mp4`, `out/trevana-focus.mp4` (plus a poster frame each).

Each video runs: a title card over stock footage, the setting (a mom and daughter cleaning
the living room, a team meeting, a home workout), four features shown on the real app screens, pricing, and a closing card
over footage with the address. They have no sound: add music or a voice-over in an editor if you
want one.

## Files

- `family.html`, `team.html`, `focus.html`: each video's words, screens, colors, and prices. Open
  one in a browser to preview it (Space pauses, ←/→ seek 2 s, Home restarts).
- `engine.js`, `engine.css`: the shared timeline and layouts. `fonts/`: Unbounded and DM Sans
  (SIL Open Font License), from the apps.
- `footage.mjs`: downloads the stock clips into `footage/` (not in git) and re-encodes them for
  frame-exact seeking. They're from Mixkit, each under the Mixkit Stock Video Free License
  (commercial use, no credit; the clip pages are listed in the script). Mixkit's Restricted License
  doesn't allow advertising, so check a clip's page before adding one.
- `shots/`: screenshots of the real apps, made by `capture.mjs`.
- `out/`: the rendered videos (not in git).

## Making them again

1. Screens (only if the apps changed): with the API on :3000 and the exported web apps served on
   :8081, :8082, and :8083, run `node marketing/videos/capture.mjs [family|team|focus]`. It creates
   example accounts on the **local** API (it refuses any other), uses them a little, and screenshots
   the apps in Edge.
2. Footage (once): `node marketing/videos/footage.mjs`.
3. Video: `node marketing/videos/render.mjs [family|team|focus]` (needs ffmpeg). To check frames
   without rendering, `node marketing/videos/render.mjs focus --frames 8,25` writes PNG stills.

## Keep them true

Prices, limits, and features come from `packages/domain/src/plans.ts`,
`packages/team-domain/src/plans.ts`, and `packages/focus-domain/src/plans.ts`. When those change,
change the pricing in the HTML and render again. Team's Pro can't be bought yet (its billing is
stage 7).
