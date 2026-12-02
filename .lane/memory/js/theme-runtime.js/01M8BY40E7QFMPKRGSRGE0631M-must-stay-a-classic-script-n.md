---
id: 01M8BY40E7QFMPKRGSRGE0631M
anchor: '@file'
created: 2026-11-26T12:43:37Z
norm: '1'
sig: e3b0c44298fc1c14
body_hash: fc4647ebe28a16b6
raw_hash: ef4fdf3cb1327528
vouched: 2026-12-02T11:59:51Z
lines: 1-101
---

Must stay a classic script (no import/export): the generated index.html loads it from file://, ES modules import it for its side effect, and theme/build.mjs runs it in a Node vm.
