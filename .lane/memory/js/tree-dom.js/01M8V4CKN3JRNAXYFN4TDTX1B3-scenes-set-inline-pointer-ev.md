---
id: 01M8V4CKN3JRNAXYFN4TDTX1B3
anchor: function nodeAt
created: 2026-12-02T10:21:47Z
norm: '1'
sig: 42076471f95bd5b8
body_hash: 78d46d6c63fdb490
raw_hash: 96dbdb5aee9a2803
vouched: 2026-12-02T11:11:18Z
lines: 82-112
---

Scenes set inline pointer-events:none on many elements, so element-editor.css forces pointer-events:auto !important on [data-node] up close (hidden copy excluded). Hit testing then skips invisible nodes (opacity 0 carousel items), frames' empty area unless they paint and are under 60% of the slide, and an SVG's empty box unless nothing else is there (diagram overlays sit over text).
