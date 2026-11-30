// Zero-dependency full HSV colour picker popover for the Slide Editor's Colour Scheme panel.
// Replaces native <input type="color"> (which opens macOS's small matte swatch grid in WKWebView) with a
// direct 2D saturation/brightness square, hue slider, live swatch preview, editable #RRGGBB field, and
// optional per-slot Reset action.

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function parseHexInput(raw) {
  let s = String(raw ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(s)) s = s.split('').map((c) => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(s) ? `#${s.toUpperCase()}` : null;
}

export function hexToRgb(hex) {
  const norm = parseHexInput(hex);
  if (!norm) return null;
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16),
  };
}

export function rgbToHex(r, g, b) {
  return '#' + [r, g, b]
    .map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function rgbToHsv(r, g, b) {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function hsvToRgb(h, s, v) {
  const hn = ((h % 360) + 360) % 360;
  const sn = clamp(s, 0, 1);
  const vn = clamp(v, 0, 1);
  const c = vn * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vn - c;
  let r = 0, g = 0, b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

export function hexToHsv(hex) {
  const rgb = hexToRgb(hex);
  return rgb ? rgbToHsv(rgb.r, rgb.g, rgb.b) : { h: 0, s: 0, v: 0 };
}

export function hsvToHex(h, s, v) {
  const { r, g, b } = hsvToRgb(h, s, v);
  return rgbToHex(r, g, b);
}

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c != null));
  return node;
};

export class ColourPicker {
  constructor({ host, onInput, onCommit, onReset, onClose }) {
    this.host = host;
    this.onInput = onInput;
    this.onCommit = onCommit;
    this.onReset = onReset;
    this.onClose = onClose;
    this.target = null;
    this.hsv = { h: 0, s: 0, v: 0 };
    this.dragging = null;
    this.reposition = () => { if (this.isOpen) this.position(); };
    this.build();
    this.host.append(this.root);
    window.addEventListener('resize', this.reposition);
  }

  get isOpen() { return Boolean(this.target) && !this.root.hidden; }
  get targetId() { return this.target?.id ?? null; }
  contains(node) { return this.root.contains(node); }
  currentHex() { return hsvToHex(this.hsv.h, this.hsv.s, this.hsv.v); }

  build() {
    this.titleEl = el('span', { class: 'cp-title' });
    this.resetBtn = el('button', { type: 'button', class: 'cp-reset', hidden: true }, 'Reset');
    this.resetBtn.addEventListener('click', () => {
      if (this.target) this.onReset?.(this.target);
    });

    this.svThumb = el('span', { class: 'cp-thumb', 'aria-hidden': 'true' });
    this.sv = el('div', {
      class: 'cp-sv', tabindex: '0', role: 'slider',
      'aria-label': 'Saturation and brightness', 'aria-valuemin': '0', 'aria-valuemax': '100',
    }, this.svThumb);

    this.hueThumb = el('span', { class: 'cp-hue-thumb', 'aria-hidden': 'true' });
    this.hue = el('div', {
      class: 'cp-hue', tabindex: '0', role: 'slider',
      'aria-label': 'Hue', 'aria-valuemin': '0', 'aria-valuemax': '360',
    }, this.hueThumb);

    this.swatch = el('span', { class: 'cp-swatch', 'aria-hidden': 'true' });
    this.hexInput = el('input', {
      type: 'text', class: 'cp-hex', spellcheck: 'false', autocomplete: 'off',
      maxlength: '7', 'aria-label': 'Hex colour', placeholder: '#RRGGBB',
    });

    this.root = el('div', { class: 'cp-popover', role: 'dialog', 'aria-label': 'Colour picker', hidden: true },
      el('div', { class: 'cp-head' }, this.titleEl, this.resetBtn),
      this.sv,
      this.hue,
      el('div', { class: 'cp-foot' }, this.swatch, this.hexInput),
    );

    this.bindSv();
    this.bindHue();
    this.bindHex();
  }

  bindSv() {
    const pick = (e) => {
      const r = this.sv.getBoundingClientRect();
      if (!r.width || !r.height) return;
      this.hsv.s = clamp((e.clientX - r.left) / r.width, 0, 1);
      this.hsv.v = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
      this.paint();
      this.emitInput();
    };
    this.sv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      this.sv.focus({ preventScroll: true });
      this.sv.setPointerCapture?.(e.pointerId);
      this.dragging = 'sv';
      pick(e);
    });
    this.sv.addEventListener('pointermove', (e) => {
      if (this.dragging !== 'sv') return;
      pick(e);
    });
    const end = (e) => {
      if (this.dragging !== 'sv') return;
      this.dragging = null;
      if (this.sv.hasPointerCapture?.(e.pointerId)) this.sv.releasePointerCapture(e.pointerId);
      this.emitCommit();
    };
    this.sv.addEventListener('pointerup', end);
    this.sv.addEventListener('pointercancel', end);
    this.sv.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.02;
      let changed = false;
      if (e.key === 'ArrowLeft') { this.hsv.s = clamp(this.hsv.s - step, 0, 1); changed = true; }
      else if (e.key === 'ArrowRight') { this.hsv.s = clamp(this.hsv.s + step, 0, 1); changed = true; }
      else if (e.key === 'ArrowUp') { this.hsv.v = clamp(this.hsv.v + step, 0, 1); changed = true; }
      else if (e.key === 'ArrowDown') { this.hsv.v = clamp(this.hsv.v - step, 0, 1); changed = true; }
      if (!changed) return;
      e.preventDefault();
      this.paint();
      this.emitInput();
    });
    this.sv.addEventListener('keyup', (e) => {
      if (/^Arrow(Left|Right|Up|Down)$/.test(e.key)) this.emitCommit();
    });
  }

  bindHue() {
    const pick = (e) => {
      const r = this.hue.getBoundingClientRect();
      if (!r.width) return;
      this.hsv.h = clamp((e.clientX - r.left) / r.width, 0, 1) * 360;
      this.paint();
      this.emitInput();
    };
    this.hue.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      this.hue.focus({ preventScroll: true });
      this.hue.setPointerCapture?.(e.pointerId);
      this.dragging = 'hue';
      pick(e);
    });
    this.hue.addEventListener('pointermove', (e) => {
      if (this.dragging !== 'hue') return;
      pick(e);
    });
    const end = (e) => {
      if (this.dragging !== 'hue') return;
      this.dragging = null;
      if (this.hue.hasPointerCapture?.(e.pointerId)) this.hue.releasePointerCapture(e.pointerId);
      this.emitCommit();
    };
    this.hue.addEventListener('pointerup', end);
    this.hue.addEventListener('pointercancel', end);
    this.hue.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 15 : 3;
      let changed = false;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { this.hsv.h = clamp(this.hsv.h - step, 0, 359); changed = true; }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { this.hsv.h = clamp(this.hsv.h + step, 0, 359); changed = true; }
      else if (e.key === 'Home') { this.hsv.h = 0; changed = true; }
      else if (e.key === 'End') { this.hsv.h = 359; changed = true; }
      if (!changed) return;
      e.preventDefault();
      this.paint();
      this.emitInput();
    });
    this.hue.addEventListener('keyup', (e) => {
      if (/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key)) this.emitCommit();
    });
  }

  bindHex() {
    this.hexInput.addEventListener('input', () => {
      const raw = this.hexInput.value.trim();
      const body = raw.replace(/^#/, '');
      if (/^[0-9a-f]{6}$/i.test(body)) {
        const hex = `#${body.toUpperCase()}`;
        this.hexInput.classList.remove('is-invalid');
        this.setHexInternal(hex, true);
        this.paint({ skipInput: true });
        this.emitInput(hex);
      } else {
        const badChars = body.length > 6 || /[^0-9a-f]/i.test(body) || (raw.indexOf('#') > 0);
        this.hexInput.classList.toggle('is-invalid', badChars);
      }
    });
    this.hexInput.addEventListener('paste', (e) => {
      const pasted = e.clipboardData?.getData('text');
      const hex = parseHexInput(pasted);
      if (!hex) return;
      e.preventDefault();
      this.hexInput.value = hex;
      this.hexInput.classList.remove('is-invalid');
      this.setHexInternal(hex, true);
      this.paint({ skipInput: true });
      this.emitInput(hex);
      this.emitCommit(hex);
    });
    this.hexInput.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const hex = parseHexInput(this.hexInput.value);
      if (hex) {
        this.hexInput.classList.remove('is-invalid');
        this.setHexInternal(hex, true);
        this.paint();
        this.emitInput(hex);
        this.emitCommit(hex);
      } else {
        this.hexInput.classList.add('is-invalid');
      }
    });
    this.hexInput.addEventListener('blur', () => {
      if (!this.isOpen) return;
      const hex = parseHexInput(this.hexInput.value);
      this.hexInput.classList.remove('is-invalid');
      if (hex) {
        this.setHexInternal(hex, true);
        this.paint();
        this.emitInput(hex);
        this.emitCommit(hex);
      } else {
        this.hexInput.value = this.currentHex();
      }
    });
  }

  setHexInternal(hex, preserveHue) {
    const next = hexToHsv(hex);
    if (preserveHue && (next.s === 0 || next.v === 0)) next.h = this.hsv.h;
    this.hsv = next;
  }

  emitInput(hex = this.currentHex()) {
    if (this.target) this.onInput?.(hex, this.target);
  }

  emitCommit(hex = this.currentHex()) {
    if (this.target) this.onCommit?.(hex, this.target);
  }

  open(target) {
    const same = this.target?.id === target.id;
    const prevPanel = this.target?.panel;
    if (prevPanel && prevPanel !== target.panel) prevPanel.removeEventListener('scroll', this.reposition);
    this.target = target;
    if (target.panel && prevPanel !== target.panel) target.panel.addEventListener('scroll', this.reposition, { passive: true });
    this.titleEl.textContent = target.label;
    this.resetBtn.hidden = !target.canReset;
    this.root.setAttribute('aria-label', `${target.label} colour picker`);
    this.setHexInternal(target.hex || '#888888', same);
    this.hexInput.classList.remove('is-invalid');
    this.paint();
    this.root.hidden = false;
    this.position();
    this.sv.focus({ preventScroll: true });
  }

  sync({ hex, canReset }) {
    if (!this.isOpen) return;
    if (canReset != null) {
      this.target.canReset = Boolean(canReset);
      this.resetBtn.hidden = !this.target.canReset;
    }
    if (this.dragging) return;
    const norm = parseHexInput(hex);
    if (!norm) return;
    const typingHex = document.activeElement === this.hexInput;
    if (norm !== this.currentHex()) {
      this.setHexInternal(norm, true);
      this.paint({ skipInput: typingHex });
    }
  }

  close({ refocus = false, cancel = false } = {}) {
    if (!this.isOpen) return;
    if (!cancel && document.activeElement === this.hexInput) {
      const hex = parseHexInput(this.hexInput.value);
      if (hex) {
        this.setHexInternal(hex, true);
        this.emitInput(hex);
        this.emitCommit(hex);
      }
    }
    const target = this.target;
    target?.panel?.removeEventListener('scroll', this.reposition);
    this.target = null;
    this.dragging = null;
    this.root.hidden = true;
    this.hexInput.classList.remove('is-invalid');
    this.onClose?.(target);
    if (refocus && target?.anchor?.isConnected) target.anchor.focus({ preventScroll: true });
  }

  position() {
    if (!this.target?.anchor) return;
    const pad = 8;
    const ar = this.target.anchor.getBoundingClientRect();
    const pr = this.target.panel?.getBoundingClientRect() || ar;
    const w = this.root.offsetWidth || 236;
    const h = this.root.offsetHeight || 266;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left, top;
    if (pr.left - w - pad >= pad) {
      left = pr.left - w - pad;
      top = clamp(ar.top - 16, pad, Math.max(pad, vh - h - pad));
    } else if (pr.right + w + pad <= vw - pad) {
      left = pr.right + pad;
      top = clamp(ar.top - 16, pad, Math.max(pad, vh - h - pad));
    } else {
      left = clamp(ar.left + ar.width / 2 - w / 2, pad, Math.max(pad, vw - w - pad));
      top = ar.bottom + pad + h <= vh - pad ? ar.bottom + pad : Math.max(pad, ar.top - h - pad);
    }
    this.root.style.left = `${Math.round(left)}px`;
    this.root.style.top = `${Math.round(top)}px`;
  }

  paint({ skipInput = false } = {}) {
    const { h, s, v } = this.hsv;
    const hueDeg = ((h % 360) + 360) % 360;
    const hex = this.currentHex();
    const pureHue = `hsl(${hueDeg.toFixed(1)}, 100%, 50%)`;

    this.sv.style.backgroundColor = pureHue;
    this.svThumb.style.left = `${(s * 100).toFixed(2)}%`;
    this.svThumb.style.top = `${((1 - v) * 100).toFixed(2)}%`;
    this.svThumb.style.backgroundColor = hex;
    this.sv.setAttribute('aria-valuenow', String(Math.round(s * 100)));
    this.sv.setAttribute('aria-valuetext', `Saturation ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%, ${hex}`);

    this.hueThumb.style.left = `${((clamp(h, 0, 360) / 360) * 100).toFixed(2)}%`;
    this.hueThumb.style.backgroundColor = pureHue;
    this.hue.setAttribute('aria-valuenow', String(Math.round(hueDeg)));

    this.swatch.style.backgroundColor = hex;
    if (!skipInput) this.hexInput.value = hex;
  }
}
