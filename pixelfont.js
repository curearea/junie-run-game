/* Tiny 5x7 pixel font, drawn with whole-pixel rectangles (no smoothing, no web font).
 * PixelFont.make(text, opts) returns a <canvas> sized in stage px; PixelFont.draw(canvas, text, opts) redraws one.
 *   opts.px      size of one font pixel in stage px (8 = same grid as the art)
 *   opts.color   fill colour
 *   opts.outline outline colour (1 font pixel all round), optional
 *   opts.shadow  drop-shadow colour (1 font pixel down-right), optional
 * Lowercase is drawn as uppercase; unknown characters become '?'.
 */
(() => {
  'use strict';
  const G = {
    A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
    C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
    E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
    G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
    I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
    K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
    M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
    O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
    Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
    S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
    U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
    W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
    Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
    0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
    2: '01110 10001 00001 00010 00100 01000 11111', 3: '11111 00010 00100 00010 00001 10001 01110',
    4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
    6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
    8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
    ' ': '00000 00000 00000 00000 00000 00000 00000', '-': '00000 00000 00000 11111 00000 00000 00000',
    '!': '00100 00100 00100 00100 00100 00000 00100', '?': '01110 10001 00001 00010 00100 00000 00100',
    '#': '01010 01010 11111 01010 11111 01010 01010', '.': '00000 00000 00000 00000 00000 01100 01100',
    ':': '00000 01100 01100 00000 01100 01100 00000', ',': '00000 00000 00000 00000 01100 00100 01000',
    '/': '00001 00001 00010 00100 01000 10000 10000', '<': '00010 00100 01000 10000 01000 00100 00010',
    '>': '01000 00100 00010 00001 00010 00100 01000', "'": '00100 00100 01000 00000 00000 00000 00000',
  };
  const ROWS = {};
  for (const [ch, s] of Object.entries(G)) ROWS[ch] = s.split(' ');
  const glyph = ch => ROWS[ch] || ROWS[ch.toUpperCase()] || ROWS['?'];

  function draw(canvas, text, { px = 6, color = '#2a1a0a', outline = null, shadow = null } = {}) {
    text = String(text);
    const pad = outline ? 1 : 0;
    const cols = Math.max(1, text.length * 6 - 1);
    const w = (cols + pad * 2 + (shadow ? 1 : 0)) * px;
    const h = (7 + pad * 2 + (shadow ? 1 : 0)) * px;
    canvas.width = w; canvas.height = h;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    const pass = (dx, dy, fill) => {
      ctx.fillStyle = fill;
      [...text].forEach((ch, i) => {
        const rows = glyph(ch);
        for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) {
          if (rows[y][x] === '1') ctx.fillRect((pad + i * 6 + x + dx) * px, (pad + y + dy) * px, px, px);
        }
      });
    };
    if (shadow) pass(1, 1, shadow);
    if (outline) for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) pass(dx, dy, outline);
    pass(0, 0, color);
    return canvas;
  }

  function make(text, opts) {
    const c = document.createElement('canvas');
    c.className = 'px-text';
    c.setAttribute('aria-hidden', 'true');
    return draw(c, text, opts);
  }

  window.PixelFont = { make, draw };
})();
