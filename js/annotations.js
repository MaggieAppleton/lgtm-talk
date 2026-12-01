// Editor feedback: turns an Agentation annotation into a compact record that names the
// slide and the element on it, and syncs those records to server.py (annotations.json).
// Loaded only by the Agentation bundle in editor.html, never by the presentation views.

const API = '/api/annotations';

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

// What an agent needs to act on one comment.
export function toRecord(annotation, context = {}) {
  const record = {
    id: annotation.id,
    slideId: context.slideId,
    slideNumber: context.slideNumber,
    slideTitle: context.slideTitle,
    box: context.box,
    slot: context.slot,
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

export class AnnotationSync {
  constructor({ fetch = (...args) => globalThis.fetch(...args), locate = () => null, deck = () => null, onError = () => {} } = {}) {
    this.fetch = fetch;
    this.locate = locate;   // annotation -> element it was made on
    this.deck = deck;       // current deck, for slide numbers and titles
    this.onError = onError;
    this.contexts = new Map(); // annotation id -> slide context
  }

  async load() {
    const records = await this.request('GET', API);
    for (const r of records?.annotations || []) {
      this.contexts.set(r.id, { slideId: r.slideId, slideNumber: r.slideNumber, slideTitle: r.slideTitle, box: r.box, slot: r.slot });
    }
  }

  save(annotations) {
    const records = annotations.map((a) => {
      if (!this.contexts.get(a.id)?.slideId) {
        const context = slideContext(this.locate(a), this.deck());
        if (context.slideId) this.contexts.set(a.id, context);
      }
      return toRecord(a, this.contexts.get(a.id));
    });
    return this.request('POST', API, { annotations: records });
  }

  remove(annotation) {
    this.contexts.delete(annotation.id);
    return this.request('DELETE', `${API}/${encodeURIComponent(annotation.id)}`);
  }

  clear() {
    this.contexts.clear();
    return this.request('DELETE', API);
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
