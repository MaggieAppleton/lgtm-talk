---
id: 01M8V4CKNDEREWMAQ9C3DHRAKW
anchor: function applyNodeCss
created: 2026-12-02T10:21:47Z
norm: '1'
sig: 86a64f35e33639a8
body_hash: 9e7c30d7cfc45375
raw_hash: 33b9e3de11c0732b
lines: 237-256
---

Live preview must end up exactly as the renderer would draw the new style: it restores the node's authored css values for every property the old style touched, then applies the new nodeCss. Pass the node as rendered, or authored values are lost.
