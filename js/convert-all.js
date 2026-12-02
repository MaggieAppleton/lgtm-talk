// Convert all slides: give every slide that is still drawn from its fields an element tree, in one undo step.
// Each slide is checked first in the browser: its legacy render and its converted render are drawn offscreen,
// and every element's box and key computed styles must match. A slide that fails the check, or can't convert,
// is skipped and named in the result; it keeps working as before and still converts on its first v2 edit.

import { renderSection, dividerNumbers } from './slides.js';
import { settleMarks } from './theme.js';
import { isTreeSlide, materialize } from './tree.js';

export const TOLERANCE = 0.5; // slide px
const STYLES = ['font-size', 'font-family', 'font-weight', 'color', 'opacity', 'background-color', 'display'];

/** The boxes and key styles of every element in a section, relative to the section, in document order. */
export function measureSection(section) {
  const origin = section.getBoundingClientRect();
  return [...section.querySelectorAll('*')].map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      cls: typeof el.className === 'string' ? el.className : el.getAttribute('class') || '',
      box: [r.left - origin.left, r.top - origin.top, r.width, r.height],
      styles: STYLES.map((p) => cs.getPropertyValue(p)),
    };
  });
}

/** The first difference between two measureSection() lists, as a short reason, or null when they match. */
export function compareMeasures(a, b, tolerance = TOLERANCE) {
  if (a.length !== b.length) return `${b.length} elements instead of ${a.length}`;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    const where = `${x.tag}${x.cls ? `.${x.cls.trim().split(/\s+/)[0]}` : ''}`;
    if (x.tag !== y.tag) return `a ${y.tag} where the slide has a ${x.tag}`;
    const off = Math.max(...x.box.map((v, k) => Math.abs(v - y.box[k])));
    if (off > tolerance) return `${where} moves ${Math.round(off * 10) / 10}px`;
    const s = x.styles.findIndex((v, k) => v !== y.styles[k]);
    if (s >= 0) return `${where} changes ${STYLES[s]}`;
  }
  return null;
}

// An offscreen 1280×720 slide holder, inside the editor so the deck's type tokens apply.
function probeHost(parent) {
  const host = document.createElement('div');
  host.className = 'convert-probe';
  host.setAttribute('aria-hidden', 'true');
  parent.append(host);
  return host;
}

function draw(host, slide, number) {
  const section = renderSection(slide, { number });
  const reveal = document.createElement('div');
  reveal.className = 'reveal';
  const holder = document.createElement('div');
  holder.className = 'slides';
  holder.append(section);
  reveal.append(holder);
  host.replaceChildren(reveal);
  return section;
}

const settled = (section) => Promise.all([...section.querySelectorAll('img')].map((img) => (img.complete ? null
  : Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 2000))]))));

/**
 * Check one slide: null when its converted render matches its legacy render, else the reason it doesn't.
 * `host` is a probeHost(); `number` is its divider number.
 */
export async function checkSlide(slide, host, number) {
  const converted = structuredClone(slide);
  try { materialize(converted); } catch (err) { return `can't convert (${err.message})`; }
  const measure = async (s) => {
    const section = draw(host, s, number);
    await settled(section);
    settleMarks(section);
    return measureSection(section);
  };
  const before = await measure(slide);
  const after = await measure(converted);
  return compareMeasures(before, after);
}

/**
 * Convert every slide that passes checkSlide(), in one store.change() (one undo). `parent` holds the offscreen
 * probe; `progress(done, total)` reports as it goes. Returns { converted: [ids], skipped: [{ id, reason }] }.
 */
export async function convertAll(store, { parent = document.body, progress = () => {} } = {}) {
  const slides = store.slides.filter((s) => !isTreeSlide(s));
  const numbers = dividerNumbers(store.slides);
  const host = probeHost(parent);
  const passed = new Map();
  const skipped = [];
  try {
    for (const [i, slide] of slides.entries()) {
      progress(i, slides.length);
      const snapshot = JSON.stringify(slide);
      const reason = await checkSlide(slide, host, numbers.get(slide.id));
      if (reason) skipped.push({ id: slide.id, reason });
      else passed.set(slide.id, snapshot);
    }
    progress(slides.length, slides.length);
  } finally {
    host.remove();
  }
  const converted = [];
  if (passed.size) {
    store.change((deck) => {
      for (const s of deck.slides) {
        if (!passed.has(s.id) || isTreeSlide(s)) continue;
        // Edited (here or on disk) while the check ran: what was checked isn't what would convert.
        if (JSON.stringify(s) !== passed.get(s.id)) { skipped.push({ id: s.id, reason: 'changed during the check' }); continue; }
        materialize(s);
        converted.push(s.id);
      }
    }, { key: null, detail: { ids: [...passed.keys()], source: 'convert-all' } });
  }
  return { converted, skipped };
}

/** One line for the inspector: what happened. */
export function convertSummary({ converted, skipped }) {
  const n = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  if (!converted.length && !skipped.length) return 'Every slide is already free-form.';
  const head = `Converted ${n(converted.length, 'slide')}.`;
  if (!skipped.length) return head;
  return `${head} Skipped ${skipped.length}: ${skipped.map((s) => `${s.id} (${s.reason})`).join(', ')}.`;
}
