# Speculative Design in Unreasonable Times

LGTM keynote, Seattle, 7 December 2026. A 30-minute talk; Q&A is separate.

## Run the editor

```sh
python3 server.py --port 8766
```

Open [the slide canvas](http://127.0.0.1:8766/) in your browser. The local server uses Python's standard library; no package install is needed. Keep it running while editing. Stop it with Ctrl+C.

The canvas, focused editor and presentation use the same deck. Edits save to `slides.json`; each successful save also rebuilds `index.html`. The server refuses to overwrite a newer revision from another tab or an external edit. If a save fails, keep the editor open, export your edits, and resolve the error before reloading.

Double-click a slide to edit it up close; Escape returns to the canvas. Drag slides to reorder, or use Option/Alt with arrow keys. The inspector edits text, visuals and speaker notes. New slide, duplicate, delete and undo are available from the controls and keyboard.

## Design explorations

- [Typography jig](http://127.0.0.1:8766/design/typography.html): free font pairs, sizes, weights, spacing and treatments.
- [Palette jig](http://127.0.0.1:8766/design/palettes.html): earthy palettes, background rhythm, grain and accent marks.

Choices persist in the browser and can be copied from each jig's summary. The jigs themselves do not change the deck; the chosen type and palette are applied separately (`docs/typography.md`, `docs/palette.md`). Element comments use the existing Agentation service on port 4747. Research is in `research/typography.md`; the reusable skill is in `skills/slide-typography/`.

## Present

Present in the editor (or P) opens two synced views:

- **Audience window** (`present.html`): a popup with the slide alone, scaled to 16:9 on black bars, with no controls. Share it or move it to the second display; F goes fullscreen. Arrow keys, space or a click advance (Shift-click goes back). S opens the speaker view, O the slide overview.
- **Speaker view** (`speaker.html`): replaces the editor tab. It shows the current slide and step, what comes next (the next fragment or carousel step, else the next slide), the notes, the elapsed time (click to pause, double-click to reset) and the slide number. Keys and clicks here drive the audience window too. If the browser blocked the popup, use Open audience window.

Escape ends the talk: it first leaves fullscreen, the overview or the black pause screen (B), then closes the audience window and takes the speaker tab back to the editor on the current slide. End and edit in the speaker view does the same.

The two stay in step over a `BroadcastChannel` (`js/present-sync.js`); either can be reloaded or opened later and picks up where the other is.

`index.html` is the generated presentation and can be opened separately with its `vendor`, `css` and `assets` folders. It has the same chrome-free audience view; there, S opens Reveal's own speaker window. Reveal.js 5.2.1 is vendored in `vendor/reveal`.

## Feedback for agents

The editor has an [Agentation](https://agentation.com) toolbar (bottom right). It never loads in `present.html`, the speaker view or `index.html`.

1. Press ⌘⇧F (or click the toolbar icon) to start annotating, on the overview or up close. While it's on, clicks pick elements on a slide instead of selecting or dragging them; clicks off every slide are ignored.
2. Click an element (a title, image, caption or chart), type the change and press Enter. Its numbered marker sits on that element inside the slide, so it moves with the slide as you pan, zoom or reorder. Click a marker to edit or delete the comment.
3. Press ⌘⇧F again to go back to editing.

Each comment saves straight to `annotations.json` (gitignored) with its `slideId`, `slideNumber`, `slideTitle`, `box` (title, sub, body, media…), `slot` for diagram parts, `anchor` (where on the element and the slide, as fractions), the element and the comment. `slideNumber` and `slideTitle` are as they were when the comment was made; `slideId` is the one to trust. An agent reads the file, or `GET http://127.0.0.1:8766/api/annotations`, and removes one it has finished with `DELETE /api/annotations/<id>` (or `DELETE /api/annotations` for all, with header `Origin: http://127.0.0.1:8766`). Markers come from `annotations.json`, so they stay until a comment is deleted there or from its marker.

Agentation's own markers are hidden: they sit in viewport space and can't follow the canvas transform. The slide markers are drawn by `js/annotation-pins.js`. The toolbar is a prebuilt bundle, `vendor/agentation/agentation.js`, built from `scripts/agentation/entry.js`. Rebuild with `npm ci --ignore-scripts && npm run build:agentation`.

## Editing element trees (for agents)

Up close, the editor edits a slide as a tree of elements, stored in `slide.tree`. A slide converts the first time it's edited that way, or with **Convert all slides** in the deck inspector (nothing selected). A slide without `tree` still renders from its fields. The contract is `docs/editor-v2/spec.md`, section 3.

**When a slide has a `tree`, the tree is what renders.** Edit the tree, not `html` or `boxes`:

- `tree.nodes` is the slide's content in document order; `tree.mark.style` places the theme star. Decor, notes, background, `kind`, `themeRole` and `animate` still come from the slide's fields.
- A node is `{ id, type, ... }`: `frame` (with `children`; groups are frames), `text`, `image`, `video`, `svg`, `media` or `embed`.
- Text with a `slot` (`title`, `sub`, `body`, `title-item`…) shows that slide field. To change its words, edit `slide.title` (or `sub`, `body`), not the node. Literal text nodes carry `text` (deck markup) or `html`.
- `style` takes only the keys and tokens in `STYLE_PROPS` (`js/tree.js`, `tree.py`): px numbers for geometry; colours as tokens (`a2`, `ink/40`, `fg`), never hex; font sizes as a role (`heading`, `body`…) or a `TYPE_SCALE` step; weights from `WEIGHTS`. `x`/`y` offset a node from where the layout puts it.
- Never change an existing node's `id`: the editor's selection, live sync and undo match nodes by id. A new node needs an id that's unique on the slide (`[a-z0-9-]`, up to 48 characters).
- Magic Move matches `attrs["data-id"]` (and morph text, images and videos) across consecutive slides. A frame never renders its own `data-id` over a child that has one.
- `boxes` is not allowed beside `tree`, and an inline scene's `html` no longer renders (it's kept as the source for Reset to layout).
- Deleting `tree` returns the slide to its fields; any element edits are lost.

Save through the server (`PUT /api/deck` with the `revision` you loaded) or edit `slides.json` directly while the editor is open. Live sync merges node arrays by id, so your edit and Maggie's merge unless you both change the same property of the same node; undo in the editor never reverts your edit. After editing JSON directly, check it with `python3 -c "import json, deck; deck.validate(json.load(open('slides.json')))"` (errors name the slide and node), then `python3 build.py`.

## Files

- `slides.json`: ordered slide source, including section dividers. Each slide has a stable id; array order is presentation order. Text, notes, body, media paths, background and optional HTML belong to the slide.
- `editor.html`, `css/editor.css`, `js/`: the authoring interface.
- `present.html`, `speaker.html`, `js/present.js`, `js/speaker.js`, `js/present-sync.js`: the audience and speaker views.
- `assets/`: uploaded images and videos. Maximum upload: 250 MB. MOV playback depends on the browser and codec; MP4 or WebM is more portable.
- `build.py`: generates the standalone presentation. Run `python3 build.py` after editing JSON directly.
- `css/talk.css`: the original presentation styles.
- `theme/spec.json`: the approved palette, roles, grain and marks. Run `node theme/build.mjs` after editing it; it regenerates `js/theme-data.js`, `css/theme.css` and `assets/theme/`. See `docs/palette.md`.

Custom HTML and SVG visuals render inside sandboxed frames; scripts do not execute. Images and videos can use uploaded assets or HTTP(S) URLs. Remote assets still need a network connection.

## Checks

```sh
python3 -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

Tests cover migration, validation, save conflicts and rollback, generated presentation order, asset uploads, local HTTP endpoints, and theme roles and backgrounds (including JS/Python parity). HTTP tests open temporary loopback ports.
