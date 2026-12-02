# Editor v2: free-form element tree

Status: decided 2 Dec 2026. Maggie chose the free-form element tree. Slices are in `slices.md`.

Goal: up close, any element on a slide (text, image, star, group) can be selected, moved, sized, rotated, stacked, grouped into flex or grid groups and styled from the deck's own tokens, the way Keynote or Figma work, with an inspector that mirrors the CSS that draws it.

## 1. Decision and how it stays safe

Every slide becomes a **tree of nodes**: frames (block, flex or grid containers, which are also groups), text, images, videos, SVG and embeds. Both renderers draw the tree. Three rules keep the talk safe while this lands:

1. **Convert on first edit.** A slide without `slide.tree` keeps rendering through today's renderer, byte for byte. The editor converts a slide (`materialize`) the first time it is edited with a v2 tool, in the same undo step as the edit. A **Convert all slides** command (slice 7) converts the rest once Maggie wants it. There is no file migration.
2. **Conversion is lossless.** The tree is derived from what the slide renders today: layout slides become frames and bound text nodes; HTML scenes are parsed element by element. `render(materialize(s))` must match `legacyRender(s)` for every slide in the deck (tested in JS and Python, and in a browser by element rects). A slide that fails this check refuses to convert.
3. **Layouts keep reflowing.** Converted text stays bound to the slide's Title, Subtitle and Body fields, so the inspector, canvas labels, inline editing, annotations and Magic Move keep working, and the copy column stays a real flex column.

## 2. Audit: how elements are drawn and identified today

Renderers: `js/slides.js renderSection()` (DOM, for canvas, present.html and speaker) and `build.py slide_markup()` (strings, for index.html), kept in parity by `tests/test_deck.py` and `tests/render-outline.mjs`. A `<section>` holds `.theme-decor` (ground, one `.theme-mark` star, grain, at z-index -1), the content, and `aside.notes`.

| Slide kind | Content markup | Identified by | Editable today |
|---|---|---|---|
| Layout (`layout` + fields) | `.slide-copy` (flex column) > `h1/h2`, `p.sub`, `div.body` (`ul/ol/li`, `p`, cards); `.media-frame` (img, video, inline diagram SVG, caption) or `.media` placeholder; `.media-pair` (two-up) | `data-box` (canvas only, `tagBoxes`), `data-field`, Magic Move `data-id="group:title"` and `media:src` | move/width/scale for 6 keys (`boxes.title/sub/body/media/media2/mark`), slide-wide `style.*` (sizes, colours, opacity, bullet size, fonts, alignment) |
| Divider | `p.num` kicker + `h2` | same | title/sub boxes |
| HTML scene (25 slides, all `.ft-slide`) | `.custom-html.ft-inline` > authored HTML with inline styles (484 elements outside SVG, 355 inline style attributes, 29 `data-dc-group` flex wrappers, carousels, fragments, SVG) | `data-slot` (hydrated from title/sub/body, 68 slots), authored `data-id` (67) | first `title`/`sub`/`body` slot box; text via fields |
| Sandboxed HTML | iframe | none | nothing |

What can't be addressed yet: list items and their star bullets (`li::before`, one slide-wide size), inline ✦ stars in subtitles, captions, the `.slide-copy` and `.media-pair` containers, every image, figure, caption and flex wrapper inside HTML scenes (417 of 484 elements have no `data-id`), SVG diagrams as objects, group/ungroup, z-order and rotation of anything, and any per-element typography, colour, border or shadow.

Other machinery v2 must respect: Magic Move matches `data-id` across consecutive slides (never on a wrapper whose child also has one; lane note on `renderSection`); fragments and carousels are classes and `:has()` CSS; `theme-runtime clearMarks` hides stars that touch text; Agentation pins anchor by `data-box`/`data-slot`; `store.change()` snapshots the whole deck for undo; live sync 3-way merges per key (`js/merge.js`), with arrays and strings atomic; `deck.py` rejects unknown values; `--box-*` custom properties drive `has-box` geometry, including the star's own rules.

## 3. Data model (contract for every slice)

### 3.1 `slide.tree`

```json
"tree": {
  "v": 1,
  "nodes": [ Node, ... ],
  "mark": { "style": { "x": 12, "y": -8, "scale": 1.4, "rotate": 15, "color": "a2" } }
}
```

- `nodes` are the section's content, in document order. Decor (ground, grain), notes and the section element itself stay generated from slide fields (`kind`, `layout`, `style`, `background`, `themeRole`, `animate`), exactly as today.
- `mark` styles the theme star in the decor (replaces `boxes.mark`). The star stays under all content.
- When `tree` is present it wins: `boxes` is not allowed beside it (materialize moves boxes into node styles). An inline scene's `html` stays as the original source: the theme role, star placement and slot size defaults still read it, Reset to layout returns to it, but it no longer renders. Sandboxed (iframe) `html` is drawn by an `embed` node.
- The theme counts `tree.mark` as a hand-placed star, as it does `boxes.mark` (content and diagram slides only show a star that was placed).
- `slide.style` keeps working on tree slides: its values are section-level defaults (CSS variables), and node styles override them.

### 3.2 Node

| Field | Type | Notes |
|---|---|---|
| `id` | `^[a-z0-9][a-z0-9-]{0,47}$` | unique within the slide; stable across edits and duplication |
| `type` | `frame` `text` `image` `video` `svg` `media` `embed` | |
| `tag` | HTML tag name | optional; defaults: frame `div`, text `p`, image `img`, video `video`, svg `svg`. Allowed tags are listed in `tree.js TAGS` |
| `class` | words `[A-Za-z0-9_-]+`, single spaces | authored classes kept from conversion (`slide-copy`, `carousel-item`, `fragment`…) |
| `attrs` | `{name: string}` | names are lowercase. Allowed: `data-*` (except `data-node*`), `aria-*`, `role`, `alt`, `title`, `lang`, `dir`, `id`, `width`, `height`, `viewbox`, `preserveaspectratio`, `fill`, `stroke`, `xmlns`, `loading`, `decoding`, `draggable`, `muted`, `loop`, `playsinline`, `autoplay`, `preload`; an `svg` node may also keep any presentation attribute (`stroke-opacity`…). Never `on*`, `style`, `class`, `src`, `href`, `srcdoc`. Scene slots keep `data-slot` and `data-item-index` here, since CSS reads them |
| `css` | string | authored declarations from conversion, emitted first. Same safety checks as inline scenes today (no `<`, `{`, `}`, `@`, `url(` except `data:image/`, `expression(`, `javascript:`) |
| `style` | object | the token-constrained edit vocabulary (3.4), emitted after `css`, so edits win |
| `children` | Node[] | `frame` only |
| `space` | `true` | whitespace came before this node in its parent, so one space is rendered before it (inline layout gaps); travels with the node |
| `text` | string | `text` only: the deck's inline markup (`*em*`, `**bold**`, `==accent==`, newlines) |
| `html` | string | `text` only: converted phrasing HTML (strong, em, span, br, a, small, code, sup, sub, b, i, mark, s, u, time), sanitised like scenes |
| `slot` | see 3.3 | binds content (and some attributes) to slide fields |
| `item` | integer ≥ 0 | item slots only |
| `src` | string | `image`, `video`: same rules as `mediaSrc` |
| `markup` | string | `svg`: the inner SVG markup, sanitised (no script, foreignObject, `on*`, external href) |
| `morph` | `true` | bound text from a layout: emits Magic Move `data-id="<group>:<slot>"` when the slide is animated, as today |

A `text` node has at most one of `text`, `html` or `slot`. Group = a `frame` node. There is no separate group record.

### 3.3 Slot bindings

| `slot` | On | Renders |
|---|---|---|
| `copy` | frame | `.slide-copy`, plus `is-hidden` when the slide hides its text |
| `title` `sub` `body` | text | the field's content with today's markup (heading emphasis, inline ✦ stars, body blocks, lists, cards, `data-plain`, `data-field`). With no `tag`, a layout title is `h1` on Title slides, else `h2`; a divider's `sub` is the kicker (`p.num is-*`) |
| `title-item` `sub-item` `body-item` `body-item-title` `body-item-desc` | text | the `item`th part, as scene hydration does today |
| `media` `media2` | media | today's media slot: frame, image or video, inline diagram, caption, placeholder |
| `pair` | frame | `.media-pair` |
| `html` | embed | the sandboxed iframe for non-inline `slide.html` |

Scene slots keep their authored tag, attributes and `css`; only their content is generated. Layout slots also get today's generated classes (`sub`, `body`) and `data-field`.

### 3.4 Style vocabulary (`node.style`, `tree.mark.style`)

Absent means "inherit, or whatever the CSS already does". `null` in a patch deletes a key. One table, `STYLE_PROPS`, defines every key in JS (`js/tree.js`) and Python (`tree.py`); a parity test compares them. Emission order is the table order.

| Group | Key | Values | CSS |
|---|---|---|---|
| Layout | `x`, `y` | −2560…2560 px, 0.1 | `has-box`, `--box-x/y` → `translate` (offset from where flow puts it) |
| | `w` | 8…2560 px | `has-box box-w`, `--box-w` → `width`, `max-width`, `flex: none` |
| | `h` | 8…1440 px | `height` |
| | `scale` | 0.25…4, 0.01 | `has-box`, `--box-scale` → `scale` |
| | `rotate` | −180…180°, 0.1 | `rotate` |
| | `position` | `static` `relative` `absolute` | `position` |
| | `left`, `top` | −2560…2560 px | `left`, `top` (with `absolute`) |
| | `z` | 0…99 | `z-index`, `position: relative` only where nothing else positions it (`:where(.box-z)`) |
| | `alignSelf` | `auto` `start` `center` `end` `stretch` | `align-self` |
| | `grow` | 0…10 integer | `flex-grow` |
| Flex | `display` | `block` `flex` `grid` `contents` `none` | `display` (`none` is Hide) |
| | `direction` | `row` `column` `row-reverse` `column-reverse` | `flex-direction` |
| | `wrap` | `nowrap` `wrap` | `flex-wrap` |
| | `gap`, `rowGap`, `columnGap` | 0…400 px | `gap`, `row-gap`, `column-gap` |
| | `align` | `start` `center` `end` `stretch` `baseline` | `align-items` |
| | `justify` | `start` `center` `end` `space-between` `space-around` `space-evenly` | `justify-content` |
| | `columns` | 1…12 | `grid-template-columns: repeat(n, minmax(0, 1fr))` |
| | `padding` | 0…400, or `[top, right, bottom, left]` | `padding` |
| Typography | `font` | `allo` `lyon` `family` | `font-family` (the deck's stacks) |
| | `fontSize` | a role (`title` `heading` `sub` `body` `label` `byline`) or a `TYPE_SCALE` step | `font-size: var(--heading-content-size)` etc., or px |
| | `fontWeight` | `WEIGHTS` | `font-weight` |
| | `lineHeight` | 0.8…2, 0.01 | `line-height` |
| | `tracking` | −0.08…0.16 em, 0.001 | `letter-spacing` |
| | `textAlign` | `left` `center` `right` | `text-align` |
| | `textWrap` | `wrap` `balance` `pretty` | `text-wrap` |
| | `color` | colour token | `color` |
| List | `bulletSize` | 40…200 (% of 1em) | `--slide-bullet-size` |
| | `bulletColor` | colour token | `--slide-small-mark` (star bullets and `::marker`) |
| | `bulletIndent` | 0.6…3 em, 0.05 | `--bullet-indent` (new; default 1.25em keeps today's look) |
| | `itemGap` | 0…200 px | `--list-gap` (gap between a body's list items; default 8px keeps today's look). A `ul`/`ol` node uses `gap` |
| Fill, border, shadow | `background` | colour token | `background` |
| | `borderWidth` | `hairline` or 1…16 px | `border-width` (hairline = 0.5px: one device pixel when presented) |
| | `borderStyle` | `solid` `dashed` `dotted` | `border-style` (defaults to solid when a width is set) |
| | `borderColor` | colour token (default `fg/20`) | `border-color` |
| | `borderSides` | `all` `top` `bottom` `left` `right` `x` `y` | which sides get the width |
| | `radius` | 0…999 px (999 = pill) | `border-radius` |
| | `shadow` | preset `none` `hairline` `frame` `soft` `lifted`, or `{x, y, blur, spread, color}` | `box-shadow` (presets are CSS variables in slides.css; `frame` is the deck's framed-image shadow) |
| Image | `fit` | `contain` `cover` `fill` `none` | `object-fit` |
| | `focus` | `center` `top` `bottom` `left` `right` and the four corners | `object-position` |
| Effects | `opacity` | 0…100 | `opacity` |
| | `blur` | 0…40 px | `filter: blur()` |
| | `blend` | `normal` `multiply` `screen` `overlay` `soft-light` `darken` `lighten` | `mix-blend-mode` |

On a bound `media` node, fill, border, radius and shadow go on its image or video, not the frame, so framed screenshots keep one edge.

Geometry keeps today's `has-box` mechanism (so the star's own rules and framed-image widths still apply). Slice 1 registers `--box-x/y/w/scale` with `@property … inherits: false`, so a moved group never shifts a child that has only a width.

### 3.5 Tokens

- **Colour token**: `<base>` or `<base>/<alpha>`. Bases: `paper` `ink` `a1` `a2` `a3` (the active scheme's palette) and the role colours `fg` (text), `bg` (ground), `label`, `mark`, which flip with the ground. Alphas: 5 10 15 20 30 40 50 60 70 80 90 (absent = 100). CSS: `var(--theme-a1)`, or `color-mix(in srgb, var(--theme-a1) 40%, transparent)`. No hex, no picker.
- **TYPE_SCALE** (px): 12 14 16 18 20 22 24 28 32 36 40 44 48 56 60 64 72 80 88 96 112 120 144 160. Roles follow the deck's typography settings, so changing deck body size moves every node set to `body`.
- **WEIGHTS**: 200 300 350 400 450 500 550 600 650 700 800 900. Lyon and Family show their nearest real weight.
- **Shadow presets**: `hairline` (0 0 0 1px fg at 12%), `frame` (`--frame-shadow`), `soft` (0 2px 12px fg at 12%), `lifted` (0 14px 36px −14px fg at 28%, plus hairline). Custom shadows: x, y −100…100, blur 0…200, spread −100…100, colour token.

All numbers reach CSS through `cssNumber` (round half up, same in Python). Tokens map through fixed tables. No authored string from `style` is ever interpolated into CSS.

## 4. Conversion (`deriveTree`, `materialize`)

`deriveTree(slide)` is pure and deterministic, in JS and Python (parity-tested on every real slide):

- **Divider**: `[sub (slot, kicker), title (slot)]`.
- **Layout slide**: `copy` frame (slot `copy`) holding `title`, `sub` (if set), `body` (if set), all `morph: true`; then `media` (slot `media`), or a `pair` frame with `media` and `media2` for two-up. `boxes.<key>` becomes that node's `style` (`mark` → `tree.mark.style`).
- **Inline scene**: the media node becomes a `frame` with class `custom-html ft-inline` (style from `boxes.media`), holding the parsed `.ft-slide` root and its subtree. Parsing rules (shared tokenizer, `html-tree`):
  - `data-slot` elements become `text` nodes with that slot (and `item` from `data-item-index`), keeping tag, attributes and `css`. The first `title`/`sub`/`body` slot takes `boxes.title/sub/body`, as hydration does today.
  - `img` → `image`, `video` → `video`, `svg` → `svg` (attributes kept, inner markup as `markup`).
  - An element with any non-whitespace text or phrasing child → `text` with `html` (its inner HTML, kept verbatim).
  - Any other element → `frame`. Whitespace before a child sets its `space`; comments are dropped.
- **Sandboxed HTML**: an `embed` node with slot `html`.
- **Ids**: a valid authored `data-id` slug, else the slot (`title`, `sub-item-2`), else the type (`image`, `frame`), made unique with `-2`, `-3`… in document order. Layout nodes are `copy`, `title`, `sub`, `body`, `media`, `media2`, `pair`. Authored `data-id` stays in `attrs` (it is the Magic Move key); node ids never become `data-id` on their own.

`materialize(slide)` sets `slide.tree = deriveTree(slide)` and deletes `boxes` (an inline scene keeps `html` as its source). The editor runs it inside the same `store.change()` as the first edit, so one undo restores the legacy slide. **Reset to layout** (inspector) deletes `tree`; the slide re-derives from its fields, and any edits are gone.

On a tree slide the Layout picker is replaced by a note and Reset to layout: layout presets don't apply to a free-form slide. Kind, theme role, background, `style.*`, Hide text, text fields and media fields keep working.

## 5. Render path API

New files: `js/html-tree.js` (lossless tokenizer, parse, serialize), `js/tree.js` (schema, vocabulary, `deriveTree`, `materialize`, `nodeCss`, `patchStyle`, tree operations), `js/tree-render.js` (draws nodes into the section's DOM, reusing the renderer's own title, subtitle, body and media pieces). Python: `tree.py` (tokenizer, vocabulary, `node_css`, `derive_tree`, `materialize`, `validate_tree`) and `render_tree_parts()` in `build.py`; `deck.py` calls `validate_tree()`.

```js
// js/tree.js (pure, no DOM; runs in Node)
export const STYLE_PROPS, COLOUR_BASES, COLOUR_ALPHAS, TYPE_SCALE, TYPE_ROLES, WEIGHTS, SHADOW_PRESETS, TAGS, SLOTS;
export function treeOf(slide)                 // slide.tree when valid, else deriveTree(slide) (never stored)
export function deriveTree(slide)             // section 4
export function materialize(slide)            // in place; returns slide.tree
export function isTreeSlide(slide)
export function walk(tree, fn)                 // fn(node, parent, index, depth); parent null at top level
export function findNode(tree, id)             // { node, parent, index } or null
export function newNodeId(tree, base)          // unique id from a base word
export function patchStyle(style, patch)       // pure: a new canonical style or null. Clamps, rounds, snaps sizes and weights to the scale, drops defaults (x/y 0, scale 1, rotate 0), null deletes, invalid values ignored, vocabulary key order
export function patchNodeStyle(node, patch)    // patchStyle() onto node.style (removed when empty)
export function styleOf(style)                 // the valid part, in vocabulary order
export function resetToLayout(slide)           // delete slide.tree
export function insertNode(tree, parentId, index, node)   // parentId null = top level
export function removeNode(tree, id)           // returns the node
export function moveNode(tree, id, parentId, index)
export function groupNodes(tree, ids, { id, style })      // siblings only; wraps them in document order at the first one's place; returns the frame's id or null
export function ungroupNode(tree, id)          // splices a frame's children into its parent; returns their ids
export function nodeCss(node, ctx)             // { classes: [], vars: [[prop, value]], decls: [[prop, value]], inner: [[prop, value]] }
export function colourCss(token)               // CSS string or null

// js/tree-render.js (renderSection calls these; editor code calls renderSection)
export function renderTreeInto(section, tree, env)  // appends each node's element to the section
// env: { slide, flat, kind, theme, ctx, animated, group, hidden, address }
export function markDecor(decorHtml, style, address) // the theme star with tree.mark.style
export function styleText(css, pairs)                // authored CSS then declarations, as build.py style_text()
```

- `renderSection(slide, ctx)` draws the tree when `slide.tree` is valid or when `ctx.tree` is given (the editor passes `deriveTree(slide)` for the focused slide, so every slide is selectable before it converts); otherwise today's code runs unchanged. `slide_markup()` in `build.py` does the same with `render_tree_parts()`.
- **Addressing**: in canvas mode (`ctx.mode === 'canvas'`) a tree-drawn section gives every rendered node `data-node="<id>"` and `data-node-type="<type>"`, and the star `data-node="mark"`. Present, speaker and index.html never carry them. Bound nodes with an empty field (no subtitle, no media) render nothing.
- JS (DOM) and Python (strings) render the same markup for the same tree: tests compare them after normalising attribute order, and in a browser by element rects and computed styles. Both format numbers with `cssNumber`/`css_number`.

## 6. Editor contracts (for slices 2 to 6)

```js
// js/selection.js (slice 2)
export class Selection extends EventTarget {
  slideId; ids;            // ids in pick order; primary is the last
  get primary();
  set(slideId, ids); toggle(id); clear();
  // dispatches 'change' { slideId, ids }
}

// js/tree-dom.js (slice 2)
export function nodeEl(section, id)            // [data-node="id"]
export function nodeAt(section, clientX, clientY, { deep })   // content-first hit test (6.1)
export function nodeRect(section, id)          // slide px { x, y, w, h, rotate }
export function parentNodeId(section, id)
export function applyNodeCss(el, css)          // live preview: same output as the renderer

// js/edit.js (slice 2): the only way UI writes a tree
export function editTree(store, slideId, fn, { key, detail })
// materializes the slide if needed, then fn(tree, slide) inside one store.change(); key coalesces a gesture
// coalesce keys: `node:<slideId>:<ids>:<what>` (e.g. move, resize, rotate, fontSize)

// js/commands.js (slice 2): commands and their keys
export function registerCommand(name, { label, keys, enabled(ctx), run(ctx) })
// ctx: { store, canvas, selection, slide, tree, section }

// js/element-inspector.js (slice 4): panels
export function registerPanel({ id, title, order, applies(ctx), render(ctx), sync(ctx) })
// ctx: { slide, tree, nodes, els, computed, edit(patch, { key }) }
```

Canvas exposes `canvas.selection`, `canvas.focusedSection` and dispatches `selection` events. The inspector switches to element mode when the selection is non-empty. Slices 3, 5 and 6 add commands and panels through these registries rather than editing each other's files.

### 6.1 Interaction model

- **Selection** (up close): a click selects the content under the pointer first (text, image, SVG, media, a star), even inside a scene's nested wrappers. Frames the user made with Group behave like Figma groups: a click selects the group, a double-click selects the child under the pointer. Escape selects the parent frame, then clears, then leaves the slide. Enter edits text, or selects a group's first child. Tab and Shift+Tab step through siblings. The inspector's path (`Slide › Column › Title`) selects any ancestor.
- **Multi-select**: Shift+click adds or removes. Dragging on empty slide area draws a marquee (Space+drag or the middle button pans). Selections stay on one slide.
- **Handles**: eight. Text: the side handles set width; corners scale (as today). Images, video, SVG and frames: sides set width or height; corners set both, keeping the aspect ratio (Shift frees it); Option resizes from the centre.
- **Rotation**: when the pointer is 6 to 22 screen px outside a corner, the cursor becomes a rotate cursor; dragging turns the node about its centre. Shift snaps to 15°; otherwise it snaps to 0/90/180/270 within 3°. A readout shows the angle. The selection frame and handles turn with the node.
- **Snapping**: to slide edges and centres, content margins (88 and 1192, 56 and 672), and sibling edges and centres within 6 screen px, with hairline guides. Option turns snapping off.
- **Z-order**: ⌘] forward, ⌘[ backward, ⌥⌘] to front, ⌥⌘[ to back. Absolutely positioned siblings reorder in the tree (DOM order is stacking order, as in Figma); in-flow siblings get `z` so the layout doesn't move. The star stays under all content.
- **Groups**: ⌘G wraps selected siblings in a flex frame whose direction and gap are measured from their arrangement, so nothing moves. ⇧⌘G ungroups and folds the frame's offset into its children. Selecting any flex or grid container (including scene wrappers and the copy column) shows its Flex controls.
- **Keys**: arrows nudge 4px (Shift 16, Option 1); 0 resets position, size and rotation; ⇧⌘H hides or shows (display none); Delete never deletes a slide while a node is selected; ⌘Z and ⇧⌘Z undo and redo. Esc during a drag cancels it.
- **Undo**: every gesture is one `store.change()` (drags preview on the DOM and commit once). Materializing is part of the first edit's step.

### 6.2 Inspector (element mode)

Mirrors CSS, condensed: Inter 13px only, weight and colour for emphasis, no dot separators, no coloured bars. Values set on the node show in ink at weight 600 with a reset on hover; inherited values show muted (read from computed style). Multi-select shows shared values and Mixed.

1. **Path**: `Slide › Column › Title`, each part selectable; node type at the end.
2. **Layout**: position (In flow / Absolute), X Y (translate, or left/top when absolute), W H (Auto or fixed, with an aspect lock), rotate, z-index with the four arrange buttons; in a flex parent, align-self and grow.
3. **Flex** (frames, or anything whose computed display is flex or grid): display (Block, Flex, Grid, Contents), direction, wrap, gap, align-items and justify-content as icon toggles, padding, grid columns.
4. **Typography** (text): font, size (role chips and the scale), weight, line height, letter spacing, align, wrap, colour.
5. **List** (bound body, `ul`/`ol` frames): bullet size, bullet colour, bullet indent, item gap.
6. **Fill, border, shadow**: background, border width (None, Hairline, 1…), style, sides, colour, radius, shadow preset chips and Custom.
7. **Effects**: opacity, blur, blend, Hide.
8. **CSS** (collapsed, read-only): the declarations this node emits, copyable.

Colour controls show the five palette swatches plus Text, Ground, Label and Mark, and an alpha stepper. Reset node and Reset to layout sit at the bottom.

## 7. Parity, validation and tests

- `deck.py validate()` checks `tree` fully: node fields, allowed tags and attributes, id uniqueness, `css`/`html`/`markup` safety, every style key and value against `STYLE_PROPS`, slots against fields, `tree` beside `boxes` or inline `html` rejected. Errors name the slide and node.
- **Byte identity**: with no `tree`, `render()` output for the real deck is unchanged (compared against master's `build.py` during slice 1 and by the existing parity tests).
- **Conversion identity**: for every real slide, `render(materialize(s))` equals `render(s)` after normalising attribute order, class order, whitespace runs and declaration order (JS and Python). In the browser, element rects and key computed styles match on present.html for every slide.
- **JS/Python parity**: `deriveTree` (JSON), tree renders (normalised markup, plus addressing), `STYLE_PROPS` and token tables, `nodeCss`, for fixtures and the real deck.
- **Round trip**: `serialize(parse(html)) === html` for every real scene, in both languages.
- **Editor**: `node --test` for pure geometry, commands and panels with fake DOM; browser checks on a lane server (own port, copy of the deck in /tmp, never 8766).
- Run: `python3 -m unittest discover -s tests -v` and `node --test tests/*.test.mjs`.

Rollout: slice 1 changes `build.py`, `deck.py` and the new `tree.py`, which server.py loads once, so it needs a server restart (coordinated by the Lead) before any editor slice writes a tree to the live deck. Editor-only slices need only a page reload.

## 8. Risks and open questions

- **Magic Move and rotation**: Reveal measures bounding boxes; a rotation that differs between two slides snaps rather than turns. Slice 7 animates `rotate` for matched pairs. Frames made by Group never carry `data-id`.
- **Live sync**: today arrays merge atomically, so concurrent edits to one tree conflict (the existing banner). Slice 7 merges node arrays by id, like slides.
- **Agents editing converted slides** edit `tree` JSON instead of `html`. Documented in README by slice 7; deleting `tree` returns a slide to its fields.
- **Whitespace and browser fix-ups** in authored HTML could make a parsed tree differ from the DOM; the browser rect check blocks conversion of any slide that doesn't match.
- **Bound body items** (bullets) are styled as a list; editing one item alone means detaching the body into literal nodes (slice 6).
