# Evidence and limits

Checked 26 November 2026. Recheck changing font releases and licences when acquiring files.

- [NYC Mayor’s Office for People with Disabilities: accessible slidedecks](https://www.nyc.gov/site/mopd/publications/guides/accessible-slidedecks-guide.page) recommends at least 24pt, potentially larger in a large room, and checking from the farthest viewing point. It favours sans serif, avoids light/condensed faces, and recommends 7:1 contrast. Expressive serif headings are a design choice to test, not an accessibility recommendation from this source.
- [Microsoft: accessible PowerPoint text](https://support.microsoft.com/en-us/accessibility/powerpoint/make-your-powerpoint-presentations-accessible-to-people-with-disabilities) recommends reducing reading load and using familiar sans serifs, with larger size/bold to distinguish headings. Avoid treating decorative treatments as a substitute for hierarchy.
- [WCAG contrast explanation](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) gives web minimums of 4.5:1 normal and 3:1 large text, and explains `1pt = 1⅓ CSS px`. These thresholds are not guarantees for a projected room. For a 7.5-inch-high PowerPoint deck, 24pt occupies the same proportion of slide height as 32px on a 720px-high HTML deck; that proportional calculation depends on those dimensions.
- [CSS Fonts: optical sizing](https://www.w3.org/TR/css-fonts-4/#font-optical-sizing-def) defines automatic optical-size selection. An explicit `opsz` setting overrides the automatic selection. In a transformed HTML slide, test the final display rather than assuming the CSS font size describes the viewing conditions.
- [OFL usage guidance](https://openfontlicense.org/how-to-use-ofl-fonts/) permits commercial artwork and CSS webfonts. When distributing font files, retain their copyright/licence information and observe reserved-name conditions when modifying fonts. Artwork produced with an OFL font does not itself become OFL-licensed.

## Discovery versus permission

[Typewolf](https://www.typewolf.com/google-fonts) and [Beautiful Web Type](https://www.beautifulwebtype.com/) are useful for in-use examples and discovering families. Determine actual styles, download paths, axes and licence terms from the designer/foundry’s official specimen or repository. Recommendations and perceived character remain aesthetic judgements.

## Optical-axis example

[Allo’s official usage notes](https://github.com/joshpuckett/allo#web) document optical size 9–32, weight 100–900 and `ROND` roundness 0–100. Its obliques are separate files. [Fraunces’ metadata](https://raw.githubusercontent.com/google/fonts/main/ofl/fraunces/METADATA.pb) documents weight 100–900, optical size 9–144, `SOFT` 0–100 and `WONK` 0–1. These illustrate why generic “bold” and “display” settings are insufficient; inspect the selected font’s actual implementation.
