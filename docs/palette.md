# Slide palette

The deck uses the palette chosen in the palette jig (`design/palettes.html`, 26 Nov 2026). The approved selections live in `theme/spec.json`; nothing else is hand-tuned. Typography is unchanged (`docs/typography.md`). The provisional Newsreader/Inter type in the jig's export is not used.

## Colours

| Key | Hex | Use |
| --- | --- | --- |
| paper | `#EFEAE1` | content and diagram ground; text on dark grounds |
| ink | `#2B201A` | title ground; text on light grounds |
| a1 | `#673C34` | section ground; labels and marks on light grounds; dark grain |
| a2 | `#ABD3CB` | transition ground; labels and marks on dark grounds; visual placeholders |
| a3 | `#E0A85A` | demo placeholders |

## Roles

| Role | Ground | Text | Label (subtitle, section number) | Marks |
| --- | --- | --- | --- | --- |
| Title | ink | paper | a2 | margin mark |
| Section | a1 | paper | a2 | margin mark |
| Content | paper | ink | a1 | label mark |
| Diagram | paper | ink | a1 | label mark |
| Transition | a2 | ink | a1 | margin mark |

Auto role by layout: Title → Title, Divider → Section, Visual or Demo (or any slide with custom HTML) → Diagram, Text → Content. The inspector's **Theme role** select (Auto, Title, Section, Content, Diagram, Transition) stores `themeRole` on the slide; Auto removes it. `deck.py` rejects any other value. Transitions are never guessed; set the role.

Colours come from the jig's contrast algorithm (`js/theme-runtime.js`): text is whichever of paper and ink contrasts most with the ground; the label is the first accent at 3.5:1 or more; auto mark colours are accents at 1.5:1 or more, most contrasting first, then the text colour. `theme/build.mjs` fails if this ever disagrees with the approved table.

## Backgrounds

- No background: the role's ground.
- Old defaults `#ffffff`, `#fff`, `white` and `#0f3b3a` (any case) count as no background, so the existing deck takes the palette without rewriting `slides.json`.
- Any other colour is kept. Text, label and mark colours are computed for it by the same algorithm, in the editor and in `index.html`. An invalid colour falls back to the role's ground.
- The inspector's swatches are Default and the five palette colours. Default clears the custom colour.

## Grain

Fine speckle from the jig (`design/palette-grain.js`, seed 42): two 256px alpha masks, pre-generated as `assets/theme/grain-speckle-{dark,light}.png` so the static deck works offline.

- Dark specks: a1, opacity 0.30 (amount 30%), `mix-blend-mode: soft-light`.
- Light specks: paper, opacity 0.108 (30% × light 36%), normal blend.
- Scale 1 slide px per tile pixel at 1920, so tiles are 170.6667px at 1280; `image-rendering: pixelated`.
- Grain covers the whole slide, above marks and below text, media and custom HTML.

## Marks

Set, in order: Sawtooth (primary), Ink asterisk, Print asterisk. All filled, centre holes off (the jig preset is named Hollow, but holes were turned off).

| Shape | Scale | Rotation | Wobble |
| --- | --- | --- | --- |
| Sawtooth | 99% | 0° | 6% |
| Ink asterisk | 150% | 49° | 60% |
| Print asterisk | 145% | 0° | 50% |

Placement is Margin mark with count 1, so only the primary (Sawtooth) is drawn; the other two are recorded for later. Margin: x 92%, y 13%, size 112px at 1920 (74.6667px at 1280, 73.92px after 99%), rotation 0°, spacing 168px (112px), opacity 100%.

- Title, Section, Transition: the margin mark.
- Content, Diagram: a label-sized mark (20.48px, 10.24px gap) before the subtitle; otherwise before a placeholder's tag; otherwise on its own at the label position (left at the slide padding, top 80px). No label text is added for it.
- Keep clear of text is on: a mark within 16px at 1920 (10.67px at 1280) of a rendered line of text or a media block is hidden after layout and again once fonts load. The title slide's mark is hidden this way when the title reaches it.
- Marks are `aria-hidden`, ignore the pointer and sit under all content. Shapes are drawn by the jig's own `design/palette-shapes.js`.

## Files

- `theme/spec.json`: the approved choice. Edit this, then run `node theme/build.mjs`.
- `theme/build.mjs`: runs the jig's shape and grain code and the runtime colour algorithm; writes the three files below. No dependencies.
- `js/theme-data.js` (generated): palette, resolved roles, mark SVG. A classic script, so `index.html` loads it from `file://`; `theme.py` reads the same JSON.
- `css/theme.css` (generated): role colours, mark geometry, label mark, grain.
- `js/theme-runtime.js`: contrast algorithm, custom grounds, keep clear of text. Shared by the editor, presenter and `index.html`.
- `js/theme.js` and `theme.py`: role mapping, legacy backgrounds and decoration markup, kept identical (tested).
- `css/slides.css`: the theme layers and text colours. `css/talk.css` uses the palette tokens for placeholders.

Editor chrome (canvas, inspector, buttons) keeps its own colours.

## Checks

`tests/test_theme.py` covers role mapping, `themeRole` validation, legacy versus custom grounds, mark positions, the generated values, and JS/Python parity of classes, grounds and markup. `tests/theme.test.mjs` covers the contrast algorithm and custom grounds. Not covered: rendered pixels and real collision measurement, which need a browser.
