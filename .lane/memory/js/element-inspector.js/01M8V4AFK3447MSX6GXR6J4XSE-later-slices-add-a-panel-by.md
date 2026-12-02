---
id: 01M8V4AFK3447MSX6GXR6J4XSE
anchor: const PANEL_FILES
created: 2026-12-02T10:20:37Z
norm: '1'
---

Later slices add a panel by creating js/panels/<name>.js that calls registerPanel; the inspector only loads names listed here (flex and list are pre-listed, and a missing file is skipped), so a new panel file outside this list needs one entry added.
