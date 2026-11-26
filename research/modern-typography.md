# Modern typography: second research pass

26 November 2026. This supersedes the original *taste shortlist*, not the general projection guidance. No font binaries or slide styling changed.

The revised target is **sculpted letterforms that sit near the serif/sans boundary**, with enough weight for confident headings. “Elegant serif” was too broad: it pulled the first selection towards book typography. Canela’s flared endings and ambiguous classification are more useful clues than its serif label. [Canela at Typewolf](https://www.typewolf.com/canela).

My recommendation is to compare **Coconat Demi**, **Melodrama Semibold/Bold**, and **Bricolage Grotesque** against a restrained **Fraunces** setting. They are four distinct directions; none is an exact free Canela. Allo can remain the same supporting sans while judging their heading shapes.

## 1. Coconat Demi: the strongest new structural lead

**Why test it:** flared strokes and a deliberately unconventional silhouette, rather than formal book serifs. Demi is the useful middle ground between the regular and the extremely extended bold. The family’s original bold is a substantially different display treatment, not simply the same width made heavier. [Official specimen](https://www.collletttivo.it/typefaces/coconat).

**Where it differs:** more characterful and obliquely stressed than Canela; the bold can look exuberant rather than quiet. Use the actual Demi first and compare Bold separately, rather than presenting the extended bold as the only representative.

**Verified:** Regular, Demi and Bold WOFF2/OTF files in the official repository; SIL OFL-1.1. The original OTF `OS/2.usWeightClass` values are **400, 400 and 900**, respectively. Register the three files as separately named CSS faces to prevent an invented 600 weight or accidental substitution. [Files](https://github.com/collletttivo/coconat/tree/main/fonts), [licence](https://raw.githubusercontent.com/collletttivo/coconat/main/LICENSE.txt).

## 2. Melodrama: high-contrast sans, with genuine heavier weights

**Why test it:** the distinction is in the strokes themselves, rather than attached serifs. This is a more modern category-crossing direction than another literary serif.

**Where it differs:** more geometric, high-contrast and glamorous than Canela. Its thin strokes remain thin as weight rises, so Bold does not automatically solve projection delicacy. Keep discretionary decorative ligatures off for the first comparison.

**Verified:** static 300/400/500/600/700 plus a 300–700 variable upright. The official catalogue classifies it as Sans/Display. Free for commercial use under ITF FFL 2.0; self-hosting for the licensee’s own website or app is explicitly permitted. [Official family](https://www.fontshare.com/fonts/melodrama), [official metadata](https://api.fontshare.com/v2/fonts?limit=100&offset=0), [download kit with licence](https://api.fontshare.com/v2/fonts/download/melodrama).

Use the original webfonts supplied in the kit. Unlike OFL, this licence restricts modification and redistribution: keep binaries out of a public/shared font repository, and do not turn the font into a third-party selectable editor service. Maggie’s own local presentation tool is the permitted own-use case. The kit’s `Melodrama_Complete/License/FFL.txt` was read directly, not inferred from a “free” badge.

## 3. Bricolage Grotesque: the bold modern counterpoint

**Why test it:** distinctive, warm, assertive sans shapes instead of traditional serif elegance. It tests whether what is wanted is sculptural personality and weight, rather than serifs at all.

**Where it differs:** a grotesque, not a flared Canela replacement. More direct and playful; it may lose too much of the desired refinement. Treat it as an intentional boundary test, not the default body face.

**Verified:** upright variable weight 200–800, width 75–100, optical size 12–96; genuine bold/extra-bold files also supplied. SIL OFL-1.1. [Official project and specimen](https://github.com/ateliertriay/bricolage), [axis metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/bricolagegrotesque/METADATA.pb), [licence](https://raw.githubusercontent.com/ateliertriay/bricolage/main/OFL.txt).

## 4. Fraunces, less retro: retain as a control

It was the only previous candidate to draw interest. Retain it, but test upright, **wonk 0**, low softness and genuine weight around 600–750 before reaching for soft/wonky/italic treatments. It remains an old-style-inspired serif, so do not relabel it as a Canela hybrid. [Official specimen](https://fraunces.undercase.xyz/), [weights and axes](https://raw.githubusercontent.com/google/fonts/main/ofl/fraunces/METADATA.pb).

## Optional fifth: Instrument Serif, regular only

It deserves one limited comparison if light sculptural elegance is more important than the initial bold requirement. It is condensed and contemporary in use, but the maker explicitly describes old-style roots. It has **only regular and italic at 400**, no true bold. Test the upright without synthetic weight; omit if it reads too literary or delicate. [Official project](https://github.com/Instrument/instrument-serif), [exact files/styles](https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentserif/METADATA.pb), [OFL licence](https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentserif/OFL.txt).

## Leads deliberately rejected

- **Boska:** the publisher describes a high-contrast Didone with calligraphic flourishes. That follows the taste direction just rejected.
- **Bespoke Serif:** an open, wedge-serif reading family; genuine weights are available, but it takes the comparison back towards a text serif.
- **Gambarino:** condensed Garalde interpretation with fine serifs and teardrop terminals; regular 400 only. A fashionable web specimen does not make it a flared sans hybrid.

These decisions use the publisher’s stories and style metadata, not a generic “Canela alternatives” list. [Official catalogue](https://api.fontshare.com/v2/fonts?limit=100&offset=0), [Boska](https://www.fontshare.com/fonts/boska), [Bespoke Serif](https://www.fontshare.com/fonts/bespoke-serif), [Gambarino](https://www.fontshare.com/fonts/gambarino).

## Handoff

Exact usable URLs, file names, licence sources and genuine style constraints are in `modern-type-options.json`. Use actual original files and disable synthesis. Hold palette/content/body type constant for the first comparison; vary heading family before tuning weight and treatment. New candidates still require live specimen review with the actual talk headings. No licensed Canela file was available; paid/trial Family files are excluded.
