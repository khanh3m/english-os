/* ===================================================================================================
 * ENGLISH OS V4.1 — Trang Thông báo (email). Lớp bổ sung trên V4.0, v38.js–v40.js không đổi.
 *  • Người nhận luôn là email đăng nhập: trang này không có ô nhập email và không gửi email nào lên máy chủ.
 *  • Bật = lưu tuỳ chọn rồi mới ghi đồng ý. Tắt = thu hồi đồng ý.
 * =================================================================================================== */
const V41 = { data: null, err: null, acct: null, busy: false, form: null, msg: null, tk: 0 };
const V41_KIND = { study: 'Nhắc học', review: 'Nhắc ôn từ vựng', weekly: 'Báo cáo tuần', test: 'Thư thử' };
const V41_DOW = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const V41_ST = { queued: 'Đang chờ gửi', claimed: 'Đang chờ gửi', sending: 'Đang gửi', sent: 'Đã gửi', failed: 'Không gửi được', unknown: 'Không rõ đã gửi chưa', skipped: 'Không gửi' };
const V41_WHY = { nothing_to_say: 'không có gì cần nhắc', dry_run: 'đang chạy thử, chưa gửi thật', expired: 'đã quá giờ', quiet_hours: 'trong giờ yên lặng', consent_revoked: 'bạn đã tắt email', turned_off: 'bạn đã tắt loại này',
  no_verified_email: 'email chưa xác minh', cap_user: 'đủ số thư trong ngày', cap_reminder: 'đủ số lần nhắc trong ngày', cap_global: 'hệ thống đủ số thư trong ngày', not_allowed: 'tài khoản chưa được mở gửi thật' };
const V41_ZONES = ['Asia/Ho_Chi_Minh', 'Asia/Kuala_Lumpur', 'Asia/Singapore', 'Asia/Bangkok', 'Asia/Tokyo', 'Asia/Seoul', 'Australia/Sydney', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles'];
const v41Mask = () => { const s = EOSC.st && EOSC.st.session; return (s && s.emailMasked) || ''; };
function v41Say(kind, text) { V41.msg = { kind, text }; }
function v41ErrText(e) {
  if (e && e.code === 'network') return 'Không kết nối được máy chủ. Thay đổi chưa được lưu.';
  return (e && e.message) || 'Không lưu được. Hãy thử lại.';
}
const v41Time = (id, label, val) => `<label>${label}<input type="time" id="v41-${id}" name="${id}" required value="${esc(val)}"></label>`;
function v41Row(id, title, desc, on, extra) {
  return `<div class="v41-row"><label class="v41-sw"><input type="checkbox" id="v41-${id}On" name="${id}On" ${on ? 'checked' : ''}><span><b>${title}</b><small>${desc}</small></span></label>${extra}</div>`;
}
function v41Body() {
  if (!v38Live()) return `<div class="card v38-state" data-v41-state="signed_out"><b>Đăng nhập để cài đặt thông báo</b><p>LAC gửi tới đúng email bạn dùng để đăng nhập.</p><button type="button" class="primary" onclick="goto('account')">Đăng nhập</button></div>`;
  if (V41.err && V41.err.code === 'db_version_unsupported') return '<div class="card v38-state" role="status" data-v41-state="not_ready"><b>Máy chủ chưa có phần email thông báo</b><p>Mọi phần khác vẫn dùng bình thường.</p></div>';
  if (V41.err) return v38Error(V41.err, 'v41Retry()');
  if (!V41.data) return v38Loading('cài đặt thông báo');
  const d = V41.data, p = V41.form || { ...d.prefs, timezone: d.timezone || 'Asia/Ho_Chi_Minh' }, dis = V41.busy ? 'disabled' : '';
  const zones = V41_ZONES.includes(p.timezone) ? V41_ZONES : [p.timezone, ...V41_ZONES];
  const msg = V41.msg ? `<p class="v41-msg v41-${V41.msg.kind}" role="${V41.msg.kind === 'err' ? 'alert' : 'status'}" id="v41-msg" tabindex="-1">${esc(V41.msg.text)}</p>` : '';
  const mask = v41Mask();
  return `<section class="card" data-v41-state="${d.enabled ? 'on' : 'off'}"><div class="line"><h2>Email thông báo</h2><span class="pill">${d.enabled ? 'Đang bật' : 'Đang tắt'}</span></div>
      <p>LAC gửi tới email bạn dùng để đăng nhập${mask ? ` (<b>${esc(mask)}</b>)` : ''}. Thư chỉ có số liệu và lời nhắc, không có từ vựng hay ghi chú của bạn.</p>${msg}
      <div class="d39-row">${d.enabled ? `<button type="button" data-v41="off" ${dis}>Tắt email</button><button type="button" data-v41="test" ${dis}>Gửi thử một thư</button>` : `<button type="button" class="primary" data-v41="on" ${dis}>Bật email thông báo</button>`}</div></section>
    <form class="card" data-v41-form><h2>Loại thư và giờ gửi</h2>
      ${v41Row('study', 'Nhắc học', 'Chỉ gửi khi hôm nay chưa thấy phiên học nào.', p.studyOn, v41Time('studyTime', 'Giờ gửi', p.studyTime))}
      ${v41Row('review', 'Nhắc ôn từ vựng', 'Chỉ gửi khi có thẻ đến hạn. Cùng giờ với nhắc học thì gộp làm một thư.', p.reviewOn, v41Time('reviewTime', 'Giờ gửi', p.reviewTime))}
      ${v41Row('weekly', 'Báo cáo tuần', 'Thời gian học, lượt ôn và số bài trong 7 ngày.', p.weeklyOn, `<label>Ngày gửi<select id="v41-weeklyDow" name="weeklyDow">${[1, 2, 3, 4, 5, 6, 0].map((i) => `<option value="${i}" ${i === p.weeklyDow ? 'selected' : ''}>${V41_DOW[i]}</option>`).join('')}</select></label>${v41Time('weeklyTime', 'Giờ gửi', p.weeklyTime)}`)}
      ${v41Row('coach', 'Kèm gợi ý của LAC', 'Một câu gợi ý dựa trên lịch ôn của bạn.', p.coachOn, '')}
      <h3>Giờ yên lặng</h3><div class="v41-row">${v41Time('quietStart', 'Từ', p.quietStart)}${v41Time('quietEnd', 'Đến', p.quietEnd)}</div>
      <div class="v41-row"><label>Múi giờ<select id="v41-timezone" name="timezone">${zones.map((z) => `<option ${z === p.timezone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></label></div>
      <p class="v38-small">Múi giờ này dùng chung cho lịch ôn và thống kê. Thư có thể đến trễ tới 15 phút.</p>
      <button type="submit" class="primary" ${dis}>Lưu cài đặt</button></form>
    <section class="card"><h2>Thư gần đây</h2>${d.log.length ? `<ul class="v41-log">${d.log.map((x) => `<li><span><b>${esc((x.includes || [x.kind]).map((k) => V41_KIND[k] || k).join(' + '))}</b><small>${esc(v38When(Date.parse(x.sentAt || x.createdAt)))}</small></span><span>${esc(V41_ST[x.status] || x.status)}${x.status === 'skipped' && V41_WHY[x.reason] ? `: ${V41_WHY[x.reason]}` : ''}</span></li>`).join('')}</ul>` : '<p>Chưa có thư nào.</p>'}</section>`;
}
function v41Paint(focus) {
  const box = document.getElementById('v41-body');
  if (!box) return;
  box.innerHTML = v41Body();
  const f = focus && box.querySelector(focus);
  if (f) f.focus({ preventScroll: true });
}
function v41Read() {
  const f = document.querySelector('[data-v41-form]'), o = {};
  if (!f) return null;
  for (const e of f.elements) if (e.name) o[e.name] = e.type === 'checkbox' ? e.checked : e.name === 'weeklyDow' ? Number(e.value) : e.value;
  return o;
}
async function v41Load() {
  if (!v38Live()) { V41.data = null; return; }
  const me = ++V41.tk, tk = v38Ticket();
  try { const d = await EOSC.api('GET', '/v1/notifications'); v38Check(tk); if (me !== V41.tk) return; V41.data = d; V41.err = null; }
  catch (e) { if (me !== V41.tk || (e && e.code === 'stale_account')) return; V41.err = e; }
  if (current === 'notify') v41Paint();
}
function v41Retry() { V41.err = null; V41.data = null; v41Paint(); v41Load(); }
async function v41Do(work, ok) {
  if (V41.busy) return;
  const tk = v38Ticket();
  V41.form = v41Read() || V41.form; V41.busy = true; V41.msg = null; V41.tk++; v41Paint();
  try {
    const d = await work(V41.form); v38Check(tk);
    V41.data = d; V41.form = null; v38SetTz(d.timezone); v41Say('ok', ok);
  } catch (e) { if (e && e.code === 'stale_account') { V41.busy = false; return; } v41Say('err', v41ErrText(e)); }
  V41.busy = false;
  if (current === 'notify') v41Paint('#v41-msg');
}
const v41Consent = (granted) => EOSC.api('POST', '/v1/consent', { type: 'email_notifications', granted, policyVersion: 'email-2026-12', scope: { client: 'english-os-web' } });
document.addEventListener('click', (ev) => {
  const b = ev.target && ev.target.closest && ev.target.closest('button[data-v41]');
  if (!b || b.disabled) return;
  const get = () => EOSC.api('GET', '/v1/notifications');
  if (b.dataset.v41 === 'on') {
    const f = document.querySelector('[data-v41-form]');
    if (f && !f.reportValidity()) return;
    v41Do(async (form) => { await EOSC.api('PATCH', '/v1/notifications', form); await v41Consent(true); return get(); }, 'Đã bật email thông báo.');
  }
  if (b.dataset.v41 === 'off') v41Do(async () => { await v41Consent(false); return get(); }, 'Đã tắt. Thư đang chờ cũng sẽ không được gửi.');
  if (b.dataset.v41 === 'test') v41Do(async () => { await EOSC.api('POST', '/v1/notifications/test', {}); return get(); }, 'Đã xếp hàng. Thư thử sẽ được gửi trong khoảng 15 phút.');
});
document.addEventListener('submit', (ev) => {
  if (!ev.target.matches('[data-v41-form]')) return;
  ev.preventDefault();
  v41Do((form) => EOSC.api('PATCH', '/v1/notifications', form), 'Đã lưu cài đặt.');
});
const v41RenderPrev = render;
render = function () {
  v38AcctSync();
  if (V41.acct !== v38Acct()) Object.assign(V41, { acct: v38Acct(), data: null, err: null, form: null, msg: null, busy: false, tk: V41.tk + 1 });
  if (current !== 'notify') { V41.form = null; V41.msg = null; v41RenderPrev(); return; }
  V38.seq++;
  if (EOSC.signedIn()) V38.expired = false;
  if (V38.modal) { V38.modal = null; v38PaintModal(); }
  document.getElementById('main').innerHTML = '<div class="top"><div><div class="muted">ENGLISH OS / THÔNG BÁO</div><h1>Thông báo qua email</h1><p>Chọn LAC nhắc bạn điều gì và vào lúc nào.</p></div></div><div id="v41-body" class="v38-stack"></div>';
  lacReact('normal', 'Mình nhắc bạn lúc nào thì tiện?', 0);
  v41Paint(); v41Load();
};
