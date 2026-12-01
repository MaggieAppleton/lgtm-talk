// Numbered comment markers drawn inside each slide card, so they pan, zoom and reorder
// with the canvas. Agentation's own markers sit in viewport space and can't follow the
// canvas transform, so the editor hides them and shows these instead (from annotations.json).
// Loaded only by the Agentation bundle in editor.html.
import { pinPosition } from './annotations.js';

// Agentation skips its own markers when picking; these share the attribute so a click on
// one opens it rather than starting a new comment.
const MARKER = 'data-annotation-marker';

export class AnnotationPins {
  constructor(viewport, { onSave, onDelete }) {
    this.viewport = viewport;
    this.onSave = onSave;
    this.onDelete = onDelete;
    this.records = [];
    this.frame = 0;
    this.popover = null;
    new MutationObserver((list) => {
      if (list.some((m) => !m.target.closest?.('.note-pins') && !(m.type === 'attributes' && m.target.matches?.('.world, .card')))) this.schedule();
    }).observe(viewport, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    addEventListener('resize', () => this.schedule());
  }

  set(records) {
    this.records = records;
    this.schedule();
  }

  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); });
  }

  render() {
    const bySlide = new Map();
    this.records.forEach((r, i) => {
      if (!r.slideId) return;
      if (!bySlide.has(r.slideId)) bySlide.set(r.slideId, []);
      bySlide.get(r.slideId).push([r, i + 1]);
    });
    for (const card of this.viewport.querySelectorAll('.card[data-id]')) {
      const items = bySlide.get(card.dataset.id) || [];
      let layer = card.querySelector(':scope > .note-pins');
      if (!items.length) { layer?.remove(); continue; }
      if (!layer) {
        layer = document.createElement('div');
        layer.className = 'note-pins';
        layer.setAttribute(MARKER, '');
        card.append(layer);
      }
      const pins = items.map(([record, number]) => this.pin(layer, card, record, number));
      for (const old of layer.children) if (!pins.includes(old)) old.remove();
    }
  }

  pin(layer, card, record, number) {
    let pin = [...layer.children].find((p) => p.dataset.noteId === record.id);
    if (!pin) {
      pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'note-pin';
      pin.dataset.noteId = record.id;
      pin.setAttribute(MARKER, '');
      pin.addEventListener('pointerdown', (e) => e.stopPropagation());
      pin.addEventListener('dblclick', (e) => e.stopPropagation());
      pin.addEventListener('click', (e) => { e.stopPropagation(); this.open(pin.dataset.noteId, pin); });
    }
    const { x, y } = pinPosition(record, card);
    pin.style.left = `${x * 100}%`;
    pin.style.top = `${y * 100}%`;
    pin.textContent = String(number);
    pin.title = record.comment || '';
    pin.setAttribute('aria-label', `Comment ${number}: ${record.comment || ''}`);
    if (pin.parentNode !== layer) layer.append(pin);
    return pin;
  }

  // A small editor beside the marker: change the comment, or delete it.
  open(id, pin) {
    this.close();
    const record = this.records.find((r) => r.id === id);
    if (!record) return;
    const box = document.createElement('div');
    box.className = 'note-popover';
    box.setAttribute(MARKER, '');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Comment');
    const text = document.createElement('textarea');
    text.value = record.comment || '';
    text.rows = 3;
    const actions = document.createElement('div');
    actions.className = 'note-actions';
    const del = button('Delete', 'link-btn', () => { this.close(); this.onDelete(record); });
    const save = button('Save', 'btn primary', () => {
      const comment = text.value.trim();
      this.close();
      if (comment && comment !== record.comment) this.onSave({ ...record, comment });
    });
    actions.append(del, save);
    box.append(text, actions);
    document.body.append(box);
    const r = pin.getBoundingClientRect();
    const left = Math.min(innerWidth - box.offsetWidth - 12, Math.max(12, r.left + r.width / 2 - box.offsetWidth / 2));
    const below = r.bottom + 8 + box.offsetHeight < innerHeight - 12;
    box.style.left = `${left}px`;
    box.style.top = `${below ? r.bottom + 8 : r.top - 8 - box.offsetHeight}px`;
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);

    const outside = (e) => { if (!box.contains(e.target) && e.target !== pin) this.close(); };
    const keys = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.close(); }
      else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save.click(); }
    };
    const moved = () => this.close();
    box.addEventListener('keydown', keys);
    addEventListener('pointerdown', outside, true);
    this.viewport.addEventListener('wheel', moved, { passive: true });
    this.popover = { box, cleanup: () => {
      removeEventListener('pointerdown', outside, true);
      this.viewport.removeEventListener('wheel', moved);
    } };
  }

  close() {
    if (!this.popover) return;
    this.popover.cleanup();
    this.popover.box.remove();
    this.popover = null;
  }
}

function button(label, className, run) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = label;
  b.addEventListener('click', run);
  return b;
}
