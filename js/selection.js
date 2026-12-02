// The selected elements of one slide, up close. Ids are tree node ids (or 'mark' for the theme star) in pick
// order; the primary is the last picked. Selections never span slides. Pure, so it runs in Node.

export class Selection extends EventTarget {
  constructor() {
    super();
    this.slideId = null;
    this.ids = [];
  }

  get primary() { return this.ids.at(-1) ?? null; }
  get size() { return this.ids.length; }
  has(id) { return this.ids.includes(id); }

  set(slideId, ids = []) {
    const next = [...new Set((ids || []).filter(Boolean))];
    if (slideId === this.slideId && next.length === this.ids.length && next.every((id, i) => id === this.ids[i])) return false;
    this.slideId = slideId;
    this.ids = next;
    this.emit();
    return true;
  }

  // Shift+click: add an id (as the new primary) or take it away.
  toggle(id) {
    if (!id) return false;
    return this.set(this.slideId, this.has(id) ? this.ids.filter((x) => x !== id) : [...this.ids, id]);
  }

  clear() { return this.set(this.slideId, []); }

  // Drop ids that no longer exist on the slide (after undo, a repaint or another tab's edit).
  retain(exists) {
    const kept = this.ids.filter(exists);
    return kept.length === this.ids.length ? false : this.set(this.slideId, kept);
  }

  emit() {
    this.dispatchEvent(new CustomEvent('change', { detail: { slideId: this.slideId, ids: [...this.ids] } }));
  }
}
