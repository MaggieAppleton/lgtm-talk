# Slide typography

Slides use Allo 1.1.0 (variable: `wght`, `opsz`, `ROND`) for all slide type. App chrome (editor UI, reveal slide number, notes toggle) stays on Inter.

## Font

- Self-hosted at `assets/fonts/allo/AlloVariable.woff2`. Licensed under the SIL Open Font License 1.1 (`assets/fonts/allo/OFL.txt`); keep that file next to the font.
- The `@font-face` is declared at the top of `css/talk.css`, so the editor, presenter and built `index.html` all get it from the stylesheet they already link. Only the upright variable file is shipped; there are no obliques.
- `font-synthesis: none`, no discretionary ligatures.

## Metrics

All sizes are in unscaled 1280×720 slide coordinates. Reveal and the editor canvas scale the whole slide, so never adjust them for the viewport. Tokens live on `:root` in `css/talk.css`.

| Role | Size | Weight | Leading | Tracking | Axes |
| --- | --- | --- | --- | --- | --- |
| Title and section headings | 120px | 650 | 1.01 | -0.012em | opsz 32, ROND 30 |
| Content headings (with or without media) | 88px | 650 | 1.01 | -0.012em | opsz 32, ROND 30 |
| Heading emphasis | inherits | 300, roman | | | inherits |
| Body, subtitle, section kicker | 32px | 400 | 1.3 | 0 | opsz 24, ROND 20 |
| Diagram and placeholder labels | 24px | 400 | inherits 1.3 | | ROND 20, optical size auto |

Headings are capped at a 1088px measure. Slides have 96px horizontal padding, so the measure fills the slide's content width.

## Authoring headings

- **Line breaks:** type a newline in the title to break the line there. Headings use `white-space: pre-line`, and they still wrap normally if a line is too long, so slides without authored breaks keep working.
- **Emphasis:** wrap a phrase in asterisks, e.g. `Looks *good* to me`. It renders as `.heading-em`, a lighter roman (weight 300), never italic.
- Choose breaks by sense, one per slide where needed. The deck content has not been rebroken yet.

Custom HTML slides render in a sandboxed iframe and do not inherit these styles.
