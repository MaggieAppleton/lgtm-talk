// Unit and store-integration tests for canvas slide copy/paste (js/slide-clipboard.js).
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SlideClipboard,
  hasSelectedText,
  isTypingTarget,
  slideClipboardAction,
} from '../js/slide-clipboard.js';
import { Store, newId } from '../js/store.js';

class MemoryStorage {
  data = new Map();
  get length() { return this.data.size; }
  key(i) { return [...this.data.keys()][i] ?? null; }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
  removeItem(key) { this.data.delete(key); }
}

async function makeStore(slides) {
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
  const deck = { version: 2, title: 'Test Deck', slides: structuredClone(slides) };
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ deck: structuredClone(deck), revision: 'r0' }),
  });
  const store = new Store();
  await store.load();
  return store;
}

test('isTypingTarget identifies inputs, textareas, selects, and contenteditable elements', () => {
  assert.equal(isTypingTarget({ tagName: 'INPUT', isContentEditable: false }), true);
  assert.equal(isTypingTarget({ tagName: 'TEXTAREA', isContentEditable: false }), true);
  assert.equal(isTypingTarget({ tagName: 'SELECT', isContentEditable: false }), true);
  assert.equal(isTypingTarget({ tagName: 'H2', isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: 'DIV', isContentEditable: false }), false);
  assert.equal(isTypingTarget({ tagName: 'BUTTON', isContentEditable: false }), false);
  assert.equal(isTypingTarget(null), false);
});

test('hasSelectedText detects non-empty selections and ignores empty/missing ones', () => {
  assert.equal(hasSelectedText({ getSelection: () => ({ toString: () => 'hello' }) }), true);
  assert.equal(hasSelectedText({ getSelection: () => ({ toString: () => '' }) }), false);
  assert.equal(hasSelectedText({ getSelection: () => null }), false);
  assert.equal(hasSelectedText(null), false);
});

test('slideClipboardAction supports both Ctrl and Cmd for C/V and respects typing & text selection', () => {
  const viewport = { tagName: 'DIV', isContentEditable: false };
  const input = { tagName: 'INPUT', isContentEditable: false };
  const editable = { tagName: 'DIV', isContentEditable: true };

  // Ctrl+C / Cmd+C and Ctrl+V / Cmd+V (including uppercase with CapsLock)
  assert.equal(slideClipboardAction({ key: 'c', ctrlKey: true, target: viewport }), 'copy');
  assert.equal(slideClipboardAction({ key: 'C', metaKey: true, target: viewport }), 'copy');
  assert.equal(slideClipboardAction({ key: 'v', ctrlKey: true, target: viewport }), 'paste');
  assert.equal(slideClipboardAction({ key: 'V', metaKey: true, target: viewport }), 'paste');

  // Never hijacks inputs or contenteditable elements
  assert.equal(slideClipboardAction({ key: 'c', ctrlKey: true, target: input }), null);
  assert.equal(slideClipboardAction({ key: 'v', metaKey: true, target: input }), null);
  assert.equal(slideClipboardAction({ key: 'c', metaKey: true, target: editable }), null);
  assert.equal(slideClipboardAction({ key: 'v', ctrlKey: true, target: editable }), null);

  // Never hijacks Copy when the user has a non-empty text selection
  assert.equal(slideClipboardAction({ key: 'c', metaKey: true, target: viewport }, { selectedText: true }), null);
  assert.equal(slideClipboardAction({ key: 'c', ctrlKey: true, target: viewport }, { selectedText: true }), null);
  // Paste is still allowed when not typing even if static text happened to be selected
  assert.equal(slideClipboardAction({ key: 'v', ctrlKey: true, target: viewport }, { selectedText: true }), 'paste');

  // Ignores Alt/Shift combos, defaultPrevented, and non-C/V keys
  assert.equal(slideClipboardAction({ key: 'c', metaKey: true, altKey: true, target: viewport }), null);
  assert.equal(slideClipboardAction({ key: 'c', metaKey: true, shiftKey: true, target: viewport }), null);
  assert.equal(slideClipboardAction({ key: 'v', ctrlKey: true, shiftKey: true, target: viewport }), null);
  assert.equal(slideClipboardAction({ key: 'c', ctrlKey: true, defaultPrevented: true, target: viewport }), null);
  assert.equal(slideClipboardAction({ key: 'x', ctrlKey: true, target: viewport }), null);
  assert.equal(slideClipboardAction({ key: 'c', target: viewport }), null);
});

test('SlideClipboard deep-clones on copy and pastes fresh unique copies in place', async () => {
  const store = await makeStore([
    { id: 's-1', kind: 'text', title: 'First', notes: 'n1', boxes: { title: { x: 10, y: 20 } }, style: { align: 'center' } },
    { id: 's-2', kind: 'text', title: 'Second', notes: 'n2' },
    { id: 's-3', kind: 'text', title: 'Third', notes: 'n3' },
  ]);
  const clip = new SlideClipboard();
  assert.equal(clip.hasSlide, false);
  assert.equal(clip.paste({ store, selectedId: 's-1', makeId: newId }), null);

  // Copy slide 1, then mutate slide 1 — clipboard keeps snapshot from copy time
  assert.equal(clip.copy(store.find('s-1')), true);
  assert.equal(clip.hasSlide, true);
  store.change((d) => {
    d.slides[0].title = 'First (edited)';
    d.slides[0].boxes.title.x = 999;
  });

  // Paste after slide 1 -> lands at index 1 with a new unique id
  const pasted1 = clip.paste({ store, selectedId: 's-1', makeId: newId });
  assert.ok(pasted1);
  assert.equal(pasted1.index, 1);
  assert.notEqual(pasted1.slide.id, 's-1');
  assert.equal(pasted1.slide.title, 'First');
  assert.deepEqual(pasted1.slide.boxes, { title: { x: 10, y: 20 } });
  assert.deepEqual(store.slides.map((s) => s.title), ['First (edited)', 'First', 'Second', 'Third']);

  // Pasting again after the newly pasted slide creates a distinct deep clone at index 2
  const pasted2 = clip.paste({ store, selectedId: pasted1.slide.id, makeId: newId });
  assert.equal(pasted2.index, 2);
  assert.notEqual(pasted2.slide.id, pasted1.slide.id);
  assert.notEqual(pasted2.slide.id, 's-1');
  pasted2.slide.boxes.title.x = -50;
  assert.equal(pasted1.slide.boxes.title.x, 10);
  assert.equal(clip.slide.boxes.title.x, 10);

  // Navigating to slide 3 and pasting inserts right after slide 3 (at the end)
  const pasted3 = clip.paste({ store, selectedId: 's-3', makeId: newId });
  assert.equal(pasted3.index, store.slides.length - 1);
  assert.equal(store.slides.at(-1).id, pasted3.slide.id);

  // Pasting with nothing selected appends to the end of d.slides
  const pastedEnd = clip.paste({ store, selectedId: null, makeId: newId });
  assert.equal(pastedEnd.index, store.slides.length - 1);
  assert.equal(store.slides.at(-1).id, pastedEnd.slide.id);

  // Each paste is an undoable step
  const countBeforeUndo = store.slides.length;
  store.undo();
  assert.equal(store.slides.length, countBeforeUndo - 1);
  assert.equal(store.find(pastedEnd.slide.id), undefined);
  clearTimeout(store.timer);
});
