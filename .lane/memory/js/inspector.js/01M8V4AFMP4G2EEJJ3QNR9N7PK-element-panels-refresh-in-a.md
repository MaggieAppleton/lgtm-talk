---
id: 01M8V4AFMP4G2EEJJ3QNR9N7PK
anchor: method refreshElement
created: 2026-12-02T10:20:37Z
norm: '1'
---

Element panels refresh in a microtask after store changes: editor.js registers canvas.render after the Inspector's listener, and computed values must be read from the redrawn DOM.
