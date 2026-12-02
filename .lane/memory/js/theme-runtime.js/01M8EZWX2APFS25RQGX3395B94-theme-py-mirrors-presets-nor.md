---
id: 01M8EZWX2APFS25RQGX3395B94
anchor: function resolveDeckTheme
created: 2026-11-27T17:12:24Z
norm: '1'
sig: 278d3965c2ef677c
body_hash: 38de8fa61f4faa73
raw_hash: a36ebc3181add832
vouched: 2026-12-02T11:59:51Z
lines: 179-209
---

theme.py mirrors PRESETS, normalizeDeckTheme, resolveDeckTheme and themeVars exactly (tests/test_theme.py compares them via node). deck.theme absent or normalizing to null must leave build.py output byte-identical; editor/presenter must call setActiveTheme() before rendering sections so new cards match the in-place applyDeckTheme() update.
