/* ===================================================================================================
 * ENGLISH OS V3.8 — BẢN DEMO ĐỘC LẬP (chỉ có trong docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html, KHÔNG có trong bản connected).
 *  • Mọi số liệu ở đây là DỮ LIỆU MINH HOẠ TỔNG HỢP, sinh trong trình duyệt. Không gọi mạng, không đăng nhập, không ghi gì.
 *  • Thay EOSC.api bằng bộ dữ liệu cùng HÌNH DẠNG với API thật (/v1/knowledge, /v1/knowledge/progress, /due, /v1/sessions…)
 *    để xem trước giao diện V3.8. Mọi nhãn "Dữ liệu thật" được đổi thành "Dữ liệu minh hoạ"; banner minh hoạ hiển thị thường trực.
 * =================================================================================================== */
const V38DEMO = (() => {
  const DAY = 86400000;
  const now = Date.now();
  const tz = 'Asia/Ho_Chi_Minh';
  const off = 7 * 3600000;
  const dayStart = Math.floor((now + off) / DAY) * DAY - off;
  const iso = (ms) => new Date(ms).toISOString();
  const ymd = (ms) => new Date(ms + off).toISOString().slice(0, 10);
  let n = 0;
  const id = () => { n += 1; return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`; };
  const S1 = id(), S2 = id(), S3 = id();
  // [loại, tiêu đề, trường, nhóm, hạn (ngày so với hôm nay), số lượt, lần trước, senseKey, phiên]
  const raw = [
    ['vocabulary', 'invoice', { meaning: 'hoá đơn', example: 'Please send the invoice by Friday.' }, 'dueToday', 0, 3, 'good', '', S1],
    ['vocabulary', 'reimburse', { meaning: 'hoàn trả chi phí' }, 'overdue', -2, 2, 'good', '', S1],
    ['vocabulary', 'allocate', { meaning: 'phân bổ', example: 'We allocate a budget each quarter.' }, 'consolidate', 1, 4, 'again', '', S1],
    ['vocabulary', 'deadline', { meaning: 'hạn chót' }, 'mastered', 40, 7, 'good', '', null],
    ['vocabulary', 'account', { meaning: 'tài khoản' }, 'upcoming', 3, 2, 'good', 'n. tài khoản', S2],
    ['vocabulary', 'account', { meaning: 'giải thích, lý do' }, 'new', null, 0, null, 'n. lời giải thích', S2],
    ['collocation', 'meet a deadline', { meaning: 'kịp hạn chót' }, 'upcoming', 5, 3, 'good', '', S2],
    ['collocation', 'make a decision', { meaning: 'ra quyết định' }, 'new', null, 0, null, '', null],
    ['phrasalVerb', 'carry out', { meaning: 'thực hiện' }, 'dueToday', 0, 1, 'good', '', S2],
    ['phrasalVerb', 'look into', { meaning: 'xem xét' }, 'consolidate', 2, 3, 'hard', '', S3],
    ['idiom', 'break the ice', { meaning: 'phá vỡ sự ngại ngùng' }, 'upcoming', 6, 2, 'good', '', null],
    ['grammar', 'present perfect', { pattern: 'have/has + V3', usage: 'kinh nghiệm, kết quả đến hiện tại' }, 'upcoming', 4, 5, 'good', '', S3],
    ['grammar', 'giới từ chỉ thời gian', { rule: 'in + tháng/năm, on + ngày, at + giờ' }, 'overdue', -5, 2, 'hard', '', S3],
    ['tip', 'Đọc câu hỏi trước khi nghe Part 3', { tipText: 'Gạch chân từ khoá trong câu hỏi trước khi audio bắt đầu.' }, 'new', null, 0, null, '', null],
    ['errorPattern', 'successful / successfully', { wrong: 'has successful implemented', right: 'has successfully implemented' }, 'dueToday', 0, 2, 'again', '', S1],
    ['personalNote', 'Ghi chú Part 5', { text: 'Sau trợ động từ và trước V3 thường là trạng từ.' }, 'upcoming', 2, 1, 'good', '', null],
    ['vocabulary', 'ledger', { term: 'ledger' }, 'incomplete', null, 0, null, '', S3],
    ['insight', 'Mình hay nhầm thì ở Part 5', { text: 'Nhận xét cá nhân.' }, 'note', null, 0, null, '', null],
    ['vocabulary', 'fax', { meaning: 'máy fax' }, 'archived', null, 1, 'good', '', null],
  ];
  const records = [];
  const states = [];
  raw.forEach(([type, title, fields, group, dueDays, rc, grade, senseKey, sid], i) => {
    const kid = id();
    const created = now - (30 - i) * DAY;
    records.push({ key: kid, changeSeq: i + 1, revision: 1, serverUpdatedAt: iso(created), sourceDeviceId: null,
      record: { knowledgeId: kid, type, title, fields, note: i === 0 ? 'Gặp trong Part 7 (minh hoạ).' : '', tags: ['minh hoạ'], senseKey,
        normalizedKey: title.toLowerCase(), origin: i === 13 ? 'rules' : 'user', testData: false, createdAt: created, updatedAt: created,
        source: sid ? { sessionId: sid, partLabel: 'Part ' + (5 + (i % 3)), questionNumber: 101 + i } : null, context: null,
        learningStatus: group === 'mastered' ? 'mastered' : group === 'archived' ? 'archived' : rc ? 'reviewing' : 'new', schemaVersion: '1.3.0' } });
    const dueAt = dueDays == null ? null : dayStart + dueDays * DAY + 9 * 3600000;
    states.push({ knowledgeId: kid, type, title, senseKey, group, learningStatus: records[i].record.learningStatus, dueAt, intervalDays: rc ? Math.max(1, rc * 2) : null,
      reviewCount: rc || null, lapses: grade === 'again' ? 1 : 0, streak: grade === 'good' ? rc : 0, lastGrade: grade, lastReviewedAt: rc ? now - (2 + i % 4) * DAY : null, clockAnomaly: false });
  });
  const cnt = (g) => states.filter((s) => s.group === g).length;
  const elig = states.filter((s) => !['incomplete', 'note', 'archived'].includes(s.group));
  const weeks = [3, 0, 6, 9, 14, 11].map((r, w) => ({ from: iso(dayStart - (41 - w * 7) * DAY + DAY), to: iso(dayStart - (34 - w * 7) * DAY + DAY), weeksAgo: 5 - w, label: w === 5 ? 'Tuần này' : `${5 - w} tuần trước`, reviews: r }));
  const upcoming = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ daysAhead: d, from: iso(dayStart + d * DAY), count: elig.filter((s) => s.group !== 'mastered' && s.dueAt >= dayStart + d * DAY && s.dueAt < dayStart + (d + 1) * DAY).length }));
  const G = [['vocabulary', 'Từ vựng', ['vocabulary', 'paraphrase']], ['grammar', 'Ngữ pháp', ['grammar']], ['collocation', 'Collocation', ['collocation']], ['phrasalVerb', 'Phrasal verb', ['phrasalVerb']], ['idiom', 'Idiom', ['idiom']], ['tip', 'Mẹo TOEIC', ['tip']], ['errorPattern', 'Lỗi thường gặp', ['errorPattern']], ['personalNote', 'Ghi chú cá nhân', ['personalNote']]];
  const progress = {
    generatedAt: iso(now), timezone: tz, today: ymd(now), dayStart: iso(dayStart), srsAlgorithmVersion: 2, testDataExcluded: true,
    totals: { knowledge: states.length, eligible: elig.length, testData: 0 },
    counts: { overdue: cnt('overdue'), dueToday: cnt('dueToday'), due: cnt('overdue') + cnt('dueToday'), new: cnt('new'), consolidate: cnt('consolidate'), mastered: cnt('mastered'), upcoming: cnt('upcoming') },
    excluded: { archived: cnt('archived'), note: cnt('note'), incomplete: cnt('incomplete') },
    status: { new: 4, learning: 2, reviewing: 9, mastered: 1, archived: 1, incomplete: 1, note: 1 },
    reviewsToday: 4, itemsToday: 3, weeks, activeWeeks: 5, totalReviews: weeks.reduce((s, w) => s + w.reviews, 0), trendReady: true,
    trend: { direction: 'less', thisWeek: 11, lastWeek: 14 }, upcoming,
    byGroup: G.map(([gid, label, types]) => { const r = elig.filter((s) => types.includes(s.type)); const c = (g) => r.filter((s) => s.group === g).length; return { id: gid, label, total: r.length, due: c('overdue') + c('dueToday'), new: c('new'), consolidate: c('consolidate'), mastered: c('mastered'), upcoming: c('upcoming') }; }),
    clockAnomalies: 0, thresholds: { trendMinWeeks: 3, trendMinReviews: 20, earlyReviewThresholdHours: 24, upcomingDays: 7 },
  };
  const dayRows = [];
  for (let d = 29; d >= 0; d--) { const ms = dayStart - d * DAY; dayRows.push({ local_day: ymd(ms), visible_union_ms: d % 3 === 1 ? null : (20 + ((d * 7) % 35)) * 60000, approximate: false }); }
  const daily = { timezone: tz, from: dayRows[0].local_day, to: ymd(now), items: dayRows.filter((r) => r.visible_union_ms != null) };
  const monday = (ms) => { const d = new Date(ms + off); const k = (d.getUTCDay() + 6) % 7; return ymd(ms - k * DAY); };
  const weekly = { timezone: tz, from: monday(now - 77 * DAY), to: ymd(now), items: [{ week_start: monday(now - 7 * DAY), visible_union_ms: 4.2 * 3600000 }, { week_start: monday(now), visible_union_ms: 2.5 * 3600000 }] };
  const monthly = { timezone: tz, from: ymd(now - 365 * DAY), to: ymd(now), items: [{ month_start: ymd(now).slice(0, 8) + '01', visible_union_ms: 11 * 3600000 }] };
  const sess = (sid, days, title, mins, status) => ({ sessionId: sid, kind: 'EXAM', status, testId: '1' + days, testTitle: title, mode: 'practice', startedAt: iso(now - days * DAY - mins * 60000), endedAt: iso(now - days * DAY), wallClockMs: mins * 60000, visibleMs: (mins - 3) * 60000, estimatedFocusedMs: null, timeIsEstimate: false, resultId: null, testData: false });
  const sessions = { items: [sess(S1, 0, 'Đề luyện Part 5 (minh hoạ)', 38, 'COMPLETED'), sess(S2, 2, 'Đề luyện Part 3 (minh hoạ)', 25, 'COMPLETED'), sess(S3, 6, 'Đề luyện Part 7 (minh hoạ)', 52, 'INTERRUPTED')], nextCursor: null, hasMore: false };
  const results = { items: [{ resultUid: id(), sessionId: S1, summaryStatus: 'manual', summary: { correctCount: 24, wrongCount: 5, skippedCount: 1, totalQuestions: 30 } }, { resultUid: id(), sessionId: S2, summaryStatus: 'none', summary: null, manualSummary: null }], nextCursor: null, hasMore: false };
  const me = { profile: { displayName: 'Bạn (minh hoạ)', timezone: tz }, consent: { remote_sync_activity: true, remote_sync_knowledge: true }, activeDevices: 1 };
  function due(group) {
    const set = group === 'all' ? null : group === 'due' ? ['overdue', 'dueToday'] : [group];
    const items = states.filter((s) => !set || set.includes(s.group)).sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0));
    return { items, hasMore: false, nextCursor: null, group, total: items.length, timezone: tz, today: ymd(now), srsAlgorithmVersion: 2, testDataExcluded: true, generatedAt: iso(now) };
  }
  async function api(method, path) {
    await new Promise((r) => setTimeout(r, 120));
    if (method !== 'GET') throw Object.assign(new Error('Bản demo không ghi dữ liệu.'), { code: 'demo_read_only' });
    const u = new URL(path, 'https://demo.invalid');
    switch (u.pathname) {
      case '/v1/knowledge': return { items: records, nextCursor: records.length, hasMore: false };
      case '/v1/knowledge/progress': return progress;
      case '/v1/knowledge/due': return due(u.searchParams.get('group') || 'due');
      case '/v1/analytics/daily': return daily;
      case '/v1/analytics/weekly': return weekly;
      case '/v1/analytics/monthly': return monthly;
      case '/v1/sessions': return sessions;
      case '/v1/results': return results;
      case '/v1/me': return me;
      default: throw Object.assign(new Error('Bản demo không có dữ liệu cho mục này.'), { code: 'demo_missing' });
    }
  }
  return { api };
})();
EOSC.cfg = () => ({ supabaseUrl: 'https://demo.invalid', publishableKey: 'demo' });
EOSC.signedIn = () => true;
EOSC.fileMode = () => false;
EOSC.api = V38DEMO.api;
EOSC.signOut = async () => {};
// Nhãn: trong bản demo KHÔNG có gì là "Dữ liệu thật".
const v38SrcReal = v38Src;
v38Src = function (kind, extra) { return v38SrcReal(kind === 'live' || kind === 'nodata' ? 'demo' : kind, extra); };
const v38HeadReal = v38Head;
v38Head = function (title, desc, kind) { return v38HeadReal(title, desc, kind).replace('ENGLISH OS / ĐÃ KẾT NỐI · CHỈ XEM', 'ENGLISH OS / BẢN DEMO · DỮ LIỆU MINH HOẠ'); };
eoscHomeCard = function () {
  return '<section class="card eosc-home"><div class="line"><span><span class="pill">BẢN DEMO</span> <b>Không kết nối máy chủ — mọi số liệu là dữ liệu minh hoạ tổng hợp</b></span></div></section>';
};
eoscAccount = function () {
  return head('Tài khoản & đồng bộ', 'Bản demo không có tài khoản.') + '<div class="card"><p>Bản demo không đăng nhập, không đồng bộ và không ghi dữ liệu. Dùng <b>english-os-v3.8-connected-lac.html</b> qua máy chủ cục bộ để kết nối tài khoản thật.</p></div>';
};
eoscAccountLoad = function () {};
const v38RenderDemo = render;
render = function () {
  v38RenderDemo();
  const m = document.getElementById('main');
  const tag = current === 'home' && m && m.querySelector('.line .tag');
  if (tag) tag.textContent = 'Bản demo · Dữ liệu minh hoạ';
  if (m && !m.querySelector('.v38-demo-fixed')) {
    m.insertAdjacentHTML('afterbegin', '<div class="v38-demo-banner v38-demo-fixed" role="note" data-v38-state="demo-build"><b>DỮ LIỆU MINH HOẠ</b><span>Bản demo độc lập: dữ liệu tổng hợp, không phải của bạn, không kết nối máy chủ.</span></div>');
  }
};
