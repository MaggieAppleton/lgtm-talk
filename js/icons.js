// One icon per verb or object, 16px, 1.5px stroke, currentColor.
const PATHS = {
  undo: '<path d="M6 4 3 7l3 3"/><path d="M3 7h6.5a3.5 3.5 0 0 1 0 7H7"/>',
  redo: '<path d="m10 4 3 3-3 3"/><path d="M13 7H6.5a3.5 3.5 0 0 0 0 7H9"/>',
  plus: '<path d="M8 3.5v9M3.5 8h9"/>',
  minus: '<path d="M3.5 8h9"/>',
  duplicate: '<rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.5"/><path d="M10.5 3.5v-.5A1 1 0 0 0 9.5 2h-6A1 1 0 0 0 2.5 3v6a1 1 0 0 0 1 1h.5"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.1a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.1"/>',
  play: '<path d="M5 3.5v9l7.5-4.5z" fill="currentColor" stroke-linejoin="round"/>',
  fit: '<path d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"/>',
  upload: '<path d="M8 10.5V3M5 6l3-3 3 3"/><path d="M3 10.5v1.5a1.5 1.5 0 0 0 1.5 1.5h7A1.5 1.5 0 0 0 13 12v-1.5"/>',
  image: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><circle cx="6" cy="6.5" r="1"/><path d="m3 12 3.5-3.5 2.5 2.5 1.5-1.5L13 12"/>',
  chevron: '<path d="m6 4 4 4-4 4"/>',
  grid: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>',
  notes: '<path d="M3.5 4h9M3.5 7h9M3.5 10h6"/>',
  edit: '<path d="M10.5 3 13 5.5 6 12.5H3.5V10z"/>',
  tune: '<path d="M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6"/><circle cx="10" cy="5" r="1.5"/><circle cx="6" cy="11" r="1.5"/>',
  grain: '<circle cx="4.5" cy="4.5" r="1.15" fill="currentColor" stroke="none"/><circle cx="10.5" cy="3.8" r="0.85" fill="currentColor" stroke="none"/><circle cx="7.6" cy="7.5" r="1.25" fill="currentColor" stroke="none"/><circle cx="12.2" cy="8.2" r="0.95" fill="currentColor" stroke="none"/><circle cx="3.8" cy="10.4" r="0.9" fill="currentColor" stroke="none"/><circle cx="8.4" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12.4" r="0.75" fill="currentColor" stroke="none"/>',
  reset: '<path d="M4 5.5A4.5 4.5 0 1 1 3.5 9"/><path d="M3.5 2.5v3h3"/>',
  morph: '<rect x="2" y="4.5" width="5" height="7" rx="1"/><rect x="9" y="4.5" width="5" height="7" rx="1"/><path d="M7 8h2"/>',
};

export function icon(name) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] || ''}</svg>`;
  return span;
}

const LAYOUT_FRAME = '<rect x="0.75" y="0.75" width="26.5" height="16.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.45"/>';
const LAYOUT_PATHS = {
  stack: `${LAYOUT_FRAME}<rect x="3.5" y="3.2" width="11" height="1.8" rx="0.6" fill="currentColor" opacity="0.85"/><rect x="3.5" y="6.8" width="21" height="7.6" rx="1" fill="currentColor" opacity="0.22"/>`,
  'split-right': `${LAYOUT_FRAME}<rect x="3.5" y="4.5" width="8.5" height="1.6" rx="0.5" fill="currentColor" opacity="0.85"/><rect x="3.5" y="7.8" width="9.5" height="1.2" rx="0.5" fill="currentColor" opacity="0.45"/><rect x="3.5" y="10.4" width="6.5" height="1.2" rx="0.5" fill="currentColor" opacity="0.35"/><rect x="15.5" y="3.2" width="9" height="11.6" rx="1" fill="currentColor" opacity="0.24"/>`,
  'split-left': `${LAYOUT_FRAME}<rect x="3.5" y="3.2" width="9" height="11.6" rx="1" fill="currentColor" opacity="0.24"/><rect x="15" y="4.5" width="8.5" height="1.6" rx="0.5" fill="currentColor" opacity="0.85"/><rect x="15" y="7.8" width="9.5" height="1.2" rx="0.5" fill="currentColor" opacity="0.45"/><rect x="15" y="10.4" width="6.5" height="1.2" rx="0.5" fill="currentColor" opacity="0.35"/>`,
  center: `${LAYOUT_FRAME}<rect x="8.5" y="5.4" width="11" height="1.8" rx="0.6" fill="currentColor" opacity="0.85"/><rect x="6" y="8.8" width="16" height="1.2" rx="0.5" fill="currentColor" opacity="0.45"/><rect x="9.5" y="11.4" width="9" height="1.2" rx="0.5" fill="currentColor" opacity="0.35"/>`,
  'media-only': `${LAYOUT_FRAME}<rect x="4" y="3" width="20" height="12" rx="1.2" fill="currentColor" opacity="0.26"/>`,
  'media-bleed': '<rect x="0.75" y="0.75" width="26.5" height="16.5" rx="2" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.2" stroke-opacity="0.55"/>',
  'media-overlay': '<rect x="0.75" y="0.75" width="26.5" height="16.5" rx="2" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.2" stroke-opacity="0.5"/><rect x="3.5" y="3.5" width="11" height="1.8" rx="0.6" fill="currentColor" opacity="0.9"/><rect x="3.5" y="6.6" width="8" height="1.2" rx="0.5" fill="currentColor" opacity="0.55"/>',
  'two-up': `${LAYOUT_FRAME}<rect x="3.5" y="3" width="10" height="1.5" rx="0.5" fill="currentColor" opacity="0.8"/><rect x="3.5" y="6.2" width="9.8" height="8.4" rx="1" fill="currentColor" opacity="0.24"/><rect x="14.7" y="6.2" width="9.8" height="8.4" rx="1" fill="currentColor" opacity="0.24"/>`,
  cards: `${LAYOUT_FRAME}<rect x="3.5" y="2.8" width="9" height="1.5" rx="0.5" fill="currentColor" opacity="0.85"/><rect x="3.5" y="5.8" width="6" height="3.8" rx="0.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.7"/><rect x="11" y="5.8" width="6" height="3.8" rx="0.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.7"/><rect x="18.5" y="5.8" width="6" height="3.8" rx="0.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.7"/><rect x="3.5" y="10.8" width="6" height="3.8" rx="0.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.7"/><rect x="11" y="10.8" width="6" height="3.8" rx="0.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.7"/><rect x="18.5" y="10.8" width="6" height="3.8" rx="0.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="0.9" stroke-opacity="0.7"/>`,
};

export function layoutIcon(name) {
  const span = document.createElement('span');
  span.className = 'layout-icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 28 18" width="28" height="18" fill="none">${LAYOUT_PATHS[name] || ''}</svg>`;
  return span;
}
