// In-memory slide clipboard and keyboard copy/paste gating for the editor canvas.

export function isTypingTarget(el) {
  return Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
}

export function hasSelectedText(win = globalThis.window) {
  return Boolean(win?.getSelection?.()?.toString());
}

/**
 * Decide whether a keydown event should trigger slide copy or paste.
 * Accepts both Ctrl+C/V and Cmd+C/V, while never hijacking text inputs,
 * contenteditable fields, or non-empty text selections on copy.
 */
export function slideClipboardAction(e, { typing = isTypingTarget(e?.target), selectedText = false } = {}) {
  if (!e || e.defaultPrevented || typing) return null;
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return null;
  const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
  if (key === 'c') return selectedText ? null : 'copy';
  if (key === 'v') return 'paste';
  return null;
}

export class SlideClipboard {
  constructor() {
    this.slide = null;
  }

  get hasSlide() {
    return this.slide !== null;
  }

  copy(slide) {
    if (!slide) return false;
    this.slide = structuredClone(slide);
    return true;
  }

  clear() {
    this.slide = null;
  }

  /**
   * Insert a fresh deep clone of the copied slide into the deck after `selectedId`
   * (or at the end when nothing is selected). Returns `{ slide, index }` or `null`.
   */
  paste({ store, selectedId = null, makeId }) {
    if (!this.slide || !store?.deck) return null;
    const selectedAt = selectedId ? store.indexOf(selectedId) : -1;
    const index = selectedAt >= 0 ? selectedAt + 1 : store.slides.length;
    const copy = { ...structuredClone(this.slide), id: makeId(store.slides) };
    store.change((d) => { d.slides.splice(index, 0, copy); }, { detail: { ids: [copy.id] } });
    return { slide: copy, index };
  }
}
