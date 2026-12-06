/* Score storage: an ALL-TIME top 10 and a TODAY top 10 (America/New_York days), in localStorage.
 *
 * Stored shape (config.scores.storageKey):
 *   { allTime: [entry...], daily: { "2026-12-05": [entry...] } }
 *   entry = { id, name, score, at }   (at = ISO date/time)
 * Only today's daily list is kept; older days are deleted on load and on every save.
 * Every read and write is wrapped in try/catch, so a blocked storage just means an empty, unsaved board.
 *
 * Testing another day: open the page with ?today=2026-12-06, or run Scores.setFakeToday('2026-12-06')
 * in the console (Scores.setFakeToday(null) goes back to the real date).
 */
(() => {
  'use strict';
  const S = window.JUNIE_CONFIG.scores;

  let fakeToday = new URLSearchParams(location.search).get('today');
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  if (fakeToday && !DATE_RE.test(fakeToday)) fakeToday = null;

  // Today's date in the booth's time zone, as YYYY-MM-DD.
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: S.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  function today() {
    if (fakeToday) return fakeToday;
    const p = Object.fromEntries(fmt.formatToParts(new Date()).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  }

  // ---------------------------------------------------------------- storage
  const valid = e => e && typeof e.name === 'string' && typeof e.score === 'number' && isFinite(e.score);
  function read() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(S.storageKey)); } catch { /* blocked or corrupt */ }
    const allTime = Array.isArray(data?.allTime) ? data.allTime.filter(valid) : [];
    const day = today();
    const todays = Array.isArray(data?.daily?.[day]) ? data.daily[day].filter(valid) : [];
    return { allTime, daily: { [day]: todays } };   // older days dropped
  }
  function write(data) {
    try { localStorage.setItem(S.storageKey, JSON.stringify(data)); } catch { /* storage blocked: scores live for this page only */ }
  }
  function storageWorks() {
    try { const k = `${S.storageKey}.test`; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch { return false; }
  }
  const storageOK = storageWorks();
  let mem = read();          // what this page has (the only copy when storage is blocked)
  let readAt = performance.now();
  // Storage is re-read at most once a second (the HUD asks for the best score every frame).
  // The day is checked on every call, so the daily board resets right at midnight.
  function load() {
    if (storageOK && performance.now() - readAt > 1000) { mem = read(); readAt = performance.now(); }
    const day = today();
    if (!mem.daily[day]) mem = { allTime: mem.allTime, daily: { [day]: [] } };
    return mem;
  }
  // Prune old days right away.
  write(load());

  const sortTop = list => list.sort((a, b) => b.score - a.score || String(a.at).localeCompare(String(b.at))).slice(0, S.size);
  const fits = (list, score) => score > 0 && (list.length < S.size || score > list[list.length - 1].score);

  // ---------------------------------------------------------------- names
  // Letters, numbers and single spaces; trimmed; at most nameMax characters; empty -> emptyName.
  const NOT_ALLOWED = /[^A-Za-z0-9 ]/g;
  // While typing: no leading spaces, no double spaces, then the length cap (so spaces don't use it up).
  const typed = raw => String(raw || '').replace(NOT_ALLOWED, '').replace(/^ +/, '').replace(/ {2,}/g, ' ').slice(0, S.nameMax);
  function cleanName(raw) {
    const name = typed(raw).replace(/\s+/g, ' ').trim();
    return name || S.emptyName;
  }
  // Public booth filter: lowercase, no spaces, look-alike digits swapped (1 is tried as both i and l),
  // then any blocklisted word anywhere in the name blocks it.
  function isBlocked(raw) {
    const base = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const swap = one => base.replace(/[0-9]/g, d => (d === '1' ? one : S.leet[d] || d));
    return [swap('i'), swap('l')].some(n => S.blocklist.some(w => n.includes(w)));
  }
  function lastName() {
    let n = null;
    try { n = localStorage.getItem(S.lastNameKey); } catch { /* blocked */ }
    return n && cleanName(n) === n && !isBlocked(n) ? n : '';
  }
  let lastNameMem = null;
  function setLastName(n) {
    lastNameMem = n;
    try { localStorage.setItem(S.lastNameKey, n); } catch { /* blocked */ }
  }

  // ---------------------------------------------------------------- public
  let lastId = null;   // the most recent entry saved on this page (highlighted on the boards)

  window.Scores = {
    today,
    setFakeToday(d) { fakeToday = d && DATE_RE.test(d) ? d : null; write(load()); return today(); },

    allTime: () => load().allTime.slice(0, S.size),
    daily: () => { const d = load(); return d.daily[today()].slice(0, S.size); },
    best: () => { const a = load().allTime; return a.length ? a[0].score : 0; },

    // Does this score make either board?
    qualifies(score) {
      const d = load();
      return { allTime: fits(d.allTime, score), daily: fits(d.daily[today()], score) };
    },

    // Saves one score to every board it qualifies for (check isBlocked first: save() doesn't). Returns 1-based ranks (or 0 where it didn't place).
    save(rawName, score) {
      const name = cleanName(rawName);
      const d = load();
      const day = today();
      const entry = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, score, at: new Date().toISOString() };
      const q = { allTime: fits(d.allTime, score), daily: fits(d.daily[day], score) };
      if (q.allTime) d.allTime = sortTop([...d.allTime, entry]);
      if (q.daily) d.daily[day] = sortTop([...d.daily[day], entry]);
      mem = d;
      write(d);
      readAt = performance.now();
      if (name !== S.emptyName) setLastName(name);
      lastId = entry.id;
      const rank = list => list.findIndex(e => e.id === entry.id) + 1;
      return { name, allTimeRank: rank(d.allTime), dailyRank: rank(d.daily[day]) };
    },

    get lastId() { return lastId; },
    lastName: () => lastNameMem || lastName(),
    cleanName,
    typed,
    isBlocked,

    // Booth admin (title screen, hold Shift+R): wipes both boards.
    clearAll() {
      mem = { allTime: [], daily: { [today()]: [] } };
      lastId = null;
      write(mem);
      readAt = performance.now();
    },
  };
})();
