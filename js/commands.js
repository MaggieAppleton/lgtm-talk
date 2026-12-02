// Commands for selected elements up close, and the keys that run them. Later slices add their own
// (arrange, group, lists) with registerCommand rather than editing the canvas.
// ctx: { store, canvas, selection, slide, tree, section }

import { patchNodes, nodeKey, styleOfNode } from './edit.js';
import { findNode } from './tree.js';
import { nodeEl, parentNodeId } from './tree-dom.js';
import { NUDGE, NUDGE_BIG, NUDGE_FINE } from './transform.js';

const registry = new Map();
export const commands = registry;

/**
 * name: unique; keys: ['Mod+Shift+H', 'Alt+ArrowLeft', 'Escape', …] (Mod is ⌘ on a Mac, Ctrl elsewhere);
 * enabled(ctx) decides whether a key press is taken; run(ctx, event) does it.
 */
export function registerCommand(name, { label = name, keys = [], enabled = () => true, run }) {
  registry.set(name, { name, label, keys: keys.map(parseKey), enabled, run });
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

// 'Alt+Mod+]' → { mods: { alt, mod, shift, ctrl }, key, code }
export function parseKey(spec) {
  const parts = spec.split('+');
  // A lone '+' or a trailing '+' is the key itself.
  let key = parts.pop();
  if (key === '' && spec.endsWith('+')) { parts.pop(); key = '+'; }
  const mods = { alt: false, mod: false, shift: false, ctrl: false };
  for (const p of parts) mods[p.toLowerCase()] = true;
  let code = null;
  if (/^[a-z]$/i.test(key)) code = `Key${key.toUpperCase()}`;
  else if (/^[0-9]$/.test(key)) code = `Digit${key}`;
  else if (key === ']') code = 'BracketRight';
  else if (key === '[') code = 'BracketLeft';
  return { spec, mods, key, code };
}

export function keyMatches(k, e, mac = isMac) {
  const mod = mac ? e.metaKey : e.ctrlKey;
  const ctrl = mac ? e.ctrlKey : false;
  if (Boolean(e.altKey) !== k.mods.alt || Boolean(e.shiftKey) !== k.mods.shift || Boolean(mod) !== k.mods.mod || Boolean(ctrl) !== k.mods.ctrl) return false;
  // Letters, digits and brackets match by physical key, so Option and Shift don't change them.
  if (k.code) return e.code === k.code || (!e.code && String(e.key).toLowerCase() === k.key.toLowerCase());
  return e.key === k.key;
}

export function commandForKey(e, ctx, mac = isMac) {
  for (const cmd of registry.values()) {
    if (cmd.keys.some((k) => keyMatches(k, e, mac)) && cmd.enabled(ctx)) return cmd;
  }
  return null;
}

// Run the command bound to a key press; returns true when one ran.
export function runKey(e, ctx, mac = isMac) {
  const cmd = commandForKey(e, ctx, mac);
  if (!cmd) return false;
  e.preventDefault?.();
  cmd.run(ctx, e);
  return true;
}

export function runCommand(name, ctx) {
  const cmd = registry.get(name);
  if (!cmd || !cmd.enabled(ctx)) return false;
  cmd.run(ctx);
  return true;
}

// --- core commands (slice 2) --------------------------------------------------------------------------------------

const selected = (ctx) => Boolean(ctx.slide && ctx.selection?.ids.length);

function nudge(dx, dy) {
  return (ctx) => {
    const { store, slide, selection, tree } = ctx;
    const ids = [...selection.ids];
    patchNodes(store, slide.id, ids, (id) => {
      const st = styleOfNode(tree, id);
      return { x: (st.x || 0) + dx, y: (st.y || 0) + dy };
    }, { key: nodeKey(slide.id, ids, 'nudge') });
  };
}

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
for (const [key, [x, y]] of Object.entries(ARROWS)) {
  const dir = key.slice(5).toLowerCase();
  registerCommand(`nudge-${dir}`, { label: `Nudge ${dir}`, keys: [key], enabled: selected, run: nudge(x * NUDGE, y * NUDGE) });
  registerCommand(`nudge-${dir}-big`, { label: `Nudge ${dir} 16px`, keys: [`Shift+${key}`], enabled: selected, run: nudge(x * NUDGE_BIG, y * NUDGE_BIG) });
  registerCommand(`nudge-${dir}-fine`, { label: `Nudge ${dir} 1px`, keys: [`Alt+${key}`], enabled: selected, run: nudge(x * NUDGE_FINE, y * NUDGE_FINE) });
}

registerCommand('reset-transform', {
  label: 'Reset position, size and rotation',
  keys: ['0'],
  enabled: selected,
  run({ store, slide, selection }) {
    store.breakCoalescing();
    patchNodes(store, slide.id, selection.ids, { x: null, y: null, w: null, h: null, scale: null, rotate: null });
  },
});

registerCommand('toggle-hidden', {
  label: 'Hide or show',
  keys: ['Mod+Shift+H'],
  enabled: (ctx) => selected(ctx) && !ctx.selection.ids.includes('mark'),
  run({ store, slide, selection, tree }) {
    const allHidden = selection.ids.every((id) => styleOfNode(tree, id).display === 'none');
    store.breakCoalescing();
    patchNodes(store, slide.id, selection.ids, { display: allHidden ? null : 'none' });
  },
});

// Escape: the parent frame, then nothing (the editor then leaves the slide).
registerCommand('select-parent', {
  label: 'Select parent',
  keys: ['Escape'],
  enabled: selected,
  run({ selection, section }) {
    const parent = selection.primary === 'mark' ? null : parentNodeId(section, selection.primary);
    selection.set(selection.slideId, parent ? [parent] : []);
  },
});

// Enter: edit text, or step into a frame's first child.
registerCommand('enter', {
  label: 'Edit text or select first child',
  keys: ['Enter'],
  enabled: (ctx) => selected(ctx) && ctx.selection.ids.length === 1,
  run({ canvas, selection, tree, section }) {
    const id = selection.primary;
    if (canvas?.editNode?.(id)) return;
    const node = findNode(tree, id)?.node;
    const first = (node?.children || []).find((c) => nodeEl(section, c.id));
    if (first) selection.set(selection.slideId, [first.id]);
  },
});

// Tab and Shift+Tab: the next or previous sibling that is on the slide.
function stepSibling(dir) {
  return ({ selection, tree, section }) => {
    const id = selection.primary;
    const hit = id === 'mark' ? null : findNode(tree, id);
    if (!hit) return;
    const list = (hit.parent ? hit.parent.children : tree.nodes).filter((n) => nodeEl(section, n.id));
    const i = list.findIndex((n) => n.id === id);
    if (list.length < 2 || i < 0) return;
    selection.set(selection.slideId, [list[(i + dir + list.length) % list.length].id]);
  };
}
registerCommand('next-sibling', { label: 'Select next', keys: ['Tab'], enabled: selected, run: stepSibling(1) });
registerCommand('previous-sibling', { label: 'Select previous', keys: ['Shift+Tab'], enabled: selected, run: stepSibling(-1) });

// Delete never deletes the slide while an element is selected.
registerCommand('delete-guard', { label: 'Delete (nothing yet)', keys: ['Backspace', 'Delete'], enabled: selected, run() {} });
