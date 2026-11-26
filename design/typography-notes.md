# Typography jig notes

Page: `design/typography.html` (served at http://127.0.0.1:8766/design/typography.html). Jig id `lgtm-typography-v1`. Built from `research/typography.md`, `research/type-options.json` and `skills/slide-typography/SKILL.md`. The real deck does not use these fonts yet.

## What the page does

Seven questions. Each has one 1280 × 720 slide, scaled to the stage, with its controls beside it:

1. **Starting pair**: the four researched pairs.
2. **Supporting sans**: any of the four sans with the chosen serif, so Allo can sit beside Fraunces, Source Serif or Literata.
3. **Body face**: sans body or serif body. Diagram labels and slide furniture stay in the sans.
4. **Heading setting**: title/section size, heading size, weight, line height, tracking, optical size, plus Fraunces softness and wonk.
5. **Emphasis**: all roman, a true italic phrase, or a lighter roman phrase using a weight the font actually has.
6. **Line breaks**: balanced, authored semantic breaks, or natural wrap, with a measure.
7. **Body and labels**: body size, weight, line height and tracking, the body family's axes, and diagram label size and weight.

The tabs above the stage only change the view: Title, Section, Claim, Long heading, Body or Diagram, on a light or dark ground. They are not choices and are not exported. The fit readout reports the heading's line count and flags anything that overflows the slide.

Until a heading or body step is edited, its sliders follow the research values for the current pair, and the page labels them as previews. Use Start from to set every variable at once. Copy choices adds a **Type spec** to the shell's output. It lists font names and files, sizes, weights, line heights, tracking in em, axes, treatment and line composition, and marks each line as chosen or as a preview default.

## Rendering rules

- `font-synthesis: none` on the slide. Italics use the real italic files; weights stay within each font's actual range. Slider limits change with the family, and a saved value is clamped when a family has a narrower range.
- Axes come from each TTF's `fvar` table. Allo's come from its README because the woff2 file wasn't parsed locally. Optical size is set explicitly; diagram labels use automatic optical sizing.
- Fonts load through `FontFace`. The slides stay hidden until every face has loaded and `document.fonts.ready` resolves. If a face fails, the page shows a visible alert naming the file, with a Reload button. The affected slides then show a message instead of fallback text.
- The specimens use neutral monochrome: `#141414` on white, or `#f3f3f1` on `#121212`. Grain, palette and texture belong to the palette jig.
- Every stylesheet and script URL ends in `?v=1126a`. Bump the stamp after each edit.

## Fonts

All files are OFL-1.1 and self-hosted in `assets/fonts/<family>/`. Each family folder keeps its `OFL.txt`. `assets/fonts/manifest.json` records each file's source URL, upstream repository, source commit at download, byte size, SHA-256 and axes. `assets/fonts/SHA256SUMS` checks them with `shasum -a 256 -c SHA256SUMS`, run from `assets/fonts`. Files were renamed from Google Fonts' `Family[axes].ttf` form to `Family-VF.ttf` so their URLs are simple.

| Family | Files | Axes | Source |
| --- | --- | --- | --- |
| Newsreader | `Newsreader-VF.ttf`, `Newsreader-Italic-VF.ttf` | wght 200–800, opsz 6–72 | google/fonts `ofl/newsreader` (upstream productiontype/Newsreader) |
| Fraunces | `Fraunces-VF.ttf`, `Fraunces-Italic-VF.ttf` | wght 100–900, opsz 9–144, SOFT 0–100, WONK 0–1 | google/fonts `ofl/fraunces` (undercasetype/Fraunces) |
| Source Serif 4 | `SourceSerif4-VF.ttf`, `SourceSerif4-Italic-VF.ttf` | wght 200–900, opsz 8–60 | google/fonts `ofl/sourceserif4` (adobe-fonts/source-serif) |
| Literata | `Literata-VF.ttf`, `Literata-Italic-VF.ttf` | wght 200–900, opsz 7–72 | google/fonts `ofl/literata` (googlefonts/literata) |
| Allo | `AlloVariable.woff2` | wght 100–900, opsz 9–32, ROND 0–100 | joshpuckett/allo `fonts/webfonts` |
| Manrope | `Manrope-VF.ttf` | wght 200–800 (no italic exists) | google/fonts `ofl/manrope` |
| Source Sans 3 | `SourceSans3-VF.ttf`, `SourceSans3-Italic-VF.ttf` | wght 200–900 | google/fonts `ofl/sourcesans3` |
| Instrument Sans | `InstrumentSans-VF.ttf`, `InstrumentSans-Italic-VF.ttf` | wght 400–700, wdth 75–100 | google/fonts `ofl/instrumentsans` |

Source commits at download (26 Nov 2026): google/fonts `6ebe737e44fd64ee736bbc6feed6136a6dbfd222`; joshpuckett/allo `dae2bd43f4fa6ef5f5438114d416d528e57e46e8`. Allo's `allo.css` is kept as `allo/allo-upstream.css`; it says version 1.1.0. Allo's OFL notice also credits the Inter Project Authors, because Allo derives from Inter. Source Sans 3's licence reserves the font name "Source".

Not bundled: Allo's static oblique files (nine `Allo-*Oblique.woff2` files upstream), since the specimens never set sans italic. The sans italic files that were downloaded are bundled but not loaded. Paid fonts are not bundled: Family (Klim), Lyon (Commercial Type) and Maggie's licensed Canela.

## Limits

- Not yet checked on a projector or from the back of a room. The half-size stage is only a stress test.
- Optical size is judged at CSS size inside a scaled slide, so check the chosen value on the actual display.
- The specimen words come from the talk outline. "Bet 1", "Section 4", "02" and the diagram's "Weekly" and "4 a year" labels are placeholders based on that outline.
- Comments use the existing Agentation service on port 4747, which responded when the page was built. They only work from the HTTP page, not a file viewer.
