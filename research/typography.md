# Typography for the LGTM keynote

Research checked 26 November 2026. These are starting points for visual comparison, not a chosen theme. Specimen settings and official font URLs are in `type-options.json`.

## Direction

Start with **Newsreader + Allo**, then compare **Fraunces + Manrope**. My judgement: the first should feel articulate and editorial; the second should feel warmer and more tactile against the supplied grain and earthy colour references. Source and Literata provide two useful alternatives. These impressions still need testing on actual slides.

The references are **Family**, Kris Sowersby’s Clearface-inspired serif at Klim, and **Lyon**, Kai Bernau’s Renaissance-influenced family at Commercial Type. They remain taste references; no paid font files are needed. The new Josh Puckett face is **Allo**, not Aloe/ALO. Its official repository permits commercial use under OFL-1.1. [Klim Family](https://klim.co.nz/fonts/family/), [Commercial Type Lyon](https://store.commercialtype.com/catalog/lyon), [Allo](https://github.com/joshpuckett/allo).

## Four free pairings

Character and pairings below are design judgements. Weight ranges, axes and licences come from the linked official projects and metadata.

| Pair | What to feel for | Starting heading at 1280 × 720 | Body and labels |
| --- | --- | --- | --- |
| **Newsreader + Allo** | Poised editorial serif, with a friendly contemporary sans | Newsreader 88px / 1.04, weight 650, tracking −.025em, optical size 60 | Allo 36px / 1.3, weight 450, optical size 24, roundness 30 |
| **Fraunces + Manrope** | Soft, expressive forms with a clear geometric counterweight | Fraunces 88px / 1.02, weight 700, tracking −.025em, optical size 72, softness 30, wonk 0 | Manrope 36px / 1.3, weight 450 |
| **Source Serif 4 + Source Sans 3** | A quieter, assured literary system | Source Serif 4 88px / 1.04, weight 700, tracking −.02em, optical size 48 | Source Sans 3 38px / 1.3, weight 450 |
| **Literata + Instrument Sans** | More individual, bookish texture with a restrained sans | Literata 84px / 1.04, weight 700, tracking −.025em, optical size 48 | Instrument Sans 36px / 1.3, weight 450, full width |

**Newsreader:** upright and italic, weights 200–800, optical sizes 6–72. **Allo:** upright variable weights 100–900, optical sizes 9–32 and roundness 0–100; obliques are separate font files. [Newsreader metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/newsreader/METADATA.pb), [Allo usage and axes](https://github.com/joshpuckett/allo#web).

**Fraunces:** upright and italic, weights 100–900, optical sizes 9–144, softness 0–100, wonk 0–1. **Manrope:** upright weights 200–800; the shortlisted file has no italic face. [Fraunces specimen](https://fraunces.undercase.xyz/), [Fraunces metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/fraunces/METADATA.pb), [Manrope metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/manrope/METADATA.pb).

**Source Serif 4:** upright and italic, weights 200–900, optical sizes 8–60. **Source Sans 3:** upright and italic, weights 200–900. Adobe designed Source Serif to complement Source Sans. [Source Serif project](https://github.com/adobe-fonts/source-serif), [Serif metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/sourceserif4/METADATA.pb), [Sans metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/sourcesans3/METADATA.pb).

**Literata:** upright and italic, weights 200–900, optical sizes 7–72. **Instrument Sans:** upright and italic, weights 400–700, width axis 75–100. [Literata metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/literata/METADATA.pb), [Instrument Sans metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentsans/METADATA.pb).

All eight are OFL-1.1. Official licence files are linked individually in the JSON; commercial artwork and self-hosted webfonts are permitted. Keep each copyright notice and licence when distributing its font file. A slide image does not require an on-slide credit. [OFL usage guidance](https://openfontlicense.org/how-to-use-ofl-fonts/).

## What good slide typography should feel like

A short title should make its claim before the audience starts reading detail. The serif provides voice; the sans supports explanations, labels and numbers. Match their apparent size and darkness by eye, rather than using equal numeric sizes or weights. A 650 in one family can look heavier than a 700 in another.

For this sparse keynote, begin with title/section text around **104–120px**, ordinary headings **72–96px**, body **34–40px**, and diagram labels **28–32px** in the unscaled 1280 × 720 slide. These are proposed design ranges, not accessibility guarantees. Longer headings may need a deliberate three-line composition; split a slide before shrinking essential text into captions.

Use sentence case, a ragged right edge and short semantic line breaks. Keep body tracking near zero. Start display tracking near −.02em and inspect collisions; avoid squeezing letters merely to force a line to fit. A short italic phrase can change the voice, but an entire italic paragraph costs clarity. Let weight and spacing carry hierarchy before adding outlines, shadows or multiple accent colours.

For optical-size families, compare the display setting with a slightly more robust text setting on the projector. Optical size changes the drawing, not the font size. In a scaled HTML slide, automatic optical sizing follows the CSS font size rather than the audience’s physical viewing conditions; an explicit setting can be useful, but should be judged in the room. [CSS optical sizing](https://www.w3.org/TR/css-fonts-4/#font-optical-sizing-def).

## Projection and units

NYC’s accessible-slidedeck guidance recommends at least 24pt, strong contrast, and testing from the farthest viewing point. Its conservative face recommendation is sans serif; our expressive serif-heading proposal is a design choice that must pass the same legibility test. [NYC accessible slides](https://www.nyc.gov/site/mopd/publications/guides/accessible-slidedecks-guide.page).

CSS defines 1pt as 1⅓ CSS px. That is a unit conversion, not a universal PowerPoint-to-Reveal conversion. A 24pt text size in a conventional 7.5-inch-high PowerPoint slide occupies about the same fraction of slide height as **32px in a 720px-high HTML slide**: `24 / (7.5 × 72) × 720 = 32`. Different document dimensions, scaling and displays change the comparison. [W3C explanation of CSS point sizes](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

For the earthy palettes, use the off-black/off-white pair for essential copy and aim for **7:1** when practical. WCAG’s web minimum is 4.5:1 for normal text and 3:1 for large text; those thresholds do not promise projection readability. Keep grain subtle behind text, and do not use hue alone to distinguish chart categories. [NYC guidance](https://www.nyc.gov/site/mopd/publications/guides/accessible-slidedecks-guide.page), [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

## Compare on real slides

Use the same content and layout for each family before changing palette or texture:

- Title: “Speculative Design in Unreasonable Times”.
- Section: “Think it through”.
- Claim: “Hard decisions need thicker interfaces”.
- Long heading: “Where does a human see the agent’s way of seeing?”
- Body: “Signals log · a bet a quarter · an artefact a quarter”.
- One diagram containing actual labels and numbers.

Inspect fit, counters, thin strokes, punctuation, line endings and dark/light reversal. Test a half-size view as a quick stress test, then the actual output and back row before calling the type proven. Confirm the intended fonts loaded; fallback text is not a specimen. Self-host the chosen fonts for the talk and retain licence files.

## Discovery notes

[Typewolf’s free-font collection](https://www.typewolf.com/google-fonts) and [Fraunces in use](https://www.typewolf.com/fraunces) are useful for seeing rhythm and pairings, rather than treating a font menu as a specimen. [Typewolf’s Family page](https://www.typewolf.com/family) helps articulate the original reference. [Beautiful Web Type’s Allo specimen](https://www.beautifulwebtype.com/allo/) is another useful curator with weight and character samples. These informed discovery; the actual download and licence decisions use official repositories.

Instrument Serif is worth recognising as a popular display reference, but it is not in this shortlist: its regular-only family does not satisfy the request for a genuine bold heading without changing the brief or synthesising weight. Canela remains available through Maggie’s existing licence, but is not bundled or required by this exploration.
