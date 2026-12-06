/* Loads and decodes every image once at startup, before anything is shown,
 * so nothing loads or flickers mid-transition. Also measures each title/UI
 * piece's visible box from its pixels, so re-exported art (e.g. a new
 * c9-logo.png) is cropped correctly without editing config.js.
 *
 * Exposes window.Assets = { ready: Promise, img(key), box(key) }.
 */
(() => {
  'use strict';
  const C = window.JUNIE_CONFIG;
  const list = [];  // { key, src, optional, measure }
  const add = (key, src, opts = {}) => list.push({ key, src, ...opts });

  for (const l of C.background.layers) add(`bg:${l.id}`, `${C.background.art}bg-${l.id}.png?v=${C.background.artVersion || 1}`);
  // Hand-drawn Rainbow Dash scenery (optional: a recoloured copy is generated for any that's missing)
  const RS = C.rainbowDash.scenery;
  for (const id of RS.layers) add(`bgr:${id}`, `${RS.art}bg-${id}.png`, { optional: true });
  for (const p of C.title.pieces) if (!p.layered) add(`title:${p.id}`, `${C.title.art}${p.id}.png`, { measure: true });
  for (const part of Object.values(C.junieTitle.parts)) add(`junieTitle:${part.file}`, `${C.junieTitle.art}${part.file}.png`);
  // ?v= so browsers that cached the old (differently sized) Junie art fetch the new files.
  for (const n of C.player.layers) add(`player:${n}`, `${C.player.art}${n}.png?v=${C.player.artVersion || 1}`);
  for (const n of [C.player.crouch.art, ...Object.values(C.player.crouch.pieces)]) {
    add(`player:${n}`, `${C.player.art}${n}.png?v=${C.player.artVersion || 1}`, { optional: true });
  }
  add(`player:${C.player.fallback}`, `${C.player.art}${C.player.fallback}.png`, { optional: true });
  for (const [k, src] of Object.entries(C.gameOver.art)) add(`ui:${k}`, src, { optional: true, measure: true });
  const O = C.obstacles;
  for (const n of [O.ladybug.file, O.rolypoly.file, O.snail.file, ...O.bee.layers]) add(`ob:${n}`, `${O.art}${n}.png`);
  add(`ob:${O.bee.fallback}`, `${O.art}${O.bee.fallback}.png`, { optional: true });
  add('fx:trail', C.rainbowDash.trail.art);
  add('fx:coin', C.rainbowDash.coins.art, { optional: true });   // placeholder coin is drawn if missing
  add('fx:coinC9', C.rainbowDash.coins.c9.art, { optional: true });   // Cloud 9 coin; placeholder drawn if missing

  const images = {}, boxes = {};

  // Visible (non-transparent) bounding box. Fails quietly when pixels can't be read (file://).
  function measure(img) {
    try {
      const w = img.naturalWidth, h = img.naturalHeight;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, w, h).data;
      let x1 = w, y1 = h, x2 = -1, y2 = -1;
      for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        for (let i = 0; i < w; i++) {
          if (d[row + i * 4 + 3] > 0) { if (i < x1) x1 = i; if (i > x2) x2 = i; if (y < y1) y1 = y; if (y > y2) y2 = y; }
        }
      }
      return x2 >= 0 ? [x1, y1, x2 + 1, y2 + 1] : null;
    } catch { return null; }
  }

  function load(item) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => {
          images[item.key] = img;
          if (item.measure) boxes[item.key] = measure(img);
          resolve();
        });
      };
      img.onerror = () => {
        if (!item.optional) console.error(`Junie Run: missing ${item.src}`);
        resolve();
      };
      img.src = item.src;
    });
  }

  const stage = document.getElementById('stage');
  stage.style.visibility = 'hidden';
  const ready = Promise.all(list.map(load)).then(() => { stage.style.visibility = ''; });

  window.Assets = {
    ready,
    img: key => images[key] || null,
    box: key => boxes[key] || null,
  };
})();
