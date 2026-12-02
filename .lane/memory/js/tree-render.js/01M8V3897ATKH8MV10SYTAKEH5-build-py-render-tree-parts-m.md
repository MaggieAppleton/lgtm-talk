---
id: 01M8V3897ATKH8MV10SYTAKEH5
anchor: '@file'
created: 2026-12-02T10:01:56Z
norm: '1'
sig: e3b0c44298fc1c14
body_hash: 5f1379f0a98c0d91
raw_hash: 6ede7ca4a0c3371a
vouched: 2026-12-02T11:59:51Z
lines: 1-163
---

build.py render_tree_parts() mirrors this; tests/test_tree.py compares JS (tests/tree-outline.mjs DOM shim) and Python renders of every real slide after normalising. Bound nodes must reuse the legacy renderer pieces so a converted slide renders exactly as before.
