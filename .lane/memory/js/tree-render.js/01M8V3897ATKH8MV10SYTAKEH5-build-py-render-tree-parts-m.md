---
id: 01M8V3897ATKH8MV10SYTAKEH5
anchor: '@file'
created: 2026-12-02T10:01:56Z
norm: '1'
---

build.py render_tree_parts() mirrors this; tests/test_tree.py compares JS (tests/tree-outline.mjs DOM shim) and Python renders of every real slide after normalising. Bound nodes must reuse the legacy renderer pieces so a converted slide renders exactly as before.
