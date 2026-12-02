---
id: 01M8V7N976QC2JYHHV7ZNWJDNB
anchor: function settledEdit
created: 2026-12-02T11:18:56Z
norm: '1'
---

Structural edits must keep every element's rect: measure before, apply, then correct offsets/sizes over passes under one coalesce key, and undo (dropping redo) if anything still moves by more than 1 slide px. Group arrangement is measured from flow rects (without each node's own translate), or children's existing offsets get counted twice.
