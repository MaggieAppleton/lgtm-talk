// What the canvas draws over the focused slide while elements are selected: a hairline under the pointer, a frame
// with eight handles round the selection (an outline per element when several are picked), the marquee, snap
// guides and a size or angle readout. Rotate zones sit just outside the frame's corners and turn with it. Lives in the card, in slide px; css/element-editor.css keeps it a constant size on
// screen through --z.

import { resizeCursor, rotatedBounds } from './transform.js';

export const HANDLE_NAMES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export const ROTATE_CORNERS = ['nw', 'ne', 'se', 'sw'];
export const CORNER_TURN = { ne: 0, se: 90, sw: 180, nw: 270 };

// A curved double arrow, drawn for the top-right corner and turned by `deg`, outlined so it reads on any slide.
const cursors = new Map();
export function rotateCursor(deg = 0) {
  const a = Math.round((((deg % 360) + 360) % 360) / 5) * 5 % 360;
  if (!cursors.has(a)) {
    const arrow = 'M6.5 6.8 L5 10.2 L8.6 11.4 M5 10.2 A10 10 0 0 1 13.8 19 M10.6 17.4 L13.8 19 L15.2 15.6';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g transform="rotate(${a} 12 12)" fill="none" stroke-linecap="round" stroke-linejoin="round">`
      + `<path d="${arrow}" stroke="#fff" stroke-width="4"/><path d="${arrow}" stroke="#000" stroke-width="1.6"/></g></svg>`;
    cursors.set(a, `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, crosshair`);
  }
  return cursors.get(a);
}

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
    // Under the handles, so the handles win where they overlap.
    this.zones = ROTATE_CORNERS.map((c) => {
      const zone = div(`el-rotate r-${c}`);
      zone.dataset.corner = c;
      this.frame.append(zone);
      return zone;
    });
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
    if (!frame) return;
    this.frame.dataset.kind = kind;
    // Cursors turn with the frame.
    const deg = frame.rotate || 0;
    if (this.turned !== deg) {
      this.turned = deg;
      for (const h of this.frame.querySelectorAll('.el-handle')) h.style.cursor = resizeCursor(h.dataset.handle, deg);
      for (const z of this.zones) z.style.cursor = rotateCursor(CORNER_TURN[z.dataset.corner] + deg);
    }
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

  // A small label under the frame: "320 × 180" while resizing, "30°" while rotating, or nothing.
  setReadout(text, rect) {
    if (!text || !rect) { this.readout.hidden = true; return; }
    this.readout.hidden = false;
    this.readout.textContent = text;
    const box = rotatedBounds(rect);
    Object.assign(this.readout.style, { left: `${box.x + box.w / 2}px`, top: `${box.y + box.h}px` });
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
