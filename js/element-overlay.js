// What the canvas draws over the focused slide while elements are selected: a hairline under the pointer, a frame
// with eight handles round the selection (an outline per element when several are picked), the marquee, snap
// guides and a size readout. Lives in the card, in slide px; css/element-editor.css keeps it a constant size on
// screen through --z.

export const HANDLE_NAMES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

const div = (cls) => {
  const el = document.createElement('div');
  el.className = cls;
  return el;
};

const place = (el, r) => {
  if (!r) { el.hidden = true; return; }
  el.hidden = false;
  Object.assign(el.style, {
    left: `${r.x}px`, top: `${r.y}px`, width: `${Math.max(0, r.w)}px`, height: `${Math.max(0, r.h)}px`,
    rotate: r.rotate ? `${r.rotate}deg` : '',
  });
};

export class ElementOverlay {
  constructor() {
    this.root = div('el-overlay');
    this.root.setAttribute('aria-hidden', 'true');
    this.hover = div('el-hover');
    this.outlines = div('el-outlines');
    this.frame = div('el-frame');
    for (const h of HANDLE_NAMES) {
      const handle = div(`el-handle h-${h}`);
      handle.dataset.handle = h;
      this.frame.append(handle);
    }
    this.marquee = div('el-marquee');
    this.guides = div('el-guides');
    this.readout = div('el-readout');
    this.root.append(this.hover, this.outlines, this.frame, this.marquee, this.guides, this.readout);
    for (const el of [this.hover, this.frame, this.marquee, this.readout]) el.hidden = true;
  }

  attach(parent) {
    if (this.root.parentNode !== parent) parent.append(this.root);
  }

  detach() { this.root.remove(); }

  setHover(rect) { place(this.hover, rect); }

  /**
   * rects: the selected nodes' rects; frame: the rect the handles sit on (the node, or the union of several);
   * kind: 'text' | 'box' | 'mark' | 'multi' decides which handles show.
   */
  setSelection(rects, frame, kind) {
    this.outlines.replaceChildren(...(rects.length > 1 ? rects.map((r) => { const o = div('el-outline'); place(o, r); return o; }) : []));
    place(this.frame, frame);
    if (frame) this.frame.dataset.kind = kind;
  }

  setActive(on) { this.root.classList.toggle('is-active', Boolean(on)); }

  setMarquee(rect) { place(this.marquee, rect); }

  // Guides: [{ axis: 'x' | 'y', at, lo, hi }]; lo and hi null span the slide.
  setGuides(guides = []) {
    this.guides.replaceChildren(...guides.map((g) => {
      const line = div(`el-guide ${g.axis}`);
      if (g.axis === 'x') Object.assign(line.style, { left: `${g.at}px`, top: g.lo == null ? '0px' : `${g.lo}px`, height: g.lo == null ? '100%' : `${g.hi - g.lo}px` });
      else Object.assign(line.style, { top: `${g.at}px`, left: g.lo == null ? '0px' : `${g.lo}px`, width: g.lo == null ? '100%' : `${g.hi - g.lo}px` });
      return line;
    }));
  }

  // A small label under the frame: "320 × 180" while resizing, or nothing.
  setReadout(text, rect) {
    if (!text || !rect) { this.readout.hidden = true; return; }
    this.readout.hidden = false;
    this.readout.textContent = text;
    Object.assign(this.readout.style, { left: `${rect.x + rect.w / 2}px`, top: `${rect.y + rect.h}px` });
  }

  clear() {
    this.setHover(null);
    this.setSelection([], null);
    this.setMarquee(null);
    this.setGuides([]);
    this.setReadout(null);
    this.setActive(false);
  }
}
