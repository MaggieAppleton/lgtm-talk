# Typography jig notes

Page: `design/typography.html` (served at http://127.0.0.1:8766/design/typography.html). Jig id `lgtm-typography-v1`. Round three, 26 November 2026, built from `research/classic-modern-typography.md` and `research/classic-modern-type-options.json`. Round one's projection guidance (`research/typography.md`, `skills/slide-typography/SKILL.md`) still applies. The real deck does not use these fonts yet.

## Why round three changed

Maggie rejected round two's Coconat, Melodrama and Bricolage Grotesque: too weird, too decorative, hard to read. She wants classic-modern lettering: rounded, normal proportions, not tall or skinny, and asked for **Allo headlines**.

| Option | Default setting | Why it is here |
| --- | --- | --- |
| Allo (default) | 650, opsz 32, ROND 30 | The requested headline face; modest roundness, normal width. |
| Manrope | 600 | Already available rounded geometric sans. |
| Instrument Sans | 600, width 100 | Already available; normal width only by default. |
| Lora | 600 upright | The one new face: a moderate-contrast text serif with genuine 400–700 upright and italic. |
| Fraunces, restrained | 650, opsz 72, WONK 0, SOFT 0 | The one earlier serif that drew interest, kept plain. |

DM Serif Display was researched and excluded (high contrast, delicate detail, 400 only). No paid or trial Canela/Family files are used. Round one's and round two's research files remain as archive.

## What the page does

Seven questions, each with one 1280 × 720 slide and its controls beside it:

1. **Heading face**: the five faces above. **All five** shows them side by side, same words and shared settings; each caption names the actual weight and axes plus its line count.
2. **Heading setting**: the face's own real axes, then size, line height, tracking and title size. Allo: weight, optical size, roundness. Manrope: weight. Instrument Sans: weight, width. Lora: weight 400–700. Fraunces: weight, optical size, softness, wonk. Starting points use normal widths and gentle tracking (−1 to −2%).
3. **Emphasis**: all roman by default. **Italic phrase** is enabled only for Lora and Fraunces, which load a true italic. Lighter phrase works for all five (all have a weight axis).
4. **Line breaks**: balanced, authored or natural, with a measure.
5. **Supporting sans**: Allo by default; Manrope, Source Sans 3 and Instrument Sans remain.
6. **Body face**: the sans or the heading face. Every heading face can set body text.
7. **Body and labels**: unchanged.

The bar above the stage only changes the view: specimen (Title, Section, Claim, Long heading, Body, Diagram), Light/Dark ground, and One/All five on the face step. It reports line count, overflow and which files actually loaded. The readout under each step's controls is grey for a preview default and ink once chosen.

Copy choices adds a **Type spec**: actual face, CSS family, file, licence, real axes and range, sizes, leading, tracking in em, treatment, and the faces compared but not selected. Each line says chosen or preview default. A saved italic on a face without one exports as the roman that renders.

## Saved choices and migration

`body[data-jig]`, the decision IDs and surviving option keys are unchanged. `fraunces` keeps its key and meaning. `allo`, `manrope`, `instrument` and `lora` are new heading-face keys (the sans step's `allo`/`manrope`/`instrument` keys are a separate decision). New face controls: `allo-weight`, `allo-opsz`, `allo-rond`, `manrope-weight`, `inst-weight`, `inst-wdth`, `lora-weight`. Fraunces keeps `head-weight`, `head-opsz`, `head-soft`, `head-wonk`.

`design/type-migrate.js` runs before the shell reads storage, once per round:

- Round 1 → 2: copies round-one state to `@round1`; `newsreader`, `source`, `literata` become unanswered.
- Round 2 → 3: copies round-two state to `@round2`; `coconat`, `melodrama`, `bricolage` become unanswered with the old key in `pair.retired`. Allo is then only a preview.
- Sizes, leading, tracking, treatment, measure, sans and body values are untouched. Obsolete Coconat/Melodrama/Bricolage values stay in saved state, unread.
- `@round` = `3` marks it done. The same steps run on the `#jig=` fragment state used when storage is blocked.

A face's own weight and axes count as **chosen** only after the heading step was edited while that face showed, recorded in `jig:lgtm-typography-v1:@headFaces`. Sizes carried over from round two therefore don't approve Allo's axes: the export says "sizes chosen; Allo weight and axes are a preview default". With storage blocked, that list is preserved in the URL fragment alongside the shell state, including across immediate reloads. Unseen faces stay unchosen.

## Rendering rules

- `font-synthesis: none` on every slide; no fake bold or italic. Discretionary ligatures off on headings.
- Each font file reports loading, loaded or failed. A slide waits for exactly the files it uses. A failed file hides only the slides that need it, with an alert naming the file; other faces keep working. No network fonts.
- Neutral monochrome specimens: `#141414` on white, `#f3f3f1` on `#121212`. Palette belongs to the palette jig.
- Every stylesheet and script URL ends in `?v=1126d`. Bump after each edit.

## Fonts (OFL-1.1, self-hosted)

`assets/fonts/manifest.json` records each file's source URL, commit, byte size, SHA-256 and axes. Check with `shasum -a 256 -c SHA256SUMS` in `assets/fonts`. Each folder keeps its `OFL.txt`.

| Family | Files | Verified | Source |
| --- | --- | --- | --- |
| Allo | `allo/AlloVariable.woff2` | wght 100–900, opsz 9–32, ROND 0–100 | joshpuckett/allo |
| Manrope | `manrope/Manrope-VF.ttf` | wght 200–800 | google/fonts |
| Instrument Sans | `instrument-sans/InstrumentSans-VF.ttf` | wght 400–700, wdth 75–100 | google/fonts |
| Lora | `lora/Lora-VF.ttf`, `lora/Lora-Italic-VF.ttf` | wght 400–700 only (read from fvar), true italic | google/fonts `ofl/lora` at `6ebe737e44fd64ee736bbc6feed6136a6dbfd222` |
| Fraunces | `fraunces/Fraunces-VF.ttf`, `Fraunces-Italic-VF.ttf` | wght 100–900, opsz 9–144, SOFT, WONK | google/fonts |
| Source Sans 3 | `source-sans-3/SourceSans3-VF.ttf` | wght 200–900 | google/fonts |

Round two's untracked Coconat and Bricolage folders and their manifest entries were removed. Melodrama was never bundled and is no longer loaded. Newsreader, Source Serif 4 and Literata stay in `assets/fonts` unused.

## Limits

- Not yet seen in a browser by this agent; the parent session tests it.
- Not checked on a projector or from the back of a room.
- Starting values are reasoned, not projection-tested.
- Comments use the existing Agentation service on port 4747, from the HTTP page only.
