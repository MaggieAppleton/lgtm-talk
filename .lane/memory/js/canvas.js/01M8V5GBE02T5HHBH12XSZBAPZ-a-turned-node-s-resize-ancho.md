---
id: 01M8V5GBE02T5HHBH12XSZBAPZ
anchor: method elDragMove
created: 2026-12-02T10:41:18Z
norm: '1'
---

A turned node's resize anchor comes from the start rect (rotatedPoint(start, …)), never the new rect: the renderer turns the new rect about its own centre, so the new rect's corner drifts.
