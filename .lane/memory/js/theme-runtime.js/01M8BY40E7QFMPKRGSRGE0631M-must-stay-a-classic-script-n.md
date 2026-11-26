---
id: 01M8BY40E7QFMPKRGSRGE0631M
anchor: '@file'
created: 2026-11-26T12:43:37Z
norm: '1'
---

Must stay a classic script (no import/export): the generated index.html loads it from file://, ES modules import it for its side effect, and theme/build.mjs runs it in a Node vm.
