# Editor v2 slices

Each slice is its own lane (`lane new <name>`), tested, then `lane merge`d. Read `spec.md` first; its sections 3, 5 and 6 are the contracts. Never touch master's `slides.json`/`index.html` or the 8766 server: test on your own `server.py` (port 8790+) from a copy of the lane in /tmp with a copy of the deck.

```
1 model ──┬── 2 select/transform ──┬── 3 rotate/z-order
          │                        ├── 5 flex groups
          │                        └── 6 lists/bullets
          ├── 4 inspector panels ──┘ (5 and 6 add panels to it)
          └── 7a merge by node id ─── 7b hardening (after 2–6)
```

Parallel after 1: **2, 4 and 7a**. After 2 (and 4 for panels): **3, 5 and 6** together. They don't share files: each adds commands and panels through the registries from 2 and 4.

| Slice | Lane | Owns (creates or edits) | Must not edit |
|---|---|---|---|
| 1 Model | `editor-v2-model` | `js/html-tree.js`, `js/tree.js`, `js/tree-render.js`, `tree.py`, `js/slides.js`, `build.py`, `deck.py`, `css/slides.css`, tests | editor UI files |
| 2 Select and transform | `editor-v2-select` | `js/selection.js`, `js/tree-dom.js`, `js/edit.js`, `js/commands.js`, `js/transform.js`, `js/element-overlay.js`, `css/element-editor.css`, `js/canvas.js` | renderers, inspector |
| 3 Rotate and z-order | `editor-v2-rotate` | `js/commands/arrange.js`, rotate functions appended to `js/transform.js`, rotate zones in `js/element-overlay.js` | canvas.js beyond a hook |
| 4 Inspector | `editor-v2-inspector` | `js/element-inspector.js`, `js/panels/{layout,type,fill,effects,css}.js`, `css/element-inspector.css`, a mode switch in `js/inspector.js` | canvas.js |
| 5 Flex groups | `editor-v2-groups` | `js/commands/group.js`, `js/panels/flex.js` | renderers |
| 6 Lists and bullets | `editor-v2-lists` | `js/panels/list.js`, `js/commands/detach-text.js`, bullet hit area in `js/tree-dom.js` (append only) | renderers |
| 7a Merge | `editor-v2-merge` | `js/merge.js` (keyed arrays by `id`), `tests/merge.test.mjs` | everything else |
| 7b Hardening | `editor-v2-harden` | Magic Move rotation, Convert all, README, cross-view checks | |

## 1. Model, addressing and render path (no UI)

Builds sections 3 to 5 of the spec in JS and Python.

- `html-tree` tokenizer, parse, serialize and sanitise (both languages); `deriveTree`, `materialize`, tree operations, `nodeCss`, `renderTreeHtml`; `deck.py` validation; `renderSection`/`slide_markup` draw tree slides; canvas mode adds `data-node`; `@property` for `--box-*`; `--bullet-indent` and shadow preset variables in `slides.css`.

Accept when:
- Without a tree, `build.py render()` of the real deck is byte-identical to master's, and every existing test passes.
- `serialize(parse(html)) === html` for all 25 scenes (JS and Python).
- `deriveTree` JSON and `renderTreeHtml` strings match between JS and Python for every real slide and the fixtures.
- For every real slide, the materialized render equals the legacy render after normalising (JS and Python), and element rects match in a browser on present.html.
- Style props render the same in the editor canvas, present.html and index.html (browser check on a lane server).
- `deck.py` rejects bad trees with clear messages (tests for each rule).

## 2. Selection and transform

- Selection model, content-first hit testing, Shift multi-select, marquee, overlay with eight handles, move and resize with snapping to slide and siblings, nudge keys, 0 reset, Esc cancel. The focused slide renders its `treeOf()` with `address`, so every slide is selectable before it converts. The first edit materializes through `editTree`. Replace `tagBoxes`/box drag; keep `data-box` on the old six for Agentation.

Accept when: every element on all 75 slides (on a /tmp copy) can be selected and moved; one drag is one undo step; an unedited slide's JSON is untouched by selecting; snapping guides show; node tests cover geometry; existing canvas behaviour (slide drag, pan, zoom, inline text edit) still works.

## 3. Rotation and z-order

- Rotate zones near corners, rotate cursor and readout, 15° snapping, rotated selection frame and resizing in the node's own axes; arrange commands and keys; in-flow vs absolute arrange rules.

Accept when: rotate and arrange work on text, images and groups, undo in one step, and render the same in present.html and index.html.

## 4. Inspector panels

- Element mode with the path, Layout, Typography, Fill/Border/Shadow, Effects and CSS panels; token-only colour, size and weight controls; mixed values; per-property reset; panel registry for 5 and 6. Slide mode stays as today when nothing is selected.

Accept when: every key in `STYLE_PROPS` (except flex and list) is editable, writes canonical values, and shows computed values when unset; the UI follows Maggie's rules (one type size, no dot separators, no coloured bars); node tests cover each panel with a fake DOM.

## 5. Flex groups

- ⌘G group with measured direction and gap (nothing moves), ⇧⌘G ungroup with offsets folded in, Flex panel (display, direction, wrap, gap, align, justify, padding, grid columns) for any flex or grid container, reorder children with arrows in the panel.

Accept when: grouping and ungrouping leave every element where it was (rect check), gap edits reflow live, and groups survive a save and reload and render the same in index.html.

## 6. Lists and bullets

- List panel on a bound body or list frame: bullet size, colour, indent, item gap. Clicking a star bullet selects its list with the List panel open. Detach text turns a bound body into literal list nodes (unbinding it from Body, with a confirm) so single items can be moved and styled.

Accept when: bullet edits show in all three views; detach keeps the slide identical until edited; undo restores the binding.

## 7. Hardening

- 7a: `mergeDecks` merges arrays of objects with `id` by id (insert, delete, reorder, per-node field merges), so the editor and agents can edit one tree at once.
- 7b: rotation in Magic Move for matched pairs; no `data-id` on a group with matched children; Convert all slides (with the browser rect check, skipping any that fail); README section for agents editing `tree`; an audit of undo coalescing and live sync with trees; final present.html vs index.html rect comparison across the deck.

Accept when: concurrent disjoint edits to one tree merge without a banner; Magic Move sequences look the same before and after conversion; Convert all leaves every slide rect-identical.
