# Product videos

Three ~54-second product videos, one per app, 1920×1080 at 30 fps:
`out/trevana-family.mp4`, `out/trevana-team.mp4`, `out/trevana-focus.mp4` (plus a poster frame each).

Each video runs: a cold open, a title card over stock footage, the setting (a mom and daughter cleaning
the living room, a team meeting, a home workout), four features shown on the real app screens, pricing, and a closing card
over footage with the address. Each has a music track (no voice-over), faded in and out.

The cold open is a before and after. It shows one job the way people meet it today (a sticky note
on the fridge, a reply-all thread, a napkin), then the same job on the app's screen, then a plain
line that answers the mess: "Less nagging. More doing." (Family), "Who's doing it? It's on the
board." (Team), "From a promise to a plan." (Focus). Keep the plain version and the screen about the
same job: the note says "Fold the laundry" because that's the first chore on the screen. It's the `glass` part of each
page's config, drawn in HTML and CSS (`.glass` in `engine.css`); the poster frame is taken from it.

## Files

- `family.html`, `team.html`, `focus.html`: each video's words, screens, colors, and prices. Open
  one in a browser to preview it (Space pauses, ←/→ seek 2 s, Home restarts).
- `engine.js`, `engine.css`: the shared timeline and layouts. `fonts/`: Unbounded and DM Sans
  (SIL Open Font License), from the apps, and Caveat, the cold open's handwriting (SIL Open Font
  License, `fonts/Caveat-OFL.txt`; from Google Fonts).
- `footage.mjs`: downloads the stock clips into `footage/` (not in git) and re-encodes them for
  frame-exact seeking. They're from Mixkit, each under the Mixkit Stock Video Free License
  (commercial use, no credit; the clip pages are listed in the script). Mixkit's Restricted License
  doesn't allow advertising, so check a clip's page before adding one.
  It also downloads the music into `music/` (not in git): Family "Wind Leaves" (Eugenio Mininni),
  Team "Motivating Mornings" (Ahjay Stelino), Focus "Curiosity" (Diego Nava), each under the Mixkit
  Stock Music Free License. That allows online ads, social media, and YouTube with no credit, but
  not TV or radio broadcast, and the tracks must never be registered with Content ID or another
  rights service. If a platform flags a video anyway, Mixkit asks for the claim at team@mixkit.co.
  The preview pages are silent; the music is added when rendering.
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
4. Landing pages: `node marketing/videos/render.mjs --publish` puts a web-sized copy of each video
   (H.264 at CRF 27, AAC 128k, about 6 MB), a JPEG poster, and the screenshots the landing page
   shows into each app's `public/landing/`. Commit those with the change. The file names stay the
   same, so the service workers never cache them (a re-published video would otherwise stay stale).

## Keep them true

Prices, limits, and features come from `packages/domain/src/plans.ts`,
`packages/team-domain/src/plans.ts`, and `packages/focus-domain/src/plans.ts`. When those change,
change the pricing in the HTML and render again. Team's Pro can't be bought yet (its billing is
stage 7).
