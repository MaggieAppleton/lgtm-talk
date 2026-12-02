---
id: 01M8V4CKPDKYBQ9M64F3K2BDP5
anchor: method endElDrag
created: 2026-12-02T10:21:47Z
norm: '1'
---

A gesture commits only the style keys it changed: patchStyle rounds on write, so re-writing untouched values (a legacy 3-decimal scale) would silently change them.
