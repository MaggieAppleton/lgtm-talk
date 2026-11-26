# Palette jig notes

Review page: `/design/palettes.html` (jig id `lgtm-palettes-v1`). Nothing here is applied to the deck.

## Files

- `palettes.html`: four decision sections.
- `palettes.css`: slide styles (authored at 1920 x 1080, sized in `cqw`) and the swatch and contrast block.
- `palettes.js`: palette data, slide rendering, marks, grain tile, computed contrast, export lines.
- `palette-shell/`: unmodified copies of the design-jig shell (`stepper`, `comments`, `comment-markers`, `lenses`), copied 26 Nov 2026. Recopy rather than edit. Bump the `?v=` stamp in `palettes.html` on any edit.

## Steps

1. Palette: Clay and sage, Pine and lichen, Aubergine and ochre. Shows swatches with hex and contrast of the pairs the slides use.
2. Rhythm: Dark intros (A ink, B paper), Colour intros (A primary, B paper), Dark content (A paper, B ink).
3. Grain: amount 0 to 60 %, speck size 1 to 4 px (at 1920 wide).
4. Marks: Stars, Shapes or None; mark size 40 to 280 px (at 1920 wide) and 1 to 5 marks per intro slide.

Every stage shows one readable slide and a strip of five: Title A, Section A, Content B, Diagram B, Transition A. Clicking a strip slide changes the main slide on every step (preview only, kept in `localStorage` under `lgtm-palettes-v1:role`, not exported).

## Palettes and sources

| Palette | Paper | Ink | Primary | Secondary | Tertiary |
| --- | --- | --- | --- | --- | --- |
| Clay and sage | Cream #ECE2CC | Umber #2E211B | Burnt clay #9E4F26 | Blue sage #9CB9B7 | |
| Pine and lichen | Lichen paper #ECE9DD | Pine black #22271F | Pine #44513D | Lichen #A8AF8A | Ochre #B98B47 |
| Aubergine and ochre | Chalk #ECE6E0 | Aubergine black #29252B | Aubergine #54465A | Lilac grey #9E9AA8 | Ochre #C29548 |

- Clay and sage comes from the four-card reference (#C06225, #9CB9B7, #2E211B, #EAE0C7). Umber and sage are kept almost as given. The clay is darkened from #C06225 to #9E4F26 so cream text on it, and clay labels on cream, reach 4.5:1 (4.53). The cream is lifted slightly to #ECE2CC.
- Pine and lichen draws on the earthy paint card (Pine needles #666A57, Desert aloe #C9CDBD, Sage olive #B5AE7D, Pollen dust #E0A85A), deepened so pine works as a text ground. Ochre is a muted pollen.
- Aubergine and ochre answers the grey-purple request. Hues are kept cool (around 270 to 290 degrees) to stay away from pink. Ochre echoes the mustard card (#998731) and the paint card.
- The cream, mustard, blue, rust, oxblood and brown reference informed warmth and the paper tones; its saturated blue and orange were not used.
- Stars: the irregular eight-ray asterisk follows the four-card reference; the four-point sparkle follows the paint card. Both are drawn with a soft same-colour stroke so tips look inked.
- Shapes: arch, circle, quarter, half disc and pill follow the geometric grain tile reference, without its pink.
- Grain: the heavy stippled reference, restrained. One 256 px tile of warm dark (#1C140E) and light (#FFF8EB) specks with a triangular distribution, laid over marks and text, `image-rendering: pixelated`, scaled with the slide.

Contrast ratios on the page are computed live with the WCAG 2 formula from the hex values; grades: AAA 7+, AA 4.5+, Large only 3+.

Pre-computed while choosing (same formula): ink on paper 12.09 (clay), 12.53 (pine), 12.17 (aubergine); paper on primary 4.53, 6.93, 7.07; secondary on ink 7.44, 6.65 (lichen), 5.48 (lilac grey).

## Provisional typography

Newsreader 400 for display (144 px) and headings (112 px); Inter 400 body (48 px) and 500 labels (30 px). This is only for judging colour; type is a separate jig.

## Limitations

- Not browser-tested by this agent (no browser tools in this task). The parent agent is testing.
- Grain is generated in a canvas; if a viewer blocks canvas, slides show no grain.
- Grain and mark sizes are scaled to the preview, so the texture reads finer on a small stage than projected.
- Comments use the existing Agentation service at port 4747. This agent did not check whether it is running. If it is not, the shell preserves drafts and reports failed delivery.
- Content slide copy and diagram labels are from the deck (`slides.json`, the outline). No new claims.
