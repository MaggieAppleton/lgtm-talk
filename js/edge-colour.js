// "Match image": the dominant colour along an image's outer edge, so a slide's ground can continue the picture.
// dominantEdgeColour() is pure (tests/edge-colour.test.mjs); sampleImageEdge() loads and draws in the browser.

const SAMPLE = 96;  // longest side, in px, of the downscaled copy we read
const RING = 2;     // edge band width, in sampled px

// RGBA pixels -> '#rrggbb' of the most common edge colour (4-bit buckets per channel, averaged), or null when the
// edge is transparent.
export function dominantEdgeColour(data, w, h, ring = RING) {
  const buckets = new Map();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= ring && y >= ring && x < w - ring && y < h - ring) continue;
      const i = (y * w + x) * 4;
      if (data[i + 3] < 128) continue;
      const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
      const b = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
      b.n++; b.r += data[i]; b.g += data[i + 1]; b.b += data[i + 2];
      buckets.set(key, b);
    }
  }
  let best = null;
  for (const b of buckets.values()) if (!best || b.n > best.n) best = b;
  if (!best) return null;
  const hex = (v) => Math.round(v / best.n).toString(16).padStart(2, '0');
  return `#${hex(best.r)}${hex(best.g)}${hex(best.b)}`;
}

export function sampleImageEdge(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onerror = () => reject(new Error('Couldn’t read this image. Images from other sites may block it.'));
    img.onload = () => {
      try {
        const k = Math.min(1, SAMPLE / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * k));
        const h = Math.max(1, Math.round(img.naturalHeight * k));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const colour = dominantEdgeColour(ctx.getImageData(0, 0, w, h).data, w, h);
        if (colour) resolve(colour);
        else reject(new Error('The image’s edge is transparent, so there’s no colour to match.'));
      } catch {
        // A tainted canvas (cross-origin image without CORS) throws a SecurityError on getImageData.
        reject(new Error('This image’s site doesn’t allow reading its colours. Upload a copy instead.'));
      }
    };
    img.src = src;
  });
}
