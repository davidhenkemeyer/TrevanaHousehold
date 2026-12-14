# Trevana Focus icon

The Trevana "T" as the bullseye of a target: a white outer ring, a fainter inner ring, and the T at the center. It sits on a 135° gradient from Zen Violet `#7C3AED` to Calming Teal `#0D9488`, the Focus palette in `@trevana/tokens` (Coral `#F43F5E` is the accent for "behind pace", not used in the icon).

It shares the suite's construction (a white "T" on a 135° gradient, 512 px canvas, artwork inside the 64 px safe zone), so the three apps read as one suite and are still easy to tell apart on a home screen. This is the stage-1 icon; a final one is a launch step.

| File               | Use                                                                               |
| ------------------ | --------------------------------------------------------------------------------- |
| `icon.svg`         | Master, full-bleed square: the web app's maskable icons and the Apple touch icon. |
| `icon-preview.svg` | Rounded (22.37% radius): the favicon, the web app's "any" icons, and docs.        |

Render them with `pnpm --filter @trevana/focus-web icons` (writes `apps/focus-web/public/icons/`, the favicon, and the manifest). Don't round `icon.svg`: platforms apply their own masks.
