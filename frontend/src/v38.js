/* ===================================================================================================
 * ENGLISH OS V3.8 — Connected Dashboard (Phase 6C · WP8). Lớp bổ sung trên V3.6 + lớp kết nối V3.7 (connected.js, không đổi).
 *  • CHỈ ĐỌC: các trang Kho tri thức / Ôn tập / Tiến độ / Lịch sử chỉ gọi GET. Thêm, sửa, xoá kiến thức và phiên ôn chạy trong
 *    extension LAC Copilot (ghi từ web thuộc WP9, chưa làm). Trang "Tài khoản & đồng bộ" của V3.7 giữ nguyên chức năng của nó.
 *  • Không bao giờ hiển thị dữ liệu mẫu như dữ liệu thật: khi đã đăng nhập (Connected Mode) các trang trên chỉ dùng dữ liệu máy chủ;
 *    phần nào của V3.6 vẫn là mẫu/concept đều mang nhãn nguồn dữ liệu (v38Src).
 *  • Không tự tính SRS: lịch ôn, nhóm và hạn đến từ GET /v1/knowledge/progress và /due (máy chủ phát lại nhật ký ôn, SRS v2).
 *  • Chưa có dữ liệu → "—" / "Chưa có dữ liệu", KHÔNG hiển thị 0 thay cho "không biết". Không phần trăm năng lực, không điểm TOEIC.
 *  • Vá lỗi kế thừa V3.6 ở lớp này (không sửa V3.6): IDA-07-001 (liên kết Daily Discovery), IDA-07-002 (LAC bấm lần hai),
 *    IDA-07-004 (store() khi localStorage đầy — phần thay thế trong build-v38.mjs + thông báo ở đây), IDA-07-003 (phím tắt bỏ qua
 *    ô nhập và vùng contentEditable; không dùng thuật toán SRS của prototype).
 * =================================================================================================== */
const V38 = {
  proto: {},                   // trang nào người dùng chủ động mở bản mẫu V3.6 (có nhãn DỮ LIỆU MINH HOẠ)
  bank: { q: '', group: 'all', status: 'all', sort: 'new', show: 60 },
  modal: null, returnFocus: null, storageWarned: false, seq: 0,
  acct: null, epoch: 0, tz: null, // WP8-QA-F01/F03: tài khoản đang hiển thị, thế hệ (tăng khi đổi tài khoản), múi giờ hồ sơ
  CAP: 2000,                   // số mục kho tải tự động mỗi lượt (có nút "Tải thêm")
};
const V38_GROUPS = [
  ['vocabulary', 'Từ vựng', ['vocabulary', 'paraphrase'], '#e3edff'], ['grammar', 'Ngữ pháp', ['grammar'], '#e0f3e9'],
  ['collocation', 'Collocation', ['collocation'], '#e1f3ee'], ['phrasalVerb', 'Phrasal verb', ['phrasalVerb'], '#fff0cb'],
  ['idiom', 'Idiom', ['idiom'], '#ffe5df'], ['tip', 'Mẹo TOEIC', ['tip'], '#eee5ff'], ['errorPattern', 'Lỗi thường gặp', ['errorPattern'], '#fde3d6'],
  ['personalNote', 'Ghi chú cá nhân', ['personalNote'], '#e8ebf7'], ['insight', 'Nhận xét học tập', ['insight'], '#f9e6ef'],
];
const V38_STATE = {
  overdue: ['Quá hạn', 'due'], dueToday: ['Đến hạn hôm nay', 'due'], new: ['Mới', 'new'], consolidate: ['Cần củng cố', 'weak'],
  mastered: ['Đã vững', 'ok'], upcoming: ['Đang ôn', 'ok'], incomplete: ['Chờ bổ sung', 'todo'], note: ['Không ôn', ''], archived: ['Lưu trữ', ''],
};
const V38_ORIGIN = { user: 'Bạn tự lưu', rules: 'Gợi ý theo luật đã duyệt', import: 'Nhập từ file' };
const V38_REST = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';

/* ---------- tiện ích ---------- */
const v38Live = () => !!(EOSC.cfg() && EOSC.signedIn());
const v38Fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const v38Num = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('vi-VN'));
const v38GroupOf = (type) => V38_GROUPS.find((g) => g[2].includes(type)) || ['other', type, [type], '#eef0f4'];
/* WP8-QA-F03: ngày/giờ hiển thị theo MÚI GIỜ HỒ SƠ (giống "hôm nay" của máy chủ), không theo giờ trình duyệt. V38.tz lấy từ
   /v1/knowledge/progress, /v1/analytics/* hoặc /v1/me; múi giờ không hợp lệ → bỏ qua (dùng giờ trình duyệt). */
function v38SetTz(tz) {
  if (typeof tz !== 'string' || !tz || tz === V38.tz) return;
  try { new Intl.DateTimeFormat('vi-VN', { timeZone: tz }); V38.tz = tz; } catch (_) { /* múi giờ lạ → giữ nguyên */ }
}
const v38TzOpt = (o) => (V38.tz ? { ...o, timeZone: V38.tz } : o);
function v38Day(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return '—';
  return new Date(Number(ms)).toLocaleDateString('vi-VN', v38TzOpt({ day: '2-digit', month: '2-digit', year: 'numeric' }));
}
function v38When(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return '—';
  return new Date(Number(ms)).toLocaleString('vi-VN', v38TzOpt({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }));
}
const v38Clock = (ms) => new Date(Number(ms)).toLocaleTimeString('vi-VN', v38TzOpt({ hour: '2-digit', minute: '2-digit' }));
/* WP8-QA-F05: số từ máy chủ dùng trong thuộc tính / style / SVG luôn ép kiểu số (không nội suy chuỗi thô). */
const v38N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
/* WP8-QA-F02: dòng thống kê đúng KỲ HIỆN TẠI (tuần bắt đầu thứ Hai = date_trunc('week') của view; tháng = ngày 1), không lấy kỳ cũ. */
function v38WeekStart(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return null;
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
const v38MonthStart = (day) => (/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? String(day).slice(0, 7) + '-01' : null);
const v38RowFor = (items, col, start) => (start ? (items || []).find((x) => String(x[col]).slice(0, 10) === start) || null : null);
const v38Str = (v) => (typeof v === 'string' ? v.trim() : '');
function v38First(f, keys) { for (const k of keys) if (v38Str(f[k])) return v38Str(f[k]); return ''; }
function v38Title(k) { return v38Str(k.title) || v38First(k.fields || {}, ['term', 'phrase', 'original', 'point', 'category', 'text']) || '(chưa có tiêu đề)'; }
/** Mặt sau / tóm tắt: chỉ trường người dùng đã lưu (giống ReviewEngine.meaningOf/backOf), không bịa. */
function v38Back(k) {
  const f = k.fields || {};
  switch (k.type) {
    case 'grammar': return v38First(f, ['pattern', 'usage', 'rule', 'explanation']);
    case 'tip': return v38First(f, ['tipText', 'content']);
    case 'errorPattern': { const r = v38First(f, ['right', 'remedy']); return r ? 'Đúng: ' + r : v38First(f, ['description', 'wrong']); }
    case 'personalNote': case 'insight': return v38First(f, ['text', 'content']);
    case 'paraphrase': return v38First(f, ['meaning', 'meaningVi', 'paraphrase']);
    default: return v38First(f, ['meaning', 'meaningVi']);
  }
}
/** Nhãn nguồn dữ liệu cho từng widget (WP8.5). */
function v38Src(kind, extra) {
  const m = { live: ['Dữ liệu thật', 'Đọc từ ENGLISH OS Cloud của bạn'], nodata: ['Chưa đủ dữ liệu', 'Có nguồn thật nhưng chưa có/đủ dữ liệu'],
    concept: ['Concept', 'Ý tưởng chưa triển khai'], demo: ['Dữ liệu minh hoạ', 'Dữ liệu mẫu, không phải của bạn'], local: ['Trên trình duyệt', 'Bạn tự đánh dấu, lưu trên trình duyệt này'] }[kind];
  return `<span class="v38-src v38-src-${kind}" title="${esc(m[1])}">${esc(m[0])}${extra ? ' · ' + esc(extra) : ''}</span>`;
}
function v38Head(title, desc, kind) {
  return `<div class="top"><div><div class="muted">ENGLISH OS / ĐÃ KẾT NỐI · CHỈ XEM</div><h1>${esc(title)}</h1><p>${esc(desc)}</p></div>${v38Src(kind || 'live')}</div>`;
}
const v38Loading = (what) => `<div class="card v38-state" role="status" aria-busy="true"><span class="v38-spin" aria-hidden="true"></span> Đang tải ${esc(what)}…</div>`;
const v38Empty = (msg, extra) => `<div class="v38-empty"><p>${esc(msg)}</p>${extra || ''}</div>`;

/** Trạng thái lỗi rõ ràng: chưa đăng nhập / hết phiên / mất mạng / máy chủ không sẵn sàng / máy chủ chưa nâng cấp. */
function v38Error(e, retry) {
  const code = (e && e.code) || '';
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  let t, d, cls = 'v38-err';
  // auth_required: không còn token; auth_4xx (trừ 429): làm mới phiên bị máy chủ xác thực từ chối (refresh token hết hạn/thu hồi).
  if (code === 'auth_required' || (/^auth_4\d\d$/.test(code) && code !== 'auth_429')) {
    V38.expired = true;   // giữ thông báo "hết phiên" kể cả khi trang được vẽ lại sau khi phiên bị xoá
    t = 'Phiên đăng nhập đã hết hạn'; d = 'Hãy đăng nhập lại để xem dữ liệu của bạn. Không có dữ liệu nào bị thay đổi.'; cls += ' v38-err-auth';
    return `<div class="card ${cls}" role="alert" data-v38-state="unauthorized"><b>${t}</b><p>${d}</p><button class="primary" onclick="goto('account')">Đăng nhập lại →</button></div>`;
  }
  if (code === 'network' || offline) {
    t = offline ? 'Bạn đang ngoại tuyến' : 'Không kết nối được máy chủ ENGLISH OS';
    d = 'Dữ liệu trên máy của bạn và trong extension không bị ảnh hưởng. Thử lại khi có mạng.';
    return `<div class="card ${cls}" role="alert" data-v38-state="${offline ? 'offline' : 'unavailable'}"><b>${t}</b><p>${d}</p>${retry ? `<button onclick="${retry}">Thử lại</button>` : ''}</div>`;
  }
  if (code === 'db_version_unsupported') {
    return `<div class="card ${cls}" role="alert" data-v38-state="db_version"><b>Máy chủ chưa được cập nhật cho bảng điều khiển này</b><p>Cần cơ sở dữ liệu ENGLISH OS 0.3.3 (SRS v2). Dữ liệu của bạn không bị ảnh hưởng; các trang khác vẫn dùng được.</p>${retry ? `<button onclick="${retry}">Thử lại</button>` : ''}</div>`;
  }
  if (code === 'rate_limited') d = 'Quá nhiều yêu cầu trong thời gian ngắn. Hãy thử lại sau ít phút.';
  return `<div class="card ${cls}" role="alert" data-v38-state="error"><b>Không tải được dữ liệu</b><p>${esc(d || (e && e.message) || 'Lỗi không xác định')}</p>${retry ? `<button onclick="${retry}">Thử lại</button>` : ''}</div>`;
}
function v38NeedSignIn(title) {
  const c = EOSC.cfg();
  if (c && V38.expired) {
    return v38Head(title, 'Trang này đọc dữ liệu thật đã đồng bộ từ extension LAC Copilot.', 'nodata') +
      `<div class="card v38-err v38-err-auth" role="alert" data-v38-state="unauthorized"><b>Phiên đăng nhập đã hết hạn</b><p>Hãy đăng nhập lại để xem dữ liệu của bạn. Không có dữ liệu nào bị thay đổi.</p><button class="primary" onclick="goto('account')">Đăng nhập lại →</button></div>`;
  }
  return v38Head(title, 'Trang này đọc dữ liệu thật đã đồng bộ từ extension LAC Copilot.', 'nodata') + eoscFileWarn() +
    `<div class="card v38-state" data-v38-state="signed_out"><b>${c ? 'Chưa đăng nhập ENGLISH OS Cloud' : 'Chưa kết nối máy chủ ENGLISH OS'}</b>
      <p>Đăng nhập để xem kho kiến thức, lịch ôn và lịch sử học của chính bạn. Muốn xem thử giao diện với dữ liệu mẫu? Mở bản minh hoạ bên dưới.</p>
      <button class="primary" onclick="goto('account')">${c ? 'Đăng nhập →' : 'Kết nối →'}</button> <button onclick="v38Proto(true)">Xem bản minh hoạ V3.6 (dữ liệu mẫu)</button></div>`;
}

/* ---------- WP8-QA-F01: cô lập trạng thái theo tài khoản ----------
 * Đổi tài khoản / đăng xuất → xoá tên hiển thị, bộ lọc + từ khoá tìm kiếm của Kho, lựa chọn "xem bản mẫu", hộp thoại, múi giờ và bộ
 * nhớ đệm V3.8. Mọi yêu cầu mang "vé" (tài khoản + thế hệ + bộ nhớ đệm lúc gửi): trả về sau khi tài khoản đã đổi thì bị BỎ (không ghi
 * vào bộ nhớ đệm của tài khoản mới, không vẽ lên trang) — trước đây v38Cache() đọc lại SAU await nên dữ liệu của tài khoản cũ được
 * ghi vào bộ nhớ đệm của tài khoản mới. */
const v38Acct = () => (EOSC.st.session && EOSC.st.session.userId) || null;
function v38AcctSync() {
  const a = v38Acct();
  if (V38.acct === a) return false;
  V38.acct = a;
  V38.epoch++;
  V38.displayName = null;
  V38.proto = {};
  V38.bank = { q: '', group: 'all', status: 'all', sort: 'new', show: 60 };
  V38.modal = null; V38.returnFocus = null; V38.tz = null;
  if (EOSC.st.cache) EOSC.st.cache.v38 = {};
  const host = document.getElementById('v38-modal-host'); if (host) host.innerHTML = '';
  return true;
}
const v38StaleErr = () => Object.assign(new Error('Tài khoản đã thay đổi — bỏ kết quả của yêu cầu cũ.'), { code: 'stale_account' });
function v38Ticket() { return { a: v38Acct(), ep: V38.epoch, cache: EOSC.st.cache }; }
function v38Check(t) { if (v38Acct() !== t.a || V38.epoch !== t.ep || EOSC.st.cache !== t.cache) throw v38StaleErr(); }
function v38CacheOf(t) { const c = t.cache; if (!c.v38) c.v38 = {}; return c.v38; }
function v38Cache() { const c = EOSC.st.cache; if (!c.v38) c.v38 = {}; return c.v38; }
async function v38Get(key, path, ttl = 60000, t = v38Ticket()) {
  const C = v38CacheOf(t);
  const hit = C[key];
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const data = await EOSC.api('GET', path);
  v38Check(t);
  C[key] = { at: Date.now(), data };
  if (data && (key === 'progress' || key === 'daily' || key === 'weekly' || key === 'monthly')) v38SetTz(data.timezone);
  if (key === 'me' && data && data.profile) { v38SetTz(data.profile.timezone); V38.displayName = v38Str(data.profile.displayName) || null; }
  return data;
}
/** Lỗi khi tải: yêu cầu của tài khoản cũ → vẽ lại theo tài khoản hiện tại (nếu trang chưa được vẽ lại); còn lại → thông báo lỗi. */
function v38Fail(box, e, seq, retry) {
  if (e && e.code === 'stale_account') { if (seq === V38.seq) render(); return; }
  if (seq !== V38.seq) return;
  box.innerHTML = v38Error(e, retry);
}
function v38Refresh() { EOSC.st.cache.v38 = {}; render(); }
async function v38Pages(path, { cap, cursorParam, startCursor, key, t }) {
  const out = [];
  let cur = startCursor;
  let more = true;
  while (more && out.length < cap) {
    const sep = path.includes('?') ? '&' : '?';
    const r = await EOSC.api('GET', path + (cur != null ? `${sep}${cursorParam}=${encodeURIComponent(cur)}` : ''));
    if (t) v38Check(t);
    out.push(...(r.items || []));
    more = !!r.hasMore && r.nextCursor != null && String(r.nextCursor) !== String(cur);
    cur = r.nextCursor;
    if (key) key.last = r;
  }
  return { items: out, more, cursor: cur };
}
/** Kho đầy đủ (bản ghi + trạng thái SRS từ máy chủ), tối đa V38.CAP mục mỗi lượt. */
async function v38Bank(more, t = v38Ticket()) {
  const C = v38CacheOf(t);
  if (C.bank && !more && Date.now() - C.bank.at < 60000) return C.bank;
  // Tải thêm: làm trên BẢN SAO (không sửa bộ nhớ đệm đang hiển thị cho tới khi chắc chắn còn cùng tài khoản).
  const prev = more && C.bank ? { ...C.bank, records: new Map(C.bank.records), states: new Map(C.bank.states) }
    : { records: new Map(), states: new Map(), kCursor: 0, sCursor: null, kMore: true, sMore: true };
  const cap = (prev.records.size || 0) + V38.CAP;
  if (prev.kMore) {
    const k = await v38Pages('/v1/knowledge?limit=200', { cap: cap - prev.records.size, cursorParam: 'after', startCursor: prev.kCursor, t });
    for (const it of k.items) if (it && it.record) prev.records.set(it.key || it.record.knowledgeId, { ...it.record, revision: it.revision });
    prev.kCursor = k.cursor; prev.kMore = k.more;
  }
  if (prev.sMore) {
    const s = await v38Pages('/v1/knowledge/due?group=all&limit=200', { cap: cap - prev.states.size, cursorParam: 'after', startCursor: prev.sCursor, t });
    for (const it of s.items) prev.states.set(it.knowledgeId, it);
    prev.sCursor = s.cursor; prev.sMore = s.more;
  }
  v38Check(t);
  prev.at = Date.now();
  C.bank = prev;
  return prev;
}

/* ---------- LAC phản hồi nhẹ theo dữ liệu (không áp lực, không chuỗi ngày) ---------- */
function v38LacSay(p) {
  if (!p || typeof lacReact !== 'function') return;
  const due = p.counts ? p.counts.due : null;
  if (due == null) return;
  if (due > 0) lacReact('think', `Có ${due} mục đến hạn ôn. Khi nào sẵn sàng, mở LAC Copilot để ôn nhé — không cần vội.`, 0);
  else if (p.reviewsToday > 0) lacReact('happy', 'Hôm nay bạn đã ôn rồi. Nghỉ ngơi cũng là một phần của việc học.', 0);
  else lacReact('normal', 'Hôm nay không có mục nào đến hạn. Học theo nhịp của bạn nhé.', 0);
}

/* ===================================================================================================
 * WP8.1 — Kho tri thức (Connected)
 * =================================================================================================== */
function v38BankPage() {
  return v38Head('Kho tri thức', 'Mọi thứ bạn đã lưu và đồng bộ. Trang này chỉ để xem — thêm, sửa, xoá và ôn trong LAC Copilot.') +
    `<div id="v38-bank" class="v38-stack">${v38Loading('kho kiến thức')}</div>`;
}
function v38StateOf(k, B) {
  const s = B.states.get(k.knowledgeId);
  if (s) return s;
  if (!B.sMore) {
    // Không có trong danh sách trạng thái của máy chủ = máy chủ không đưa vào ôn (lưu trữ / không ôn / chờ bổ sung) — đã trả về ở nhóm
    // tương ứng; tới đây chỉ khi bản ghi mới đồng bộ sau lượt tải trạng thái.
    return { group: null };
  }
  return { group: null, pending: true };
}
function v38StatePill(st) {
  if (!st || !st.group) return `<span class="v38-pill">${st && st.pending ? 'Đang tải trạng thái' : 'Chưa rõ'}</span>`;
  const [label, cls] = V38_STATE[st.group] || [st.group, ''];
  const extra = st.group === 'upcoming' && st.dueAt ? ' · hạn ' + v38Day(st.dueAt) : '';
  return `<span class="v38-pill ${cls ? 'v38-pill-' + cls : ''}">${esc(label + extra)}</span>`;
}
function v38BankFiltered(B) {
  const f = V38.bank;
  const q = v38Fold(f.q).trim();
  const real = [...B.records.values()].filter((k) => !k.testData);
  const list = real.filter((k) => {
    const g = v38GroupOf(k.type)[0];
    if (f.group !== 'all' && g !== f.group) return false;
    const st = v38StateOf(k, B);
    if (f.status === 'due' ? !(st.group === 'overdue' || st.group === 'dueToday') : f.status !== 'all' && st.group !== f.status) return false;
    if (f.status === 'all' && st.group === 'archived') return false;
    if (q) {
      const hay = v38Fold([k.title, k.senseKey, k.note, (k.tags || []).join(' '), ...Object.values(k.fields || {}).filter((x) => typeof x === 'string'), k.context && k.context.text].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const due = (k) => { const s = v38StateOf(k, B); return s.dueAt == null ? Infinity : s.dueAt; };
  const sorts = {
    new: (a, b) => (b.createdAt || 0) - (a.createdAt || 0) || (a.knowledgeId < b.knowledgeId ? -1 : 1),
    due: (a, b) => due(a) - due(b) || (a.knowledgeId < b.knowledgeId ? -1 : 1),
    az: (a, b) => v38Title(a).localeCompare(v38Title(b), 'vi') || (a.knowledgeId < b.knowledgeId ? -1 : 1),
  };
  return { list: list.sort(sorts[f.sort] || sorts.new), real };
}
function v38Card(k, B, senses) {
  const g = v38GroupOf(k.type);
  const back = v38Back(k);
  const st = v38StateOf(k, B);
  return `<button class="v38-card" data-v38-id="${esc(k.knowledgeId)}"><span class="v38-sr">Xem chi tiết (chỉ xem): </span>
    <span class="v38-row"><span class="v38-g" style="background:${g[3]}">${esc(g[1])}</span>${k.origin && k.origin !== 'user' ? `<span class="v38-small">${esc(V38_ORIGIN[k.origin] || k.origin)}</span>` : ''}</span>
    <span class="t">${esc(v38Title(k))}${k.senseKey ? `<span class="v38-sense">${esc(k.senseKey)}</span>` : ''}</span>
    <span class="m">${back ? esc(back.length > 120 ? back.slice(0, 119) + '…' : back) : '<i>Chưa có nghĩa / nội dung</i>'}</span>
    <span class="v38-row">${v38StatePill(st)}${senses > 0 ? `<span class="v38-small">+${senses} nghĩa khác</span>` : ''}</span></button>`;
}
function v38BankBody(B) {
  const f = V38.bank;
  const { list, real } = v38BankFiltered(B);
  const testHidden = B.records.size - real.length;
  const byKey = new Map();
  for (const k of real) { const key = k.type + '|' + (k.normalizedKey || v38Fold(v38Title(k))); byKey.set(key, (byKey.get(key) || 0) + 1); }
  const sensesOf = (k) => (byKey.get(k.type + '|' + (k.normalizedKey || v38Fold(v38Title(k)))) || 1) - 1;
  const cnt = (pred) => real.filter(pred).length;
  const stOf = (k) => v38StateOf(k, B).group;
  const opt = (v, n, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(n)}</option>`;
  const shown = list.slice(0, f.show);
  const more = B.kMore || B.sMore;
  return `<div class="card">
    <div class="v38-toolbar" role="search">
      <label class="v38-sr" for="v38-q">Tìm trong kho</label>
      <input id="v38-q" class="search v38-search" type="search" value="${esc(f.q)}" placeholder="Tìm từ, nghĩa, ví dụ, tag… (gõ không dấu cũng được · phím /)" oninput="v38BankSet('q',this.value,true)">
      <div class="v38-filters" role="group" aria-label="Bộ lọc kho">
        <label class="v38-sel">Loại <select onchange="v38BankSet('group',this.value)">${opt('all', `Tất cả loại (${real.length})`, f.group)}${V38_GROUPS.map((g) => opt(g[0], `${g[1]} (${cnt((k) => v38GroupOf(k.type)[0] === g[0])})`, f.group)).join('')}</select></label>
        <label class="v38-sel">Trạng thái <select onchange="v38BankSet('status',this.value)">${opt('all', 'Tất cả (trừ lưu trữ)', f.status)}${opt('due', `Đến hạn (${cnt((k) => ['overdue', 'dueToday'].includes(stOf(k)))})`, f.status)}${['new', 'consolidate', 'upcoming', 'mastered', 'incomplete', 'note', 'archived'].map((s) => opt(s, `${V38_STATE[s][0]} (${cnt((k) => stOf(k) === s)})`, f.status)).join('')}</select></label>
        <label class="v38-sel">Sắp xếp <select onchange="v38BankSet('sort',this.value)">${opt('new', 'Mới lưu nhất', f.sort)}${opt('due', 'Hạn ôn sớm nhất', f.sort)}${opt('az', 'A → Z', f.sort)}</select></label>
      </div>
    </div>
    <p class="v38-small" aria-live="polite">${list.length} mục${f.q || f.group !== 'all' || f.status !== 'all' ? ' khớp bộ lọc' : ''} · đã tải ${real.length} mục${more ? ' (kho còn nữa)' : ''}${testHidden ? ` · ẩn ${testHidden} mục dữ liệu thử` : ''}</p>
    ${real.length === 0 ? v38Empty('Kho của bạn trên máy chủ chưa có mục nào.', '<p class="v38-small">Lưu kiến thức trong extension LAC Copilot và bật "Đồng bộ kiến thức" để thấy ở đây.</p>')
      : list.length === 0 ? v38Empty('Không có mục nào khớp bộ lọc.', `<button onclick="v38BankClear()">Xoá bộ lọc</button>`)
      : `<div class="v38-list">${shown.map((k) => v38Card(k, B, sensesOf(k))).join('')}</div>`}
    ${list.length > shown.length ? `<p><button onclick="v38BankSet('show',${f.show + 60})">Hiện thêm (${list.length - shown.length} mục)</button></p>` : ''}
    ${more ? `<p><button onclick="v38BankLoad(true)">Tải thêm từ máy chủ</button> <span class="v38-small">Mỗi lượt tải tối đa ${V38.CAP.toLocaleString('vi-VN')} mục; tìm kiếm áp dụng trên các mục đã tải.</span></p>` : ''}
  </div>`;
}
async function v38BankLoad(more) {
  const box = document.getElementById('v38-bank');
  if (!box) return;
  const seq = V38.seq;
  if (more) box.insertAdjacentHTML('beforeend', v38Loading('thêm mục'));
  const t = v38Ticket();
  try {
    const [B] = await Promise.all([v38Bank(more, t), v38Get('me', '/v1/me', 60000, t).catch((e) => { if (e && e.code === 'stale_account') throw e; return null; })]);
    v38Check(t);
    if (seq !== V38.seq || current !== 'vocab') return;
    box.innerHTML = v38BankBody(B);
  } catch (e) {
    v38Fail(box, e, seq, 'v38BankLoad()');
  }
}
function v38BankSet(k, v, keepFocus) {
  V38.bank[k] = v;
  if (k !== 'show') V38.bank.show = 60;
  const B = v38Cache().bank;
  const box = document.getElementById('v38-bank');
  if (!B || !box) return;
  box.innerHTML = v38BankBody(B);
  if (keepFocus) { const q = document.getElementById('v38-q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
}
function v38BankClear() { V38.bank = { q: '', group: 'all', status: 'all', sort: V38.bank.sort, show: 60 }; v38BankSet('q', ''); }

/* ---------- chi tiết (hộp thoại chỉ xem) ---------- */
function v38Detail(id) {
  const B = v38Cache().bank;
  const k = B && B.records.get(id);
  if (!k) return;
  V38.returnFocus = id;
  const st = v38StateOf(k, B);
  const g = v38GroupOf(k.type);
  const f = k.fields || {};
  const LABELS = { meaning: 'Nghĩa', meaningVi: 'Nghĩa (Việt)', example: 'Ví dụ bạn viết', pos: 'Từ loại', term: 'Thuật ngữ', phrase: 'Cụm từ',
    pattern: 'Cấu trúc', usage: 'Cách dùng', rule: 'Quy tắc', tipText: 'Mẹo', content: 'Nội dung', wrong: 'Cách viết sai', right: 'Cách viết đúng',
    description: 'Mô tả', remedy: 'Cách sửa', paraphrase: 'Diễn đạt tương đương', original: 'Câu gốc', text: 'Nội dung', explanation: 'Giải thích' };
  const rows = Object.entries(f).filter(([, v]) => typeof v === 'string' && v.trim()).map(([key, v]) => [LABELS[key] || key, v]);
  const ctx = k.context && k.context.authoredBy === 'user' && v38Str(k.context.text) ? k.context.text : '';
  const src = k.source || null;
  const srcText = src ? [src.partLabel, src.questionNumber != null ? 'câu ' + src.questionNumber : null, src.testId ? 'đề #' + src.testId : null].filter(Boolean).join(' · ') : '';
  const sess = src && src.sessionId ? (v38Cache().sessionsById || {})[src.sessionId] : null;
  const dl = (a, b) => `<dt>${esc(a)}</dt><dd>${b}</dd>`;
  V38.modal = `<div class="v38-modal" role="presentation" onclick="if(event.target===this)v38Close()"><div class="v38-dialog card" role="dialog" aria-modal="true" aria-labelledby="v38-dt" tabindex="-1">
    <div class="line"><span><span class="v38-g" style="background:${g[3]}">${esc(g[1])}</span> ${v38StatePill(st)}</span><button class="v38-x" onclick="v38Close()" aria-label="Đóng">✕</button></div>
    <h2 id="v38-dt" style="margin-top:12px">${esc(v38Title(k))}${k.senseKey ? ` <span class="v38-sense">${esc(k.senseKey)}</span>` : ''}</h2>
    <dl class="v38-dl">${rows.map(([a, b]) => dl(a, esc(b))).join('') || dl('Nội dung', '<i>Chưa có — bổ sung trong LAC Copilot</i>')}
      ${ctx ? dl('Ngữ cảnh bạn viết', esc(ctx)) : ''}${v38Str(k.note) ? dl('Ghi chú', esc(k.note)) : ''}
      ${(k.tags || []).length ? dl('Tag', esc(k.tags.join(', '))) : ''}
      ${dl('Nguồn', esc(V38_ORIGIN[k.origin] || 'Bạn tự lưu') + (srcText ? ' · ' + esc(srcText) : '') + (sess ? ' · phiên ' + esc(sess.testTitle || '') + ' ' + esc(v38When(Date.parse(sess.startedAt))) : ''))}
      ${dl('Đã lưu', esc(v38When(k.createdAt)))}
      ${st.group && st.reviewCount != null ? dl('Lịch ôn', `${esc(v38Num(st.reviewCount))} lượt ôn · lần gần nhất ${esc(v38When(st.lastReviewedAt))} · hạn tới ${esc(v38Day(st.dueAt))}${st.intervalDays != null ? ' · khoảng ' + esc(st.intervalDays) + ' ngày' : ''}${st.clockAnomaly ? ' · <span class="warn">đồng hồ thiết bị từng chạy nhanh — hạn tính lại từ hôm nay</span>' : ''}`) : st.group === 'new' ? dl('Lịch ôn', 'Chưa ôn lần nào') : ''}
    </dl>
    <p class="v38-small">Trang web chỉ để xem. Muốn sửa, xoá hay ôn mục này: mở <b>LAC Copilot</b> (biểu tượng extension trên thanh công cụ Chrome) → tab <b>Kho</b> hoặc <b>Ôn tập</b>.</p>
    <p><button class="primary" onclick="v38Close()">Đóng</button></p></div></div>`;
  v38PaintModal();
}
function v38PaintModal() {
  let host = document.getElementById('v38-modal-host');
  if (!host) { host = document.createElement('div'); host.id = 'v38-modal-host'; document.body.appendChild(host); }
  host.innerHTML = V38.modal || '';
  if (V38.modal) { const d = host.querySelector('.v38-dialog'); if (d) d.focus(); }
}
function v38Close() {
  V38.modal = null; v38PaintModal();
  const id = V38.returnFocus; V38.returnFocus = null;
  if (id) { const el = document.querySelector(`[data-v38-id="${CSS.escape(id)}"]`); if (el) el.focus(); }
}

/* ===================================================================================================
 * WP8.3 — Ôn tập thông minh (bảng lịch ôn, chỉ xem) + WP8.5 Tiến độ
 * =================================================================================================== */
function v38ReviewPage() {
  return v38Head('Ôn tập thông minh', 'Lịch ôn từ nhật ký ôn của bạn (SRS v2 trên máy chủ). Phiên ôn chạy trong LAC Copilot; trang này chỉ để xem.') +
    `<div id="v38-review" class="v38-stack">${v38Loading('lịch ôn')}</div>`;
}
function v38Metric(label, v, hint, id) {
  return `<div class="card v38-metric"${id ? ` data-v38-metric="${id}"` : ''}><div class="muted">${esc(label)}</div><div class="v38-big">${esc(v38Num(v))}</div>${hint ? `<small class="muted">${esc(hint)}</small>` : ''}</div>`;
}
/** Biểu đồ cột một chuỗi: cột mảnh bo đầu, nhãn giá trị trực tiếp, tooltip, có bảng thay thế. */
function v38Bars(rows, title, unit) {
  const W = 360, H = 140, n = rows.length, gap = 10, bw = Math.max(14, Math.min(34, (W - 24 - gap * (n - 1)) / n));
  rows = rows.map((r) => ({ ...r, v: v38N(r.v) }));
  const max = Math.max(1, ...rows.map((r) => r.v));
  const x0 = (W - (n * bw + (n - 1) * gap)) / 2;
  return `<figure class="v38-bars"><figcaption><b>${esc(title)}</b></figcaption><svg viewBox="0 0 ${W} ${H + 30}" role="img" aria-label="${esc(`${title}: ${rows.map((r) => `${r.label} ${r.v} ${unit}`).join(', ')}`)}">
    <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="v38-axis"/>
    ${rows.map((r, i) => { const h = Math.round((r.v / max) * (H - 20)); const x = x0 + i * (bw + gap); return `<g><title>${esc(r.label)}: ${r.v} ${esc(unit)}</title><rect class="v38-hit" x="${x - 4}" y="0" width="${bw + 8}" height="${H}"/>${h ? `<path class="v38-bar" d="M${x},${H}V${H - h + 4}q0,-4 4,-4h${bw - 8}q4,0 4,4V${H}z"/>` : ''}<text x="${x + bw / 2}" y="${H - h - 5}" text-anchor="middle" class="v38-val">${r.v}</text><text x="${x + bw / 2}" y="${H + 16}" text-anchor="middle">${esc(r.short || r.label)}</text></g>`; }).join('')}
  </svg></figure>`;
}
function v38Table(head, rows) {
  return `<table class="table v38-table"><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function v38DueRow(it) {
  const g = v38GroupOf(it.type);
  return `<div class="line eosc-row v38-due-row"><span><span class="v38-g" style="background:${g[3]}">${esc(g[1])}</span> <b>${esc(it.title || '(chưa có tiêu đề)')}</b>${it.senseKey ? ` <span class="v38-sense">${esc(it.senseKey)}</span>` : ''}<br>
    <small class="muted">${it.reviewCount ? esc(it.reviewCount) + ' lượt ôn · lần gần nhất ' + esc(v38When(it.lastReviewedAt)) : 'Chưa ôn lần nào'}${it.lastGrade === 'again' ? ' · lần trước "Chưa nhớ"' : it.lastGrade === 'hard' ? ' · lần trước "Hơi nhớ"' : ''}</small></span>
    <span class="v38-pill ${it.group === 'overdue' ? 'v38-pill-due' : ''}">${it.group === 'overdue' ? 'Quá hạn · ' + esc(v38Day(it.dueAt)) : it.group === 'dueToday' ? 'Hôm nay' : esc(v38Day(it.dueAt))}</span></div>`;
}
function v38HowTo() {
  return `<details class="v38-how"><summary>Cách LAC xếp lịch ôn (SRS v2)</summary>
    <p class="v38-small">"Chưa nhớ" → gặp lại sau 1 ngày. "Hơi nhớ" → khoảng cách × 1,2. "Nhớ rồi" → 1 ngày → 3 ngày → nhân hệ số dễ (bắt đầu 2,5), tối đa 3.650 ngày.
    Chỉ thẻ đến hạn mới được tính là ôn đúng lịch. Lượt ôn <b>sớm hơn hạn quá 24 giờ</b> được ghi lại nhưng không làm giãn lịch ôn; ôn khi còn dưới 24 giờ tới hạn được tính như đúng hạn.
    Ôn trên nhiều thiết bị thì mọi lượt đều được tính theo thời điểm ôn. "Hôm nay" theo múi giờ trong hồ sơ của bạn.</p></details>`;
}
function v38OpenLac() {
  return `<div class="card v38-cta"><b>Muốn ôn ngay?</b><p>Mở <b>LAC Copilot</b> (biểu tượng extension trên thanh công cụ Chrome) → tab <b>Ôn tập</b>. Trang web không chấm điểm và không ghi lượt ôn.</p></div>`;
}
async function v38ReviewLoad() {
  const box = document.getElementById('v38-review');
  if (!box) return;
  const seq = V38.seq;
  const tk = v38Ticket();
  try {
    const [p, due, weak] = await Promise.all([
      v38Get('progress', '/v1/knowledge/progress', 60000, tk),
      v38Get('due', '/v1/knowledge/due?group=due&limit=50', 60000, tk),
      v38Get('weak', '/v1/knowledge/due?group=consolidate&limit=20', 60000, tk),
    ]);
    v38Check(tk);
    if (seq !== V38.seq || current !== 'review') return;
    const c = p.counts;
    const up = (p.upcoming || []).map((u) => ({ label: v38Day(Date.parse(u.from)), short: new Date(u.from).toLocaleDateString('vi-VN', v38TzOpt({ weekday: 'short' })).replace('Th ', 'T'), v: u.count }));
    const wk = (p.weeks || []).map((w) => ({ label: w.label, short: w.weeksAgo === 0 ? 'Tuần này' : '-' + w.weeksAgo, v: w.reviews }));
    const upSum = up.reduce((s, r) => s + r.v, 0);
    const trend = p.trendReady
      ? `Tuần này bạn ôn ${p.trend.thisWeek} lượt — ${p.trend.direction === 'more' ? 'nhiều hơn' : p.trend.direction === 'less' ? 'ít hơn' : 'bằng'} tuần trước (${p.trend.lastWeek} lượt). Nhận xét chỉ mô tả việc ôn, không đánh giá năng lực.`
      : `LAC cần thêm dữ liệu để nhận xét xu hướng (hiện có ${p.activeWeeks} tuần có lượt ôn và ${p.totalReviews} lượt trong 6 tuần; cần ít nhất 3 tuần và 20 lượt). Các con số vẫn chính xác.`;
    box.innerHTML = `
      <div class="grid v38-metrics">${v38Metric('Đến hạn hôm nay', c.dueToday, '', 'dueToday')}${v38Metric('Quá hạn', c.overdue, 'không bị phạt — chỉ là chưa ôn', 'overdue')}${v38Metric('Kiến thức mới', c.new, 'chưa ôn lần nào', 'new')}${v38Metric('Cần củng cố', c.consolidate, 'lần trước chưa nhớ / hơi nhớ', 'consolidate')}${v38Metric('Đã vững', c.mastered, '', 'mastered')}${v38Metric('Sắp tới 7 ngày', upSum, '', 'upcoming7')}</div>
      <div class="grid two">
        <section class="card"><div class="line"><h2>Đến hạn hôm nay & quá hạn (${v38Num(c.due)})</h2>${v38Src('live')}</div>
          ${(due.items || []).length ? (due.items || []).map(v38DueRow).join('') + (due.hasMore ? `<p class="v38-small">Hiện ${v38Num(due.items.length)}/${v38Num(due.total)} mục đến hạn. Xem đủ trong LAC Copilot hoặc lọc "Đến hạn" ở Kho tri thức.</p>` : '') : `<p>Không có mục nào đến hạn. ${esc(V38_REST)}</p>`}
          ${v38N(p.excluded.incomplete) ? `<p class="v38-small">${v38Num(p.excluded.incomplete)} mục "Chờ bổ sung" chưa vào lịch ôn.</p>` : ''}</section>
        <section class="card"><div class="line"><h2>Lịch ôn 7 ngày tới</h2>${v38Src(upSum ? 'live' : 'nodata')}</div>${v38Bars(up, 'Số mục đến hạn mỗi ngày', 'mục')}
          <details><summary>Xem dạng bảng</summary>${v38Table(['Ngày', 'Số mục'], up.map((r) => [r.label, r.v]))}</details></section>
      </div>
      <div class="grid two section">
        <section class="card"><div class="line"><h2>Lịch sử ôn tập</h2>${v38Src(p.totalReviews ? 'live' : 'nodata')}</div>${v38Bars(wk, 'Lượt ôn mỗi tuần (6 tuần)', 'lượt')}
          <p>${esc(trend)}</p><p class="v38-small">Hôm nay: ${v38Num(p.reviewsToday)} lượt trên ${v38Num(p.itemsToday)} mục.</p>
          <details><summary>Xem dạng bảng</summary>${v38Table(['Tuần', 'Lượt ôn'], wk.map((r) => [r.label, r.v]))}</details></section>
        <section class="card"><div class="line"><h2>Cần củng cố (${v38Num(c.consolidate)})</h2>${v38Src('live')}</div>
          ${(weak.items || []).length ? weak.items.map(v38DueRow).join('') : '<p class="muted">Chưa có mục nào cần củng cố.</p>'}</section>
      </div>
      ${v38OpenLac()}${v38HowTo()}
      <p class="v38-small">Cập nhật ${esc(v38When(Date.parse(p.generatedAt)))} · múi giờ ${esc(p.timezone)} · SRS v${esc(v38Num(p.srsAlgorithmVersion))} · dữ liệu thử không được tính. <button class="v38-link" onclick="v38Refresh()">Làm mới</button></p>`;
    v38LacSay(p);
  } catch (e) {
    v38Fail(box, e, seq, 'v38Refresh()');
  }
}

function v38ProgressPage() {
  return v38Head('Tiến độ kho', 'Chỉ số mô tả từ kho và nhật ký ôn của bạn — không chấm điểm, không phần trăm năng lực, không dự đoán điểm TOEIC.') +
    `<div id="v38-progress" class="v38-stack">${v38Loading('tiến độ')}</div>`;
}
const V38_STATUS = [['new', 'Mới', '#cfe3d5'], ['learning', 'Đang học', '#9cc6aa'], ['reviewing', 'Đang ôn', '#5f9b77'], ['mastered', 'Đã vững', '#2f6b4b'], ['incomplete', 'Chờ bổ sung', '#b9a3e3'], ['archived', 'Lưu trữ', '#b8bfc7']];
async function v38ProgressLoad() {
  const box = document.getElementById('v38-progress');
  if (!box) return;
  const seq = V38.seq;
  const tk = v38Ticket();
  try {
    const [p, daily, weekly] = await Promise.all([v38Get('progress', '/v1/knowledge/progress', 60000, tk), v38Get('daily', '/v1/analytics/daily', 60000, tk), v38Get('weekly', '/v1/analytics/weekly', 60000, tk)]);
    v38Check(tk);
    if (seq !== V38.seq || current !== 'skills') return;
    const s = Object.fromEntries(V38_STATUS.map((x) => [x[0], v38N(p.status[x[0]])]).concat([['note', v38N(p.status.note)]]));
    const tracked = V38_STATUS.reduce((n, x) => n + s[x[0]], 0);
    const today = (daily.items || []).find((x) => x.local_day === daily.to);
    const wRow = v38RowFor(weekly.items, 'week_start', v38WeekStart(daily.to || weekly.to));
    const byGroup = (p.byGroup || []).map((g) => ({ ...g, total: v38N(g.total), due: v38N(g.due), new: v38N(g.new), consolidate: v38N(g.consolidate), mastered: v38N(g.mastered) }));
    const gmax = Math.max(1, ...byGroup.map((g) => g.total));
    box.innerHTML = `
      <div class="grid v38-metrics">${v38Metric('Mục trong kho', p.totals.knowledge, p.totals.testData ? `không tính ${p.totals.testData} mục dữ liệu thử` : '', 'knowledge')}${v38Metric('Đang trong lịch ôn', p.totals.eligible, '', 'eligible')}${v38Metric('Lượt ôn 6 tuần', p.totalReviews, '', 'reviews6w')}${v38Metric('Chờ bổ sung', p.excluded.incomplete, 'thiếu nghĩa/nội dung', 'incomplete')}</div>
      <section class="card section"><div class="line"><h2>Trạng thái học</h2>${v38Src(tracked ? 'live' : 'nodata')}</div>
        ${tracked ? `<div class="v38-stackbar" role="img" aria-label="${esc('Phân bố trạng thái: ' + V38_STATUS.map((x) => `${x[1]} ${s[x[0]]}`).join(', '))}">${V38_STATUS.filter((x) => s[x[0]]).map((x) => `<span title="${esc(x[1])}: ${s[x[0]]}" style="flex:${s[x[0]]};background:${x[2]}"></span>`).join('')}</div>
        <div class="v38-legend">${V38_STATUS.map((x) => `<span><i style="background:${x[2]}"></i>${esc(x[1])} <b>${s[x[0]]}</b></span>`).join('')}</div>` : '<p class="muted">Chưa có mục nào được đồng bộ.</p>'}
        ${s.note ? `<p class="v38-small">${s.note} mục ghi chú / nhận xét không tính vào ôn.</p>` : ''}
        <details><summary>Xem dạng bảng</summary>${v38Table(['Trạng thái', 'Số mục'], V38_STATUS.map((x) => [x[1], s[x[0]]]))}</details></section>
      <div class="grid two section">
        <section class="card"><div class="line"><h2>Theo nhóm kiến thức</h2>${v38Src(p.totals.eligible ? 'live' : 'nodata')}</div>
          ${byGroup.filter((g) => g.total).map((g) => `<div class="v38-hbar" title="${esc(g.label)}: ${g.total} mục, ${g.due} đến hạn"><span>${esc(g.label)}</span><span class="track"><i style="width:${Math.round((g.total / gmax) * 1000) / 10}%"></i></span><b>${g.total}</b></div>`).join('') || '<p class="muted">Chưa có dữ liệu.</p>'}
          <details><summary>Xem dạng bảng</summary>${v38Table(['Nhóm', 'Tổng', 'Đến hạn', 'Mới', 'Củng cố', 'Đã vững'], byGroup.map((g) => [g.label, g.total, g.due, g.new, g.consolidate, g.mastered]))}</details></section>
        <section class="card"><div class="line"><h2>Thời gian học</h2>${v38Src(today || wRow ? 'live' : 'nodata')}</div>
          <div class="grid home-stats v38-time"><div class="home-stat"><div class="stat-icon">◷</div><div><strong>${today ? eoscDur(today.visible_union_ms) : '—'}</strong><small>Hôm nay${today && today.approximate ? ' · gần đúng' : ''}</small></div></div>
          <div class="home-stat"><div class="stat-icon">◷</div><div><strong>${wRow ? eoscDur(wRow.visible_union_ms) : '—'}</strong><small>Tuần này${wRow && wRow.approximate ? ' · gần đúng' : ''}</small></div></div></div>
          <p class="v38-small">Thời gian trang đề STUDY4 hiển thị (gộp tab trùng nhau). "—" = chưa có dữ liệu, không phải 0.</p></section>
      </div>
      <section class="card section v38-concept"><div class="line"><h2>Năng lực theo kỹ năng</h2>${v38Src('concept')}</div>
        <p>V3.6 có bảng phần trăm năng lực mẫu. ENGLISH OS chưa có căn cứ để tính năng lực hay dự đoán điểm TOEIC, nên Connected Mode không hiển thị con số nào ở đây.</p>
        <button onclick="v38Proto(true)">Xem bảng mẫu V3.6 (dữ liệu minh hoạ)</button></section>
      <p class="v38-small">Cập nhật ${esc(v38When(Date.parse(p.generatedAt)))} · múi giờ ${esc(p.timezone)}. <button class="v38-link" onclick="v38Refresh()">Làm mới</button></p>`;
  } catch (e) {
    v38Fail(box, e, seq, 'v38Refresh()');
  }
}

/* ===================================================================================================
 * WP8.4 — Lịch sử học & tổng kết phiên (dữ liệu máy chủ)
 * =================================================================================================== */
const V38_KIND = { EXAM: 'Làm đề', REVIEW: 'Xem lại bài', VISIT: 'Ghé trang', PERSONAL: 'Cá nhân' };
const V38_SSTATUS = { ACTIVE: 'đang mở', SUBMIT_PENDING: 'chờ nộp', COMPLETED: 'đã nộp bài', INTERRUPTED: 'gián đoạn', ENDED: 'đã kết thúc' };
function v38HistoryPage() {
  if (!v38Live()) return v38NeedSignIn('Lịch sử học');
  return v38Head('Lịch sử học', 'Phiên học, thời gian, kết quả và kiến thức theo phiên — đúng như đã đồng bộ, không ước đoán.') +
    `<div id="v38-history" class="v38-stack">${v38Loading('lịch sử học')}</div>`;
}
function v38Span(s) {
  const st = Date.parse(s.startedAt), en = s.endedAt ? Date.parse(s.endedAt) : null;
  const same = en && v38Day(st) === v38Day(en);   // cùng ngày theo múi giờ hồ sơ (WP8-QA-F03)
  return `bắt đầu ${esc(v38When(st))} · kết thúc ${en ? esc(same ? v38Clock(en) : v38When(en)) : '—'}`;
}
/** Kết quả phiên — cùng quy tắc với SessionSummary.resultOf của extension: chỉ số nguyên ≥ 0, đúng+sai+bỏ qua ≤ tổng; sai → không hiện. */
function v38Result(r) {
  if (!r) return '';
  let sm = null, src = null;
  if (r.summaryStatus === 'manual' && r.summary) [sm, src] = [r.summary, 'manual'];
  else if (r.summaryStatus === 'collected' && r.summary) [sm, src] = [r.summary, 'collected'];
  else if (r.manualSummary) [sm, src] = [r.manualSummary, 'manual'];
  const ni = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  if (!sm || typeof sm !== 'object') return '<span class="muted">Kết quả: chưa có số liệu</span>';
  const o = { c: ni(sm.correctCount), w: ni(sm.wrongCount), s: ni(sm.skippedCount), t: ni(sm.totalQuestions) };
  if (o.c == null && o.w == null && o.s == null) return '<span class="muted">Kết quả: chưa có số liệu</span>';
  if (o.t != null && (o.c || 0) + (o.w || 0) + (o.s || 0) > o.t) return '<span class="muted">Kết quả: số liệu không nhất quán, không hiển thị</span>';
  const parts = [o.c != null ? o.c + ' đúng' : null, o.w != null ? o.w + ' sai' : null, o.s != null ? o.s + ' bỏ qua' : null].filter(Boolean);
  return `Kết quả: ${esc(parts.join(' · ') + (o.t != null ? ' / ' + o.t + ' câu' : ''))} <span class="muted">(${src === 'manual' ? 'bạn tự nhập' : 'LAC đọc từ trang kết quả'})</span>`;
}
async function v38HistoryLoad(more) {
  const box = document.getElementById('v38-history');
  if (!box) return;
  const seq = V38.seq;
  const tk = v38Ticket();
  try {
    const C = v38CacheOf(tk);
    if (!C.hist || !more) {
      const [daily, weekly, monthly, sessions, results, B] = await Promise.all([
        v38Get('daily', '/v1/analytics/daily', 60000, tk), v38Get('weekly', '/v1/analytics/weekly', 60000, tk), v38Get('monthly', '/v1/analytics/monthly', 60000, tk),
        EOSC.api('GET', '/v1/sessions?limit=20'), EOSC.api('GET', '/v1/results?limit=100'),
        // Kho chỉ để gắn kiến thức vào phiên: lỗi ở đây (vd. máy chủ chưa có /due) không làm hỏng lịch sử.
        v38Bank(false, tk).catch((e) => { if (e && e.code === 'stale_account') throw e; return { records: new Map(), error: e }; }),
      ]);
      v38Check(tk);
      C.hist = { daily, weekly, monthly, sessions: sessions.items || [], next: sessions.nextCursor, results: results.items || [], B };
    } else if (more === 'sessions' && C.hist.next) {
      const r = await EOSC.api('GET', '/v1/sessions?limit=20&before=' + encodeURIComponent(C.hist.next));
      v38Check(tk);
      C.hist.sessions = C.hist.sessions.concat(r.items || []); C.hist.next = r.nextCursor;
    }
    if (seq !== V38.seq || current !== 'history') return;
    const H = C.hist;
    C.sessionsById = Object.fromEntries(H.sessions.map((s) => [s.sessionId, s]));
    const today = H.daily.to;
    const dRow = (H.daily.items || []).find((x) => x.local_day === today);
    const wRow = v38RowFor(H.weekly.items, 'week_start', v38WeekStart(today));     // WP8-QA-F02: đúng tuần hiện tại, không lấy tuần cũ
    const mRow = v38RowFor(H.monthly.items, 'month_start', v38MonthStart(today));
    const tm = (label, row) => `<div class="home-stat"><div class="stat-icon">◷</div><div><strong>${row ? eoscDur(row.visible_union_ms) : '—'}</strong><small>${label}${row && row.approximate ? ' · gần đúng' : ''}</small></div></div>`;
    const bySession = new Map();
    for (const k of H.B.records.values()) {
      if (k.testData || !k.source || !k.source.sessionId) continue;
      const a = bySession.get(k.source.sessionId) || [];
      a.push(k); bySession.set(k.source.sessionId, a);
    }
    const resBySession = new Map(H.results.filter((r) => r.sessionId).map((r) => [r.sessionId, r]));
    const row = (s) => {
      const ks = bySession.get(s.sessionId) || [];
      const groups = {};
      for (const k of ks) { const g = v38GroupOf(k.type)[1]; groups[g] = (groups[g] || 0) + 1; }
      const res = resBySession.get(s.sessionId);
      return `<details class="v38-session" data-v38-session="${esc(s.sessionId)}"><summary><span><b>${esc(s.testTitle || (s.testId ? 'Đề #' + s.testId : V38_KIND[s.kind] || s.kind))}</b> · ${esc(V38_KIND[s.kind] || s.kind)} · ${esc(V38_SSTATUS[s.status] || s.status)}<br>
          <small class="muted">${v38Span(s)} · thời gian hiển thị ${esc(eoscDur(s.visibleMs))}${s.timeIsEstimate ? ' (ước tính)' : ''} · ${ks.length} mục kiến thức</small></span></summary>
        <div class="v38-session-body">${res ? `<p>${v38Result(res)}</p>` : ''}
          ${ks.length ? `<p>${Object.entries(groups).map(([g, n]) => `<span class="v38-pill">${esc(g)} ${n}</span>`).join(' ')}</p><ul class="v38-klist">${ks.slice(0, 30).map((k) => `<li><button class="v38-link" data-v38-id="${esc(k.knowledgeId)}">${esc(v38Title(k))}</button>${k.senseKey ? ` <span class="v38-sense">${esc(k.senseKey)}</span>` : ''}</li>`).join('')}</ul>${ks.length > 30 ? `<p class="v38-small">và ${ks.length - 30} mục khác.</p>` : ''}`
            : '<p class="muted">Không có mục kiến thức nào gắn với phiên này trên máy chủ.</p>'}
          <p class="v38-small">Mã phiên ${esc(String(s.sessionId).slice(0, 8))} · LAC chỉ tóm tắt những gì đã đồng bộ, không chấm điểm.</p></div></details>`;
    };
    box.innerHTML = `
      <div class="grid home-stats">${tm('Hôm nay', dRow)}${tm('Tuần này', wRow)}${tm('Tháng này', mRow)}</div>
      <p class="muted">Thời gian = thời gian trang đề hiển thị (gộp các tab trùng nhau), múi giờ ${esc(H.daily.timezone || '—')}. "—" nghĩa là chưa có dữ liệu, không phải 0. Dữ liệu thử không được tính.</p>
      <section class="card"><div class="line"><h2>Phiên học & tổng kết</h2>${v38Src(H.sessions.length ? 'live' : 'nodata')}</div>
        ${H.sessions.length ? H.sessions.map(row).join('') : '<p class="muted">Chưa có phiên nào được đồng bộ.</p>'}
        ${H.next ? `<button onclick="v38HistoryLoad('sessions')">Tải thêm phiên</button>` : ''}</section>
      ${H.B.error ? `<p class="v38-small warn">Chưa tải được kiến thức theo phiên (${esc(H.B.error.code === 'db_version_unsupported' ? 'máy chủ chưa cập nhật' : H.B.error.message || 'lỗi')}).</p>` : ''}
      <section class="card"><h2>Khác với tổng kết trong LAC Copilot</h2><p class="v38-small">Tổng kết trong extension tính từ dữ liệu trên máy (gồm cả mục chưa đồng bộ, lỗi sai bạn tự ghi và thông báo đã xem). Trang này chỉ dùng dữ liệu đã đồng bộ: phiên và kiến thức chưa bật đồng bộ, hoặc dữ liệu thử, sẽ không xuất hiện; kết quả chỉ có khi bạn đã bật đồng bộ hoạt động.</p></section>
      <p class="v38-small"><button class="v38-link" onclick="v38Refresh()">Làm mới</button></p>`;
  } catch (e) {
    v38Fail(box, e, seq, 'v38Refresh()');
  }
}

/* ===================================================================================================
 * WP8.5 — Hôm nay: tổng quan thật + nhãn nguồn dữ liệu cho từng widget V3.6
 * =================================================================================================== */
function v38HomeEnhance() {
  const main = document.getElementById('main');
  if (!main) return;
  const live = v38Live();
  const h1 = main.querySelector('.welcome h1');
  if (h1) h1.textContent = `Hello, ${(live && V38.displayName) || 'bạn'}!`;   // UX-OBS-1: không còn tên mẫu cố định
  const tag = main.querySelector('.line .tag');
  if (tag && /Prototype/.test(tag.textContent)) tag.textContent = live ? 'Connected · mỗi khối ghi rõ nguồn dữ liệu' : 'Chưa kết nối · Dữ liệu mẫu';
  const stats = main.querySelector('.home-stats');
  if (stats) {
    if (live) {
      stats.outerHTML = `<section class="card v38-overview" aria-labelledby="v38-ov"><div class="line"><h2 id="v38-ov">Tổng quan hôm nay</h2>${v38Src('live')}</div><div id="v38-overview" class="grid v38-metrics">${v38Loading('tổng quan')}</div></section>`;
      v38OverviewLoad();
    } else {
      stats.insertAdjacentHTML('beforebegin', `<div class="v38-srcline">${v38Src('demo')} Các số bên dưới là dữ liệu mẫu của V3.6.</div>`);
    }
  }
  const mark = (sel, kind, extra) => { const el = main.querySelector(sel); if (el && !el.querySelector('.v38-src')) { const t = el.querySelector('.line') || el; t.insertAdjacentHTML('beforeend', v38Src(kind, extra)); } };
  const cards = main.querySelectorAll('.home-bento > section.card');
  if (cards[0] && !cards[0].querySelector('.v38-src')) cards[0].querySelector('.line').insertAdjacentHTML('beforeend', v38Src('local'));
  if (cards[1] && !cards[1].querySelector('.v38-src')) cards[1].querySelector('.line').insertAdjacentHTML('beforeend', v38Src('demo', 'nguồn mẫu'));
  mark('.play-preview', 'demo', 'từ mẫu');
}
async function v38OverviewLoad() {
  const box = document.getElementById('v38-overview');
  if (!box) return;
  const seq = V38.seq;
  const tk = v38Ticket();
  try {
    const [p, daily, me] = await Promise.all([v38Get('progress', '/v1/knowledge/progress', 60000, tk), v38Get('daily', '/v1/analytics/daily', 60000, tk), v38Get('me', '/v1/me', 60000, tk)]);
    v38Check(tk);
    if (seq !== V38.seq || current !== 'home') return;
    const name = me && me.profile && v38Str(me.profile.displayName);
    { const h1 = document.querySelector('.welcome h1'); if (h1) h1.textContent = `Hello, ${name || 'bạn'}!`; }
    const t = (daily.items || []).find((x) => x.local_day === daily.to);
    box.innerHTML = `${v38Metric('Cần ôn hôm nay', p.counts.due, p.counts.overdue ? `gồm ${p.counts.overdue} quá hạn` : '', 'ov-due')}${v38Metric('Kiến thức mới', p.counts.new, '', 'ov-new')}${v38Metric('Mục trong kho', p.totals.knowledge, '', 'ov-knowledge')}
      <div class="card v38-metric" data-v38-metric="ov-time"><div class="muted">Thời gian học hôm nay</div><div class="v38-big">${t ? esc(eoscDur(t.visible_union_ms)) : '—'}</div><small class="muted">${t ? '' : 'chưa có dữ liệu'}</small></div>
      <p class="v38-small v38-span">Ôn và lưu kiến thức trong LAC Copilot · <button class="v38-link" onclick="goto('review')">Xem lịch ôn →</button> <button class="v38-link" onclick="goto('vocab')">Kho tri thức →</button></p>`;
    v38LacSay(p);
  } catch (e) {
    v38Fail(box, e, seq, 'v38Refresh()');
  }
}

/* ===================================================================================================
 * WP8.7 — vá lỗi kế thừa V3.6 trong lớp này
 * =================================================================================================== */
// IDA-07-001: daily() của V3.6 đọc a[3] (màu nền) làm liên kết bài đọc và a[4]/b[4] (URL) làm từ khoá. Bộ chủ đề là
// [tên, mô tả, emoji, màu, url, từ khoá]. Sửa ở MÃ NGUỒN trong bản dựng (build-v38.mjs: a[4] / a[5] / b[5]); ở đây chỉ gắn nhãn nguồn.
const v38DailyPrev = daily;
daily = function () {
  const html = v38DailyPrev();
  return html.replace('<h2>Hôm nay bạn muốn khám phá điều gì?</h2>', () => `<h2>Hôm nay bạn muốn khám phá điều gì?</h2>${v38Src('demo', 'nguồn gợi ý mẫu · chưa tự động')}`);
};
// IDA-07-002: bấm LAC lần hai khi đang "happy" (do chính lần bấm trước) → trở về bình thường ngay, không kẹt.
const V38_HELLO = 'Hello! Rất vui được gặp bạn.';
const v38LacReactPrev = lacReact;
lacReact = function (m, msg, hold) {
  if (m === 'happy' && msg === V38_HELLO && lacMood === 'happy' && lacMessage === V38_HELLO) {
    return v38LacReactPrev('normal', 'Cùng khám phá thêm một chút tiếng Anh nhé!', 0);
  }
  return v38LacReactPrev(m, msg, hold);
};
// IDA-07-004: store() (đã bọc try/catch trong bản dựng V3.8) gọi hàm này khi trình duyệt từ chối lưu. Giá trị vẫn có hiệu lực trong tab.
self.__eosStoreFail = function () {
  if (V38.storageWarned) return;
  V38.storageWarned = true;
  try { toast('Trình duyệt không cho lưu thêm (bộ nhớ đầy hoặc bị chặn). Thay đổi chỉ giữ trong tab này.'); } catch (_) { /* không chặn */ }
};
// Người dùng chủ động đăng xuất → không còn là "hết phiên".
const v38SignOutPrev = EOSC.signOut;
EOSC.signOut = async function () { V38.expired = false; const r = await v38SignOutPrev(); v38AcctSync(); return r; };
const v38SetCfgPrev = EOSC.setCfg;
EOSC.setCfg = function (url, key) {
  try { return v38SetCfgPrev(url, key); } catch (e) {
    if (e && (e.name === 'QuotaExceededError' || e.name === 'SecurityError')) throw new Error('Trình duyệt không cho lưu cấu hình (bộ nhớ đầy hoặc bị chặn).');
    throw e;
  }
};
// IDA-07-003: phím tắt "/" (tìm trong kho) và Esc (đóng hộp thoại) — bỏ qua khi đang gõ trong ô nhập, ô chọn hay vùng contentEditable.
function v38TypingTarget(t) { return !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || t.isContentEditable === true); }
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && V38.modal) { ev.preventDefault(); v38Close(); return; }
  if (V38.modal && ev.key === 'Tab') {
    const d = document.querySelector('.v38-dialog');
    const f = d ? [...d.querySelectorAll('button,[href],summary,[tabindex]:not([tabindex="-1"])')] : [];
    if (f.length) { const i = f.indexOf(document.activeElement); if (ev.shiftKey && i <= 0) { ev.preventDefault(); f[f.length - 1].focus(); } else if (!ev.shiftKey && i === f.length - 1) { ev.preventDefault(); f[0].focus(); } }
    return;
  }
  if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && !v38TypingTarget(ev.target) && current === 'vocab') {
    const q = document.getElementById('v38-q');
    if (q) { ev.preventDefault(); q.focus(); }
  }
});
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest && ev.target.closest('[data-v38-id]');
  if (b) { ev.preventDefault(); v38Detail(b.getAttribute('data-v38-id')); }
});
window.addEventListener('online', () => { if (['vocab', 'review', 'skills', 'history', 'home'].includes(current)) render(); });
window.addEventListener('offline', () => { const m = document.getElementById('main'); if (m && v38Live() && !m.querySelector('.v38-offline')) m.insertAdjacentHTML('afterbegin', '<div class="card v38-err v38-offline" role="status" data-v38-state="offline"><b>Bạn đang ngoại tuyến</b><p>Số liệu đang hiển thị có thể chưa mới nhất.</p></div>'); });

/* ---------- bản mẫu V3.6 (có nhãn) và bộ định tuyến ---------- */
function v38Proto(on) { V38.proto[current] = !!on; render(); }
function v38DemoBanner(page) {
  const live = v38Live();
  return `<div class="v38-demo-banner" role="note" data-v38-state="demo"><b>DỮ LIỆU MINH HOẠ</b><span>${live ? 'Bạn đang xem bản mẫu của V3.6 — không phải dữ liệu của bạn.' : 'Chưa đăng nhập ENGLISH OS Cloud — trang này là prototype V3.6 với dữ liệu mẫu.'}</span>${live ? `<button onclick="v38Proto(false)">← Về dữ liệu của bạn</button>` : `<button onclick="goto('account')">Kết nối →</button>`}</div>`;
}
const V38_PAGES = { vocab: [v38BankPage, () => v38BankLoad(false)], review: [v38ReviewPage, v38ReviewLoad], skills: [v38ProgressPage, v38ProgressLoad] };
const V38_SAMPLE_PAGES = { vocab: 'demo', review: 'demo', skills: 'demo', coach: 'concept', play: 'demo', study: 'demo' };
const v38RenderPrev = render;
render = function () {
  V38.seq++;
  v38AcctSync();                // WP8-QA-F01: đổi tài khoản → xoá trạng thái UI/bộ nhớ đệm của tài khoản trước TRƯỚC khi vẽ
  if (EOSC.signedIn()) V38.expired = false;
  if (V38.modal) { V38.modal = null; v38PaintModal(); }
  const main = document.getElementById('main');
  if (current === 'history') { main.innerHTML = v38HistoryPage(); if (v38Live()) v38HistoryLoad(); return; }
  if (V38_PAGES[current] && !V38.proto[current]) {
    if (v38Live()) {
      main.innerHTML = V38_PAGES[current][0]();
      if (current === 'review') { main.insertAdjacentHTML('afterbegin', lacPanel()); lacPaint(); }
      V38_PAGES[current][1]();
      return;
    }
    if (EOSC.cfg() && !EOSC.signedIn()) { main.innerHTML = v38NeedSignIn({ vocab: 'Kho tri thức', review: 'Ôn tập thông minh', skills: 'Tiến độ' }[current]); return; }
  }
  v38RenderPrev();
  if (current === 'home') v38HomeEnhance();
  // WP8.7 — a11y kế thừa V3.6 (axe "label"): ô nhập ở trang Trò chuyện với LAC chưa có nhãn liên kết → gắn đúng chữ đang hiển thị phía trên.
  if (current === 'coach') for (const [sel, name] of [['#goal', 'Điểm TOEIC mục tiêu'], ['#minutes', 'Phút học mỗi ngày'], ['#digesttime', 'Giờ nhận Daily English']]) { const el = main && main.querySelector(sel); if (el && !el.getAttribute('aria-label')) el.setAttribute('aria-label', name); }
  const kind = V38_SAMPLE_PAGES[current];
  if (kind === 'demo' && main && !main.querySelector('.v38-demo-banner')) main.insertAdjacentHTML('afterbegin', v38DemoBanner(current));
  if (kind === 'concept' && main) main.insertAdjacentHTML('afterbegin', `<div class="v38-demo-banner v38-concept-banner" role="note" data-v38-state="concept"><b>CONCEPT</b><span>Trò chuyện với LAC chưa kết nối mô hình AI nào — mọi câu trả lời ở đây là mô phỏng.</span></div>`);
};
