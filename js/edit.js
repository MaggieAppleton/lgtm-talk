// The only way the editor's UI writes a slide's element tree. A slide that has never been edited with a v2 tool has
// no tree: its first edit converts it (materialize) inside the same store.change(), so one undo restores the legacy
// slide. Selecting never writes anything.

import { isTreeSlide, materialize, findNode, patchNodeStyle } from './tree.js';

/**
 * Run fn(tree, slide) on a slide's tree inside one store.change(). `key` coalesces a gesture (see nodeKey).
 * Returns true when the deck changed. A slide that can't convert is left alone (returns false).
 */
export function editTree(store, slideId, fn, { key = null, detail = {} } = {}) {
  let failed = null;
  const changed = store.change((deck) => {
    const slide = deck.slides.find((s) => s.id === slideId);
    if (!slide) return;
    // Convert a copy first, so a slide that can't convert is never half-changed.
    if (!isTreeSlide(slide)) {
      const probe = structuredClone(slide);
      try { materialize(probe); } catch (err) { failed = err; return; }
      materialize(slide);
    }
    fn(slide.tree, slide);
  }, { key, detail: { ids: [slideId], source: 'tree', ...detail } });
  if (failed) console.warn(`Slide ${slideId} can't be edited as elements:`, failed.message);
  return changed;
}

// The coalescing key for a gesture on some nodes: node:<slideId>:<ids>:<what>.
export const nodeKey = (slideId, ids, what) => `node:${slideId}:${[...ids].sort().join(',')}:${what}`;

/**
 * Patch the style of each node (or the theme star, id 'mark'). `patch` is a style patch, or a function
 * (id, node) => patch for per-node values. Returns true when the deck changed.
 */
export function patchNodes(store, slideId, ids, patch, { key = null, detail = {} } = {}) {
  return editTree(store, slideId, (tree) => {
    for (const id of ids) {
      const p = typeof patch === 'function' ? patch(id) : patch;
      if (!p) continue;
      if (id === 'mark') {
        const mark = { style: tree.mark?.style };
        patchNodeStyle(mark, p);
        if (mark.style) tree.mark = { ...(tree.mark || {}), style: mark.style };
        else if (tree.mark) { delete tree.mark.style; if (!Object.keys(tree.mark).length) delete tree.mark; }
        continue;
      }
      const hit = findNode(tree, id);
      if (hit) patchNodeStyle(hit.node, p);
    }
  }, { key, detail: { nodes: [...ids], ...detail } });
}

// A node's style as stored (or as derived, before the slide converts). 'mark' is the theme star.
export function styleOfNode(tree, id) {
  if (!tree) return {};
  if (id === 'mark') return { ...(tree.mark?.style || {}) };
  return { ...(findNode(tree, id)?.node.style || {}) };
}
