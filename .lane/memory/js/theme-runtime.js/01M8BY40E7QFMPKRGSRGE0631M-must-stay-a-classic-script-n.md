---
id: 01M8BY40E7QFMPKRGSRGE0631M
anchor: '@file'
created: 2026-11-26T12:43:37Z
norm: '1'
sig: e3b0c44298fc1c14
body_hash: ef3bf19a4aea8b35
raw_hash: 50f235d4b669b8f1
vouched: 2026-11-27T12:08:18Z
lines: 1-101
---

Must stay a classic script (no import/export): the generated index.html loads it from file://, ES modules import it for its side effect, and theme/build.mjs runs it in a Node vm.
