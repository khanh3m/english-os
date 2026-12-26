/* ===================================================================================================
 * ENGLISH OS V4.0 (MVP) — Nghe & nhắc lại + LAC Coach theo luật. Lớp bổ sung trên V3.9 (v38.js, v39.js không đổi).
 *  • Giọng đọc: chỉ dùng giọng CÀI SẴN TRÊN MÁY (localService). Giọng trực tuyến của trình duyệt gửi câu ra máy chủ của hãng → không dùng.
 *  • Ghi âm: chỉ nằm trong bộ nhớ của tab, không tải lên, không lưu; mất khi sang câu khác, rời trang hoặc bấm xoá.
 *  • Coach: luật cố định trong PracticeCore, không có mô hình AI.
 * =================================================================================================== */
const V40 = { st: null, src: 'sample', mine: null, mineErr: null, mineI: 0, acct: null, shown: false, typed: '', result: null, counted: null, rec: null, stream: null, url: null, recState: 'idle', recErr: '', timer: null, playing: false, q: null, coach: null };
const V40_LEVEL = { easy: 'Dễ', medium: 'Vừa', hard: 'Khó' };
const V40_MAXREC = 30000;
const v40Today = () => new Intl.DateTimeFormat('en-CA', { timeZone: V38.tz || 'Asia/Ho_Chi_Minh' }).format(new Date());
const v40Save = () => store('listenV40', V40.st);
function v40Init() {
  if (!V40.st) V40.st = PracticeCore.cleanState(load('listenV40', null));
  if (V40.acct !== v38Acct()) { v40Drop(); Object.assign(V40, { acct: v38Acct(), mine: null, mineErr: null, mineI: 0, src: 'sample', shown: false, typed: '', result: null, coach: null, q: null }); }
}
const v40List = () => (V40.src === 'mine' ? V40.mine || [] : PracticeCore.SENTENCES.filter((s) => s.level === V40.st.level));
const v40Index = () => { const n = v40List().length; return n ? (V40.src === 'mine' ? V40.mineI : V40.st.pos[V40.st.level]) % n : 0; };
const v40Cur = () => v40List()[v40Index()] || null;

/* ---------- giọng đọc ---------- */
const v40HasTts = () => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
function v40Voice() {
  const v = v40HasTts() ? speechSynthesis.getVoices().filter((x) => x.localService === true && /^en([-_]|$)/i.test(x.lang)) : [];
  return v.find((x) => /^en[-_]US/i.test(x.lang)) || v[0] || null;
}
function v40Stop() { if (v40HasTts()) speechSynthesis.cancel(); V40.playing = false; }
function v40Play() {
  const c = v40Cur(), voice = v40Voice();
  if (!c || !voice || V40.recState === 'recording') return;
  if (V40.playing) { v40Stop(); v40Paint(); return; }
  v40Stop();
  const u = new SpeechSynthesisUtterance(c.text);
  u.voice = voice; u.lang = voice.lang; u.rate = V40.st.rate;
  u.onend = u.onerror = () => { if (V40.utter === u) { V40.playing = false; const b = document.querySelector('[data-v40="play"]'); if (b) b.textContent = '▶ Nghe câu'; } };
  V40.utter = u; V40.playing = true;
  speechSynthesis.speak(u);
  v40Paint();
}
if (v40HasTts() && speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', () => { if (current === 'listen') v40Paint(); });

/* ---------- ghi âm (chỉ trong bộ nhớ) ---------- */
function v40Mic() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder !== 'undefined'); }
function v40Release() { clearTimeout(V40.timer); if (V40.stream) V40.stream.getTracks().forEach((t) => t.stop()); V40.stream = null; }
/** Bỏ bản ghi hiện tại và tắt micro ngay. recId làm vô hiệu mọi lời đáp đến muộn (xin quyền, dừng ghi). */
function v40Drop() {
  V40.recId = (V40.recId || 0) + 1;
  const r = V40.rec; V40.rec = null;
  if (r && r.state !== 'inactive') r.stop();
  v40Release();
  if (V40.url) URL.revokeObjectURL(V40.url);
  V40.url = null; V40.recState = 'idle'; V40.recErr = '';
}
async function v40Record() {
  if (V40.recState === 'recording') { if (V40.rec && V40.rec.state !== 'inactive') V40.rec.stop(); return; }
  if (V40.recState === 'asking') return;
  v40Stop(); v40Drop();
  const id = V40.recId;
  V40.recState = 'asking'; v40Paint();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) {
    if (id !== V40.recId) return;
    V40.recState = 'idle';
    V40.recErr = e && e.name === 'NotFoundError' ? 'Không tìm thấy micro trên máy này. Bạn vẫn có thể nói theo mà không ghi âm.' : 'Trang chưa được dùng micro. Bấm biểu tượng ổ khoá cạnh địa chỉ để cho phép, hoặc cứ nói theo mà không ghi âm.';
    v40Paint(); return;
  }
  if (id !== V40.recId) { stream.getTracks().forEach((t) => t.stop()); return; }     // đã rời trang trong lúc chờ cấp quyền
  V40.stream = stream;
  const fail = () => { v40Drop(); V40.recErr = 'Trình duyệt không ghi âm được. Bạn vẫn có thể nói theo mà không ghi.'; v40Paint(); };
  try {
    const rec = new MediaRecorder(stream), parts = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
    rec.onerror = () => { if (id === V40.recId) fail(); };
    rec.onstop = () => {
      if (id !== V40.recId) return;
      v40Release(); V40.rec = null; V40.recState = parts.length ? 'ready' : 'idle';
      if (parts.length) { V40.url = URL.createObjectURL(new Blob(parts, { type: rec.mimeType })); v40Count(); } else V40.recErr = 'Bản ghi trống, bạn thử lại nhé.';
      v40Paint();
    };
    rec.start();
    V40.rec = rec; V40.recState = 'recording';
    V40.timer = setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, V40_MAXREC);
  } catch (_) { fail(); return; }
  v40Paint();
}

/* ---------- trang Nghe & nhắc lại ---------- */
/** Mỗi câu chỉ đếm một lần, dù vừa chép vừa nói. */
function v40Count() { const c = v40Cur(); if (!c || V40.counted === c.id) return; V40.counted = c.id; PracticeCore.addPractice(V40.st, v40Today()); v40Save(); lacReact('happy', 'Hay quá! Câu tiếp theo khi nào bạn sẵn sàng.', 0); }
function v40Reset() { v40Stop(); v40Drop(); Object.assign(V40, { shown: false, typed: '', result: null, counted: null }); }
function v40Go(step) {
  const n = v40List().length; if (!n) return;
  const i = (v40Index() + step + n) % n;
  if (V40.src === 'mine') V40.mineI = i; else { V40.st.pos[V40.st.level] = i; v40Save(); }
  v40Reset();
}
async function v40Mine() {
  if (!v38Live() || V40.mine) return;
  const tk = v38Ticket();
  V40.mineErr = null;
  try { const B = await v38Bank(false, tk); v38Check(tk); V40.mine = PracticeCore.fromKnowledge([...B.records.values()]); }
  catch (e) { if (e && e.code === 'stale_account') return; V40.mineErr = e; }
  if (current === 'listen' && V40.src === 'mine') v40Paint();
}
const v40B = (act, label, cls = '', extra = '') => `<button type="button" class="${cls}" data-v40="${act}" ${extra}>${label}</button>`;
function v40Result() {
  const r = V40.result;
  if (!r) return '';
  return `<div class="v40-result" data-v40-state="result"><p lang="en">${r.words.map((w) => (w.ok ? `<span>${esc(w.w)}</span>` : `<mark>${esc(w.w)}<span class="v38-sr"> (chưa nghe ra)</span></mark>`)).join(' ')}</p>
    <p class="v38-small">${r.right === r.total ? 'Bạn nghe ra hết cả câu.' : `Nghe ra ${r.right}/${r.total} từ. Từ tô vàng là từ nên nghe lại.`}${r.extra.length ? ` Từ bạn gõ thêm: <span lang="en">${esc(r.extra.slice(0, 12).join(', '))}</span>.` : ''}</p></div>`;
}
function v40Practice() {
  const c = v40Cur(), voice = v40Voice(), mine = V40.src === 'mine';
  if (mine && !v38Live()) return `<div class="card v38-state" data-v40-state="signed_out"><b>Câu trong Kho cần đăng nhập</b><p>Đăng nhập để luyện bằng câu ví dụ bạn đã lưu.</p><button type="button" class="primary" onclick="goto('account')">Đăng nhập</button></div>`;
  if (mine && V40.mineErr) return v38Error(V40.mineErr, 'V40.mineErr=null;v40Mine();v40Paint()');
  if (mine && !V40.mine) return v38Loading('câu của bạn');
  if (!c) return `<div class="card v38-state" data-v40-state="empty"><b>Kho chưa có câu ví dụ tiếng Anh nào</b><p>Khi lưu một từ trong LAC Copilot, thêm câu ví dụ từ 3 từ trở lên thì câu đó sẽ xuất hiện ở đây.</p>${v40B('src', 'Dùng câu có sẵn', 'primary', 'data-k="sample"')}</div>`;
  const rec = V40.recState;
  return `<section class="card v40-card" data-v40-id="${esc(c.id)}" aria-label="Câu đang luyện">
    <div class="line"><span class="pill">CÂU ${v40Index() + 1}/${v40List().length}</span>${mine ? `<span class="v38-small">Từ mục “${esc(c.from)}”</span>` : ''}</div>
    ${voice ? '' : `<div class="d39-note v40-warn" role="status" data-v40-state="no-voice"><div><b>Máy chưa có giọng đọc tiếng Anh</b><p>Windows: Cài đặt → Thời gian & ngôn ngữ → Giọng nói → Thêm giọng nói → English. Xong thì mở lại trình duyệt. Trong lúc đó bạn vẫn đọc theo chữ được.</p></div></div>`}
    <h2>1. Nghe</h2>
    <div class="d39-row">${v40B('play', V40.playing ? '■ Dừng' : '▶ Nghe câu', 'primary', voice && rec !== 'recording' ? '' : 'disabled')}
      <span class="d39-row" role="group" aria-label="Tốc độ">${PracticeCore.RATES.map((r) => v40B('rate', r === 0.7 ? 'Chậm' : r === 0.85 ? 'Vừa' : 'Thường', V40.st.rate === r ? 'on' : '', `data-k="${r}" aria-pressed="${V40.st.rate === r}"`)).join('')}</span>
      ${v40B('show', V40.shown ? 'Ẩn chữ' : 'Hiện chữ', '', `aria-pressed="${V40.shown}"`)}</div>
    ${V40.shown || !voice ? `<div class="v40-text" data-v40-text><p lang="en">${esc(c.text)}</p>${c.vi ? `<p class="v38-small">${esc(c.vi)}</p>` : ''}</div>` : '<p class="v38-small">Thử nghe một, hai lần trước khi xem chữ.</p>'}
    <h2>2. Chép lại <small class="muted">(không bắt buộc)</small></h2>
    <form class="v40-form" data-v40-form><input id="v40-typed" class="search" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="400" aria-label="Gõ câu bạn nghe được" placeholder="Gõ câu bạn nghe được" value="${esc(V40.typed)}"><button type="submit">So với câu gốc</button></form>${v40Result()}
    <h2>3. Nói theo</h2>
    <div class="d39-row">${v40Mic() ? v40B('rec', rec === 'recording' ? '■ Dừng ghi' : rec === 'asking' ? 'Đang chờ quyền micro…' : rec === 'ready' ? '● Ghi lại' : '● Ghi giọng mình', rec === 'recording' ? 'v40-live' : '', rec === 'asking' ? 'disabled' : '') : '<span class="v38-small" data-v40-state="no-mic">Trình duyệt này không ghi âm được. Bạn vẫn có thể nói theo.</span>'}${rec === 'ready' ? v40B('unrec', 'Xoá bản ghi') : ''}</div>
    ${rec === 'recording' ? '<p class="v38-small" role="status">Đang ghi, tự dừng sau 30 giây.</p>' : ''}${V40.recErr ? `<p class="v38-small warn" role="status" data-v40-state="mic-error">${esc(V40.recErr)}</p>` : ''}
    ${V40.url ? `<audio controls src="${esc(V40.url)}" aria-label="Bản ghi của bạn"></audio><p class="v38-small">Nghe bản ghi, rồi nghe lại câu mẫu để so. LAC không chấm phát âm.</p>` : ''}
    <p class="v38-small">Bản ghi chỉ nằm trong tab này, không gửi đi và không lưu lại.</p>
    <div class="d39-row v40-nav">${v40B('prev', '← Câu trước')}${v40B('next', 'Câu tiếp →', 'primary')}</div></section>`;
}
function v40Body() {
  const n = PracticeCore.practisedToday(V40.st, v40Today()), a = D39.st ? (d39Pick() || {}).audio : null;
  return `<div class="d39-row v40-src" role="group" aria-label="Nguồn câu">${v40B('src', 'Câu có sẵn', V40.src === 'sample' ? 'on' : '', `data-k="sample" aria-pressed="${V40.src === 'sample'}"`)}${v40B('src', 'Câu trong Kho của mình', V40.src === 'mine' ? 'on' : '', `data-k="mine" aria-pressed="${V40.src === 'mine'}"`)}
      ${V40.src === 'sample' ? `<label class="v40-level">Độ khó <select data-v40-level>${PracticeCore.LEVELS.map((l) => `<option value="${l}" ${V40.st.level === l ? 'selected' : ''}>${V40_LEVEL[l]}</option>`).join('')}</select></label>` : ''}
      <span class="v38-small" data-v40-count>${n ? `Hôm nay: ${n} câu` : ''}</span></div>
    ${v40Practice()}
    ${a ? `<section class="card d39-capture"><span aria-hidden="true">🎧</span><div><h2>Nghe bài thật</h2><p><span lang="en">${esc(a.title)}</span> · ${esc(D39.sources[a.source].name)}${a.durationSec ? ' · ' + d39Min(a.durationSec) : ''}</p><p><a class="link v40-link" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">Mở bài nghe ↗</a>${a.hasTranscript ? ' <span class="v38-small">Có chữ đi kèm, chọn một đoạn 30–60 giây để nhắc lại.</span>' : ''}</p></div></section>` : ''}`;
}
const v40Hero = (say, sub) => `<section class="welcome d39-hero"><div><span class="pill">LAC · BẠN ĐỒNG HÀNH</span><h2 class="lac-message">${say}</h2><p>${sub}</p><button type="button" class="lac-motion-toggle" onclick="lacToggle()">${document.documentElement.dataset.lacMotion === 'on' ? 'Tắt chuyển động' : 'Bật chuyển động'}</button></div>${lacArt}</section>`;
function v40Page() {
  return `<div class="top"><div><div class="muted">ENGLISH OS / NGHE & NHẮC LẠI</div><h1>Nghe & nhắc lại</h1><p>Mỗi lần một câu, không tính giờ, không chấm điểm.</p></div></div>${v40Hero('Nghe một câu với mình nhé?', 'Ba câu là đủ cho một buổi.')}<div id="v40-body"></div>`;
}
function v40Paint(focus) {
  const box = document.getElementById(current === 'coach' ? 'v40-coach' : 'v40-body');
  if (!box) return;
  const inp = document.getElementById('v40-typed'); if (inp) V40.typed = inp.value;
  const a = document.activeElement, inBox = a && box.contains(a), key = inBox && a.dataset.v40 ? [a.dataset.v40, a.dataset.k] : null;
  const caret = inBox && a.id === 'v40-typed' ? [a.selectionStart, a.selectionEnd] : null;
  box.innerHTML = current === 'coach' ? v40CoachBody() : v40Body();
  if (caret && !focus) { const i = document.getElementById('v40-typed'); if (i) { i.focus({ preventScroll: true }); i.setSelectionRange(...caret); } return; }
  const f = focus ? box.querySelector(focus) : key && [...box.querySelectorAll('[data-v40]')].find((e) => e.dataset.v40 === key[0] && e.dataset.k === key[1] && !e.disabled);
  if (f) f.focus({ preventScroll: true });
}

/* ---------- LAC Coach ---------- */
const V40_Q = [['today', 'Hôm nay nên làm gì?'], ['weak', 'Phần nào mình hay quên?'], ['week', 'Tuần này mình ôn thế nào?'], ['next', 'Mấy ngày tới có bận không?']];
const v40Goal = () => { const n = Number(load('minutes', 80)); return Number.isInteger(n) && n >= 5 && n <= 240 ? n : 80; };
function v40CoachInput() {
  const C = V40.coach || {}, row = C.daily ? (C.daily.items || []).find((r) => r.local_day === C.daily.to) : null;
  const day = d39Day(), seen = D39.st ? Object.values(D39.st.seen).some((e) => e.how === 'done' && e.on === day) : false;
  return { progress: C.progress || null, dailyDone: seen, practised: PracticeCore.practisedToday(V40.st, v40Today()), todayMs: row && Number.isFinite(row.visible_union_ms) ? row.visible_union_ms : null, goalMinutes: v40Goal() };
}
function v40CoachBody() {
  const C = V40.coach, live = v38Live(), x = v40CoachInput();
  if (live && !C) return v38Loading('số liệu ôn tập của bạn');
  const state = !live ? `<div class="card v38-state" data-v40-state="signed_out"><b>Mình chưa thấy lịch ôn của bạn</b><p>Gợi ý bên dưới chỉ dựa vào Daily và phần luyện nghe trên trình duyệt này. Đăng nhập để mình xem cả thẻ đến hạn.</p><button type="button" class="primary" onclick="goto('account')">Đăng nhập</button></div>` : C.err ? v38Error(C.err, 'v40CoachRetry()') : '';
  const q = V40.q, ans = q && q !== 'today' ? PracticeCore.answer(q, x.progress, (iso) => v38Day(Date.parse(iso))) : '';
  return `${state}<section class="card" data-v40-plan><div class="line"><h2 id="v40-plan" tabindex="-1">Gợi ý cho hôm nay</h2>${v38Src(live && !C.err ? 'live' : 'local')}</div><ol class="v40-plan">${PracticeCore.plan(x).map((s) => `<li data-v40-tip="${s.id}"><div><b>${esc(s.title)}</b><p>${esc(s.why)}</p></div><button type="button" onclick="goto('${s.page}')">${esc(s.action)}</button></li>`).join('')}</ol><p class="v38-small">Chọn một việc cũng được, bỏ qua cũng không sao. Ôn thẻ thì mở LAC Copilot → Ôn tập.</p></section>
    <section class="card"><h2>Hỏi LAC</h2><div class="d39-row">${V40_Q.map(([id, t]) => v40B('ask', t, q === id ? 'on' : '', `data-k="${id}" aria-pressed="${q === id}"`)).join('')}</div>${ans ? `<p class="v40-answer" role="status" data-v40-answer="${q}">${esc(ans)}</p>` : ''}<p class="v38-small">LAC trả lời theo luật có sẵn từ số liệu của bạn, không dùng AI nên chưa hiểu câu hỏi tự gõ.</p></section>
    <section class="card"><h2>Mức học vừa sức</h2><form class="d39-row" data-v40-goal><label class="v40-level">Phút mỗi ngày <input id="v40-minutes" type="number" min="5" max="240" step="5" required value="${v40Goal()}"></label><button type="submit">Lưu</button></form><p class="v38-small">Đạt mức này thì LAC sẽ gợi ý bạn nghỉ. Chỉ lưu trên trình duyệt này.</p></section>`;
}
function v40CoachPage() {
  return `<div class="top"><div><div class="muted">ENGLISH OS / LAC COACH</div><h1>Trò chuyện với LAC</h1><p>LAC xem số liệu của bạn và gợi ý việc vừa sức.</p></div></div>${v40Hero('Hôm nay mình làm gì nhỉ?', 'Tối đa ba gợi ý, chọn một là đủ.')}<div id="v40-coach" class="v38-stack"></div>`;
}
async function v40CoachLoad() {
  if (!v38Live()) { V40.coach = null; return; }
  const tk = v38Ticket(), seq = V38.seq;
  let next;
  try { const [progress, daily] = await Promise.all([v38Get('progress', '/v1/knowledge/progress', 60000, tk), v38Get('daily', '/v1/analytics/daily', 60000, tk)]); v38Check(tk); next = { progress, daily }; }
  catch (e) { if (e && e.code === 'stale_account') { if (seq === V38.seq) render(); return; } next = { err: e }; }
  V40.coach = next;
  if (current === 'coach') v40Paint();
}
function v40CoachRetry() { V40.coach = null; v40Paint(); v40CoachLoad(); }

/* ---------- sự kiện + nối vào V3.9 ---------- */
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest && ev.target.closest('button[data-v40]');
  if (!b || b.disabled) return;
  const act = b.dataset.v40, k = b.dataset.k;
  if (act === 'play') { v40Play(); return; }
  if (act === 'rec') { v40Record(); return; }
  let focus = null;
  if (act === 'rate') { V40.st.rate = Number(k); v40Save(); v40Stop(); }
  else if (act === 'show') V40.shown = !V40.shown;
  else if (act === 'unrec') { v40Drop(); focus = '[data-v40="rec"]'; }
  else if (act === 'next' || act === 'prev') { const i = document.getElementById('v40-typed'); if (i) i.value = ''; v40Go(act === 'next' ? 1 : -1); focus = '[data-v40="play"]'; }
  else if (act === 'src') { const i = document.getElementById('v40-typed'); if (i) i.value = ''; v40Reset(); V40.src = k; if (k === 'mine') v40Mine(); focus = `[data-v40="src"][data-k="${k}"]`; }
  else if (act === 'ask') { V40.q = k; if (k === 'today') focus = '#v40-plan'; lacReact('happy', k === 'today' ? 'Đây là gợi ý của mình.' : 'Mình xem số liệu rồi nè.', 0); }
  v40Paint(focus);
});
document.addEventListener('change', (ev) => { const e = ev.target; if (e && e.matches && e.matches('[data-v40-level]')) { V40.st.level = e.value; v40Save(); const i = document.getElementById('v40-typed'); if (i) i.value = ''; v40Reset(); v40Paint('[data-v40-level]'); } });
document.addEventListener('submit', (ev) => {
  const f = ev.target;
  if (f.matches('[data-v40-form]')) { ev.preventDefault(); V40.typed = document.getElementById('v40-typed').value; if (!PracticeCore.words(V40.typed).length) return; V40.result = PracticeCore.compare(v40Cur().text, V40.typed); V40.shown = true; v40Count(); d39Say(`Nghe ra ${V40.result.right} trên ${V40.result.total} từ.`); v40Paint(); }
  if (f.matches('[data-v40-goal]')) { ev.preventDefault(); store('minutes', Number(document.getElementById('v40-minutes').value)); toast('Đã lưu'); v40Paint(); }
});
// Nghe lại bản ghi thì dừng câu mẫu; không vẽ lại trang để trình phát không bị ngắt.
document.addEventListener('play', (ev) => { if (ev.target.closest && ev.target.closest('#v40-body')) v40Stop(); }, true);
window.addEventListener('pagehide', () => { v40Stop(); v40Drop(); });
const v40RenderPrev = render;
let v40Last = null;
render = function () {
  v38AcctSync(); v40Init();
  if (v40Last === 'listen' && current !== 'listen') v40Reset();
  v40Last = current;
  if (current !== 'listen' && current !== 'coach') { v40RenderPrev(); return; }
  V38.seq++;
  if (EOSC.signedIn()) V38.expired = false;
  if (V38.modal) { V38.modal = null; v38PaintModal(); }
  d39Load(false);
  const m = document.getElementById('main');
  if (current === 'listen') { m.innerHTML = v40Page(); lacReact('normal', 'Nghe một câu với mình nhé?', 0); if (V40.src === 'mine') v40Mine(); v40Paint(); }
  else { m.innerHTML = v40CoachPage(); lacReact('normal', 'Hôm nay mình làm gì nhỉ?', 0); v40Paint(); v40CoachLoad(); }
};
