---
id: 01M8V4CKNSY8P0YHVZSA9XK58F
anchor: function editTree
created: 2026-12-02T10:21:47Z
norm: '1'
sig: fde6c7b257c0e8d2
body_hash: 8f6e233e733bd247
raw_hash: beeb27852bd066e4
lines: 11-26
---

The only UI write path for trees. Materializes inside the same store.change as the edit (one undo restores the legacy slide), probing on a clone first so an unconvertible slide is never half-changed. Selecting must never call it.
