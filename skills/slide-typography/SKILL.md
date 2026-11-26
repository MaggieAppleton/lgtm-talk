---
name: slide-typography
description: Choose, pair and tune typefaces for projected slides; build real-content specimens and review typography for presentation readability.
---

# Slide typography

Make the audience grasp the slide before they read it. Distinguish sourced accessibility guidance from aesthetic judgement. Use [references/evidence.md](references/evidence.md) when choosing size, contrast, optical settings or font licences.

## Establish the viewing conditions

Read the deck’s native dimensions, presentation renderer and existing brand fonts. Establish projected room versus personal-screen use from context. Work in **unscaled slide coordinates**; browser zoom and canvas thumbnails are views of the slide, not its design size. Put talk-track detail in speaker notes.

For a sparse 1280 × 720 conference deck, useful starting ranges are:

| Role | Size | Weight | Leading |
| --- | --- | --- | --- |
| Title / section | 104–120px | 600–750 | .98–1.08 |
| Claim / heading | 72–96px | 600–750 | 1–1.12 |
| Explanatory body | 34–40px | 400–500 | 1.25–1.4 |
| Diagram label | 28–32px | 500–600 | 1.15–1.3 |

These are design starting points, not universal minimums. Change them for the actual face, content and room. Essential information deserves readable body size, even when it sits inside a chart.

## Choose a voice, then support it

Extract the useful qualities of references: warmth, contrast, proportions, terminals, rhythm and apparent weight. Seek those qualities rather than claiming a free face is an exact replacement for a paid one.

For a serif-led brief, compare a genuine semibold/bold serif with a complementary sans for explanations, diagrams and numbers. Keep the comparison small and meaningfully different. Establish each family’s available styles and axes; use supported weights and real italics. Set `font-synthesis: none` during comparison so missing cuts become visible.

Match faces by apparent size, x-height, colour and rhythm. Equal CSS sizes or numeric weights do not guarantee a balanced pair. A short serif body passage can be a useful variant; a third family rarely clarifies the system.

Verify commercial use, web embedding and redistribution against the publisher’s actual licence. A free personal-use download is insufficient for a professional talk. Retain copyright and licence files when bundling fonts; use the existing licence for paid brand fonts only within its scope.

## Compose with real words

Build specimens using the actual title, a section opener, a short claim, the longest heading, body text, and labelled data. Hold content and layout steady while comparing faces; then tune treatment. Confirm the intended font loaded before judging it.

Use short semantic line breaks, sentence case and a deliberate rag. For body text, start at normal tracking. For large display type, begin around −.02em and inspect adjacent letters, punctuation and collisions. Adjust width and wording before compressing a heading to fit. Split a dense idea before reducing all text.

Give the serif room to express itself. One short italic emphasis or a weight change usually carries more meaning than multiple simultaneous treatments. A lively display face needs a quieter supporting voice.

For variable fonts, begin with `font-optical-sizing: auto`. Compare a more robust optical setting when fine display strokes disappear at distance. Explicit `opsz` overrides automatic optical sizing; an optical-size value changes letterforms, not the font size. Treat custom axes such as softness or roundness as intentional, recorded choices rather than incidental defaults.

## Judge the projected result

Check light-on-dark and dark-on-light versions. Keep texture and decorative shapes behind essential text; restrained colour does not mean faint text. Aim for high contrast, preferably around 7:1 for important copy when the palette permits. Verify actual colour pairs and do not use colour as the only distinction in data.

A half-size preview is a quick stress test, not a substitute for the output device. Inspect at the actual resolution and from the back of the room when available: counters, thin strokes, small labels, punctuation and line endings must remain distinct. If that check cannot happen yet, report projection validation as pending.

Record the chosen families, genuine cuts, sizes, weights, leading, tracking, axes and line-break decisions as a small set of roles. Use the same rendering in specimens and presentation. Self-host presentation fonts when practical; verify the deck with network access disabled before relying on it offline.
