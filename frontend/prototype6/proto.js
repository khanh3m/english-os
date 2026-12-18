/* Prototype Phase 6 — Personal Knowledge Bank (WP-UX).
 * DỮ LIỆU MINH HOẠ do dự án tự soạn. Không gọi mạng, không ghi Web Storage của trình duyệt, không có AI thật.
 * Trạng thái chỉ nằm trong bộ nhớ trang (tải lại = về dữ liệu gốc).
 * Dùng lại hàm của V3.6: $, esc, head, toast, goto, lacArt, lacPanel, lacReact, lacPaint, current. */
(function () {
  'use strict';
  const DAY = 86400000;
  const NOW = Date.parse('2026-12-16T09:00:00+07:00'); // mốc thời gian cố định để ảnh chụp tái tạo được

  // ------------------------------------------------------------------ danh mục (Architecture §2.1)
  const GROUPS = [
    { id: 'vocab', label: 'Từ vựng', types: ['vocabulary', 'paraphrase'], bg: '#e3edff' },
    { id: 'grammar', label: 'Ngữ pháp', types: ['grammar'], bg: '#ede5ff' },
    { id: 'colloc', label: 'Collocation', types: ['collocation'], bg: '#dff3ec' },
    { id: 'phrasal', label: 'Phrasal verb', types: ['phrasalVerb'], bg: '#fff0c9' },
    { id: 'idiom', label: 'Idiom', types: ['idiom'], bg: '#ffe4ee' },
    { id: 'tip', label: 'Mẹo TOEIC', types: ['tip'], bg: '#e6f4ff' },
    { id: 'mistake', label: 'Lỗi thường gặp', types: ['errorPattern'], bg: '#ffe9dc' },
    { id: 'note', label: 'Ghi chú cá nhân', types: ['personalNote'], bg: '#eef2f6' },
    { id: 'insight', label: 'Nhận xét học tập', types: ['insight'], bg: '#f1ebff' },
  ];
  const TYPE_LABEL = { vocabulary: 'Từ vựng', paraphrase: 'Từ vựng · Paraphrase', grammar: 'Ngữ pháp', collocation: 'Collocation', phrasalVerb: 'Phrasal verb', idiom: 'Idiom', tip: 'Mẹo TOEIC', errorPattern: 'Lỗi thường gặp', personalNote: 'Ghi chú cá nhân', insight: 'Nhận xét học tập' };
  const groupOf = (t) => GROUPS.find((g) => g.types.includes(t)) || GROUPS[0];
  const STATUS = [['new', 'Mới'], ['learning', 'Đang học'], ['reviewing', 'Đang ôn'], ['mastered', 'Đã vững'], ['archived', 'Lưu trữ']];
  const STATUS_LABEL = Object.fromEntries(STATUS);
  // Thang thứ tự một sắc độ (đã kiểm bằng validate_palette --ordinal, sáng và tối); "Lưu trữ" là xám trung tính.
  const STATUS_COLOR = { light: { new: '#84b9f3', learning: '#519ced', reviewing: '#2370cd', mastered: '#0f4a96', archived: '#a3acb9' }, dark: { new: '#1b64be', learning: '#338ced', reviewing: '#6aabf1', mastered: '#9dc8f7', archived: '#6b7686' } };
  const MASTERY = ['Mới gặp', 'Đã xem', 'Đang làm quen', 'Khá quen', 'Tự tin', 'Vững vàng'];
  const ORIGIN = { user: ['✍️', 'Bạn viết'], rules: ['🔧', 'Gợi ý tự động (đã duyệt)'], import: ['📥', 'Nhập file'] };
  const SESSIONS = {
    A: { id: 'A', label: 'Phiên minh hoạ A · Part 5', startedAt: NOW - 14 * DAY - 40 * 60000, endedAt: NOW - 14 * DAY },
    B: { id: 'B', label: 'Phiên minh hoạ B · Part 7', startedAt: NOW - 2 * DAY - 35 * 60000, endedAt: NOW - 2 * DAY },
  };

  // ------------------------------------------------------------------ chuẩn hoá (Architecture §4, N1–N4)
  const n1 = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.,;:!?…]+$/, '');
  function nKey(type, title) {
    let s = n1(title).replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, '-');
    if (type === 'vocabulary' || type === 'phrasalVerb' || type === 'paraphrase') s = s.replace(/^to /, '').replace(/^(a|an|the) /, '');
    if (type === 'idiom' || type === 'collocation') s = s.replace(/\b(someone|somebody)\b/g, 'sb').replace(/\bsomething\b/g, 'sth');
    return s;
  }
  const senseKey = (s) => n1(s);
  const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  function lev(a, b) {
    if (Math.abs(a.length - b.length) > 1) return 9;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
  }
  const lemma = (w) => (w.includes(' ') ? w : w.replace(/ies$/, 'y').replace(/(ing|ed|es|s)$/, ''));

  // ------------------------------------------------------------------ SRS: phát lại nhật ký ôn chỉ-thêm (Architecture §5)
  function srsOf(it) {
    const s = { interval: 0, ease: 2.5, lapses: 0, streak: 0, last: null, count: 0, lastGrade: null };
    const log = [...it.reviewLog].sort((a, b) => a.at - b.at || String(a.dev).localeCompare(String(b.dev)) || a.seq - b.seq || String(a.id).localeCompare(String(b.id)));
    for (const r of log) {
      if (r.grade === 'again') { s.interval = 1; s.lapses++; s.ease = Math.max(1.3, +(s.ease - 0.2).toFixed(2)); s.streak = 0; }
      else if (r.grade === 'hard') { s.interval = Math.max(1, Math.round((s.interval || 1) * 1.2)); s.streak = 0; }
      else { s.interval = s.interval === 0 ? 1 : s.interval === 1 ? 3 : Math.round(s.interval * s.ease); s.streak++; }
      s.last = r.at; s.count++; s.lastGrade = r.grade;
    }
    s.due = s.last == null ? it.createdAt : s.last + s.interval * DAY;
    return s;
  }
  function statusOf(it) {
    if (it.statusSet) return it.statusSet;
    const s = srsOf(it);
    if (!s.count) return 'new';
    if (s.interval >= 30 && s.streak >= 2) return 'mastered';
    if (s.interval >= 7) return 'reviewing';
    return 'learning';
  }
  const levelOf = (it) => (it.statusSet === 'mastered' ? 5 : Math.min(5, srsOf(it).streak + (srsOf(it).interval >= 30 ? 1 : 0)));

  // ------------------------------------------------------------------ dữ liệu minh hoạ (tự soạn; không có nội dung STUDY4)
  let seq = 0;
  const uid = (p) => `${p}-${(++seq).toString(36)}`;
  // [type, title, sense, fields, origin, ngày trước, chuỗi đánh giá (g/h/a), phiên, tags]
  const SEED = [
    ['vocabulary', 'allocate', 'v. phân bổ', { meaning: 'phân bổ (ngân sách, nguồn lực)', example: 'We need to allocate more time to listening practice.' }, 'user', 38, 'ggggg', 'A', ['công việc']],
    ['vocabulary', 'address', 'n. địa chỉ', { meaning: 'địa chỉ', example: 'Please write your home address on the form.' }, 'user', 30, 'gggg', null, []],
    ['vocabulary', 'address', 'v. giải quyết', { meaning: 'giải quyết, xử lý (vấn đề)', example: 'The manager promised to address our concerns this week.' }, 'user', 9, 'g', 'B', ['công việc']],
    ['vocabulary', 'book', 'v. đặt chỗ', { meaning: 'đặt chỗ, đặt trước', example: 'I booked a table for four at seven.' }, 'user', 26, 'ggg', null, ['du lịch']],
    ['vocabulary', 'invoice', 'n. hoá đơn', { meaning: 'hoá đơn (gửi để thanh toán)', example: 'Our supplier sent the invoice yesterday.' }, 'import', 33, 'gga', null, ['tài chính']],
    ['vocabulary', 'reimburse', 'v. hoàn tiền', { meaning: 'hoàn lại chi phí', example: 'The company will reimburse my taxi fare.' }, 'user', 21, 'ag', 'A', ['tài chính']],
    ['vocabulary', 'inventory', 'n. hàng tồn kho', { meaning: 'hàng tồn kho; bản kiểm kê', example: 'We check the inventory every Friday.' }, 'user', 12, 'g', null, []],
    ['vocabulary', 'venue', 'n. địa điểm', { meaning: 'địa điểm tổ chức sự kiện', example: 'The venue for my cousin’s wedding is near the river.' }, 'user', 5, '', null, ['sự kiện']],
    ['vocabulary', 'mandatory', 'adj. bắt buộc', { meaning: 'bắt buộc', example: 'Safety training is mandatory for new staff.' }, 'user', 2, '', 'B', []],
    ['paraphrase', 'postpone ≈ put off ≈ delay', '', { meaning: 'hoãn lại — các cách nói tương đương', example: 'They put off the trip until next month.' }, 'user', 28, 'ggggg', 'A', ['paraphrase']],
    ['paraphrase', 'in advance ≈ beforehand', '', { meaning: 'trước (thời điểm nào đó)', example: 'Let me know beforehand if you can’t come.' }, 'user', 16, 'g', null, []],
    ['grammar', 'Hiện tại hoàn thành bị động', '', { pattern: 'has/have been + V3', explanation: 'Hành động đã xảy ra, nhấn vào đối tượng chịu tác động.', example: 'My bike has been repaired.' }, 'user', 35, 'ggggg', 'A', []],
    ['grammar', 'Trạng từ bổ nghĩa cho động từ', '', { pattern: 'V + adv / adv + V', explanation: 'Chỗ trống bổ nghĩa cho động từ thường cần trạng từ (-ly).', example: 'She speaks clearly.' }, 'user', 24, 'gggg', 'A', ['part 5']],
    ['grammar', 'Câu điều kiện loại 1', '', { pattern: 'If + hiện tại đơn, will + V', explanation: 'Điều kiện có thể xảy ra ở hiện tại/tương lai.', example: 'If it rains, I will stay home.' }, 'user', 11, 'h', null, []],
    ['collocation', 'meet a deadline', '', { meaning: 'kịp hạn chót', example: 'I stayed late to meet the deadline.' }, 'user', 31, 'gggg', null, ['công việc']],
    ['collocation', 'place an order', '', { meaning: 'đặt hàng', example: 'I placed an order for new headphones.' }, 'rules', 19, 'g', null, ['mua sắm']],
    ['collocation', 'conduct a survey', '', { meaning: 'tiến hành khảo sát', example: 'Our class conducted a survey about sleep habits.' }, 'user', 7, '', null, []],
    ['collocation', 'launch a campaign', '', { meaning: 'phát động chiến dịch', example: 'The city launched a campaign to plant trees.' }, 'user', 3, '', 'B', ['marketing']],
    ['phrasalVerb', 'take over', '', { meaning: 'tiếp quản', example: 'My sister will take over the shop next year.' }, 'user', 27, 'gggg', null, []],
    ['phrasalVerb', 'carry out', '', { meaning: 'tiến hành, thực hiện', example: 'We carried out a small experiment at home.' }, 'user', 18, 'g', 'A', []],
    ['phrasalVerb', 'set up', '', { meaning: 'thiết lập, dựng lên', example: 'I set up a quiet corner for studying.' }, 'rules', 6, '', null, []],
    ['idiom', 'on the same page', '', { meaning: 'cùng quan điểm, hiểu ý nhau', example: 'Let’s talk first so we are on the same page.' }, 'user', 22, 'gghg', null, []],
    ['idiom', 'a ballpark figure', '', { meaning: 'con số ước chừng', example: 'Can you give me a ballpark figure for the repair?' }, 'user', 8, 'a', null, []],
    ['tip', 'Part 5: nhìn từ loại trước khi dịch', '', { explanation: 'Nếu 4 đáp án cùng gốc từ (apply, application…), xác định vị trí chỗ trống trước.' }, 'user', 36, 'ggggg', 'A', ['part 5']],
    ['tip', 'Part 2: câu hỏi Wh- hiếm khi đáp Yes/No', '', { explanation: 'Loại nhanh đáp án bắt đầu bằng Yes/No khi câu hỏi là What/Where/When…' }, 'user', 14, 'g', null, ['part 2']],
    ['tip', 'Part 7: đọc câu hỏi trước', '', { explanation: 'Đọc câu hỏi để biết cần tìm thông tin gì rồi mới quét đoạn văn.' }, 'user', 4, '', 'B', ['part 7']],
    ['errorPattern', 'discuss about', '', { wrong: 'discuss about the plan', right: 'discuss the plan', explanation: '"discuss" là ngoại động từ, không cần "about".' }, 'user', 25, 'ga', null, []],
    ['errorPattern', 'look forward to + V-ing', '', { wrong: 'look forward to meet you', right: 'look forward to meeting you', explanation: '"to" ở đây là giới từ.' }, 'user', 10, 'g', null, []],
    ['personalNote', 'Hay nhầm affect / effect khi nghe nhanh', '', { text: 'Affect thường là động từ, effect thường là danh từ. Khi nghe nhanh mình dễ nhầm.' }, 'user', 20, '', null, []],
    ['personalNote', 'Ôn buổi sáng tập trung hơn', '', { text: 'Tự ghi: buổi sáng 15 phút ôn thấy nhớ lâu hơn buổi tối.' }, 'user', 13, '', null, []],
    ['insight', 'Tuần này mình lưu nhiều cụm về họp hành', '', { text: 'Do mình tự nhận ra khi xem lại kho. Muốn ôn thêm nhóm này.' }, 'user', 1, '', null, []],
  ];
  function makeItem([type, title, sense, fields, origin, ago, grades, ses, tags]) {
    const createdAt = NOW - ago * DAY;
    const it = { id: uid('k'), type, title, senseKey: sense, fields: { ...fields }, note: '', tags: [...tags], origin, reviewState: 'confirmed', createdAt, updatedAt: createdAt, sessionId: ses, reviewLog: [], statusSet: null,
      provenance: origin === 'rules' ? { generator: 'rules', generatorVersion: 'demo-1', ruleId: type === 'phrasalVerb' ? 'PV-LIST' : 'COL-LIST', signal: 'strong', editedByUser: false } : origin === 'import' ? { generator: 'import', generatorVersion: 'csv-demo' } : null };
    let t = createdAt + DAY, n = 0;
    for (const g of grades) {
      if (t > NOW) break;
      it.reviewLog.push({ id: uid('r'), at: t, grade: { g: 'good', h: 'hard', a: 'again' }[g], dev: 'demo-1', seq: ++n });
      t = srsOf(it).due;
    }
    if (it.reviewLog.length) it.updatedAt = it.reviewLog[it.reviewLog.length - 1].at;
    return it;
  }

  // ------------------------------------------------------------------ trạng thái (chỉ trong bộ nhớ)
  const S = {
    items: SEED.map(makeItem),
    drafts: [], rejected: [], ruleStats: {}, measures: [],
    session: null, lastEnded: null, summaryUnread: false, summaryOpen: false,
    settings: { hideAI: false, summaryNotify: true },
    panelWidth: 400, panelTab: 'now', sheet: null, modal: null,
    F: { dash: fresh(), panel: fresh() },
    lowData: false, showTable: false,
    review: { queue: [], i: 0, flipped: false, done: 0, active: false, lastMsg: '' },
    suggestText: '',
  };
  function fresh() { return { q: '', group: 'all', status: 'all', origin: 'all', tag: 'all', session: 'all', sort: 'new', adv: false }; }
  const byId = (id) => S.items.find((x) => x.id === id);
  const theme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

  // ------------------------------------------------------------------ tiện ích hiển thị
  const fmtDate = (t) => new Date(t).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  function rel(t) {
    const d = Math.round((t - NOW) / DAY);
    if (d <= 0) return d === 0 ? 'hôm nay' : `${-d} ngày trước`;
    return `sau ${d} ngày`;
  }
  const gchip = (t) => { const g = groupOf(t); return `<span class="p6-g" style="background:${g.bg}">${esc(TYPE_LABEL[t] || g.label)}</span>`; };
  const lvl = (n) => `<span class="p6-lvl" role="img" aria-label="Mức ${n}/5: ${MASTERY[n]}">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
  const isDue = (it) => statusOf(it) !== 'archived' && srsOf(it).due <= NOW;
  const meaningOf = (it) => it.fields.meaning || it.fields.explanation || it.fields.text || (it.fields.right ? `Đúng: ${it.fields.right}` : '') || it.fields.pattern || '';
  const sessionLabel = (id) => (id && (SESSIONS[id] || (S.session && S.session.id === id && S.session) || (S.lastEnded && S.lastEnded.id === id && S.lastEnded)) || {}).label || '';

  // ------------------------------------------------------------------ băng rôn + bản đồ 7 màn hình
  function banner(legacy) {
    return `<div class="p6-banner" role="note" aria-label="Thông báo dữ liệu minh hoạ"><b>DỮ LIỆU MINH HOẠ</b><span>Prototype Phase 6 (WP-UX V2) — không lưu, không kết nối máy chủ, không có AI thật.</span>
      <span class="p6-map" aria-label="Bản đồ prototype">
        <button onclick="p6.jump('bank')">1 Kho tri thức</button><button onclick="p6.jump('capture')">2 Lưu nhanh</button><button onclick="p6.jump('detail')">3 Chi tiết</button><button onclick="p6.jump('summary')">4 Tóm tắt phiên</button><button onclick="p6.jump('review')">5 Ôn 5 phút</button><button onclick="p6.jump('progress')">6 Tiến độ</button>${S.settings.hideAI ? '' : `<button onclick="p6.jump('suggest')">7 Gợi ý / AI (concept)</button>`}
      </span>${legacy ? '<span class="p6-legacy">Trang này giữ nguyên prototype V3.6 (dữ liệu mẫu cũ). Các màn hình Phase 6 nằm ở Kho tri thức, Ôn tập thông minh, Tiến độ kho và Side panel LAC.</span>' : ''}</div>`;
  }

  // ------------------------------------------------------------------ Kho tri thức (dùng chung dashboard / side panel)
  function filtered(ctx, items) {
    const f = S.F[ctx], q = fold(f.q).trim();
    let r = items.filter((it) => {
      if (f.group !== 'all' && groupOf(it.type).id !== f.group) return false;
      if (f.status !== 'all' && statusOf(it) !== f.status) return false;
      if (f.status === 'all' && statusOf(it) === 'archived') return false;
      if (f.origin !== 'all' && it.origin !== f.origin) return false;
      if (f.tag !== 'all' && !it.tags.includes(f.tag)) return false;
      if (f.session !== 'all' && it.sessionId !== f.session) return false;
      if (q && !fold([it.title, it.senseKey, it.note, it.tags.join(' '), ...Object.values(it.fields)].join(' ')).includes(q)) return false;
      return true;
    });
    const by = { new: (a, b) => b.createdAt - a.createdAt, due: (a, b) => srsOf(a).due - srsOf(b).due, az: (a, b) => a.title.localeCompare(b.title, 'vi'), low: (a, b) => levelOf(a) - levelOf(b) }[f.sort];
    return r.sort(by);
  }
  function card(it, ctx) {
    const o = ORIGIN[it.origin], senses = S.items.filter((x) => x !== it && x.type === it.type && nKey(x.type, x.title) === nKey(it.type, it.title)).length;
    return `<button class="p6-card" data-p6-id="${it.id}" onclick="p6.detail('${it.id}','${ctx}')">
      <span class="p6-row between">${gchip(it.type)}<span title="${esc(o[1])}" aria-label="${esc(o[1])}">${o[0]}</span></span>
      <span class="t">${esc(it.title)}${it.senseKey ? `<span class="p6-sense">${esc(it.senseKey)}</span>` : ''}</span>
      <span class="m">${esc(meaningOf(it)).slice(0, 110)}</span>
      <span class="p6-row between">${lvl(levelOf(it))}<span class="p6-row">${senses ? `<span class="p6-small">+${senses} nghĩa</span>` : ''}${isDue(it) ? '<span class="p6-due">đến hạn ôn</span>' : ''}<span class="p6-demo-dot">demo</span></span></span>
    </button>`;
  }
  function bankView(ctx) {
    const f = S.F[ctx], items = S.items;
    const count = (g) => items.filter((it) => groupOf(it.type).id === g && statusOf(it) !== 'archived').length;
    const tags = [...new Set(items.flatMap((x) => x.tags))].sort();
    const sel = (k, label, opts) => `<label>${label}<select onchange="p6.setF('${ctx}','${k}',this.value)">${opts.map(([v, n]) => `<option value="${esc(v)}" ${f[k] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    return `<div class="p6-ctx-${ctx}">
      <div class="p6-toolbar">
        <input class="p6-search" type="search" value="${esc(f.q)}" placeholder="Tìm trong kho (gõ không dấu cũng được)…" aria-label="Tìm trong kho" oninput="p6.search('${ctx}',this.value)">
        <div class="p6-chips" role="group" aria-label="Lọc theo nhóm">
          <button class="p6-chip ${f.group === 'all' ? 'on' : ''}" onclick="p6.setF('${ctx}','group','all')">Tất cả<span class="n">${items.filter((x) => statusOf(x) !== 'archived').length}</span></button>
          ${GROUPS.map((g) => `<button class="p6-chip ${f.group === g.id ? 'on' : ''}" onclick="p6.setF('${ctx}','group','${g.id}')">${esc(g.label)}<span class="n">${count(g.id)}</span></button>`).join('')}
        </div>
        <div class="p6-row between"><div class="p6-row">
          <button class="p6-chip" onclick="p6.setF('${ctx}','sort','due')" aria-pressed="${f.sort === 'due'}">Đến hạn hôm nay</button>
          <button class="p6-chip" onclick="p6.quick('${ctx}','mistake')">Lỗi sai của tôi</button>
          <button class="p6-chip ${f.adv ? 'on' : ''}" onclick="p6.setF('${ctx}','adv',${!f.adv})" aria-expanded="${f.adv}">Lọc nâng cao</button>
        </div>${sel('sort', '', [['new', 'Mới nhất'], ['due', 'Đến hạn'], ['az', 'A–Z'], ['low', 'Mức thấp nhất']]).replace('<label>', '<label class="p6-small">Sắp xếp')}</div>
        ${f.adv ? `<div class="p6-adv">
          ${sel('status', 'Trạng thái học', [['all', 'Tất cả (trừ lưu trữ)'], ...STATUS])}
          ${sel('origin', 'Nguồn', [['all', 'Tất cả'], ['user', 'Bạn viết'], ['rules', 'Gợi ý tự động (đã duyệt)'], ['import', 'Nhập file']])}
          ${sel('tag', 'Tag', [['all', 'Tất cả'], ...tags.map((t) => [t, t])])}
          ${sel('session', 'Phiên học', [['all', 'Tất cả'], ...[...Object.values(SESSIONS), S.session, S.lastEnded].filter(Boolean).map((s) => [s.id, s.label])])}
        </div>` : ''}
      </div>
      <div id="p6-list-${ctx}">${listHtml(ctx)}</div></div>`;
  }
  function listHtml(ctx) {
    const r = filtered(ctx, S.items);
    if (!S.items.length) return `<div class="p6-empty">Kho còn trống. LAC mời bạn lưu mục đầu tiên nhé 🌱</div>`;
    if (!r.length) return `<div class="p6-empty">Không có mục nào khớp bộ lọc. Thử gõ ít chữ hơn hoặc bỏ bớt bộ lọc.</div>`;
    return `<p class="p6-small">${r.length} mục</p><div class="p6-list">${r.map((it) => card(it, ctx)).join('')}</div>`;
  }

  // ------------------------------------------------------------------ Chi tiết
  function detailHtml(it, ctx) {
    const s = srsOf(it), o = ORIGIN[it.origin], f = it.fields, edit = S.sheet && S.sheet.edit;
    const others = S.items.filter((x) => x !== it && x.type === it.type && nKey(x.type, x.title) === nKey(it.type, it.title));
    const rows = {
      vocabulary: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']], paraphrase: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']],
      grammar: [['Cấu trúc', 'pattern'], ['Giải thích', 'explanation'], ['Ví dụ của bạn', 'example']],
      collocation: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']], phrasalVerb: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']], idiom: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']],
      tip: [['Mẹo', 'explanation']], errorPattern: [['Sai', 'wrong'], ['Đúng', 'right'], ['Vì sao', 'explanation']], personalNote: [['Ghi chú', 'text']], insight: [['Nhận xét (bạn viết)', 'text']],
    }[it.type];
    const prov = it.origin === 'user' ? `Bạn tạo ngày ${fmtDate(it.createdAt)}${it.sessionId ? `, trong <b>${esc(sessionLabel(it.sessionId))}</b>` : ''}.`
      : it.origin === 'rules' ? `🔧 Gợi ý tự động theo luật (${esc(it.provenance.ruleId)}), bạn đã duyệt ngày ${fmtDate(it.createdAt)}. Tín hiệu: ${it.provenance.signal === 'strong' ? 'gợi ý chắc hơn' : 'cần xem kỹ'} — không phải xác suất.`
      : `📥 Nhập từ file ngày ${fmtDate(it.createdAt)}.`;
    const ro = ctx === 'dash';
    return `<div class="p6-row between"><div>${gchip(it.type)} <span class="p6-demo-dot">demo</span></div><button onclick="p6.close()" aria-label="Đóng">✕</button></div>
      <h2 style="margin:10px 0 2px">${esc(it.title)}${it.senseKey ? `<span class="p6-sense">${esc(it.senseKey)}</span>` : ''}</h2>
      <dl class="p6-dl">${rows.map(([l, k]) => `<dt>${l}</dt><dd>${edit && !ro ? `<input class="p6-search" data-k="${k}" value="${esc(f[k] || '')}">` : esc(f[k] || '—')}</dd>`).join('')}
        <dt>Tags</dt><dd>${it.tags.length ? it.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ') : '—'}</dd></dl>
      ${others.length ? `<div class="p6-box"><b>Các nghĩa khác của "${esc(it.title)}"</b>${others.map((x) => `<div class="p6-row between"><span>${esc(x.senseKey || '(chưa ghi nghĩa)')} — ${esc(meaningOf(x))}</span><button class="p6-chip" onclick="p6.detail('${x.id}','${ctx}')">Mở</button></div>`).join('')}</div>` : ''}
      <div class="p6-box"><b>Nguồn gốc</b><p style="margin:6px 0 0">${prov}</p></div>
      <div class="p6-box"><b>Học tập</b><dl class="p6-dl">
        <dt>Trạng thái</dt><dd>${STATUS_LABEL[statusOf(it)]}${it.statusSet ? ' (bạn chỉnh tay)' : ''}</dd>
        <dt>Mức</dt><dd class="p6-row">${lvl(levelOf(it))} ${MASTERY[levelOf(it)]}</dd>
        <dt>Số lượt ôn</dt><dd>${s.count}</dd>
        <dt>Lần ôn gần nhất</dt><dd>${s.last ? fmtDate(s.last) : 'chưa ôn'}</dd>
        <dt>Lần ôn tới</dt><dd>${statusOf(it) === 'archived' ? '—' : isDue(it) ? 'đến hạn' : rel(s.due)}</dd></dl></div>
      ${ro ? `<div class="p6-note"><b>V3.8 chỉ đọc (Q1).</b> Sửa, ôn, lưu trữ hay xoá làm trong LAC Copilot. <button onclick="p6.openInPanel('${it.id}')">Mở trong side panel</button></div>`
        : edit ? `<div class="p6-row"><button class="primary" onclick="p6.saveEdit('${it.id}')">Lưu thay đổi</button><button onclick="p6.toggleEdit(false)">Huỷ</button></div>`
        : `<div class="p6-row"><button class="primary" onclick="p6.reviewOne('${it.id}')">Ôn ngay</button><button onclick="p6.toggleEdit(true)">Sửa</button><button onclick="p6.setStatus('${it.id}','mastered')">Đánh dấu đã thuộc</button><button onclick="p6.setStatus('${it.id}','${statusOf(it) === 'archived' ? '' : 'archived'}')">${statusOf(it) === 'archived' ? 'Bỏ lưu trữ' : 'Lưu trữ'}</button><button class="p6-danger" onclick="p6.askDelete('${it.id}')">Xoá</button></div>
          ${S.sheet && S.sheet.confirmDelete ? `<div class="p6-box danger" role="alertdialog" aria-label="Xác nhận xoá"><b>Xoá "${esc(it.title)}"?</b><p>Mục bị xoá khỏi máy này. Nếu bạn đang bật đồng bộ kiến thức, mục cũng bị xoá trên máy chủ và các thiết bị khác (qua bia mộ) và <b>không</b> tự khôi phục. Bạn có thể Xuất JSON trước để giữ bản sao.</p><div class="p6-row"><button class="p6-danger" onclick="p6.doDelete('${it.id}')">Xoá mục này</button><button onclick="p6.askDelete(null)">Giữ lại</button></div></div>` : ''}`}`;
  }

  // ------------------------------------------------------------------ Quick Capture (nhập thủ công, Q2)
  function guessType(title) {
    const t = n1(title);
    if (!t) return null;
    if (/\b(sb|sth|someone|something)\b/.test(t)) return /^(\w+) (up|off|out|over|on|in|down|away|back)\b/.test(t) ? 'phrasalVerb' : 'idiom';
    if (/^(\w+) (up|off|out|over|on|in|down|away|back|into)( \w+)?$/.test(t)) return 'phrasalVerb';
    if (t.split(' ').length === 1) return 'vocabulary';
    if (t.split(' ').length <= 4) return 'collocation';
    return null;
  }
  const sessionAttachable = () => S.session || (S.lastEnded && NOW + (Date.now() - S.lastEnded.realEnd) - S.lastEnded.endedAt <= 30 * 60000);
  function openCapture(via) {
    S.panelTab = S.panelTab || 'now';
    S.sheet = { kind: 'capture', title: '', type: 'vocabulary', typeTouched: false, sense: '', meaning: '', example: '', attach: !!sessionAttachable(), actions: 1, t0: Date.now(), via, result: null, saved: null };
    if (current !== 'study') goto('study'); else render();
  }
  function captureHtml() {
    const c = S.sheet, g = groupOf(c.type);
    const res = c.result;
    if (c.saved) {
      const m = S.measures[S.measures.length - 1];
      return `<div class="p6-row between"><b>Đã lưu vào kho ✓</b><button onclick="p6.close()" aria-label="Đóng">✕</button></div>
        <div style="text-align:center;margin:10px 0">${lacArt}</div><p class="lac-message" aria-live="polite"></p>
        <div class="p6-box">${gchip(c.saved.type)} <b>${esc(c.saved.title)}</b>${c.saved.senseKey ? `<span class="p6-sense">${esc(c.saved.senseKey)}</span>` : ''}</div>
        ${c.hint ? `<div class="p6-box warn">${c.hint}</div>` : ''}
        <p class="p6-small">Đo prototype: <b>${m.actions} thao tác</b> (mục tiêu ≤ 3) · ${m.seconds} giây · trung vị ${median(S.measures.map((x) => x.seconds))} giây trên ${S.measures.length} lần.</p>
        <div class="p6-row"><button class="primary" onclick="p6.capture('again')">Lưu mục khác</button><button onclick="p6.close()">Xong</button></div>`;
    }
    return `<form onsubmit="event.preventDefault();p6.submitCapture()" aria-label="Lưu nhanh">
      <div class="p6-row between"><b>＋ Lưu nhanh</b><button type="button" onclick="p6.close()" aria-label="Đóng (Esc)">✕</button></div>
      <p class="p6-small">Nhập thủ công. LAC không lấy chữ từ trang bạn đang xem.</p>
      <label class="p6-field">Thuật ngữ<input id="p6-cap-title" autocomplete="off" value="${esc(c.title)}" oninput="p6.capField('title',this.value)" placeholder="vd: take over" required maxlength="200"></label>
      <div class="p6-field" style="margin-top:8px">Loại <span id="p6-cap-guess" class="p6-small">${c.typeTouched ? '' : c.title ? '(LAC đoán theo chữ bạn gõ — đổi nếu chưa đúng)' : ''}</span>
        <div class="p6-chips" id="p6-cap-types" role="radiogroup">${GROUPS.map((x) => `<button type="button" role="radio" aria-checked="${x.id === g.id}" class="p6-chip ${x.id === g.id ? 'on' : ''}" onclick="p6.capType('${x.types[0]}')">${esc(x.label)}</button>`).join('')}</div>
        ${g.id === 'vocab' ? `<label class="p6-small"><input type="checkbox" ${c.type === 'paraphrase' ? 'checked' : ''} onchange="p6.capType(this.checked?'paraphrase':'vocabulary')"> Kiểu con: Paraphrase</label>` : ''}</div>
      <label class="p6-field" style="margin-top:8px">Từ loại / nghĩa này <span class="p6-small">(tuỳ chọn — để phân biệt nghĩa, vd "n. địa chỉ")</span><input value="${esc(c.sense)}" oninput="p6.capField('sense',this.value)" maxlength="40"></label>
      <label class="p6-field" style="margin-top:8px">Nghĩa / ghi chú<input value="${esc(c.meaning)}" oninput="p6.capField('meaning',this.value)" maxlength="1000"></label>
      <label class="p6-field" style="margin-top:8px">Ví dụ của bạn<textarea oninput="p6.capField('example',this.value)" placeholder="Viết một câu của riêng bạn…" maxlength="500">${esc(c.example)}</textarea>
        <span class="p6-small">Đừng chép câu hỏi, đáp án hay transcript nhé — câu của bạn là tốt nhất.</span></label>
      <label class="p6-small" style="display:block;margin-top:8px"><input type="checkbox" ${c.attach ? 'checked' : ''} ${sessionAttachable() ? '' : 'disabled'} onchange="p6.capAttach(this.checked)"> Gắn vào phiên đang học ${sessionAttachable() ? `(${esc((S.session || S.lastEnded).label)})` : '(không có phiên trong 30 phút qua)'}</label>
      ${res ? resultHtml(res) : ''}
      <div class="p6-row" style="margin-top:12px"><button type="submit" class="primary">Lưu (Enter)</button><button type="button" onclick="p6.close()">Huỷ</button><span class="p6-small">Thao tác: ${c.actions}</span></div></form>`;
  }
  function resultHtml(r) {
    if (r.kind === 'exact') return `<div class="p6-box warn" role="alert"><b>Mục này đã có trong kho.</b> ${gchip(r.item.type)} ${esc(r.item.title)}${r.item.senseKey ? ` — ${esc(r.item.senseKey)}` : ''}<div class="p6-row" style="margin-top:6px"><button type="button" onclick="p6.detail('${r.item.id}','panel')">Mở để bổ sung</button></div></div>`;
    if (r.kind === 'sense') return `<div class="p6-box warn" role="alert"><b>Bạn đã có "${esc(r.items[0].title)}" với nghĩa:</b><ul style="margin:6px 0">${r.items.map((x) => `<li>${esc(x.senseKey || '(chưa ghi nghĩa)')} — ${esc(meaningOf(x))}</li>`).join('')}</ul>Đây là nghĩa mới hay cùng nghĩa?<div class="p6-row" style="margin-top:6px"><button type="button" class="primary" onclick="p6.forceSave()">Lưu thành nghĩa mới</button><button type="button" onclick="p6.detail('${r.items[0].id}','panel')">Cùng nghĩa — mở mục cũ</button></div></div>`;
    return '';
  }
  function submitCapture(force) {
    const c = S.sheet;
    if (!c.title.trim()) { toast('Nhập thuật ngữ trước nhé'); return; }
    c.actions++;
    const key = nKey(c.type, c.title), sk = senseKey(c.sense);
    const same = S.items.filter((x) => x.type === c.type && nKey(x.type, x.title) === key);
    const exact = same.find((x) => senseKey(x.senseKey) === sk);
    if (exact) { c.result = { kind: 'exact', item: exact }; render(); return; }
    if (!force && same.length && (!sk || same.some((x) => !senseKey(x.senseKey)))) { c.result = { kind: 'sense', items: same }; render(); return; }
    const it = { id: uid('k'), type: c.type, title: c.title.trim(), senseKey: c.sense.trim(), fields: c.type === 'errorPattern' ? { wrong: c.title.trim(), right: '', explanation: c.meaning } : c.type === 'personalNote' || c.type === 'insight' ? { text: c.meaning } : c.type === 'tip' ? { explanation: c.meaning } : c.type === 'grammar' ? { pattern: '', explanation: c.meaning, example: c.example } : { meaning: c.meaning, example: c.example },
      note: '', tags: [], origin: 'user', reviewState: 'confirmed', createdAt: NOW, updatedAt: NOW, sessionId: c.attach && sessionAttachable() ? (S.session || S.lastEnded).id : null, reviewLog: [], statusSet: null, provenance: null };
    const otherType = S.items.find((x) => x.type !== c.type && nKey(x.type, x.title) === nKey(x.type, c.title));
    const near = !otherType && key.length >= 5 && S.items.find((x) => { const k = nKey(x.type, x.title); return k !== key && (lev(k, key) <= 1 || (lemma(k) === lemma(key) && !k.includes(' '))); });
    S.items.push(it);
    const seconds = Math.max(1, Math.round((Date.now() - c.t0) / 1000));
    S.measures.push({ actions: c.actions, seconds, via: c.via }); if (S.measures.length > 10) S.measures.shift();
    c.saved = it;
    c.hint = otherType ? `Lưu ý nhẹ: "${esc(otherType.title)}" cũng có trong nhóm ${esc(groupOf(otherType.type).label)}.` : near ? `Có thể liên quan: <b>${esc(near.title)}</b> (${esc(groupOf(near.type).label)}). LAC không tự gộp.` : '';
    render();
    lacReact('happy', 'Lưu lại rồi nè! Mai mình ôn nhẹ 1 phút nhé 🌱');
  }
  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

  // ------------------------------------------------------------------ Ôn 5 phút
  function startReview(ids) {
    const due = ids ? ids.map(byId).filter(Boolean) : S.items.filter(isDue).sort((a, b) => srsOf(a).due - srsOf(b).due).slice(0, 10);
    S.review = { queue: due.map((x) => x.id), i: 0, flipped: false, done: 0, active: true, lastMsg: '' };
    S.sheet = null; S.panelTab = 'review';
    if (current !== 'study') goto('study'); else render();
    lacReact('normal', due.length ? 'Mình ôn nhẹ vài thẻ nhé. Dừng lúc nào cũng được!' : 'Hôm nay không có thẻ đến hạn. Nghỉ cũng được nè!', 0);
  }
  function grade(g) {
    const R = S.review, it = byId(R.queue[R.i]);
    if (!it || !R.flipped) return;
    it.reviewLog.push({ id: uid('r'), at: NOW + R.done * 1000 + 1, grade: g, dev: 'demo-1', seq: it.reviewLog.length + 1 });
    it.updatedAt = NOW;
    const s = srsOf(it);
    R.lastMsg = `"${it.title}": lần ôn tới ${rel(s.due)}.`;
    R.done++; R.i++; R.flipped = false;
    render();
    lacReact(g === 'good' ? 'happy' : 'think', g === 'good' ? 'Tuyệt! Thẻ này sẽ quay lại sau vài ngày.' : g === 'hard' ? 'Ổn mà, mình gặp lại thẻ này sớm hơn chút.' : 'Không sao, ngày mai mình gặp lại nhé.');
  }
  function reviewHtml() {
    const R = S.review;
    if (!R.active) {
      const n = S.items.filter(isDue).length;
      return `<h3 style="margin-top:0">Ôn 5 phút với LAC</h3><p>${n ? `Có <b>${n}</b> mục đến hạn. Một phiên ngắn tối đa 10 thẻ.` : 'Hôm nay không có mục đến hạn. Nghỉ cũng được, kho vẫn ở đây chờ bạn.'}</p>
        <button class="primary" ${n ? '' : 'disabled'} onclick="p6.startReview()">Bắt đầu</button>
        <p class="p6-small" style="margin-top:12px">Tự đánh giá 3 mức. Mỗi lượt được lưu ngay vào nhật ký ôn chỉ-thêm (ôn song song trên hai máy vẫn tính đủ cả hai lượt).</p>`;
    }
    if (R.i >= R.queue.length) {
      return `<h3 style="margin-top:0">Xong rồi! 🎉</h3><p>Bạn đã ôn <b>${R.done}</b> thẻ. ${esc(R.lastMsg)}</p><div class="p6-row"><button class="primary" onclick="p6.endReview()">Về kho</button></div>`;
    }
    const it = byId(R.queue[R.i]);
    return `<div class="p6-row between"><span class="p6-small">Thẻ ${R.i + 1}/${R.queue.length}</span><button onclick="p6.endReview()">Dừng (đã lưu)</button></div>
      <div class="p6-progressbar" style="margin:6px 0 10px"><i style="width:${Math.round((R.i / R.queue.length) * 100)}%"></i></div>
      <button class="p6-flash" onclick="p6.flip()" aria-describedby="p6-flip-hint">${R.flipped
        ? `<span><span class="p6-small">${gchip(it.type)}</span><span class="t" style="display:block;font-size:18px;margin:8px 0">${esc(meaningOf(it))}</span>${it.fields.example ? `<i>${esc(it.fields.example)}</i>` : ''}</span>`
        : `<span><span class="p6-small">${gchip(it.type)}</span><span class="t" style="display:block;margin-top:8px">${esc(it.title)}</span>${it.senseKey ? `<span class="p6-sense">${esc(it.senseKey)}</span>` : ''}<span class="p6-small" style="display:block;margin-top:10px">Bấm để lật</span></span>`}</button>
      <p id="p6-flip-hint" class="p6-small" style="margin:6px 0">Phím tắt: cách = lật thẻ · 1 / 2 / 3 = chấm</p>
      <div class="p6-grades" role="group" aria-label="Chấm mức nhớ"><button ${R.flipped ? '' : 'disabled'} onclick="p6.grade('again')">Chưa nhớ <span class="p6-small">1</span></button><button ${R.flipped ? '' : 'disabled'} onclick="p6.grade('hard')">Hơi nhớ <span class="p6-small">2</span></button><button class="primary" ${R.flipped ? '' : 'disabled'} onclick="p6.grade('good')">Nhớ rồi <span class="p6-small">3</span></button></div>
      ${R.lastMsg ? `<p class="p6-small">${esc(R.lastMsg)}</p>` : ''}`;
  }

  // ------------------------------------------------------------------ Tiến độ (chỉ số mô tả)
  function dataset() {
    if (!S.lowData) return S.items;
    return SEED.filter((x) => x[5] <= 6).slice(0, 5).map((x) => makeItem([...x.slice(0, 6), x[6].slice(0, 1), ...x.slice(7)]));
  }
  function weeks(items) {
    return [5, 4, 3, 2, 1, 0].map((w) => {
      const a = NOW - (w + 1) * 7 * DAY, b = w === 0 ? Infinity : NOW - w * 7 * DAY; // tuần này gồm cả lượt ôn vừa làm trong prototype
      return { label: w === 0 ? 'Tuần này' : `${w} tuần trước`, added: items.filter((x) => x.createdAt > a && x.createdAt <= b).length, reviews: items.flatMap((x) => x.reviewLog).filter((r) => r.at > a && r.at <= b).length };
    });
  }
  function insight(items) {
    const W = weeks(items), active = W.filter((w) => w.added || w.reviews).length, total = W.reduce((n, w) => n + w.reviews, 0);
    const cur = W[5], prev = W[4];
    if (active < 3 || total < 20) return { ok: false, text: `LAC cần thêm dữ liệu để nhận xét nhé (hiện có ${active} tuần hoạt động và ${total} lượt ôn; cần ít nhất 3 tuần và 20 lượt). Các con số bên dưới vẫn chính xác.` };
    const trend = cur.reviews > prev.reviews ? 'nhiều hơn' : cur.reviews < prev.reviews ? 'ít hơn' : 'bằng';
    return { ok: true, text: `Tuần này bạn thêm ${cur.added} mục và ôn ${cur.reviews} lượt — ${trend} tuần trước (${prev.reviews} lượt). Nhận xét chỉ mô tả việc ôn, không đánh giá năng lực.` };
  }
  function barChart(rows, key, title) {
    const max = Math.max(1, ...rows.map((r) => r[key])), W = 320, H = 150, bw = 34, gap = (W - 30 - rows.length * bw) / (rows.length - 1);
    return `<figure class="p6-bars" style="margin:0"><figcaption class="p6-small"><b>${esc(title)}</b></figcaption><svg viewBox="0 0 ${W} ${H + 34}" role="img" aria-label="${esc(title)}">
      <line x1="20" y1="${H}" x2="${W}" y2="${H}" stroke="var(--line)"/>
      ${rows.map((r, i) => { const h = Math.round((r[key] / max) * (H - 18)), x = 24 + i * (bw + gap); return `<g><title>${esc(r.label)}: ${r[key]}</title><rect class="hit" x="${x - 4}" y="0" width="${bw + 8}" height="${H}"/>${h ? `<rect class="p6bar" x="${x}" y="${H - h}" width="${bw}" height="${h}" rx="4"/>` : ''}<text x="${x + bw / 2}" y="${H - h - 4}" text-anchor="middle">${r[key]}</text><text x="${x + bw / 2}" y="${H + 14}" text-anchor="middle">${i === rows.length - 1 ? 'Tuần này' : `-${rows.length - 1 - i}`}</text></g>`; }).join('')}
      <text x="${W / 2}" y="${H + 30}" text-anchor="middle">tuần (−n = n tuần trước)</text></svg></figure>`;
  }
  function statusBlock(items, compact) {
    const pal = STATUS_COLOR[theme()], n = items.length || 1;
    const c = STATUS.map(([k, l]) => [k, l, items.filter((x) => statusOf(x) === k).length]);
    return `<div class="p6-stack" role="img" aria-label="Phân bố trạng thái học">${c.filter((x) => x[2]).map(([k, l, v]) => `<span title="${esc(l)}: ${v}" style="width:${(v / n) * 100}%;background:${pal[k]}"></span>`).join('')}</div>
      <div class="p6-legend">${c.map(([k, l, v]) => `<span><i style="background:${pal[k]}"></i>${esc(l)} <b>${v}</b></span>`).join('')}</div>
      ${S.showTable && !compact ? `<table class="p6-table" style="margin-top:8px"><tr><th>Trạng thái</th><th>Số mục</th></tr>${c.map(([, l, v]) => `<tr><td>${esc(l)}</td><td>${v}</td></tr>`).join('')}</table>` : ''}`;
  }
  function progressBody(compact) {
    const items = dataset(), ins = insight(items), W = weeks(items);
    const dueToday = items.filter(isDue).length, due7 = items.filter((x) => statusOf(x) !== 'archived' && srsOf(x).due <= NOW + 7 * DAY).length;
    const metric2 = (l, v) => `<div class="card" style="padding:14px"><div class="p6-small">${l}</div><div style="font-size:26px;font-weight:750">${v}</div></div>`;
    const groups = GROUPS.map((g) => [g.label, items.filter((x) => groupOf(x.type).id === g.id).length]);
    const gmax = Math.max(1, ...groups.map((g) => g[1]));
    const soon = items.filter((x) => statusOf(x) !== 'archived' && srsOf(x).due > NOW && srsOf(x).due <= NOW + 7 * DAY).sort((a, b) => srsOf(a).due - srsOf(b).due);
    return `<div class="p6-row" style="margin-bottom:12px" role="group" aria-label="Bộ dữ liệu minh hoạ"><span class="p6-small">Bộ dữ liệu minh hoạ:</span><span class="p6-seg"><button class="${S.lowData ? '' : 'on'}" onclick="p6.lowData(false)">Đủ dữ liệu (6 tuần)</button> <button class="${S.lowData ? 'on' : ''}" onclick="p6.lowData(true)">Người dùng mới (ít dữ liệu)</button></span></div>
      <div class="grid ${compact ? 'two' : 'four'}">${metric2('Tổng số mục', items.length)}${metric2('Lượt ôn 6 tuần', W.reduce((n, w) => n + w.reviews, 0))}${metric2('Đến hạn hôm nay', dueToday)}${metric2('Đến hạn 7 ngày', due7)}</div>
      <div class="card section" style="padding:16px"><b>LAC nhận xét</b><p class="lac-msg-static" style="margin:6px 0 0">${esc(ins.text)}</p></div>
      <div class="card section" style="padding:16px"><div class="p6-row between"><b>Trạng thái học</b>${compact ? '' : `<button class="p6-chip" onclick="p6.toggleTable()">${S.showTable ? 'Ẩn bảng' : 'Xem dạng bảng'}</button>`}</div>${statusBlock(items, compact)}</div>
      ${compact ? '' : `<div class="grid two section"><div class="card" style="padding:16px">${barChart(W, 'added', 'Mục mới mỗi tuần')}</div><div class="card" style="padding:16px">${barChart(W, 'reviews', 'Lượt ôn mỗi tuần')}</div></div>
      ${S.showTable ? `<div class="card section"><table class="p6-table"><tr><th>Tuần</th><th>Mục mới</th><th>Lượt ôn</th></tr>${W.map((w) => `<tr><td>${esc(w.label)}</td><td>${w.added}</td><td>${w.reviews}</td></tr>`).join('')}</table></div>` : ''}
      <div class="grid two section"><div class="card" style="padding:16px"><b>Phân bố theo nhóm</b>${groups.map(([l, v]) => `<div class="p6-hbar" title="${esc(l)}: ${v}"><span>${esc(l)}</span><span class="track"><i style="width:${(v / gmax) * 100}%"></i></span><b>${v}</b></div>`).join('')}</div>
      <div class="card" style="padding:16px"><b>Đến hạn 7 ngày tới</b>${soon.length ? soon.slice(0, 8).map((x) => `<div class="p6-row between" style="margin:6px 0"><span>${gchip(x.type)} ${esc(x.title)}</span><span class="p6-small">${rel(srsOf(x).due)}</span></div>`).join('') : '<p class="p6-small">Không có mục nào.</p>'}</div></div>`}
      <p class="p6-small section">Không có điểm TOEIC dự đoán, không có "điểm yếu". Mọi con số là thống kê mô tả trên dữ liệu minh hoạ.</p>`;
  }

  // ------------------------------------------------------------------ Gợi ý theo luật E0 + concept AI
  const SAMPLE = 'Yesterday our team had to put off the product launch because we could not meet the deadline. I will follow up with the supplier next week, and we need to discuss about the new budget. Despite of the delay, I look forward to work with the marketing team. We will set up a new plan and place an order for more samples.';
  const PHRASAL = ['put off', 'follow up', 'set up', 'carry out', 'take over', 'look into', 'figure out', 'fill out', 'turn down', 'run out of', 'call off', 'bring up'];
  const COLLOC = { 'meet a deadline': ['meet the deadline'], 'place an order': [], 'make a decision': ['make the decision'], 'conduct a survey': [], 'launch a campaign': [], 'submit a report': ['submit the report'], 'reach an agreement': [] };
  const ERRORS = [
    { id: 'ERR-DISCUSS', re: /\bdiscuss about\b/i, title: 'discuss about', right: 'discuss', why: '"discuss" là ngoại động từ, không cần "about".' },
    { id: 'ERR-DESPITE', re: /\bdespite of\b/i, title: 'despite of', right: 'despite / in spite of', why: 'Dùng "despite" hoặc "in spite of", không dùng "despite of".' },
    { id: 'ERR-LOOKFWD', re: /\blook(?:ing)? forward to (?!\w+ing\b)[a-z]+/i, title: 'look forward to + V nguyên mẫu', right: 'look forward to + V-ing', why: '"to" ở đây là giới từ.' },
    { id: 'ERR-INFO', re: /\binformations\b/i, title: 'informations', right: 'information', why: 'Danh từ không đếm được.' },
    { id: 'ERR-EXPLAINME', re: /\bexplain me\b/i, title: 'explain me', right: 'explain to me', why: 'explain sth to sb.' },
  ];
  function runRules(text) {
    const t = ' ' + text.toLowerCase().replace(/\s+/g, ' ') + ' ', out = [];
    const add = (d) => {
      const key = nKey(d.type, d.title);
      if (S.rejected.some((r) => r.key === key && r.type === d.type)) return;
      if (out.some((o) => o.type === d.type && nKey(o.type, o.title) === key)) return;
      d.dup = S.items.find((x) => x.type === d.type && nKey(x.type, x.title) === key) || null;
      out.push({ id: uid('d'), sel: !d.dup, edit: false, meaning: '', ...d });
    };
    for (const p of PHRASAL) {
      const [v, ...rest] = p.split(' ');
      if (t.includes(' ' + p + ' ')) add({ type: 'phrasalVerb', title: p, ruleId: 'PV-LIST', signal: 'strong', reason: 'Khớp nguyên cụm trong danh sách phrasal verb tự soạn.' });
      else if (new RegExp(`\\b${v}(s|es|ed|ing|t)?\\s+${rest.join('\\s+')}\\b`).test(t)) add({ type: 'phrasalVerb', title: p, ruleId: 'PV-INFLECT', signal: 'weak', reason: 'Khớp dạng chia của động từ — cần bạn xem kỹ.' });
    }
    for (const [c, vars] of Object.entries(COLLOC)) {
      if (t.includes(' ' + c + ' ')) add({ type: 'collocation', title: c, ruleId: 'COL-LIST', signal: 'strong', reason: 'Khớp nguyên cụm trong danh sách collocation tự soạn.' });
      else if (vars.some((v) => t.includes(' ' + v + ' '))) add({ type: 'collocation', title: c, ruleId: 'COL-ARTICLE', signal: 'weak', reason: 'Khớp một phần (mạo từ khác) — cần bạn xem kỹ.' });
    }
    for (const e of ERRORS) if (e.re.test(text)) add({ type: 'errorPattern', title: e.title, ruleId: e.id, signal: 'strong', reason: `Mẫu lỗi: nên dùng "${e.right}". ${e.why}`, right: e.right, why: e.why });
    return out;
  }
  function suggestHtml() {
    if (S.settings.hideAI) return `<p>Tính năng gợi ý đang ẩn (Cài đặt).</p>`;
    const st = Object.entries(S.ruleStats);
    return `<h3 style="margin-top:0">Gợi ý chờ duyệt <span class="p6-small">(theo luật, chạy trên máy)</span></h3>
      <p class="p6-small">Dán ghi chú hoặc câu <b>bạn tự viết</b>. Không dán câu hỏi, đáp án hay transcript của STUDY4. Bản nháp và mục bị từ chối chỉ ở trên máy này — không đồng bộ, không xuất file.</p>
      <label class="p6-field">Văn bản của bạn (≤ 4000 ký tự)<textarea id="p6-sug-text" maxlength="4000" oninput="p6.sugText(this.value)">${esc(S.suggestText)}</textarea></label>
      <div class="p6-row" style="margin-top:8px"><button class="primary" onclick="p6.runRules()">Gợi ý theo luật</button><button onclick="p6.sample()">Dùng đoạn mẫu tự viết</button></div>
      ${S.drafts.length ? `<div class="p6-row between" style="margin-top:12px"><b>${S.drafts.length} gợi ý</b><button onclick="p6.acceptSel()">Chấp nhận đã chọn</button></div>` : ''}
      ${S.drafts.map((d) => `<div class="p6-draft"><input type="checkbox" aria-label="Chọn ${esc(d.title)}" ${d.sel ? 'checked' : ''} onchange="p6.sel('${d.id}',this.checked)">
        <div><div class="p6-row">${gchip(d.type)}<b>${d.edit ? `<input class="p6-search" style="padding:4px 8px" value="${esc(d.title)}" oninput="p6.draftField('${d.id}','title',this.value)">` : esc(d.title)}</b><span class="p6-signal ${d.signal}">${d.signal === 'strong' ? 'Gợi ý chắc hơn' : 'Cần bạn xem kỹ'}</span>${d.dup ? '<span class="p6-due">Đã có trong kho</span>' : ''}</div>
        <div class="p6-small">${esc(d.reason)} · luật ${esc(d.ruleId)}</div>
        ${d.edit ? `<input class="p6-search" style="margin-top:6px" placeholder="Nghĩa (bạn tự ghi)" value="${esc(d.meaning)}" oninput="p6.draftField('${d.id}','meaning',this.value)">` : ''}</div>
        <div class="acts">${d.dup ? `<button onclick="p6.detail('${d.dup.id}','panel')">Mở mục cũ</button>` : `<button class="primary" onclick="p6.accept('${d.id}')">Chấp nhận</button>`}<button onclick="p6.editDraft('${d.id}')">${d.edit ? 'Xong sửa' : 'Sửa'}</button><button onclick="p6.reject('${d.id}')">Từ chối</button></div></div>`).join('')}
      ${st.length ? `<details style="margin-top:10px"><summary class="p6-small">Tỷ lệ chấp nhận theo luật (đo trên máy, dùng để tắt luật kém — không phải độ chính xác)</summary><table class="p6-table"><tr><th>Luật</th><th>Chấp nhận</th><th>Từ chối</th></tr>${st.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.a}</td><td>${v.r}</td></tr>`).join('')}</table></details>` : ''}
      <div class="p6-concept" aria-label="Ý tưởng AI chưa hoạt động"><span class="p6-ribbon">Ý tưởng — chưa hoạt động, không có AI thật</span>
        <p style="margin:0 0 8px"><b>AI Extraction Review (concept cho 6D)</b></p>
        <p class="p6-small">Nếu PO duyệt sau này: mô hình AI đề xuất mục từ văn bản bạn dán; cần đồng ý "xử lý AI" và xác nhận mỗi lần; kết quả vẫn là bản nháp chờ duyệt như trên. Điểm số mô hình chỉ dùng để sắp thứ tự cho tới khi được hiệu chuẩn.</p>
        <button disabled aria-disabled="true">Gợi ý bằng mô hình AI (chưa có)</button></div>`;
  }
  function acceptDraft(d) {
    const it = { id: uid('k'), type: d.type, title: d.title, senseKey: '', fields: d.type === 'errorPattern' ? { wrong: d.title, right: d.right || '', explanation: d.why || '' } : { meaning: d.meaning, example: '' }, note: '', tags: [], origin: 'rules', reviewState: 'confirmed', createdAt: NOW, updatedAt: NOW, sessionId: null, reviewLog: [], statusSet: null,
      provenance: { generator: 'rules', generatorVersion: 'demo-1', ruleId: d.ruleId, signal: d.signal, editedByUser: !!d.edited } };
    S.items.push(it);
    (S.ruleStats[d.ruleId] = S.ruleStats[d.ruleId] || { a: 0, r: 0 }).a++;
    S.drafts = S.drafts.filter((x) => x !== d);
  }

  // ------------------------------------------------------------------ Side panel mô phỏng
  function nowHtml() {
    const dueN = S.items.filter(isDue).length;
    const sumCard = () => {
      const e = S.lastEnded, saved = S.items.filter((x) => x.sessionId === e.id);
      return `<div class="card" style="padding:14px"><div class="p6-row between"><b>Phiên vừa rồi</b><button onclick="p6.closeSummary()" aria-label="Đóng tóm tắt">✕</button></div>
        <p class="p6-small" style="margin:4px 0">${esc(e.label)}</p>
        <dl class="p6-dl"><dt>Thời lượng</dt><dd>${Math.max(1, Math.round((e.realEnd - e.realStart) / 60000))} phút (minh hoạ)</dd><dt>Kết quả</dt><dd>— (chưa thu thập kết quả)</dd><dt>Câu bạn đánh dấu cần ôn</dt><dd>—</dd></dl>
        ${saved.length ? `<p><b>Bạn đã lưu ${saved.length} mục trong phiên này</b></p>${saved.map((x) => `<div>${gchip(x.type)} ${esc(x.title)}</div>`).join('')}`
          : `<p>Có điều gì bạn muốn nhớ từ bài này không?</p><button class="primary" onclick="p6.capture('summary')">＋ Lưu nhanh</button>`}
        <p class="p6-small" style="margin-top:8px">Chỉ mô tả số liệu thật của phiên. LAC không suy ra điểm yếu.</p></div>`;
    };
    return `<div class="lac-companion" style="margin:0 0 12px;padding:8px 10px;max-width:none"><div><b>LAC</b><p class="lac-message" aria-live="polite" style="margin:2px 0"></p></div></div>
      <div class="p6-box"><b>${S.session ? '● Đang học' : 'Không có phiên đang chạy'}</b>${S.session ? `<div class="p6-small">${esc(S.session.label)}</div>` : ''}</div>
      ${S.summaryUnread && S.settings.summaryNotify && !S.summaryOpen ? `<div class="p6-box"><span>Phiên vừa rồi đã sẵn sàng để xem.</span> <button class="p6-chip" onclick="p6.openSummary()">Xem</button></div>` : ''}
      ${S.summaryOpen && S.lastEnded ? sumCard() : ''}
      <div class="p6-box"><b>Đến hạn hôm nay: ${dueN} mục</b><div class="p6-row" style="margin-top:6px"><button class="primary" ${dueN ? '' : 'disabled'} onclick="p6.startReview()">Ôn 5 phút</button></div></div>`;
  }
  function settingsHtml() {
    const sw = (k, label, desc) => `<label class="p6-switch"><span><b>${label}</b><br><span class="p6-small">${desc}</span></span><input type="checkbox" ${S.settings[k] ? 'checked' : ''} onchange="p6.setting('${k}',this.checked)"></label>`;
    return `<h3 style="margin-top:0">Cài đặt</h3>
      ${sw('hideAI', 'Ẩn mọi tính năng AI / gợi ý tự động', 'Ẩn tab Gợi ý, nút gợi ý và concept AI. Nhãn 🔧 vẫn hiện trên mục đã duyệt để minh bạch nguồn gốc.')}
      ${sw('summaryNotify', 'Thông báo tóm tắt phiên', 'Chỉ là chấm nhỏ trên tab "Bây giờ". Không tự mở, không âm thanh.')}
      <div class="p6-box"><b>Phím tắt Lưu nhanh</b><p class="p6-small" style="margin:4px 0">Đề xuất Alt+Shift+L — <b>chưa gán</b>. Chỉ gán sau khi qua ma trận kiểm xung đột (Windows, bộ gõ tiếng Việt, macOS). Người dùng luôn đổi được ở chrome://extensions/shortcuts.</p></div>
      <div class="p6-box"><b>Đo Quick Capture (prototype)</b>${S.measures.length ? `<table class="p6-table"><tr><th>#</th><th>Thao tác</th><th>Giây</th><th>Mở bằng</th></tr>${S.measures.map((m, i) => `<tr><td>${i + 1}</td><td>${m.actions}</td><td>${m.seconds}</td><td>${esc(m.via)}</td></tr>`).join('')}</table><p class="p6-small">Trung vị: ${median(S.measures.map((x) => x.seconds))} giây (mục tiêu ≤ 10) · thao tác tối đa: ${Math.max(...S.measures.map((x) => x.actions))} (mục tiêu ≤ 3).</p>` : '<p class="p6-small">Chưa có lần đo nào. Bấm "＋ Lưu nhanh" để thử.</p>'}</div>
      <div class="p6-box"><b>Về prototype</b><p class="p6-small" style="margin:4px 0">Dữ liệu minh hoạ do dự án tự soạn, chỉ trong bộ nhớ trang. Tải lại trang để về dữ liệu gốc.</p><button onclick="location.reload()">Đặt lại dữ liệu minh hoạ</button></div>`;
  }
  function panelHtml() {
    const tabs = [['now', 'Bây giờ'], ['bank', 'Kho'], ['review', 'Ôn'], ['progress', 'Tiến độ'], ...(S.settings.hideAI ? [] : [['suggest', 'Gợi ý']]), ['settings', 'Cài đặt']];
    if (S.settings.hideAI && S.panelTab === 'suggest') S.panelTab = 'now';
    const body = { now: nowHtml, bank: () => bankView('panel'), review: reviewHtml, progress: () => progressBody(true), suggest: suggestHtml, settings: settingsHtml }[S.panelTab]();
    const sheet = S.sheet ? `<div class="p6-sheet p6-ctx-panel" role="dialog" aria-modal="true" aria-label="${S.sheet.kind === 'capture' ? 'Lưu nhanh' : 'Chi tiết mục'}">${S.sheet.kind === 'capture' ? captureHtml() : detailHtml(byId(S.sheet.id), 'panel')}</div>` : '';
    return `<div class="p6-frame p6-w${S.panelWidth}" style="width:${S.panelWidth}px" role="region" aria-label="Side panel LAC Copilot (mô phỏng)">
      <div class="p6-fhead">${lacArt}<div><b>LAC Copilot</b><div class="p6-small">mô phỏng · v0.4 đề xuất</div></div></div>
      <div class="p6-tabs" role="tablist" aria-label="Mục của side panel" onkeydown="p6.tabKey(event)">${tabs.map(([k, l]) => `<button role="tab" id="p6-tab-${k}" aria-controls="p6-panel-body" aria-selected="${S.panelTab === k}" tabindex="${S.panelTab === k ? 0 : -1}" class="${S.panelTab === k ? 'on' : ''}" onclick="p6.tab('${k}',true)" data-tab="${k}">${l}${k === 'now' && S.summaryUnread && S.settings.summaryNotify && !S.summaryOpen ? '<span class="p6-dot" aria-label="có tóm tắt phiên mới"></span>' : ''}</button>`).join('')}</div>
      <div class="p6-fbody" id="p6-panel-body" role="tabpanel" aria-labelledby="p6-tab-${S.panelTab}">${body}</div>
      ${S.sheet ? '' : `<button class="primary p6-fab" onclick="p6.capture('nút')">＋ Lưu nhanh</button>`}${sheet}</div>`;
  }
  function panelPage() {
    return head('Side panel LAC Copilot (mô phỏng)', 'Mô phỏng extension bên cạnh trang luyện đề. Khung bên trái chỉ là minh hoạ, không phải nội dung STUDY4.') +
      `<div class="p6-sim"><div class="card p6-page"><span class="p6-demo-dot">khung minh hoạ</span><h2 style="margin:10px 0">Trang luyện đề</h2>
        <p class="p6-small">Bấm để giả lập phiên học (prototype không đọc trang nào).</p>
        <div class="p6-row">${S.session ? `<button class="primary" onclick="p6.endSession()">Kết thúc phiên</button><span class="p6-small">● ${esc(S.session.label)}</span>` : `<button class="primary" onclick="p6.startSession()">Bắt đầu phiên minh hoạ</button>`}</div>
        <div style="margin-top:22px">${'<div class="p6-ph m"></div><div class="p6-ph"></div><div class="p6-ph s"></div>'.repeat(4)}</div></div>
      <div class="p6-frame-wrap"><div class="p6-row between"><span class="p6-row p6-seg" role="group" aria-label="Bề rộng side panel">${[280, 400, 600].map((w) => `<button class="${S.panelWidth === w ? 'on' : ''}" onclick="p6.width(${w})">${w}px</button>`).join('')}</span><button onclick="p6.capture('giả lập Alt+Shift+L')" title="Giả lập phím tắt (chưa gán phím thật)">Giả lập Alt+Shift+L</button></div>${panelHtml()}</div></div>`;
  }

  // ------------------------------------------------------------------ trang dashboard (V3.8 đề xuất, chỉ đọc)
  function dashBank() {
    return head('Kho tri thức', 'Dashboard V3.8 (đề xuất) · chỉ đọc — thêm, sửa, xoá, ôn và duyệt gợi ý làm trong LAC Copilot.') +
      `<div class="p6-note"><b>Chỉ đọc (Q1).</b> Kho này đọc cùng dữ liệu với side panel (mô phỏng đồng bộ). <button onclick="p6.jump('capture')">Lưu nhanh trong side panel</button></div><div class="card">${bankView('dash')}</div>`;
  }
  function dashReview() {
    const due = S.items.filter(isDue).sort((a, b) => srsOf(a).due - srsOf(b).due);
    const soon = S.items.filter((x) => statusOf(x) !== 'archived' && srsOf(x).due > NOW && srsOf(x).due <= NOW + 7 * DAY);
    return head('Ôn tập thông minh', 'V3.8 (đề xuất) · xem lịch ôn — phiên "Ôn 5 phút" chạy trong LAC Copilot.') + lacPanel() +
      `<div class="grid two"><div class="card"><h2>Đến hạn hôm nay: ${due.length}</h2>${due.slice(0, 10).map((x) => `<div class="p6-row between" style="margin:6px 0"><span>${gchip(x.type)} ${esc(x.title)}</span><span class="p6-small">${MASTERY[levelOf(x)]}</span></div>`).join('') || '<p>Không có mục đến hạn. Nghỉ cũng được nè!</p>'}
        <button class="primary" style="margin-top:10px" onclick="p6.startReview()">Mở "Ôn 5 phút" trong side panel</button></div>
      <div class="card"><h2>7 ngày tới: ${soon.length}</h2><p class="p6-small">Cách LAC xếp lịch (minh hoạ): "Chưa nhớ" → gặp lại sau 1 ngày; "Hơi nhớ" → khoảng cách × 1,2; "Nhớ rồi" → 1 → 3 → × hệ số dễ (bắt đầu 2,5). Mỗi lượt là một bản ghi chỉ-thêm; ôn trên hai thiết bị thì cả hai lượt đều được tính, sắp theo thời điểm rồi theo thiết bị, số thứ tự và mã sự kiện.</p>
        <table class="p6-table"><tr><th>Mục</th><th>Lần ôn tới</th></tr>${soon.sort((a, b) => srsOf(a).due - srsOf(b).due).slice(0, 8).map((x) => `<tr><td>${esc(x.title)}</td><td>${rel(srsOf(x).due)}</td></tr>`).join('')}</table></div></div>`;
  }
  function dashProgress() {
    return head('Tiến độ kho', 'Chỉ số mô tả từ kho của bạn — không chấm điểm, không đánh giá năng lực khi chưa đủ dữ liệu.') + progressBody(false);
  }

  // ------------------------------------------------------------------ hành động (onclick)
  window.p6 = {
    jump(k) {
      if (k === 'bank') return goto('vocab');
      if (k === 'progress') return goto('skills');
      if (k === 'capture') return openCapture('bản đồ');
      if (k === 'detail') { S.panelTab = 'bank'; S.sheet = { kind: 'detail', id: S.items[2].id }; return current === 'study' ? render() : goto('study'); }
      if (k === 'summary') { if (!S.lastEnded) { this.startSession(true); this.endSession(true); } S.panelTab = 'now'; S.sheet = null; return current === 'study' ? render() : goto('study'); }
      if (k === 'review') { S.panelTab = 'review'; S.sheet = null; return current === 'study' ? render() : goto('study'); }
      if (k === 'suggest') { S.panelTab = 'suggest'; S.sheet = null; return current === 'study' ? render() : goto('study'); }
    },
    search(ctx, v) { S.F[ctx].q = v; const el = document.getElementById('p6-list-' + ctx); if (el) el.innerHTML = listHtml(ctx); },
    setF(ctx, k, v) { S.F[ctx][k] = v; render(); },
    quick(ctx, g) { Object.assign(S.F[ctx], fresh(), { group: g }); render(); },
    detail(id, ctx) {
      S.returnFocus = id;
      if (ctx === 'dash') { S.modal = id; renderModal(); return; }
      S.sheet = { kind: 'detail', id }; render();
    },
    openInPanel(id) { S.modal = null; renderModal(); S.panelTab = 'bank'; S.sheet = { kind: 'detail', id }; goto('study'); },
    close() { if (S.modal) { S.modal = null; renderModal(); } else { S.sheet = null; render(); } refocus(); },
    toggleEdit(on) { S.sheet.edit = on; render(); },
    saveEdit(id) { const it = byId(id); document.querySelectorAll('.p6-sheet input[data-k]').forEach((i) => { it.fields[i.dataset.k] = i.value; }); it.updatedAt = NOW; S.sheet.edit = false; render(); toast('Đã lưu thay đổi (chỉ trong prototype)'); },
    setStatus(id, st) { byId(id).statusSet = st || null; render(); toast(st === 'archived' ? 'Đã lưu trữ — vẫn còn trong kho' : st ? 'Đã đánh dấu đã thuộc' : 'Đã bỏ lưu trữ'); },
    askDelete(id) { S.sheet.confirmDelete = !!id; render(); },
    doDelete(id) { S.items = S.items.filter((x) => x.id !== id); S.sheet = null; render(); toast('Đã xoá mục (prototype)'); },
    reviewOne(id) { startReview([id]); },
    capture(via) { openCapture(via === 'again' ? 'nút' : via); },
    capField(k, v) {
      S.sheet[k] = v; S.sheet.result = null;
      if (k === 'title' && !S.sheet.typeTouched) {
        const g = guessType(v); if (g && g !== S.sheet.type) { S.sheet.type = g; const box = document.getElementById('p6-cap-types'); if (box) box.querySelectorAll('button').forEach((b, i) => { const on = GROUPS[i].types.includes(g); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); }
        const h = document.getElementById('p6-cap-guess'); if (h) h.textContent = v ? '(LAC đoán theo chữ bạn gõ — đổi nếu chưa đúng)' : '';
      }
    },
    capType(t) { if (S.sheet.type !== t) { S.sheet.type = t; S.sheet.typeTouched = true; S.sheet.actions++; S.sheet.result = null; render(); } },
    capAttach(on) { S.sheet.attach = on; S.sheet.actions++; },
    submitCapture() { submitCapture(false); },
    forceSave() { S.sheet.actions++; submitCapture(true); },
    startReview(ids) { startReview(ids); },
    flip() { S.review.flipped = !S.review.flipped; render(); },
    grade(g) { grade(g); },
    endReview() { S.review.active = false; S.panelTab = 'bank'; render(); lacReact('happy', 'Đã lưu tiến độ ôn. Hẹn gặp lại nhé!'); },
    lowData(v) { S.lowData = v; render(); },
    toggleTable() { S.showTable = !S.showTable; render(); },
    sugText(v) { S.suggestText = v; },
    sample() { S.suggestText = SAMPLE; render(); },
    runRules() { const v = (document.getElementById('p6-sug-text') || {}).value || S.suggestText; S.suggestText = v; if (!v.trim()) { toast('Dán hoặc gõ văn bản của bạn trước nhé'); return; } S.drafts = runRules(v); render(); if (!S.drafts.length) toast('Bộ luật nhỏ chưa tìm thấy gợi ý nào'); },
    sel(id, on) { const d = S.drafts.find((x) => x.id === id); if (d) d.sel = on; },
    draftField(id, k, v) { const d = S.drafts.find((x) => x.id === id); if (d) { d[k] = v; d.edited = true; } },
    editDraft(id) { const d = S.drafts.find((x) => x.id === id); d.edit = !d.edit; render(); },
    accept(id) { acceptDraft(S.drafts.find((x) => x.id === id)); render(); toast('Đã thêm vào kho với nhãn 🔧'); },
    acceptSel() { const sel = S.drafts.filter((d) => d.sel && !d.dup); sel.forEach(acceptDraft); render(); toast(`Đã thêm ${sel.length} mục`); },
    reject(id) { const d = S.drafts.find((x) => x.id === id); S.rejected.push({ key: nKey(d.type, d.title), type: d.type, ruleId: d.ruleId }); (S.ruleStats[d.ruleId] = S.ruleStats[d.ruleId] || { a: 0, r: 0 }).r++; S.drafts = S.drafts.filter((x) => x !== d); render(); toast('Đã từ chối — LAC sẽ không gợi ý lại mục này'); },
    tab(k, keepFocus) { S.panelTab = k; S.sheet = null; render(); if (keepFocus) { const t = document.getElementById('p6-tab-' + k); if (t) t.focus(); } },
    tabKey(e) {
      const ks = [...document.querySelectorAll('.p6-tabs [role=tab]')].map((b) => b.dataset.tab), i = ks.indexOf(S.panelTab);
      const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: ks.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault(); this.tab(ks[(j + ks.length) % ks.length], true);
    },
    width(w) { S.panelWidth = w; render(); },
    setting(k, v) { S.settings[k] = v; render(); },
    startSession(silent) { S.session = { id: 'C', label: 'Phiên minh hoạ C · Part 6', realStart: Date.now() }; if (!silent) { render(); lacReact('normal', 'Chúc bạn học vui! Mình ở đây nếu bạn muốn lưu gì.', 0); } },
    endSession(silent) { S.lastEnded = { ...S.session, endedAt: NOW, realEnd: Date.now() }; S.session = null; S.summaryUnread = true; S.summaryOpen = false; if (!silent) render(); },
    openSummary() { S.summaryOpen = true; S.summaryUnread = false; render(); },
    closeSummary() { S.summaryOpen = false; S.summaryUnread = false; render(); },
  };
  function refocus() {
    const id = S.returnFocus; S.returnFocus = null;
    const el = (id && document.querySelector(`.p6-card[data-p6-id="${id}"]`)) || document.querySelector('.p6-fab') || document.querySelector('#main h1');
    if (el) { if (!el.hasAttribute('tabindex') && el.tagName === 'H1') el.setAttribute('tabindex', '-1'); el.focus(); }
  }
  function renderModal() {
    let m = document.getElementById('p6-modal');
    if (!S.modal) { if (m) m.remove(); return; }
    if (!m) { m = document.createElement('div'); m.id = 'p6-modal'; m.className = 'p6-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', 'Chi tiết mục (chỉ đọc)'); m.onclick = (e) => { if (e.target === m) window.p6.close(); }; document.body.appendChild(m); }
    m.innerHTML = `<div class="p6-dialog p6-ctx-dash">${detailHtml(byId(S.modal), 'dash')}</div>`;
    m.querySelector('button').focus();
  }

  // ------------------------------------------------------------------ bàn phím
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (S.modal || S.sheet)) { window.p6.close(); return; }
    const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    if (current === 'study' && S.panelTab === 'review' && S.review.active && !S.sheet && !typing) {
      if (e.key === ' ') { e.preventDefault(); window.p6.flip(); }
      else if (S.review.flipped && ['1', '2', '3'].includes(e.key)) grade({ 1: 'again', 2: 'hard', 3: 'good' }[e.key]);
    }
  });

  // ------------------------------------------------------------------ nối vào render của V3.6 (không sửa V3.6)
  const P6_PAGES = { vocab: dashBank, review: dashReview, skills: dashProgress, study: panelPage };
  const p6PrevRender = render;
  render = function () {
    if (P6_PAGES[current]) {
      // Giữ vị trí focus bàn phím qua lần vẽ lại (innerHTML thay toàn bộ DOM).
      const ae = document.activeElement, sig = ae && ae !== document.body && $('#main').contains(ae) ? (ae.id ? '#' + CSS.escape(ae.id) : ae.getAttribute('onclick') ? `[onclick="${CSS.escape(ae.getAttribute('onclick'))}"]` : null) : null;
      $('#main').innerHTML = banner(false) + P6_PAGES[current]();
      if (sig) { const el = $('#main').querySelector(sig); if (el) el.focus({ preventScroll: true }); }
      lacPaint();
      if (S.sheet && S.sheet.kind === 'capture' && !S.sheet.saved) { const t = document.getElementById('p6-cap-title'); if (t) t.focus(); }
    } else {
      p6PrevRender();
      $('#main').insertAdjacentHTML('afterbegin', banner(true));
    }
  };
  // Đổi sáng/tối bằng nút của V3.6: vẽ lại trang p6 để biểu đồ lấy bảng màu của chế độ mới.
  const p6PrevApplyTheme = applyTheme;
  applyTheme = function () { p6PrevApplyTheme(); if (P6_PAGES[current]) render(); };
  // Mở prototype ở trang Kho tri thức.
  current = 'vocab';
  document.querySelectorAll('[data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === current));
})();
