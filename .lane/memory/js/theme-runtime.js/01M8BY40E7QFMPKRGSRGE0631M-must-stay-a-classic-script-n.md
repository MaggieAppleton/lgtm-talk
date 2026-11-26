---
id: 01M8BY40E7QFMPKRGSRGE0631M
anchor: '@file'
created: 2026-11-26T12:43:37Z
norm: '1'
sig: e3b0c44298fc1c14
body_hash: 7b182b3264498de0
raw_hash: 087c5bb5db2de779
lines: 1-101
---

Must stay a classic script (no import/export): the generated index.html loads it from file://, ES modules import it for its side effect, and theme/build.mjs runs it in a Node vm.
