---
id: 01M8EZWX35FB4HHNANJF7NW877
anchor: function cssNumber
created: 2026-11-27T17:12:24Z
norm: '1'
sig: e3fa57186a19bf8a
body_hash: 63280000b853ce97
raw_hash: 79042ea14a7b9dca
lines: 175-178
---

Round half up via Math.floor(v*f+0.5)/f, never Math.round/toFixed: build.py css_number() repeats the same IEEE arithmetic so JS and Python emit identical CSS. Only validated numbers reach --slide-*/--box-* custom properties.
