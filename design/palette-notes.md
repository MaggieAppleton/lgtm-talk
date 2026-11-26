# Palette jig notes

Review page: `/design/palettes.html` (jig id `lgtm-palettes-v1`). Nothing here is applied to the deck.

## Round 2 (26 Nov 2026)

Maggie found round 1 too limited: three palettes, one grain tile, two star types and one placement. Round 2 keeps the same page, jig id and keys, and turns each step into a starting point plus its own variables.

### Steps

| # | Decision id | Question | Starting points (option keys) | Variables beside the stage |
| --- | --- | --- | --- | --- |
| 1 | `palette` | Which palette? | clay, pine, aubergine, stone, oxblood, slate, olive, walnut, desert | Each colour: picker and exact hex. Remove accent 2 or 3, add one back (up to 3). Reset. |
| 2 | `rhythm` | Which ground for each slide? | dark, colour, inverse, soft, light | Ground for each of the five roles (swatches), or click a real sample of the selected role on each ground. Reset. |
| 3 | `grain` | Which grain? | fibre, fleck, stipple, mottle, speckle, none | Amount %, scale px, light flecks %, dark fleck colour (ink, warm black, accent 1), blend (normal, multiply, soft light). Reset. |
| 4 | `marks` | Which shapes? | stars, shapes, mixed, none | Library of 15 marks (toggle up to 4), order (primary, secondary, third, fourth). Reset. |
| 5 | `mark-look` (new) | How is each shape drawn? | solid, hollow, outline | Per shape: colour (auto or a palette colour), fill or outline, centre hole, relative size %, rotation °, wobble % (stars). Reset. |
| 6 | `placement` (new) | Where do the marks sit? | margin, corner, cluster, border, grid, strip | x %, y %, size px, rotation °, turn each °, count, rows, spacing px, opacity % (only those the layout uses). Drag on the main slide to move x and y. Keep clear of text on or off. Reset. |
| 7 | `mark-roles` (new) | Which slides get marks? | intros, bare, title, all | Per role: off, layout, margin mark or label mark. Reset. |

Each step's stage shows one large real slide (the role chosen in the strip), the five-role strip (Title, Section, Content, Diagram, Transition), and per step: a contrast matrix (palette), ground samples and text/label contrast for each role (grounds), a projected 1:1 crop (grain). Option cards show the real effect of that starting point (colour bars, grain crops at the main slide's scale, silhouettes, a mini slide with that layout).

### How starting points and variables interact

- The shell radio is the starting point. Its variables are stored per key, so switching Clay to Pine and back keeps Clay's edits. Reset clears that key's edits only.
- Editing a variable on an unanswered step commits the previewed starting point (the radio is clicked for you). Untouched steps stay unanswered and export as "preview default, not chosen".
- Copy choices adds an Exact values section: every colour with its name or "Custom", grounds with text and label contrast, grain parameters with resolved colours, the ordered shape set, each shape's look, layout parameters, the margin-mark parameters when any role uses Margin, per-role use, and any marks hidden near text. Edited starting points are marked "(edited)".

### Units

Slides are 1920 x 1080 and sized in `cqw` (1cqw = 19.2 px). All sizes and spacing are px at 1920. x and y are % of slide width and height (for Tiled strip, y is the top of the first cell). Grain scale is slide px per tile pixel (256 px tiles).

## Storage and migration

- Shell choices: `jig:lgtm-palettes-v1:<id>` as before.
- Variables: `jig:lgtm-palettes-v1:@pal` (one JSON object: `colours`, `grounds`, `grain`, `sets`, `look`, `place`, `avoid`, `uses`, `ui`). When localStorage is blocked, the same object is base64 in the fragment as `&pal=…` beside the shell's `#jig=…`, re-appended after each shell write. Otherwise in memory.
- Previewed role: `ui.role` (migrated from round 1's `lgtm-palettes-v1:role`). Preview only, not exported.
- Round 1 keys kept: palette clay/pine/aubergine (same hex), rhythm dark/colour/inverse (same grounds; primary/secondary are now accent 1/2), marks stars/shapes/none.
- Round 1 grain was a range-only step saved as `set` with `amount` and `size`. On first load it migrates to the Fine speckle type (the same tile) with those values, and selects it.
- Round 1 marks `size` and `count` seed the Cluster layout's size and count once (`ui.migrated`).
- Meaning changes: the stars set is now Long-ray burst and Ink asterisk (round 1's 4-point sparkle is dropped; it survives as Compass in the library). The shapes set is Arch, Half disc and Quarters.

## Files

- `palettes.html`: seven decision sections. Bump every `?v=` stamp on any edit (now `1126b`).
- `palettes.css`: slide styles, grain layers, option cards, panels.
- `palette-data.js`: palettes, rhythms, grain defaults, sets, looks, layouts and their parameter ranges, uses; WCAG contrast maths.
- `palette-shapes.js`: the mark library (paths in a -1..1 box, evenodd holes, seeded wobble).
- `palette-grain.js`: grain tiles (two alpha masks per type, seeded, seamless).
- `palette-store.js`: per-key variables and persistence.
- `palette-render.js`: resolves choices, lays out marks, draws slides, hides marks near text.
- `palette-controls.js`: controls built with the shell's own row classes.
- `palettes.js`: panels, stage, option pictures, drag, migration, export.
- `palette-shell/`: unmodified copies of the design-jig shell. `props.js` is not used: its values are shell ranges and cannot hold hex colours, ordered sets or per-key edits.

## Palettes and sources

Every palette is off-white + off-black + 2 or 3 accents. Pink and saturated primaries are avoided.

| Key | Name | Paper | Ink | Accent 1 | Accent 2 | Accent 3 |
| --- | --- | --- | --- | --- | --- | --- |
| clay | Clay and sage | Cream #ECE2CC | Umber #2E211B | Burnt clay #9E4F26 | Blue sage #9CB9B7 | |
| pine | Pine and lichen | Lichen paper #ECE9DD | Pine black #22271F | Pine #44513D | Lichen #A8AF8A | Ochre #B98B47 |
| aubergine | Aubergine and ochre | Chalk #ECE6E0 | Aubergine black #29252B | Aubergine #54465A | Lilac grey #9E9AA8 | Ochre #C29548 |
| stone | Stone and rust | Limestone #E6E1D6 | Charcoal #26231F | Rust #A4472B | Stone #B5AD9C | |
| oxblood | Oxblood and cream | Cream #EFE4CF | Bark #2A1D1B | Oxblood #6E2420 | Straw #C9A66B | Smoke blue #7E9EA3 |
| slate | Slate blue and clay | Fog #E9E6DF | Slate black #1F2428 | Slate blue #3F5566 | Clay #B8643F | Sand #C9B99A |
| olive | Mustard and olive | Corn paper #F1E7C9 | Olive black #2B2718 | Olive #5E5A2C | Mustard #B8932F | Sienna #8A4B2E |
| walnut | Walnut and teal | Oat #EDE3D0 | Walnut black #2B201A | Walnut #673C34 | Muted teal #5D8E99 | Moss #998731 |
| desert | Wet clay and pollen | Dry paper #F2EBDD | Pine shadow #2E2A22 | Wet clay #894C29 | Pollen #E0A85A | Pine needles #666A57 |

- Clay, pine and aubergine: unchanged from round 1 (sources there: four-card reference, the desert paint card, the grey-purple request).
- Stone and rust: rust from the cream/rust/oxblood reference, softened; stone is a warm grey for marks. Paper on rust 4.58.
- Oxblood and cream, Walnut and teal, Mustard and olive: the six-card reference (#FAE3B1, #998731, #5FA8C2, #CF5527, #7D2027, #673C34), each pulled toward earth: oxblood deepened, the blue desaturated to muted teal and smoke blue, the mustard and olive darkened enough to carry text (olive on corn 5.72).
- Slate blue and clay: a cool counterpart for contrast with the warm sets; clay from the four-card reference.
- Wet clay and pollen: the desert paint card (Wet clay #894C29, Pollen dust #E0A85A, Pine needles #666A57) with a dry-paper off-white.
- Every accent 1 carries off-white text at 4.5 or more; every ink/paper pair is 12:1 or more.

Text and label colours are derived, not stored: text is whichever of paper and ink contrasts most with the ground; the label is the first accent at 3.5:1 or more on that ground, otherwise the text colour. Auto mark colours are the accents at 1.5:1 or more, most contrasting first, then the text colour. A fixed mark colour that would vanish (below 1.2:1) falls back to auto.

## Shapes and sources

Stars (8): Ink asterisk (irregular hand-ink 8 ray, reference 1), Print asterisk (6 blunt arms), Compass (thin 4 + 4, the paint card's star), Long-ray burst (8 long rays from a round core, reference 3), Cog sun (12 short rays, reference 3), Blunt five (5 thick irregular arms, reference 3), Sawtooth (12 tooth badge, reference 4), Spoked ring (16 separate spokes round a core, reference 3's radial stars).

Shapes (7): Arch, Half disc, Quarters (three quarter discs and a dot), Leaf pair, Pinwheel, Stacked pills (references 3 and 4), Tulip (reference 4).

Holes: 7 stars plus Arch (becomes a horseshoe) and Half disc (a rainbow). Wobble varies ray angle and length per stamp (seeded by position), so repeats read as hand-printed rather than copied.

## Grain

Types: Paper fibre (short curved strokes, bias horizontal), Riso fleck (clustered irregular ink blobs plus fine flecks), Stipple (dense dots), Mottled paper (three octaves of tileable value noise), Fine speckle (round 1's tile), None. Each is two 256 px alpha masks drawn once from fixed seeds; CSS colours them (`mask-image`), so amount, scale, light share, dark colour and blend are independent. Grain sits above marks and below text, never animates, and scales with the slide (cqw). Option cards and the projected crop render the actual slide at the main slide's width or at 1920 px, so samples show the true scale.

## Placement

Layouts: Margin mark (1 to 3 small marks), Corner anchor (one large mark cropped by the slide edge), Cluster (primary plus up to 4 smaller marks around it, spacing between edges), Edge repeat (a row), Inset pattern (columns x rows), Tiled strip (a column of square cells in alternating palette colours with a mark in each). Turn each rotates successive marks for rhythm.

Keep clear of text (on by default) hides any mark within 16 px (at 1920) of a line of text, measured from the rendered line boxes, and reports the count per role. Defaults were placed by geometry to stay clear of the five sample slides; browser testing should confirm none are hidden.

## Provisional typography

Newsreader 400 for display (144 px) and headings (112 px), loaded from `assets/fonts/newsreader`; Inter 400 body (48 px) and 500 labels (30 px) from Google Fonts. Only for judging colour; type is a separate jig.

## Limitations

- Not browser-tested by this agent (no browser tools in this task). Shapes were rendered to a contact sheet and checked; palette contrast was computed in Node. The parent agent is testing.
- Grain needs canvas; without it slides show no grain. `mask-image` needs Safari 15.4+, Chrome 120+ or Firefox 53+.
- Comments use the existing Agentation service at port 4747.
- Content slide copy and diagram labels are from the deck. No new claims.
