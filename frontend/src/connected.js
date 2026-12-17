/* ===================================================================================================
 * ENGLISH OS V3.7 — Connected (Phase 5). Lớp bổ sung trên V3.6: KHÔNG sửa logic V3.6, chỉ bọc render().
 *  • Phần "ĐÃ KẾT NỐI" đọc dữ liệu THẬT của chính bạn từ ENGLISH OS backend (Supabase Auth + Edge Function eos-api).
 *  • Phần còn lại vẫn là PROTOTYPE · dữ liệu mẫu (như V3.6) và được ghi rõ như vậy.
 *  • Không dữ liệu giả, không "AI" giả: chưa có dữ liệu → hiển thị "—" / "Chưa có dữ liệu", KHÔNG hiển thị 0.
 *  • Đăng nhập bằng mã OTP email (không mật khẩu, không thông tin STUDY4). Token chỉ ở bộ nhớ + sessionStorage của tab
 *    (mất khi đóng tab), không bao giờ ở URL, không ghi log. Khoá publishable là khoá công khai theo thiết kế của Supabase.
 *  • Phải mở qua máy chủ cục bộ (http://localhost:8787), không mở bằng file:// (CORS + an toàn origin).
 * =================================================================================================== */
const EOSC = (() => {
  const CFG = 'eosc_config';
  const SES = 'eosc_session';
  const ORIGIN_RE = /^(https:\/\/[a-z0-9]{8,40}\.supabase\.co|http:\/\/(127\.0\.0\.1|localhost):54321)$/;
  const st = { session: null, refreshing: null, cache: {}, otpEmail: '', otpSent: false, busy: false };
  try { st.session = JSON.parse(sessionStorage.getItem(SES) || 'null'); } catch (_) { st.session = null; }

  const cfg = () => { try { return JSON.parse(localStorage.getItem(CFG) || 'null'); } catch (_) { return null; } };
  function setCfg(url, key) {
    const u = String(url || '').trim().replace(/\/+$/, '');
    const k = String(key || '').trim();
    if (!ORIGIN_RE.test(u)) throw new Error('Địa chỉ máy chủ không hợp lệ (https://<mã-dự-án>.supabase.co hoặc máy chủ thử nghiệm cục bộ).');
    if (/^sb_secret_/.test(k) || !/^[A-Za-z0-9._-]{20,400}$/.test(k)) throw new Error('Khoá không hợp lệ. KHÔNG dán khoá bí mật/service-role vào trang web.');
    if (k.split('.').length === 3) {
      try { const p = JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); if (p.role && p.role !== 'anon') throw new Error('secret'); }
      catch (e) { if (e.message === 'secret') throw new Error('Đây là khoá BÍ MẬT. Không bao giờ dán vào trang web.'); }
    }
    localStorage.setItem(CFG, JSON.stringify({ supabaseUrl: u, publishableKey: k }));
  }
  const saveSession = (s) => { st.session = s; if (s) sessionStorage.setItem(SES, JSON.stringify(s)); else sessionStorage.removeItem(SES); };
  const mask = (e) => { const [u, d] = String(e).split('@'); return d ? (u.length <= 2 ? u[0] + '*' : u.slice(0, 2) + '***') + '@' + d : ''; };

  async function auth(path, body, token) {
    const c = cfg();
    if (!c) throw Object.assign(new Error('Chưa cấu hình máy chủ.'), { code: 'not_configured' });
    const h = { apikey: c.publishableKey, 'content-type': 'application/json' };
    if (token) h.authorization = 'Bearer ' + token;
    let r;
    try { r = await fetch(c.supabaseUrl + '/auth/v1' + path, { method: 'POST', headers: h, body: JSON.stringify(body || {}), credentials: 'omit', cache: 'no-store' }); }
    catch (_) { throw Object.assign(new Error('Không kết nối được máy chủ.'), { code: 'network' }); }
    let d = null; try { d = await r.json(); } catch (_) { d = null; }
    if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Quá nhiều yêu cầu, hãy thử lại sau ít phút.' : 'Máy chủ từ chối yêu cầu (mã sai/hết hạn?).'), { code: 'auth_' + r.status, status: r.status });
    return d;
  }
  function keep(s, emailMasked) {
    saveSession({ accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: (s.expires_at ? s.expires_at * 1000 : Date.now() + (s.expires_in || 3600) * 1000), userId: s.user.id, emailMasked });
  }
  async function requestOtp(email) {
    const e = String(email || '').trim().toLowerCase();
    if (!/^[^\s@<>()]{1,64}@[^\s@<>()]{1,190}\.[a-z]{2,24}$/i.test(e)) throw new Error('Email không hợp lệ.');
    await auth('/otp', { email: e, create_user: true });
    st.otpEmail = e; st.otpSent = true;
  }
  async function verifyOtp(code) {
    if (!/^\d{6}$/.test(String(code || '').trim())) throw new Error('Mã xác nhận gồm 6 chữ số.');
    const s = await auth('/verify', { type: 'email', email: st.otpEmail, token: String(code).trim() });
    keep(s, mask(st.otpEmail));
    st.otpSent = false; st.cache = {};
  }
  function refresh() {
    if (!st.refreshing) {
      st.refreshing = (async () => {
        const s = st.session;
        if (!s) return null;
        try {
          const d = await auth('/token?grant_type=refresh_token', { refresh_token: s.refreshToken });
          if (!d || !d.user || d.user.id !== s.userId) { saveSession(null); return null; }
          keep(d, s.emailMasked);
          return st.session;
        } catch (e) {
          if (e.status >= 400 && e.status < 500 && e.status !== 429) saveSession(null);
          throw e;
        }
      })().finally(() => { st.refreshing = null; });
    }
    return st.refreshing;
  }
  async function token(force) {
    if (!st.session) return null;
    if (!force && st.session.expiresAt - Date.now() > 60000) return st.session.accessToken;
    const s = await refresh();
    return s ? s.accessToken : null;
  }
  async function api(method, path, body) {
    const c = cfg();
    if (!c) throw Object.assign(new Error('Chưa cấu hình máy chủ.'), { code: 'not_configured' });
    const send = async (t) => {
      const h = { apikey: c.publishableKey, 'x-request-id': crypto.randomUUID() };
      if (t) h.authorization = 'Bearer ' + t;
      if (body !== undefined) h['content-type'] = 'application/json';
      try { return await fetch(c.supabaseUrl + '/functions/v1/eos-api' + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: 'omit', cache: 'no-store' }); }
      catch (_) { throw Object.assign(new Error('Không kết nối được máy chủ. Dữ liệu trên máy của bạn không bị ảnh hưởng.'), { code: 'network' }); }
    };
    let t = await token(false);
    if (!t) throw Object.assign(new Error('Cần đăng nhập.'), { code: 'auth_required' });
    let r = await send(t);
    if (r.status === 401) { t = await token(true).catch(() => null); if (!t) throw Object.assign(new Error('Phiên đăng nhập hết hạn. Hãy đăng nhập lại.'), { code: 'auth_required' }); r = await send(t); }
    let d = null; try { d = await r.json(); } catch (_) { d = null; }
    if (!r.ok) {
      const e = (d && d.error) || {};
      throw Object.assign(new Error(e.message || 'Máy chủ báo lỗi.'), { code: e.code || 'http_' + r.status, status: r.status });
    }
    return d;
  }
  async function signOut() {
    const s = st.session;
    if (s) { try { await auth('/logout', {}, s.accessToken); } catch (_) { /* vẫn xoá phiên trên trang */ } }
    saveSession(null); st.cache = {};
  }
  return { st, cfg, setCfg, requestOtp, verifyOtp, api, signOut, signedIn: () => !!st.session, fileMode: () => location.protocol === 'file:' };
})();

/* ---------- định dạng: unknown → "—", không bao giờ thành 0 ---------- */
function eoscDur(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return '—';
  const m = Math.round(Number(ms) / 60000);
  if (m < 60) return m + ' phút';
  return Math.floor(m / 60) + ' giờ ' + (m % 60 ? (m % 60) + ' phút' : '');
}
function eoscDate(t) {
  if (!t) return '—';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}
const eoscNum = (v) => (v == null || !Number.isFinite(Number(v)) ? '—' : String(v));
function eoscHead(t, d) {
  return `<div class="top"><div><div class="muted">ENGLISH OS / ĐÃ KẾT NỐI</div><h1>${t}</h1><p>${d}</p></div><span class="tag eosc-live">● ĐÃ KẾT NỐI · dữ liệu thật của bạn</span></div>`;
}
function eoscErr(e) {
  return `<div class="card eosc-warn"><b>Không tải được dữ liệu.</b><p>${esc(e && e.message ? e.message : 'Lỗi không xác định')}</p></div>`;
}
function eoscFileWarn() {
  return EOSC.fileMode() ? `<div class="card eosc-warn"><b>Đang mở bằng file://</b><p>Phần kết nối chỉ hoạt động khi mở qua máy chủ cục bộ: <code>node backend/scripts/serve-frontend.mjs</code> rồi vào <code>http://localhost:8787</code>. Phần prototype vẫn dùng được.</p></div>` : '';
}

/* ---------- trang: Tài khoản & đồng bộ ---------- */
function eoscAccount() {
  const c = EOSC.cfg();
  let body = eoscFileWarn();
  if (!c || EOSC.st.editCfg) {
    body += `<section class="card"><h2>Kết nối máy chủ ENGLISH OS</h2><p>Nhập địa chỉ dự án Supabase và khoá <b>publishable</b> (khoá công khai). Không bao giờ dán khoá bí mật, service-role, mật khẩu database hay access token.</p>
      <label class="eosc-field">Địa chỉ máy chủ<input id="eosc-url" type="url" placeholder="https://<mã-dự-án>.supabase.co" value="${esc(c ? c.supabaseUrl : '')}"></label>
      <label class="eosc-field">Khoá publishable<input id="eosc-key" type="text" autocomplete="off" placeholder="sb_publishable_…"></label>
      <button class="primary" onclick="eoscSaveCfg()">Lưu cấu hình</button></section>`;
    return eoscHead('Tài khoản & đồng bộ', 'Kết nối ENGLISH OS với dữ liệu học tập thật từ extension LAC Copilot.') + body;
  }
  if (!EOSC.signedIn()) {
    body += `<section class="card"><h2>Đăng nhập</h2><p>Dùng email tài khoản ENGLISH OS (không phải tài khoản STUDY4). Bạn sẽ nhận một mã 6 số qua email.</p>
      ${EOSC.st.otpSent
        ? `<p>Đã gửi mã tới <b>${esc(EOSC.st.otpEmail.replace(/^(.{2}).*@/, '$1***@'))}</b>.</p><label class="eosc-field">Mã xác nhận<input id="eosc-otp" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6 chữ số"></label><button class="primary" onclick="eoscVerify()">Đăng nhập</button> <button onclick="EOSC.st.otpSent=false;render()">Nhập lại email</button>`
        : `<label class="eosc-field">Email<input id="eosc-email" type="email" autocomplete="email" placeholder="email@example.com"></label><button class="primary" onclick="eoscOtp()">Gửi mã đăng nhập</button>`}
      <p class="muted">Máy chủ: ${esc(c.supabaseUrl)} · <a href="#" onclick="EOSC.st.editCfg=true;render();return false">đổi</a></p></section>`;
    return eoscHead('Tài khoản & đồng bộ', 'Đăng nhập để xem dữ liệu học tập đã đồng bộ của bạn.') + body;
  }
  return eoscHead('Tài khoản & đồng bộ', 'Hồ sơ, thiết bị, trạng thái đồng bộ và quyền riêng tư.') + body + `<div id="eosc-account" class="eosc-stack"><div class="card"><p>Đang tải…</p></div></div>`;
}

async function eoscAccountLoad() {
  const box = document.getElementById('eosc-account');
  if (!box) return;
  try {
    const [me, devices] = await Promise.all([EOSC.api('GET', '/v1/me'), EOSC.api('GET', '/v1/devices')]);
    if (current !== 'account') return;
    const p = me.profile || {};
    const consent = Object.fromEntries((me.consent || []).map((c) => [c.consent_type || c.type, c.status]));
    const on = (t) => consent[t] === 'granted';
    const devRows = (devices.items || []).map((d) => `<div class="line eosc-row"><span><b>${esc(d.label)}</b><br><small class="muted">${d.revokedAt ? 'Đã thu hồi' : 'Hoạt động'} · gần nhất ${esc(eoscDate(d.lastSeenAt))} · extension ${esc(d.extensionVersion || '—')}</small></span>${d.revokedAt ? '' : `<button data-eosc-revoke="${esc(d.deviceId)}" data-eosc-label="${esc(d.label)}">Thu hồi</button>`}</div>`).join('') || '<p class="muted">Chưa có thiết bị nào. Đăng nhập trong extension LAC Copilot để đăng ký thiết bị.</p>';
    box.innerHTML = `
      <section class="card"><h2>Hồ sơ</h2><p>Tài khoản: <b>${esc(EOSC.st.session.emailMasked || '')}</b></p>
        <label class="eosc-field">Tên hiển thị<input id="eosc-name" maxlength="80" value="${esc(p.displayName || '')}"></label>
        <label class="eosc-field">Múi giờ (dùng để tính "hôm nay")<input id="eosc-tz" maxlength="64" value="${esc(p.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh')}"></label>
        <button class="primary" onclick="eoscSaveProfile()">Lưu hồ sơ</button> <button onclick="eoscSignOut()">Đăng xuất</button></section>
      <section class="card"><h2>Trạng thái đồng bộ</h2>
        <p>Trang web này <b>chỉ đọc</b> dữ liệu đã đồng bộ. Việc gửi dữ liệu do extension LAC Copilot thực hiện trên từng máy, chỉ khi bạn bật đồng bộ trong extension.</p>
        <p>Đồng ý ở máy chủ: hoạt động học tập <b>${on('remote_sync_activity') ? 'ĐÃ BẬT' : 'TẮT'}</b> · ghi chú & kiến thức <b>${on('remote_sync_knowledge') ? 'ĐÃ BẬT' : 'TẮT'}</b>.</p>
        ${on('remote_sync_activity') || on('remote_sync_knowledge') ? `<button onclick="eoscRevokeConsent()">Thu hồi mọi đồng ý đồng bộ (mọi thiết bị dừng gửi)</button>` : '<p class="muted">Bật đồng bộ trong extension (Cài đặt › Đồng bộ đám mây) trên máy bạn muốn đồng bộ.</p>'}
        <p class="muted">Thế hệ dữ liệu: ${esc(eoscNum(p.dataGeneration))}${p.dataClearedAt ? ' · lần xoá toàn bộ gần nhất ' + esc(eoscDate(p.dataClearedAt)) : ''}</p></section>
      <section class="card"><h2>Thiết bị (${(devices.items || []).filter((d) => !d.revokedAt).length} hoạt động)</h2>${devRows}</section>
      <section class="card"><h2>Quyền riêng tư & dữ liệu</h2>
        <ul><li><b>Sao lưu trên máy</b>: "Xuất JSON" trong extension — chỉ dữ liệu trên máy đó.</li>
        <li><b>Xuất dữ liệu đám mây</b>: toàn bộ dữ liệu của bạn trên máy chủ (tải theo trang).</li>
        <li><b>Xoá dữ liệu trên máy chủ</b>: không xoá dữ liệu trên các máy; các thiết bị phải xác nhận trước khi đồng bộ tiếp; dữ liệu đã xoá không tự quay lại.</li>
        <li><b>Xoá tài khoản</b>: thao tác riêng, chỉ khả dụng khi quản trị máy chủ bật.</li></ul>
        <button class="primary" onclick="eoscExport()">Xuất dữ liệu đám mây</button> <span id="eosc-export-status" class="muted"></span><br><br>
        <button class="eosc-danger" onclick="eoscDeleteAll()">Xoá toàn bộ dữ liệu học tập trên máy chủ</button></section>`;
  } catch (e) {
    if (e.code === 'auth_required') { render(); return; }
    box.innerHTML = eoscErr(e);
  }
}

/* ---------- trang: Lịch sử học (máy chủ) ---------- */
function eoscHistory() {
  if (!EOSC.cfg() || !EOSC.signedIn()) {
    return eoscHead('Lịch sử học', 'Dữ liệu thật đã đồng bộ từ extension LAC Copilot.') + eoscFileWarn() + `<div class="card"><p>Chưa đăng nhập. <button class="primary" onclick="goto('account')">Đăng nhập →</button></p></div>`;
  }
  return eoscHead('Lịch sử học', 'Thời gian học, phiên, kết quả và kho kiến thức — đúng như đã đồng bộ, không ước đoán điểm.') + eoscFileWarn() + `<div id="eosc-history" class="eosc-stack"><div class="card"><p>Đang tải…</p></div></div>`;
}

function eoscSummary(s) {
  if (!s || typeof s !== 'object') return '—';
  const c = s.correctCount, t = s.totalQuestions;
  return c != null && t != null ? `${c}/${t} câu đúng` : 'Chưa có số liệu';
}

async function eoscHistoryLoad(more) {
  const box = document.getElementById('eosc-history');
  if (!box) return;
  try {
    const C = EOSC.st.cache;
    if (!more || !C.daily) {
      const [daily, weekly, monthly, overview, sessions, results, knowledge] = await Promise.all([
        EOSC.api('GET', '/v1/analytics/daily'), EOSC.api('GET', '/v1/analytics/weekly'), EOSC.api('GET', '/v1/analytics/monthly'),
        EOSC.api('GET', '/v1/analytics/overview'), EOSC.api('GET', '/v1/sessions?limit=20'), EOSC.api('GET', '/v1/results?limit=20'), EOSC.api('GET', '/v1/knowledge?limit=50'),
      ]);
      Object.assign(C, { daily, weekly, monthly, overview, sessions: sessions.items, sessionsNext: sessions.nextCursor, results: results.items, knowledge: knowledge.items });
    } else if (more === 'sessions' && C.sessionsNext) {
      const r = await EOSC.api('GET', '/v1/sessions?limit=20&before=' + encodeURIComponent(C.sessionsNext));
      C.sessions = C.sessions.concat(r.items); C.sessionsNext = r.nextCursor;
    }
    if (current !== 'history') return;
    const today = C.daily.to;
    const dRow = (C.daily.items || []).find((x) => x.local_day === today);
    const wRow = (C.weekly.items || []).filter((x) => x.week_start <= today).pop();
    const mRow = (C.monthly.items || []).filter((x) => x.month_start <= today).pop();
    const acc = (C.overview && C.overview.accuracy) || null;
    const tm = (label, row) => `<div class="home-stat"><div class="stat-icon">◷</div><div><strong>${row ? eoscDur(row.visible_union_ms) : '—'}</strong><small>${label}${row && row.approximate ? ' · gần đúng' : ''}</small></div></div>`;
    box.innerHTML = `
      <div class="grid home-stats">${tm('Hôm nay', dRow)}${tm('Tuần này', wRow)}${tm('Tháng này', mRow)}</div>
      <p class="muted">Thời gian = thời gian trang đề hiển thị (gộp các tab trùng nhau), múi giờ ${esc(C.daily.timezone || '—')}. "—" nghĩa là chưa có dữ liệu, không phải 0. Dữ liệu thử nghiệm không được tính.</p>
      <section class="card"><h2>Tổng quan</h2>
        <p>Độ chính xác gộp: <b>${acc && acc.pooled_overall_accuracy != null ? esc(acc.pooled_overall_accuracy) + '%' : '—'}</b>${acc && acc.pooled_total ? ` (${esc(acc.pooled_correct)}/${esc(acc.pooled_total)} câu, ${esc(acc.results_with_overall_data)} bài có đủ số liệu; ${esc(acc.results_excluded_missing_data)} bài thiếu số liệu không tính)` : ''}</p>
        <p>Bài thi đã hoàn thành: <b>${esc(eoscNum(C.overview.completedExams))}</b> · Kiến thức: <b>${esc(eoscNum(C.overview.counts.knowledge))}</b> · Câu cần ôn: <b>${esc(eoscNum(C.overview.counts.reviewItems))}</b> · Ghi chú: <b>${esc(eoscNum(C.overview.counts.notes))}</b></p>
        <p class="muted">Không suy ra hay dự đoán điểm TOEIC quy đổi.</p></section>
      <section class="card"><h2>Phiên học gần đây</h2>${(C.sessions || []).length ? C.sessions.map((s) => `<div class="line eosc-row"><span><b>${esc(s.testTitle || (s.testId ? 'Đề #' + s.testId : s.kind))}</b><br><small class="muted">${esc(eoscDate(s.startedAt))} · ${esc(s.kind)} · ${esc(s.status)}</small></span><span>${esc(eoscDur(s.visibleMs))}</span></div>`).join('') : '<p class="muted">Chưa có phiên nào được đồng bộ.</p>'}
        ${C.sessionsNext ? '<button onclick="eoscHistoryLoad(\'sessions\')">Tải thêm</button>' : ''}</section>
      <section class="card"><h2>Kết quả bài thi</h2>${(C.results || []).length ? C.results.map((r) => `<div class="line eosc-row"><span><b>${esc(r.testTitle || 'Đề #' + (r.testId || '—'))}</b><br><small class="muted">${esc(eoscDate(r.firstSeenAt))} · ${esc(r.origin)}</small></span><span>${esc(eoscSummary(r.summary && r.summaryStatus !== 'not_collected' ? r.summary : r.manualSummary))}</span></div>`).join('') : '<p class="muted">Chưa có kết quả nào được đồng bộ.</p>'}</section>
      <section class="card"><h2>Kho kiến thức (máy chủ)</h2>${(C.knowledge || []).length ? C.knowledge.map((k) => `<div class="line eosc-row"><span><b>${esc(k.record.title || '')}</b><br><small class="muted">${esc(k.record.type)}${(k.record.tags || []).length ? ' · ' + esc(k.record.tags.join(', ')) : ''}</small></span><span class="tag">rev ${esc(k.revision)}</span></div>`).join('') : '<p class="muted">Chưa có mục kiến thức nào được đồng bộ.</p>'}</section>`;
  } catch (e) {
    if (e.code === 'auth_required') { render(); return; }
    box.innerHTML = eoscErr(e);
  }
}

/* ---------- hành động ---------- */
function eoscSaveCfg() {
  try { EOSC.setCfg(document.getElementById('eosc-url').value, document.getElementById('eosc-key').value); EOSC.st.editCfg = false; toast('Đã lưu cấu hình máy chủ'); render(); }
  catch (e) { toast(e.message); }
}
async function eoscOtp() {
  try { await EOSC.requestOtp(document.getElementById('eosc-email').value); toast('Đã gửi mã đăng nhập'); render(); }
  catch (e) { toast(e.message); }
}
async function eoscVerify() {
  try { await EOSC.verifyOtp(document.getElementById('eosc-otp').value); toast('Đã đăng nhập'); render(); }
  catch (e) { toast(e.message); }
}
async function eoscSignOut() { await EOSC.signOut(); toast('Đã đăng xuất'); render(); }
async function eoscSaveProfile() {
  try { await EOSC.api('PATCH', '/v1/me', { displayName: document.getElementById('eosc-name').value || null, timezone: document.getElementById('eosc-tz').value || null }); EOSC.st.cache = {}; toast('Đã lưu hồ sơ'); render(); }
  catch (e) { toast(e.message); }
}
async function eoscRevoke(id, label) {
  if (!confirm('Thu hồi thiết bị "' + label + '"? Thiết bị đó dừng đồng bộ; dữ liệu đã có trên máy chủ giữ nguyên.')) return;
  try { await EOSC.api('POST', '/v1/devices/' + encodeURIComponent(id) + '/revoke', { reason: 'user_request_web' }); toast('Đã thu hồi'); render(); }
  catch (e) { toast(e.message); }
}
async function eoscRevokeConsent() {
  if (!confirm('Thu hồi đồng ý đồng bộ? Mọi thiết bị sẽ dừng gửi dữ liệu. Dữ liệu đã có trên máy chủ giữ nguyên.')) return;
  try {
    for (const type of ['remote_sync_activity', 'remote_sync_knowledge']) await EOSC.api('POST', '/v1/consent', { type, granted: false, policyVersion: 'lac-sync-2026-12', scope: { client: 'english-os-web' } });
    toast('Đã thu hồi đồng ý'); render();
  } catch (e) { toast(e.message); }
}
async function eoscExport() {
  const out = document.getElementById('eosc-export-status');
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const m = await EOSC.api('GET', '/v1/privacy/export');
      const sections = {};
      let restart = false;
      for (const name of m.sections) {
        sections[name] = [];
        let after = null;
        for (;;) {
          if (out) out.textContent = 'Đang xuất ' + name + '…';
          let page;
          try { page = await EOSC.api('GET', `/v1/privacy/export/${name}?limit=500&asOf=${encodeURIComponent(m.asOf)}&generation=${m.dataGeneration}` + (after ? '&after=' + encodeURIComponent(after) : '')); }
          catch (e) { if (e.code === 'export_restart_required') { restart = true; break; } throw e; }
          sections[name].push(...page.items);
          if (!page.hasMore || !page.nextCursor) break;
          after = page.nextCursor;
        }
        if (restart) break;
      }
      if (restart) continue;
      const blob = new Blob([JSON.stringify({ format: m.format, formatVersion: m.formatVersion, manifest: m, exportedAt: new Date().toISOString(), sections }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'english-os-cloud-export.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      if (out) out.textContent = 'Đã xuất.';
      return;
    }
    throw new Error('Dữ liệu thay đổi liên tục trong lúc xuất; hãy thử lại.');
  } catch (e) { if (out) out.textContent = ''; toast(e.message); }
}
async function eoscDeleteAll() {
  const ans = prompt('Gõ XOA MAY CHU để xoá toàn bộ dữ liệu học tập trên máy chủ (dữ liệu trên các máy của bạn giữ nguyên):');
  if (ans !== 'XOA MAY CHU') return toast('Đã huỷ');
  try { await EOSC.api('POST', '/v1/privacy/delete-all', { confirm: 'DELETE_ALL_MY_LEARNING_DATA' }); EOSC.st.cache = {}; toast('Đã xoá dữ liệu trên máy chủ'); render(); }
  catch (e) { toast(e.message); }
}

/* ---------- thẻ trạng thái kết nối trên "Hôm nay" (không giả trạng thái) ---------- */
function eoscHomeCard() {
  const c = EOSC.cfg();
  const state = !c ? 'Chưa kết nối máy chủ — mọi số liệu bên dưới là dữ liệu mẫu' : !EOSC.signedIn() ? 'Chưa đăng nhập ENGLISH OS Cloud' : 'Đã đăng nhập · xem dữ liệu thật ở "Lịch sử học"';
  return `<section class="card eosc-home"><div class="line"><span><span class="pill">ENGLISH OS CLOUD</span> <b>${esc(state)}</b></span><button onclick="goto('${c && EOSC.signedIn() ? 'history' : 'account'}')">${c && EOSC.signedIn() ? 'Lịch sử học →' : 'Kết nối →'}</button></div></section>`;
}

// Uỷ quyền sự kiện: dữ liệu máy chủ (vd. tên thiết bị) chỉ nằm trong data-*, không bao giờ trong mã onclick.
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest && ev.target.closest('[data-eosc-revoke]');
  if (b) eoscRevoke(b.getAttribute('data-eosc-revoke'), b.getAttribute('data-eosc-label'));
});

const eoscRenderPrev = render;
render = function () {
  if (current === 'account') { $('#main').innerHTML = eoscAccount(); eoscAccountLoad(); return; }
  if (current === 'history') { $('#main').innerHTML = eoscHistory(); eoscHistoryLoad(); return; }
  eoscRenderPrev();
  if (current === 'home') { const m = $('#main'); if (m) m.insertAdjacentHTML('afterbegin', eoscHomeCard()); }
};
