// Soạn thư thông báo. HÀM THUẦN: số liệu vào → { kinds, subject, text, html } hoặc null khi không có gì đáng nói.
// Thư chỉ có SỐ ĐẾM và câu viết sẵn: không từ vựng, ghi chú, tên bài, tên người, nhãn thiết bị. Số không biết (null) thì không nói.
// Gợi ý của LAC là LUẬT, không phải mô hình AI; ngưỡng và thứ tự giống PracticeCore.plan (frontend/src/practice-core.js), có test đối chiếu.
const NOTE = 'Nút này chỉ mở được trên máy đang chạy ENGLISH OS.';
const n = (x) => (Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
const known = (x) => x !== null && x !== undefined && Number.isFinite(Number(x));

export function duration(ms) {
  const m = Math.floor(Number(ms) / 60000), h = Math.floor(m / 60);
  return h ? `${h} giờ${m % 60 ? ` ${m % 60} phút` : ''}` : `${m} phút`;
}

/** Một gợi ý kèm lý do bằng số. Bỏ "due" vì thư ôn đã nói. Máy chủ không biết bài Daily và phần luyện nghe nên không nhắc tới. */
export function coachTip(f) {
  const c = f.counts || {};
  if (n(c.due) > 10) return { id: 'due', text: 'Bạn cứ ôn 10 thẻ trước. Phần còn lại để sau cũng được.' };
  if (n(c.due) > 0) return null;
  if (n(c.new) > 0) return { id: 'new', text: `Kho còn ${n(c.new)} mục chưa ôn lần nào. Làm quen ${Math.min(5, n(c.new))} mục là vừa.` };
  if (n(c.consolidate) > 0) return { id: 'weak', text: `${n(c.consolidate)} mục có lần ôn gần nhất là “Chưa nhớ” hoặc “Hơi nhớ”. Xem lại vài mục nhé.` };
  return null;
}

/**
 * @param job { kinds: string[], coach: boolean }
 * @param f   { counts|null, activitySynced, knowledgeSynced, todayMs|null, sessionsToday, week: { ms|null, activeDays, reviews, results } }
 */
export function compose(job, f, { appUrl }) {
  const want = new Set(job.kinds || []);
  const c = f.counts || {};
  const due = n(c.due), over = n(c.overdue);
  const lines = [], kinds = [];
  let subject, title, action = 'Mở ENGLISH OS', stat = null;

  if (want.has('test')) {
    kinds.push('test');
    subject = 'Thư thử từ LAC';
    title = 'Email thông báo đã hoạt động';
    lines.push('Bạn vừa bấm gửi thử trong phần cài đặt thông báo. Không cần làm gì thêm.');
  } else if (want.has('weekly')) {
    const w = f.week || {};
    if (!n(w.ms) && !n(w.reviews) && !n(w.results)) return null;
    kinds.push('weekly');
    title = '7 ngày qua của bạn';
    subject = n(w.ms) >= 60000 ? `7 ngày qua bạn học ${duration(w.ms)}` : `7 ngày qua bạn ôn ${n(w.reviews)} lượt`;
    if (n(w.ms) >= 60000) { stat = duration(w.ms); lines.push(`Thời gian học trong ${n(w.activeDays)} ngày có học.`); }
    if (known(w.reviews)) lines.push(`Lượt ôn từ vựng: ${n(w.reviews)}.`);
    if (n(w.results)) lines.push(`Bài có kết quả mới: ${n(w.results)}.`);
    if (f.knowledgeSynced && due) lines.push(`Đang có ${due} thẻ đến hạn ôn.`);
    lines.push('Chỉ tính dữ liệu đã đồng bộ.');
  } else {
    const wantReview = want.has('review') && f.knowledgeSynced && due > 0;
    const wantStudy = want.has('study') && !(f.activitySynced && (n(f.sessionsToday) > 0 || n(f.todayMs) > 0));
    if (!wantReview && !wantStudy) return null;
    if (wantStudy) {
      kinds.push('study');
      title = 'Đến giờ học tiếng Anh';
      subject = 'Đến giờ học tiếng Anh';
      lines.push(f.activitySynced ? 'LAC chưa thấy phiên học nào được đồng bộ hôm nay. Bạn học rồi thì bỏ qua thư này nhé.' : 'Đây là giờ học bạn đã chọn.');
    }
    if (wantReview) {
      kinds.push('review');
      title = title || 'Đến giờ ôn từ vựng';
      subject = `${due} thẻ đến hạn hôm nay`;
      stat = `${due} thẻ đến hạn`;
      if (over) lines.unshift(`Trong đó ${over} thẻ đã quá hạn.`);
      action = 'Mở để ôn';
    }
  }
  const tip = job.coach && !want.has('test') && f.knowledgeSynced ? coachTip(f) : null;
  return { kinds, subject, coachId: tip ? tip.id : null, ...render({ title, stat, lines, tip: tip && tip.text, action, appUrl }) };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

// Màu lấy từ biến của V3.6: --accent #2164d8, --ink #203453, --sub #536782, --bg #f3f7ff, --line #dce7f7, --lav #f1ebff, --lavink #6550ac.
function render({ title, stat, lines, tip, action, appUrl }) {
  const foot = 'Bạn nhận thư này vì đã bật thông báo trong ENGLISH OS. Đổi giờ hoặc tắt ở trang Thông báo.';
  const text = ['LAC · ENGLISH OS', '', title, '', ...(stat ? [stat] : []), ...lines, ...(tip ? ['', `LAC gợi ý: ${tip}`] : []), '', `${action}: ${appUrl}`, NOTE, '', foot, ''].join('\n');
  const font = "font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
  const p = (s, st = '') => `<p style="margin:0 0 10px;font-size:16px;line-height:1.6;${st}">${esc(s)}</p>`;
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(title)}</title>
<style>@media (prefers-color-scheme:dark){.bg{background:#111a2b!important}.card{background:#1a2740!important;border-color:#2c3d5e!important}.ink{color:#e8effb!important}.sub{color:#b4c3dc!important}.tip{background:#2a2547!important;color:#d9cffb!important}.stat{color:#8db6ff!important}.foot{border-color:#2c3d5e!important}}</style></head>
<body class="bg" style="margin:0;padding:0;background:#f3f7ff"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="bg" style="background:#f3f7ff"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:600px;background:#ffffff;border:1px solid #dce7f7;border-radius:18px"><tr><td class="ink" style="padding:28px;color:#203453;${font}">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:14px"><img src="cid:lac" width="64" height="64" alt="LAC" style="display:block;border:0"></td><td class="sub" style="${font};font-size:14px;color:#536782"><b class="ink" style="color:#203453;font-size:16px">LAC</b><br>ENGLISH OS</td></tr></table>
<h1 class="ink" style="margin:20px 0 12px;font-size:22px;line-height:1.35;color:#203453">${esc(title)}</h1>${stat ? `
<p class="stat" style="margin:0 0 14px;font-size:34px;line-height:1.2;font-weight:700;color:#2164d8">${esc(stat)}</p>` : ''}
${lines.map((l) => p(l)).join('\n')}${tip ? `
<div class="tip" style="margin:18px 0;padding:14px 16px;border-radius:12px;background:#f1ebff;color:#4b3a86;font-size:16px;line-height:1.6"><b>LAC gợi ý:</b> ${esc(tip)}</div>` : ''}
<p style="margin:22px 0 8px"><a href="${esc(appUrl)}" style="display:inline-block;padding:13px 22px;border-radius:12px;background:#2164d8;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none">${esc(action)}</a></p>
<p class="sub" style="margin:0;font-size:13px;line-height:1.5;color:#536782">${esc(NOTE)}</p>
<p class="sub foot" style="margin:22px 0 0;padding-top:16px;border-top:1px solid #dce7f7;font-size:13px;line-height:1.5;color:#536782">${esc(foot)}</p>
</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}
