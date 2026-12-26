/* ===================================================================================================
 * ENGLISH OS V3.9 — Daily Discovery, phần lõi (Phase 08 · P8-WP2). THUẦN: không DOM, không mạng, không localStorage → test bằng Node.
 *  • Dữ liệu danh sách là KHÔNG TIN CẬY: kiểm lại từng mục (https, tên miền của nguồn đã duyệt, chữ thuần) trước khi dùng.
 *  • Chọn bài bằng luật cố định trên máy người dùng, không AI. Cùng ngày + cùng sở thích + cùng dữ liệu → cùng kết quả.
 *  • Không biết thì null ("Chưa rõ"), không đoán, không ghi 0.
 * =================================================================================================== */
const DailyCore = (() => {
  // Thứ tự = chỉ số chủ đề của V3.6 (disTopics). Hai chủ đề cuối chưa có nguồn tự động (D27).
  const TOPICS = ['marketing', 'technology', 'economy', 'finance', 'design', 'science', 'logistics', 'lifestyle'];
  const AUTO_TOPICS = TOPICS.slice(0, 6);
  const LEVELS = ['easy', 'medium', 'hard'];
  const DAY = 86400000, KEEP_DAYS = 30, LIST_DAYS = 7;
  const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
  const vn = (ms) => new Date(ms + 7 * 3600000).toISOString();
  /** "Ngày Daily": trước giờ nhận (giờ Việt Nam) vẫn là danh sách tối hôm trước. */
  const dayKey = (ms, time) => (vn(ms).slice(11, 16) >= time ? vn(ms).slice(0, 10) : addDays(vn(ms).slice(0, 10), -1));
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

  /** @returns mục đã làm sạch, hoặc null nếu không đáng tin. */
  function cleanItem(x, sources) {
    if (!x || typeof x !== 'object') return null;
    const src = typeof x.source === 'string' && Object.prototype.hasOwnProperty.call(sources, x.source) ? sources[x.source] : null;
    if (!src || !/^[0-9a-f]{16}$/.test(x.id) || !['article', 'audio'].includes(x.kind) || x.language !== 'en') return null;
    if (typeof x.title !== 'string' || typeof x.url !== 'string' || x.url.length > 600) return null;
    const title = x.title.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
    if (title.length < 8 || title.length > 300) return null;
    let u; try { u = new URL(x.url); } catch (_) { return null; }
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !src.domains.includes(u.hostname)) return null;
    if (x.kind === 'article' && !AUTO_TOPICS.includes(x.topic)) return null;
    const pub = typeof x.publishedAt === 'string' && Number.isFinite(Date.parse(x.publishedAt)) ? new Date(x.publishedAt).toISOString() : null;
    const modes = {};
    for (const m of [5, 10, 20]) {
      const f = x.modes && x.modes[m];
      const n = f && num(x.kind === 'audio' ? f.seconds : f.words);
      modes[m] = f && (f.fit === 'full' || f.fit === 'part') && n ? { fit: f.fit, [x.kind === 'audio' ? 'seconds' : 'words']: n } : { fit: 'unknown' };
    }
    // Giữ đúng hình dạng hợp đồng: kết quả được lưu lại rồi đi qua chính hàm này lần nữa khi mở trang (làm sạch hai lần = một lần).
    return { id: x.id, kind: x.kind, topic: x.kind === 'article' ? x.topic : null, language: 'en', title, url: u.href, source: x.source, publishedAt: pub, words: num(x.words), durationSec: num(x.durationSec),
      level: LEVELS.includes(x.level) ? x.level : null, hasTranscript: x.hasTranscript === true, modes, evergreen: x.evergreen === true, expiresAt: isDay(x.expiresAt) ? x.expiresAt : null };
  }
  /** Danh sách một ngày. Sai khung → null; mục hỏng bị bỏ riêng, không kéo sập cả danh sách. */
  function cleanList(raw, sources) {
    if (!raw || raw.schemaVersion !== 1 || !isDay(raw.date) || !Array.isArray(raw.items)) return null;
    const seen = new Set(), items = [];
    for (const x of raw.items.slice(0, 200)) { const i = cleanItem(x, sources); if (i && !seen.has(i.id)) { seen.add(i.id); items.push(i); } }
    return items.length ? { schemaVersion: 1, date: raw.date, items } : null;
  }

  function newState() {
    return { v: 1, prefs: { asked: false, mode: 'auto', topics: [], minutes: 10, level: 'auto', time: '21:30', fetch: true }, day: null, log: {}, seen: {}, saved: {}, weight: {}, feedback: {} };
  }
  const obj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  /** Đọc trạng thái từ localStorage: hỏng hoặc bị sửa tay cũng không làm vỡ trang. */
  function cleanState(raw, sources, day) {
    const s = newState(), r = obj(raw), p = obj(r.prefs);
    if (r.v !== 1) return s;
    s.prefs.asked = p.asked === true; s.prefs.mode = p.mode === 'fav' ? 'fav' : 'auto'; s.prefs.fetch = p.fetch !== false;
    s.prefs.topics = Array.isArray(p.topics) ? TOPICS.filter((t) => p.topics.includes(t)) : [];
    if ([5, 10, 20].includes(p.minutes)) s.prefs.minutes = p.minutes;
    if (LEVELS.includes(p.level)) s.prefs.level = p.level;
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)) s.prefs.time = p.time;
    const from = addDays(day, -KEEP_DAYS);
    for (const [d, t] of Object.entries(obj(r.log))) if (isDay(d) && d >= from && TOPICS.includes(t)) s.log[d] = t;
    const snap = (e) => { const i = cleanItem(obj(e).item, sources); return i && isDay(e.on) ? { item: i, on: e.on } : null; };
    // Đọc/nghe/ẩn: quên sau 30 ngày (F5). Đã lưu: giữ tới khi người dùng bỏ.
    for (const [id, e] of Object.entries(obj(r.seen))) { const c = snap(e); if (c && c.item.id === id && c.on >= from && ['done', 'hidden'].includes(e.how)) s.seen[id] = { ...c, how: e.how }; }
    for (const [id, e] of Object.entries(obj(r.saved))) { const c = snap(e); if (c && c.item.id === id) s.saved[id] = c; }
    for (const t of TOPICS) { const w = obj(r.weight)[t]; if (Number.isFinite(w)) s.weight[t] = Math.max(-2, Math.min(2, w)); }
    for (const [id, f] of Object.entries(obj(r.feedback))) if (/^[0-9a-f]{16}$/.test(id) && ['no', 'ok', 'yes'].includes(f)) s.feedback[id] = f;
    const d = obj(r.day), ids = (a) => (Array.isArray(a) ? a.filter((x) => /^[0-9a-f]{16}$/.test(x)).slice(0, 300) : []);
    const id = (x) => (/^[0-9a-f]{16}$/.test(x) ? x : null);
    if (isDay(d.date) && typeof d.key === 'string') s.day = { date: d.date, key: d.key, article: id(d.article), audio: id(d.audio), swapped: ids(d.swapped) };
    return s;
  }

  /** Gộp danh sách còn hạn (7 ngày) với bộ bền vững. fresh = bài mới; listDate = ngày danh sách mới nhất chứa mục đó. */
  function buildPool(lists, evergreen, day) {
    const byId = new Map(), from = addDays(day, -LIST_DAYS + 1);
    const ok = lists.filter((l) => l.date >= from && l.date <= day).sort((a, b) => b.date.localeCompare(a.date));
    for (const l of ok) for (const i of l.items) if (!byId.has(i.id) && (!i.expiresAt || i.expiresAt >= day)) byId.set(i.id, { ...i, listDate: l.date });
    for (const i of evergreen) if (!byId.has(i.id)) byId.set(i.id, { ...i, evergreen: true, listDate: null });
    return { items: [...byId.values()], latest: ok.length ? ok[0].date : null };
  }
  const activeTopics = (prefs) => { const t = prefs.mode === 'fav' ? prefs.topics.filter((x) => AUTO_TOPICS.includes(x)) : AUTO_TOPICS; return t.length ? t : (prefs.mode === 'fav' && prefs.topics.length ? [] : AUTO_TOPICS); };
  const prefsKey = (p) => [p.mode, p.mode === 'fav' ? p.topics.join('+') : '', p.minutes, p.level].join('|');

  function levelRank(i, want) {
    if (want === 'auto') return 0;
    return i.level ? [0, 1, 3][Math.abs(LEVELS.indexOf(i.level) - LEVELS.indexOf(want))] : 2;
  }
  function order(prefs, day) {
    const rank = (i) => [levelRank(i, prefs.level), i.evergreen ? 1 : 0, { full: 0, part: 1, unknown: 2 }[i.modes[prefs.minutes].fit], i.listDate ? -Date.parse(i.listDate) : 0, i.publishedAt ? -Date.parse(i.publishedAt) : 0, hash(day + i.id)];
    return (a, b) => { const x = rank(a), y = rank(b); for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] - y[k]; return a.id < b.id ? -1 : 1; };
  }
  /** Chọn một mục. null = đã hết bài phù hợp (giao diện phải nói rõ, không lặp âm thầm). */
  function pick(kind, pool, st, day, exclude = []) {
    const p = st.prefs, topics = activeTopics(p), cmp = order(p, day);
    const left = pool.items.filter((i) => i.kind === kind && !exclude.includes(i.id) && !st.seen[i.id]);
    if (kind === 'audio') return left.sort(cmp)[0] || null;
    const best = topics.map((t) => left.filter((i) => i.topic === t).sort(cmp)[0]).filter(Boolean);
    const last = (t) => { const d = Object.keys(st.log).filter((x) => x < day && st.log[x] === t).sort().pop(); return d ? Math.min(7, diffDays(d, day)) : 7; };
    // Hợp mức độ → có bài mới → chủ đề lâu chưa gặp (cộng trừ nhẹ theo phản hồi) → phân định ổn định.
    const score = (i) => [levelRank(i, p.level), i.evergreen ? 1 : 0, -(last(i.topic) + (st.weight[i.topic] || 0)), hash(day + i.topic)];
    return best.sort((a, b) => { const x = score(a), y = score(b); for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; })[0] || null;
  }
  /** Lựa chọn trong ngày: giữ nguyên khi mở lại trang; chọn lại khi đổi ngày, sở thích, danh sách, hoặc bài bị gỡ. */
  function ensureDay(st, pool, day) {
    const key = prefsKey(st.prefs) + '|' + (pool.latest || '-'), has = (id) => pool.items.find((i) => i.id === id) || null;
    if (!st.day || st.day.date !== day || st.day.key !== key) st.day = { date: day, key, article: undefined, audio: undefined, swapped: [] };
    for (const k of ['article', 'audio']) if (st.day[k] === undefined || (st.day[k] && !has(st.day[k]))) { const i = pick(k, pool, st, day, st.day.swapped); st.day[k] = i ? i.id : null; }
    const a = has(st.day.article); if (a) st.log[day] = a.topic;
    return { article: a, audio: has(st.day.audio) };
  }
  function swap(st, pool, day, kind) {
    const cur = st.day[kind]; if (cur && !st.day.swapped.includes(cur)) st.day.swapped.push(cur);
    const i = pick(kind, pool, st, day, st.day.swapped); st.day[kind] = i ? i.id : null; return i;
  }
  /** Xem lại từ đầu: chỉ quên các bài đã lướt qua hôm nay, không quên bài đã đọc hoặc đã ẩn. */
  function restart(st, pool, day, kind) {
    const mine = new Set(pool.items.filter((i) => i.kind === kind).map((i) => i.id));
    st.day.swapped = st.day.swapped.filter((id) => !mine.has(id));
    const i = pick(kind, pool, st, day, st.day.swapped); st.day[kind] = i ? i.id : null; return i;
  }
  const mark = (st, item, how, day) => { if (how) st.seen[item.id] = { item, on: day, how }; else delete st.seen[item.id]; };
  const save = (st, item, on, day) => { if (on) st.saved[item.id] = { item, on: day }; else delete st.saved[item.id]; };
  /** Phản hồi chỉ nghiêng nhẹ tỉ lệ chủ đề (±2), không loại hẳn chủ đề nào. */
  function rate(st, item, v) {
    const val = { no: -1, ok: 0, yes: 1 }, old = st.feedback[item.id], next = old === v ? null : v;
    if (item.topic) st.weight[item.topic] = Math.max(-2, Math.min(2, (st.weight[item.topic] || 0) - (old ? val[old] : 0) + (next ? val[next] : 0)));
    if (next) st.feedback[item.id] = next; else delete st.feedback[item.id];
  }

  /** Bộ nối nguồn thật: file tĩnh công khai. Yêu cầu giống nhau cho mọi người, không kèm sở thích hay định danh. */
  function remoteAdapter({ base, fetchImpl, timeoutMs = 10000, maxBytes = 400000 }) {
    const fail = (code, message) => Object.assign(new Error(message || code), { code });
    async function get(path) {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), timeoutMs);
      try {
        const r = await fetchImpl(base + path, { method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache', redirect: 'error', signal: ac.signal });
        if (!r.ok) throw fail('http', 'HTTP ' + r.status);
        const text = await r.text();
        if (text.length > maxBytes) throw fail('invalid', 'file quá lớn');
        try { return JSON.parse(text); } catch (_) { throw fail('invalid', 'không phải JSON'); }
      } catch (e) { throw e.code && typeof e.code === 'string' ? e : fail(ac.signal.aborted ? 'timeout' : 'offline'); } finally { clearTimeout(t); }
    }
    return { name: 'remote', async load(day) {
      const idx = await get('index.json');
      if (!idx || idx.schemaVersion !== 1 || !Array.isArray(idx.dates)) throw fail('invalid', 'mục lục sai định dạng');
      const want = idx.dates.filter((d) => isDay(d) && d <= day && d > addDays(day, -LIST_DAYS)).sort().slice(-LIST_DAYS);
      // Tải lại cả 7 ngày mỗi lần (mỗi ngày một lần): nguồn bị gỡ ở máy chủ thì cũng biến mất khỏi máy người dùng.
      const got = await Promise.allSettled(want.map((d) => get(`lists/${d}.json`)));
      const ok = got.filter((x) => x.status === 'fulfilled').map((x) => x.value);
      if (want.length && !ok.length) throw got[0].reason;
      return ok;
    } };
  }
  return { TOPICS, AUTO_TOPICS, LEVELS, KEEP_DAYS, LIST_DAYS, isDay, addDays, diffDays, dayKey, cleanItem, cleanList, newState, cleanState, buildPool, activeTopics, prefsKey, pick, ensureDay, swap, restart, mark, save, rate, remoteAdapter };
})();
