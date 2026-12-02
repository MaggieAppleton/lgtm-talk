---
id: 01M8V7N96TNA03W5YCP13XQ3ZF
anchor: '@file'
created: 2026-12-02T11:18:56Z
norm: '1'
sig: e3b0c44298fc1c14
body_hash: 604c33553d8646a1
raw_hash: 500aa60d23824537
lines: 1-255
---

Group and ungroup commands register by being imported here (flex.js is loaded at inspector startup via PANEL_FILES); canvas.js has no import for commands/group.js, so removing that import silently drops ⌘G and ⇧⌘G.
