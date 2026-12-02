---
id: 01M8V4CKNSY8P0YHVZSA9XK58F
anchor: function editTree
created: 2026-12-02T10:21:47Z
norm: '1'
---

The only UI write path for trees. Materializes inside the same store.change as the edit (one undo restores the legacy slide), probing on a clone first so an unconvertible slide is never half-changed. Selecting must never call it.
