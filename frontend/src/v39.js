/* ===================================================================================================
 * ENGLISH OS V3.9 — Daily Discovery, phần giao diện (Phase 08 · P8-WP2). Lớp bổ sung trên V3.8 (v38.js không đổi).
 *  • Sở thích, bài đã đọc, bài đã lưu chỉ nằm trên trình duyệt này (localStorage). Không gửi đi đâu, không vào ENGLISH OS Cloud.
 *  • Nguồn mặc định là DANH SÁCH MẪU nhúng trong trang (D39_DATA). Nguồn thật đã viết nhưng TẮT: remoteEnabled = false là hằng số
 *    của bản dựng, không bật được bằng URL, localStorage hay thao tác trong trang. Chỉ PO duyệt mới dựng bản bật.
 *  • Tiêu đề và link là dữ liệu ngoài: qua DailyCore.cleanList rồi mới esc() vào HTML.
 * =================================================================================================== */
const D39_CONFIG = { remoteEnabled: false, remoteBase: 'https://raw.githubusercontent.com/khanh3m/english-os-daily/main/data/' };
const D39 = {
  now: () => Date.now(), key: 'dailyV39', cacheKey: 'dailyListsV39',
  adapter: D39_CONFIG.remoteEnabled
    ? DailyCore.remoteAdapter({ base: D39_CONFIG.remoteBase, fetchImpl: (u, o) => fetch(u, o) })
    : { name: 'fixture', load: async () => D39_DATA.lists },
  sources: D39_DATA.sources,
  evergreen: DailyCore.cleanList({ schemaVersion: 1, date: '2026-12-26', items: D39_DATA.evergreen }, D39_DATA.sources).items,
  st: null, lists: [], listsDay: null, status: 'loading', loading: null, tried: null, open: {}, wipe: false, saveAll: false,
};
const D39_LEVEL = { easy: 'Dễ', medium: 'Vừa', hard: 'Khó' };
const D39_HELLO = 'Tối nay mình khám phá gì nhỉ?';
const d39Topic = (t) => { const x = disTopics[DailyCore.TOPICS.indexOf(t)]; return x ? { name: x[0], desc: x[1], icon: x[2], color: x[3] } : null; };
const d39Day = () => DailyCore.dayKey(D39.now(), D39.st ? D39.st.prefs.time : '21:30');
const d39Dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
const d39Num = (n) => n.toLocaleString('vi-VN');
const d39Min = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
const d39Date = (iso) => (iso ? new Date(iso).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Chưa rõ');
const d39Host = (u) => new URL(u).hostname.replace(/^www\./, '');
const d39Save = () => store(D39.key, D39.st);

function d39Init() {
  if (D39.st) return;
  D39.st = DailyCore.cleanState(load(D39.key, null), D39.sources, DailyCore.dayKey(D39.now(), '21:30'));
  const c = load(D39.cacheKey, null);
  // Bộ nhớ đệm phải đúng nguồn đang dùng: danh sách mẫu không được lẫn vào bản nối nguồn thật và ngược lại.
  if (c && c.from === D39.adapter.name && DailyCore.isDay(c.day) && Array.isArray(c.lists)) { D39.lists = c.lists.map((l) => DailyCore.cleanList(l, D39.sources)).filter(Boolean); D39.listsDay = c.day; }
}
/** Tải tự động tối đa một lần thành công mỗi ngày; thất bại thì chờ người dùng bấm hoặc có mạng lại. */
function d39Load(force) {
  d39Init();
  const day = d39Day();
  if (!D39.st.prefs.fetch) { D39.status = 'off'; return null; }
  if (D39.loading) return D39.loading;
  if (!force && (D39.listsDay === day || D39.tried === day)) { if (D39.listsDay === day) D39.status = 'ready'; return null; }
  D39.tried = day; D39.status = 'loading';
  D39.loading = Promise.resolve().then(() => D39.adapter.load(day)).then((raw) => {
    if (!D39.st.prefs.fetch) return;
    const lists = (Array.isArray(raw) ? raw : []).map((l) => DailyCore.cleanList(l, D39.sources)).filter(Boolean);
    if (raw && raw.length && !lists.length) throw Object.assign(new Error('danh sách hỏng'), { code: 'invalid' });
    D39.lists = lists; D39.listsDay = day; D39.status = 'ready';
    store(D39.cacheKey, { from: D39.adapter.name, day, lists });
  }).catch((e) => { D39.status = e && (e.code === 'offline' || e.code === 'timeout') ? 'offline' : 'error'; })
    .then(() => { D39.loading = null; if (!D39.st.prefs.fetch) D39.status = 'off'; if (current === 'daily') d39Mood(d39Refresh()); else if (current === 'home') d39Home(); });
  return D39.loading;
}
/** Lựa chọn hiện tại; đang tải lần đầu thì null để không hiện bài rồi đổi ngay trước mắt người đọc. */
function d39Pick() {
  if (D39.status === 'loading' && D39.listsDay === null) return null;
  const day = d39Day(), pool = DailyCore.buildPool(D39.lists, D39.evergreen, day), p = DailyCore.ensureDay(D39.st, pool, day);
  d39Save();
  return { day, pool, ...p };
}

/* ---------- vẽ ---------- */
function d39Reason(i) {
  const p = D39.st.prefs;
  if (i.kind === 'audio') return i.hasTranscript ? 'Có chữ đi kèm, hợp để shadowing' : 'Nghe là chính, shadowing thì tuỳ bạn';
  const t = d39Topic(i.topic).name;
  if (i.evergreen) return `${t} hôm nay chưa có bài mới, đây là một bài đọc bền lâu.`;
  return p.mode === 'fav' && p.topics.includes(i.topic) ? `Vì bạn chọn ${t}` : `LAC gợi ý ${t} cho hôm nay`;
}
function d39Fit(i) {
  const m = D39.st.prefs.minutes, f = i.modes[m];
  if (f.fit === 'unknown') return `Chưa rõ độ dài. Đọc thoải mái, dừng khi thấy đủ.`.replace('Đọc', i.kind === 'audio' ? 'Nghe' : 'Đọc');
  if (i.kind === 'audio') return f.fit === 'full' ? `Nghe trọn bài trong khoảng ${m} phút` : `${m} phút: nghe khoảng ${d39Min(f.seconds)} đầu là đủ`;
  return f.fit === 'full' ? `Đọc trọn bài trong khoảng ${m} phút` : `${m} phút: đọc khoảng ${d39Num(f.words)} từ đầu là đủ`;
}
function d39Facts(i) {
  const size = i.kind === 'audio' ? ['Thời lượng', i.durationSec ? d39Min(i.durationSec) : 'Chưa rõ'] : ['Độ dài', i.words ? d39Num(i.words) + ' từ' : 'Chưa rõ'];
  return [['Nguồn', D39.sources[i.source].name], ['Ngày đăng', d39Date(i.publishedAt)], size, ['Độ khó ước lượng', D39_LEVEL[i.level] || 'Chưa rõ']]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
}
const d39Btn = (act, kind, label, cls = '', extra = '') => `<button type="button" class="${cls}" data-d39="${act}" data-k="${esc(kind)}" ${extra}>${label}</button>`;
function d39Card(kind, i) {
  const audio = kind === 'audio', name = audio ? 'bài nghe' : 'bài đọc', st = D39.st;
  if (!i) {
    const noAuto = !audio && !DailyCore.activeTopics(st.prefs).length;
    return `<article class="card d39-card" data-d39-card="${kind}" data-d39-state="empty"><span class="pill">${audio ? 'NGHE' : 'ĐỌC'}</span><div class="d39-empty"><span aria-hidden="true">🍃</span>
      <h2>${noAuto ? 'Chủ đề này chưa có nguồn tự động' : audio ? 'Mình hết bài nghe rồi' : 'Mình hết bài trong chủ đề này rồi'}</h2><p>${noAuto ? 'Bạn chọn thêm một chủ đề khác trong Sở thích nha.' : audio ? 'Nghỉ tai một chút, hoặc xem lại những bài đã lướt qua.' : 'Thử chủ đề khác nha? Hoặc xem lại những bài đã lướt qua.'}</p>
      <div class="d39-row">${noAuto ? '' : d39Btn('restart', kind, 'Xem lại từ đầu', 'primary')}${audio ? '' : d39Btn('prefs', kind, 'Đổi chủ đề')}</div></div></article>`;
  }
  const seen = st.seen[i.id], done = !!seen && seen.how === 'done', saved = !!st.saved[i.id], t = audio ? null : d39Topic(i.topic), src = D39.sources[i.source], fb = st.feedback[i.id];
  const cover = cover35(audio).replace(/<b>[^<]*<\/b>/, () => `<b>${audio ? '🎧 LISTENING' : t.icon + ' ' + esc(t.name)}</b>`).replace('class="cover', () => `style="${t ? `--topic:${t.color}` : ''}" class="d39-cover cover`);
  return `<article class="card d39-card" data-d39-card="${kind}" data-d39-id="${i.id}" aria-labelledby="d39-t-${kind}">
    ${cover}
    <div class="d39-tags"><span class="pill">${audio ? 'NGHE' : 'ĐỌC'}</span>${i.evergreen ? '<span class="v38-pill">Bài bền lâu</span>' : i.listDate === st.day.date ? `<span class="v38-pill v38-pill-due">Bài mới · danh sách ${d39Dm(i.listDate)}</span>` : `<span class="v38-pill">Từ danh sách ${d39Dm(i.listDate)}</span>`}</div>
    <h2 id="d39-t-${kind}" lang="en" class="d39-title" tabindex="-1">${esc(i.title)}</h2>
    <p class="d39-why">${esc(d39Reason(i))}</p>
    <dl class="d39-facts">${d39Facts(i)}</dl>
    <p class="d39-fit">${esc(d39Fit(i))}</p>
    <div class="d39-row d39-main"><a class="d39-open" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer" data-d39-link="${kind}">Mở ${name} ↗<span class="v38-sr"> (mở trang ngoài ${esc(d39Host(i.url))} ở tab mới)</span></a>${d39Btn('swap', kind, `Đổi bài ↻<span class="v38-sr"> ${audio ? 'nghe' : 'đọc'}</span>`)}</div>
    <p class="d39-host">Trang gốc: ${esc(d39Host(i.url))}</p>
    <div class="d39-row d39-marks"><label class="d39-check"><input type="checkbox" data-d39="done" data-k="${kind}" ${done ? 'checked' : ''}> ${audio ? 'Đã nghe' : 'Đã đọc'}</label>${d39Btn('save', kind, saved ? '♥ Đã lưu' : '♡ Để sau', saved ? 'on' : '', `aria-pressed="${saved}" aria-label="Lưu ${name} này để sau"`)}</div>
    <div class="d39-row d39-rate" role="group" aria-label="${audio ? 'Bài nghe' : 'Bài đọc'} này thế nào?">${[['no', '👎 Chưa hợp'], ['ok', '😐 Bình thường'], ['yes', '👍 Thú vị']].map(([v, n]) => d39Btn('rate-' + v, kind, n, fb === v ? 'on' : '', `aria-pressed="${fb === v}"`)).join('')}</div>
    <details data-d39-open="more-${kind}" ${D39.open['more-' + kind] ? 'open' : ''}><summary>⋯ Thêm</summary><div class="d39-row">${d39Btn('hide', kind, 'Ẩn bài này')}${d39Btn('broken', kind, 'Link bị hỏng')}</div>
      <p class="v38-small">Hai nút này chỉ ẩn bài trên máy bạn, không gửi báo cáo đi đâu.</p><p class="v38-small"><b>Nguồn và giấy phép:</b> ${esc(src.name)} — ${esc(src.license)}. ENGLISH OS chỉ giữ tiêu đề và link; nội dung thuộc về trang gốc.</p></details>
  </article>`;
}
const d39Skeleton = () => `<div class="grid two d39-cards" role="status" aria-busy="true" data-d39-state="loading">${['bài đọc', 'bài nghe'].map((n) => `<div class="card d39-card d39-skel"><i class="d39-sk-cover"></i><i></i><i></i><i class="s"></i><span class="v38-sr">Đang tìm ${n}…</span></div>`).join('')}</div>`;

function d39Notice(p) {
  const box = (state, title, text, btn) => `<div class="card d39-note" role="status" data-d39-state="${state}"><div><b>${title}</b><p>${text}</p></div>${btn}</div>`;
  const have = p && p.pool.latest, using = have ? `Đang dùng danh sách ngày ${d39Dm(p.pool.latest)} đã tải trước đó.` : 'Trong lúc đó, đây là các bài bền lâu có sẵn trong trang.';
  if (D39.status === 'off') return box('off', 'Bạn đang tắt tải danh sách mới', `${have ? using : 'Trang chỉ dùng các bài bền lâu có sẵn.'} Khi bật, mỗi ngày trang tải một danh sách tiêu đề và link công khai, không gửi kèm sở thích của bạn.`, d39Btn('fetch-on', '', 'Bật lại', 'primary'));
  if (D39.status === 'offline') return box('offline', 'Chưa có mạng', `${using} Bấm mở bài sẽ cần mạng.`, d39Btn('retry', '', 'Thử lại'));
  if (D39.status === 'error') return box('error', 'Chưa lấy được danh sách hôm nay', using, d39Btn('retry', '', 'Thử lại'));
  if (D39.status === 'ready' && p && p.pool.latest !== p.day) return box('stale', 'Hôm nay chưa có bài mới', have ? `Đây là bài hay từ ${d39Dm(p.pool.latest)}.` : 'Đây là các bài bền lâu, đọc lúc nào cũng được.', d39Btn('retry', '', 'Xem lại danh sách'));
  return '';
}
function d39Topics() {
  const p = D39.st.prefs;
  return `<div class="discovery-topics">${DailyCore.TOPICS.map((id) => { const t = d39Topic(id), on = p.topics.includes(id), auto = DailyCore.AUTO_TOPICS.includes(id);
    return `<button type="button" style="--topic:${t.color}" class="dis-topic ${on ? 'on' : ''}" aria-pressed="${on}" data-d39="topic" data-k="${id}"><b>${t.icon} ${esc(t.name)} ${on ? '✓' : ''}</b><small>${auto ? esc(t.desc) : 'Chưa có nguồn tự động'}</small></button>`; }).join('')}</div>`;
}
const d39Ask = () => `<section class="card d39-ask" data-d39-state="ask" aria-labelledby="d39-ask"><h2 id="d39-ask" tabindex="-1">Bạn thích chủ đề nào?</h2><p>Chọn vài chủ đề, hoặc cứ để LAC chọn. Đổi lúc nào cũng được.</p>${d39Topics()}<div class="d39-row">${d39Btn('ask-done', '', 'Xong, xem bài thôi', 'primary', D39.st.prefs.topics.length ? '' : 'disabled')}${d39Btn('ask-auto', '', '✦ Để LAC chọn')}</div></section>`;
const d39Sel = (k, label, opts) => `<label class="dis-field">${label}<select data-d39="set" data-k="${k}">${opts.map(([v, n]) => `<option value="${v}" ${String(D39.st.prefs[k]) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
function d39Prefs() {
  const p = D39.st.prefs;
  return `<details class="card d39-fold" data-d39-open="prefs" ${D39.open.prefs ? 'open' : ''}><summary>Sở thích</summary>
    <div class="dis-controls" role="group" aria-label="Cách chọn chủ đề">${d39Btn('mode', 'auto', '✦ LAC gợi ý', p.mode === 'auto' ? 'on' : '', `aria-pressed="${p.mode === 'auto'}"`)}${d39Btn('mode', 'fav', '♡ Chủ đề yêu thích', p.mode === 'fav' ? 'on' : '', `aria-pressed="${p.mode === 'fav'}"`)}</div>
    ${p.mode === 'auto' ? '<p>LAC xoay vòng cả 6 chủ đề có nguồn, để mỗi ngày một khác. Đây là luật có sẵn, không phải AI.</p>' : d39Topics()}
    <div class="dis-settings d39-settings">${d39Sel('minutes', 'Bạn rảnh khoảng', [[5, '5 phút'], [10, '10 phút'], [20, '20 phút']])}${d39Sel('level', 'Độ khó ưu tiên', [['auto', 'Không quan trọng'], ['easy', 'Dễ'], ['medium', 'Vừa'], ['hard', 'Khó']])}<label class="dis-field">Giờ đổi sang bài mới (giờ Việt Nam)<input type="time" value="${p.time}" data-d39="set" data-k="time"></label></div>
    <p class="v38-small">Phút tính theo tốc độ đọc 150 từ/phút, chừa một phần cho việc chọn từ. Độ khó do máy ước lượng từ độ dài câu và từ, không phải trình độ CEFR.</p>
    <hr class="d39-hr"><label class="d39-check"><input type="checkbox" data-d39="fetch" ${p.fetch ? 'checked' : ''}> Tải danh sách mới mỗi ngày</label>
    <p class="v38-small">Sở thích, bài đã đọc và bài đã lưu chỉ nằm trên trình duyệt này.</p>
    <div class="d39-row">${D39.wipe ? `<b>Xoá hết sở thích, bài đã đọc và bài đã lưu?</b>${d39Btn('wipe-yes', '', 'Xoá hết')}${d39Btn('wipe-no', '', 'Giữ lại', 'primary')}` : `${Object.values(D39.st.seen).some((e) => e.how === 'hidden') ? d39Btn('unhide', '', 'Hiện lại bài đã ẩn') : ''}${d39Btn('wipe', '', 'Xoá dữ liệu Daily trên máy này')}`}</div></details>`;
}
function d39Saved() {
  const all = Object.values(D39.st.saved).sort((a, b) => b.on.localeCompare(a.on) || a.item.title.localeCompare(b.item.title)), show = D39.saveAll ? all : all.slice(0, 20);
  return `<details class="card d39-fold" data-d39-open="saved" ${D39.open.saved ? 'open' : ''}><summary>Đã lưu${all.length ? ` (${all.length})` : ''}</summary>${all.length ? `<ul class="d39-list">${show.map(({ item: i, on }) => `<li><div><a class="link" lang="en" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)} ↗</a><small>${i.kind === 'audio' ? '🎧 Nghe' : '▤ Đọc'} · ${esc(D39.sources[i.source].name)} · đăng ${d39Date(i.publishedAt).toLowerCase()} · lưu ${d39Dm(on)}${D39.st.seen[i.id] && D39.st.seen[i.id].how === 'done' ? ' · đã xem ✓' : ''}</small></div>${d39Btn('unsave', i.id, 'Bỏ lưu', '', `aria-label="Bỏ lưu: ${esc(i.title)}"`)}</li>`).join('')}</ul>${all.length > show.length ? d39Btn('save-all', '', `Xem thêm ${all.length - show.length} bài`) : ''}` : '<p>Chưa có bài nào. Bấm ♡ Để sau ở bài bạn thích, mình giữ giúp.</p>'}</details>`;
}
const d39How = () => `<details class="card d39-fold" data-d39-open="how" ${D39.open.how ? 'open' : ''}><summary>Cách luyện nhẹ nhàng (5–15 phút)</summary><div class="grid three d39-how">
  <div><h3>▤ Đọc</h3><ol><li>Lướt tiêu đề và đoạn đầu.</li><li>Đọc tiếp, chưa tra từ vội.</li><li>Tự trả lời: bài này nói gì?</li><li>Giữ tối đa 3 cụm từ bạn thích.</li></ol></div>
  <div><h3>🎧 Nghe</h3><ol><li>Nghe một lần, không nhìn chữ.</li><li>Tự nói ý chính.</li><li>Nghe lại, có chữ hoặc phụ đề nếu nguồn có.</li></ol></div>
  <div><h3>♫ Shadowing</h3><ol><li>Chọn một đoạn 30–60 giây.</li><li>Nghe một lần.</li><li>Nói đè theo, chú ý nhịp và nối âm.</li><li>Lặp 3 lần.</li></ol></div></div><p class="v38-small">Không chấm điểm. Làm một phần cũng tốt.</p></details>`;
const d39Capture = () => `<section class="card d39-capture"><span aria-hidden="true">🌱</span><div><h2>Gặp từ hay?</h2><p>Mở LAC Copilot cạnh trang báo, bấm <b>＋ Lưu nhanh</b> rồi tự viết câu của mình. Từ sẽ vào Kho và được ôn như thường lệ.</p></div></section>`;

function d39Body(p) {
  const ask = !D39.st.prefs.asked;
  return `<div class="d39-listline"><span>${p ? (p.pool.latest ? `Danh sách ngày ${d39Dm(p.pool.latest)}` : 'Bộ bài bền lâu') : 'Đang tìm bài cho bạn…'}</span>${D39.adapter.name !== 'remote' ? v38Src('demo', 'danh sách thử, chưa tự cập nhật') : ''}</div>
    ${ask ? d39Ask() : ''}${d39Notice(p)}${p ? `<div class="grid two d39-cards">${d39Card('article', p.article)}${d39Card('audio', p.audio)}</div>` : d39Skeleton()}
    ${d39Capture()}${d39Saved()}${d39How()}${d39Prefs()}`;
}
function d39Page() {
  return `<div class="top"><div><div class="muted">ENGLISH OS / DAILY DISCOVERY</div><h1>Daily Discovery</h1><p>Một chút tiếng Anh, một chút khám phá mỗi ngày.</p></div></div>
    <section class="welcome d39-hero"><div><span class="pill">LAC · BẠN ĐỒNG HÀNH</span><h2 class="lac-message">${D39_HELLO}</h2><p>Đọc một chút, hoặc chỉ nghe thôi cũng ổn.</p><button type="button" class="lac-motion-toggle" onclick="lacToggle()">${document.documentElement.dataset.lacMotion === 'on' ? 'Tắt chuyển động' : 'Bật chuyển động'}</button></div>${lacArt}</section><div id="d39-body"></div>`;
}
/** Đọc khung nào đang mở ngay từ trang: sự kiện "toggle" đến trễ, nên thao tác nhanh ngay sau khi mở khung từng làm khung tự đóng. */
function d39Sync() { document.querySelectorAll('#d39-body details[data-d39-open]').forEach((d) => { D39.open[d.dataset.d39Open] = d.open; }); }
function d39Refresh() { d39Sync(); return d39Paint(); }
/** Vẽ lại phần thân (không đụng LAC để hoạt ảnh không giật) và trả con trỏ bàn phím về đúng nút. */
function d39Paint(focus) {
  const box = document.getElementById('d39-body');
  if (!box || !D39.st) return null;
  const a = document.activeElement, key = a && box.contains(a) && a.dataset.d39 ? [a.dataset.d39, a.dataset.k] : null;
  const p = d39Pick();
  box.innerHTML = d39Body(p);
  const f = focus ? box.querySelector(focus) : key && [...box.querySelectorAll('[data-d39]')].find((e) => e.dataset.d39 === key[0] && e.dataset.k === key[1]);
  if (f) f.focus({ preventScroll: !focus });
  return p;
}
function d39Say(text) {
  let el = document.getElementById('d39-live');
  if (!el) { el = document.createElement('div'); el.id = 'd39-live'; el.className = 'v38-sr'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = ''; setTimeout(() => { el.textContent = text; }, 30);
}
function d39Lac(mood, msg, extra) { lacReact(mood, msg, 0); clearTimeout(D39.calm); D39.calm = setTimeout(() => { if (current === 'daily' && lacMessage === msg) lacReact('normal', D39_HELLO, 0); }, 6000); d39Say(extra ? msg + ' ' + extra : msg); }

/* ---------- thao tác ---------- */
function d39Act(act, k, el) {
  d39Sync();
  const st = D39.st, day = d39Day(), pool = DailyCore.buildPool(D39.lists, D39.evergreen, day), p = st.prefs;
  const item = (k === 'article' || k === 'audio') && st.day ? pool.items.find((i) => i.id === st.day[k]) : null;
  const next = (i, kind) => (i ? `Bài mới: ${i.title}` : kind === 'audio' ? 'Hết bài nghe để đổi.' : 'Hết bài đọc để đổi.');
  let focus = null;
  if (act === 'swap' && item) { const i = DailyCore.swap(st, pool, day, k); d39Lac('think', i ? 'Để mình tìm bài khác nha.' : 'Mình hết bài rồi. Thử chủ đề khác nha?', next(i, k)); focus = i ? null : `[data-d39-card="${k}"] button`; }
  else if (act === 'restart') { DailyCore.restart(st, pool, day, k); focus = `#d39-t-${k}`; }
  else if (act === 'done' && item) { DailyCore.mark(st, item, el.checked ? 'done' : null, day); if (el.checked) d39Lac('happy', 'Hay quá! Có từ nào muốn giữ lại không?'); }
  else if (act === 'save' && item) { const on = !st.saved[item.id]; DailyCore.save(st, item, on, day); d39Say(on ? 'Đã lưu để sau.' : 'Đã bỏ lưu.'); }
  else if (act === 'unsave' && st.saved[k]) { DailyCore.save(st, st.saved[k].item, false, day); d39Say('Đã bỏ lưu.'); focus = '[data-d39-open="saved"] summary'; }
  else if (act === 'save-all') { D39.saveAll = true; focus = '[data-d39-open="saved"] summary'; }
  else if (act.startsWith('rate-') && item) { DailyCore.rate(st, item, act.slice(5)); if (st.feedback[item.id]) d39Lac(act === 'rate-yes' ? 'happy' : 'normal', act === 'rate-no' ? 'Mình ghi nhớ rồi. Muốn đổi bài khác không?' : act === 'rate-yes' ? 'Vui quá! Mình sẽ để ý thêm chủ đề này.' : 'Mình ghi nhớ rồi nha.'); }
  else if ((act === 'hide' || act === 'broken') && item) { DailyCore.mark(st, item, 'hidden', day); D39.open['more-' + k] = false; const i = DailyCore.swap(st, pool, day, k); d39Lac('think', act === 'hide' ? 'Mình cất bài đó đi rồi.' : 'Cảm ơn bạn, mình đổi bài khác nha.', next(i, k)); focus = i ? `#d39-t-${k}` : `[data-d39-card="${k}"] button`; }
  else if (act === 'unhide') { for (const [id, e] of Object.entries(st.seen)) if (e.how === 'hidden') delete st.seen[id]; focus = '[data-d39-open="prefs"] summary'; d39Say('Đã hiện lại các bài đã ẩn.'); }
  else if (act === 'topic') { p.topics = p.topics.includes(k) ? p.topics.filter((t) => t !== k) : DailyCore.TOPICS.filter((t) => t === k || p.topics.includes(t)); }
  else if (act === 'mode') p.mode = k;
  else if (act === 'ask-done') { p.asked = true; p.mode = 'fav'; focus = '#d39-t-article,[data-d39-card="article"] button'; d39Lac('happy', 'Mình nhớ rồi nha!'); }
  else if (act === 'ask-auto') { p.asked = true; p.mode = 'auto'; focus = '#d39-t-article,[data-d39-card="article"] button'; d39Lac('happy', 'Để mình lo!'); }
  else if (act === 'prefs') { D39.open.prefs = true; p.mode = 'fav'; focus = '[data-d39-open="prefs"] summary'; }
  else if (act === 'set') { if (k === 'minutes') p.minutes = Number(el.value); else if (k === 'level') p.level = el.value; else if (k === 'time' && /^([01]\d|2[0-3]):[0-5]\d$/.test(el.value)) { p.time = el.value; D39.tried = null; } }
  else if (act === 'fetch' || act === 'fetch-on') { p.fetch = act === 'fetch-on' || el.checked; D39.tried = null; }
  else if (act === 'retry') { D39.listsDay = D39.lists.length ? D39.listsDay : null; d39Load(true); }
  else if (act === 'wipe') { D39.wipe = true; focus = '[data-d39="wipe-no"]'; }
  else if (act === 'wipe-no') { D39.wipe = false; focus = '[data-d39="wipe"]'; }
  else if (act === 'wipe-yes') { D39.wipe = false; D39.st = DailyCore.newState(); D39.st.prefs.fetch = p.fetch; D39.lists = []; D39.listsDay = null; D39.tried = null; D39.open = {}; try { localStorage.removeItem('eos_' + D39.cacheKey); } catch (_) { /* bộ nhớ bị chặn thì vốn không lưu gì */ } toast('Đã xoá dữ liệu Daily trên máy này'); }
  if (act.startsWith('wipe-yes') || act === 'set' || act.startsWith('fetch')) d39Load(false);
  d39Save();
  d39Paint(focus);
}
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest && ev.target.closest('#d39-body button[data-d39]');
  if (b && !b.disabled) d39Act(b.dataset.d39, b.dataset.k, b);
});
document.addEventListener('change', (ev) => {
  const e = ev.target;
  if (e && e.dataset && e.dataset.d39 && e.closest('#d39-body') && e.tagName !== 'BUTTON') d39Act(e.dataset.d39, e.dataset.k, e);
});
document.addEventListener('toggle', (ev) => { const k = ev.target && ev.target.dataset && ev.target.dataset.d39Open; if (k) D39.open[k] = ev.target.open; }, true);
window.addEventListener('online', () => { if (D39.st && D39.status === 'offline') { D39.tried = null; d39Load(false); if (current === 'daily') d39Refresh(); } });
// Trang để mở qua giờ đổi bài → làm mới khi người dùng quay lại tab, không đổi bài ngay dưới mắt họ.
document.addEventListener('visibilitychange', () => { if (!document.hidden && current === 'daily' && D39.st && D39.st.day && D39.st.day.date !== d39Day()) { d39Load(false); d39Refresh(); } });

/* ---------- nối vào V3.8 ---------- */
daily = d39Page;
function d39Home() {
  const card = document.querySelectorAll('#main .home-bento > section.card')[1];
  if (!card || current !== 'home') return;
  const p = d39Pick(), row = (kind, i) => `<div class="dis-preview" data-d39-home="${kind}">${cover35(kind === 'audio')}<h3 ${i ? 'lang="en"' : ''}>${i ? esc(i.title) : p ? 'Hôm nay để trống cũng được' : 'Đang tìm bài…'}</h3><p>${i ? `${kind === 'audio' ? 'Nghe' : esc(d39Topic(i.topic).name)} · ${esc(D39.sources[i.source].name)}` : 'Ghé Daily để chọn chủ đề khác'}</p><button onclick="goto('daily')">${kind === 'audio' ? 'Xem bài nghe' : 'Xem bài đọc'} →</button></div>`;
  card.innerHTML = `<div class="line"><h2>Daily Discovery</h2>${D39.adapter.name !== 'remote' ? v38Src('demo', 'danh sách thử') : ''}</div><p>Khám phá thế giới qua tiếng Anh.</p>${row('article', p && p.article)}${row('audio', p && p.audio)}`;
}
/** Lời chào theo tình trạng danh sách; gọi khi mở trang và khi tải xong, không gọi sau từng thao tác. */
function d39Mood(p) {
  if (D39.status === 'ready' && p && p.pool.latest !== p.day) lacReact('rest', p.pool.latest ? `Hôm nay chưa có bài mới. Đây là bài hay từ ${d39Dm(p.pool.latest)}.` : 'Hôm nay mình đọc lại bài bền lâu nha.', 0);
  else lacReact('normal', D39_HELLO, 0);
}
const d39RenderPrev = render;
render = function () {
  d39RenderPrev();
  if (current !== 'daily' && current !== 'home') return;
  d39Load(false);
  if (current === 'home') { d39Home(); return; }
  d39Mood(d39Paint());
};
