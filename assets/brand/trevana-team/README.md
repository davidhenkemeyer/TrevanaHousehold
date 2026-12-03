# Trevana Team icon

The Trevana "T", drawn as a task board: the crossbar is the board's top, and three columns hang from it. The middle column is the T's stem (in progress). The faint left column is to do. The cyan right column is done, with a check. It sits on a 135° gradient from Deep Slate `#1E293B` to Electric Indigo `#4F46E5`, with Cyan `#06B6D4` as the accent: the Team palette in `@trevana/tokens`.

It shares Trevana Family's construction (a white "T" on a 135° gradient, 512 px canvas, artwork inside the 64 px safe zone), so the two read as one suite and are still easy to tell apart on a home screen.

| File               | Use                                                                               |
| ------------------ | --------------------------------------------------------------------------------- |
| `icon.svg`         | Master, full-bleed square: the web app's maskable icons and the Apple touch icon. |
| `icon-preview.svg` | Rounded (22.37% radius): the favicon, the web app's "any" icons, and docs.        |

Render them with `pnpm --filter @trevana/team-web icons` (writes `apps/team-web/public/icons/`, the favicon, and the manifest). Don't round `icon.svg`: platforms apply their own masks.
