---
id: 01M8V4CKPDKYBQ9M64F3K2BDP5
anchor: method endElDrag
created: 2026-12-02T10:21:47Z
norm: '1'
sig: 22f19af2b2bc678e
body_hash: 8a0ea06f72e34e55
raw_hash: 2aba4790479e5040
vouched: 2026-12-02T11:59:51Z
lines: 654-678
---

A gesture commits only the style keys it changed: patchStyle rounds on write, so re-writing untouched values (a legacy 3-decimal scale) would silently change them.
