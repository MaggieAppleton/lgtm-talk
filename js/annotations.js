// Editor feedback: turns an Agentation annotation into a compact record that names the
// slide and the element on it, and syncs those records to server.py (annotations.json).
// Loaded only by the Agentation bundle in editor.html, never by the presentation views.

const API = '/api/annotations';
const round = (n) => Math.round(n * 1e4) / 1e4;
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const attr = (value) => String(value).replace(/["\\]/g, '\\$&');

// The slide element a click landed on: the slide (card data-id), the block the editor
// selects (data-box: title, sub, body, media...) and any diagram slot (data-slot).
export function slideContext(element, deck) {
  const card = element?.closest?.('.card[data-id]');
  if (!card) return {};
  const slideId = card.dataset.id;
  const index = deck?.slides?.findIndex((s) => s.id === slideId) ?? -1;
  const slide = index >= 0 ? deck.slides[index] : null;
  return {
    slideId,
    slideNumber: index >= 0 ? index + 1 : undefined,
    slideTitle: slide?.title || undefined,
    box: element.closest('[data-box]')?.dataset.box,
    slot: element.closest('[data-slot]')?.dataset.slot,
  };
}

// The element a comment hangs on inside a slide card: its diagram slot, else its block.
export function anchorElement(card, { box, slot } = {}) {
  const scope = box ? card?.querySelector?.(`[data-box="${attr(box)}"]`) : card;
  if (!scope) return null;
  if (slot) {
    const found = scope.querySelector?.(`[data-slot="${attr(slot)}"]`);
    if (found) return found;
  }
  return box ? scope : null;
}

const surfaceOf = (card) => card?.querySelector?.('.card-surface')?.getBoundingClientRect();

// Where on its slide a comment sits, as fractions that don't change when the canvas pans
// or zooms: of its element's box (ex, ey) and of the whole slide (x, y). Screen rects are
// all scaled alike, so their ratios hold at any zoom.
export function anchorFor(card, context, point) {
  const s = surfaceOf(card);
  if (!s?.width || !s?.height || !point) return undefined;
  const anchor = { x: round(clamp01((point.x - s.left) / s.width)), y: round(clamp01((point.y - s.top) / s.height)) };
  const r = anchorElement(card, context)?.getBoundingClientRect();
  if (r?.width && r?.height) {
    anchor.ex = round(clamp01((point.x - r.left) / r.width));
    anchor.ey = round(clamp01((point.y - r.top) / r.height));
  }
  return anchor;
}

// A comment's marker position on its slide (fractions of the slide), following its element
// if the block has moved since; older records without an anchor sit at their block's corner.
export function pinPosition(record, card) {
  const a = record.anchor || {};
  const s = surfaceOf(card);
  const target = anchorElement(card, record);
  const r = target?.getBoundingClientRect();
  if (s?.width && s?.height && r?.width && r?.height) {
    const ex = a.ex ?? (a.x === undefined ? 0 : null);
    const ey = a.ey ?? (a.y === undefined ? 0 : null);
    if (ex !== null && ey !== null) {
      return { x: clamp01((r.left + ex * r.width - s.left) / s.width), y: clamp01((r.top + ey * r.height - s.top) / s.height) };
    }
  }
  if (a.x !== undefined && a.y !== undefined) return { x: a.x, y: a.y };
  return { x: 0.03, y: 0.05 };
}

// What an agent needs to act on one comment.
export function toRecord(annotation, context = {}) {
  const record = {
    id: annotation.id,
    slideId: context.slideId,
    slideNumber: context.slideNumber,
    slideTitle: context.slideTitle,
    box: context.box,
    slot: context.slot,
    anchor: context.anchor,
    element: annotation.element,
    elementPath: annotation.elementPath,
    comment: annotation.comment,
    selectedText: annotation.selectedText,
    nearbyText: annotation.nearbyText,
    timestamp: annotation.timestamp,
  };
  for (const key of Object.keys(record)) if (record[key] === undefined || record[key] === '') delete record[key];
  return record;
}

// The page element an annotation was made on: the topmost non-toolbar element at the
// centre of its bounding box (the layout hasn't moved while its popup was open).
export function elementAt(annotation, { doc = globalThis.document, skip = () => false } = {}) {
  const b = annotation.boundingBox;
  if (!b || !doc?.elementsFromPoint) return null;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2 - (annotation.isFixed ? 0 : (doc.defaultView?.scrollY || 0));
  return doc.elementsFromPoint(x, y).find((el) => !skip(el)) || null;
}

const CONTEXT_KEYS = ['slideId', 'slideNumber', 'slideTitle', 'box', 'slot', 'anchor'];

export class AnnotationSync {
  // locate: annotation -> { element, point } it was made on (point in viewport pixels).
  // onChange: the saved records, whenever they change. onUnanchored: a comment made off
  // any slide, which is never saved.
  constructor({ fetch = (...args) => globalThis.fetch(...args), locate = () => null, deck = () => null,
    onChange = () => {}, onUnanchored = () => {}, onError = () => {} } = {}) {
    this.fetch = fetch;
    this.locate = locate;
    this.deck = deck;
    this.onChange = onChange;
    this.onUnanchored = onUnanchored;
    this.onError = onError;
    this.contexts = new Map(); // annotation id -> slide context
    this.records = [];
  }

  async load() {
    return this.accept(await this.request('GET', API));
  }

  accept(data) {
    this.records = data?.annotations || [];
    for (const r of this.records) {
      this.contexts.set(r.id, Object.fromEntries(CONTEXT_KEYS.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])));
    }
    this.onChange(this.records);
    return data;
  }

  contextFor(annotation) {
    const known = this.contexts.get(annotation.id);
    if (known?.slideId) return known;
    const { element, point } = this.locate(annotation) || {};
    const context = slideContext(element, this.deck());
    if (!context.slideId) return null;
    context.anchor = anchorFor(element.closest('.card[data-id]'), context, point);
    this.contexts.set(annotation.id, context);
    return context;
  }

  async save(annotations) {
    const records = [];
    for (const a of annotations) {
      const context = this.contextFor(a);
      if (context) records.push(toRecord(a, context));
      else this.onUnanchored(a);
    }
    if (!records.length) return { annotations: this.records };
    return this.accept(await this.request('POST', API, { annotations: records }));
  }

  // A saved record edited outside Agentation (the slide marker's own editor).
  async update(record) {
    return this.accept(await this.request('POST', API, { annotations: [record] }));
  }

  async remove(annotation) {
    this.contexts.delete(annotation.id);
    return this.accept(await this.request('DELETE', `${API}/${encodeURIComponent(annotation.id)}`));
  }

  async clear() {
    this.contexts.clear();
    return this.accept(await this.request('DELETE', API));
  }

  async request(method, url, body) {
    try {
      const response = await this.fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Annotations ${method} failed (${response.status})`);
      return data;
    } catch (error) {
      this.onError(error);
      throw error;
    }
  }
}
