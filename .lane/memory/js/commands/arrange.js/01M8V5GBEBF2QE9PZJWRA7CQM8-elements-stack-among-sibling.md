---
id: 01M8V5GBEBF2QE9PZJWRA7CQM8
anchor: '@file'
created: 2026-12-02T10:41:18Z
norm: '1'
---

Elements stack among siblings only. Absolute siblings with no z reorder in the tree (document slots of in-flow siblings never change); everything else gets z. Paint order is (layer, document order) with in-flow non-positioned at -0.5, so z 0 already lifts an in-flow node. Send to back drops a selected node's own z when that suffices.
