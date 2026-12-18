/* Prototype Phase 6 — Personal Knowledge Bank (WP-UX V2).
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
  const STATUS = [['new', 'Mới'], ['learning', 'Đang học'], ['reviewing', 'Đang ôn'], ['mastered', 'Đã vững'], ['incomplete', 'Chờ bổ sung'], ['archived', 'Lưu trữ']];
  const STATUS_LABEL = { ...Object.fromEntries(STATUS), note: 'Không ôn' };
  // Thang thứ tự một sắc độ (đã kiểm bằng validate_palette --ordinal, sáng và tối); "Lưu trữ" là xám trung tính.
  // "Chờ bổ sung" là nhóm riêng (không thuộc thang học) nên dùng sắc tím; đã kiểm validate_palette với hai màu kề (Đã vững, Lưu trữ): sáng ΔE thường 18,5 / CVD 16,9; tối 18,4 / 15,5.
  const STATUS_COLOR = { light: { new: '#84b9f3', learning: '#519ced', reviewing: '#2370cd', mastered: '#0f4a96', incomplete: '#9b6fe0', archived: '#a3acb9' }, dark: { new: '#1b64be', learning: '#338ced', reviewing: '#6aabf1', mastered: '#9dc8f7', incomplete: '#a77ff0', archived: '#6b7686' } };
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
  // QA-UX-02 — nội dung ôn hợp lệ theo loại. Thiếu → "Chờ bổ sung": không vào hàng ôn, không có flashcard mặt sau trống.
  // Mỗi phần tử là một nhóm "ít nhất một trong các trường". insight (nhận xét học tập) không đưa vào ôn.
  const REVIEW_SPEC = { vocabulary: [['meaning']], paraphrase: [['meaning']], collocation: [['meaning']], phrasalVerb: [['meaning']], idiom: [['meaning']], grammar: [['pattern', 'explanation']], tip: [['explanation']], errorPattern: [['wrong'], ['right']], personalNote: [['text']], insight: null };
  const MISSING = { grammar: 'cấu trúc hoặc giải thích', tip: 'nội dung mẹo', errorPattern: 'cách viết đúng', personalNote: 'nội dung ghi chú' };
  const filled = (v) => typeof v === 'string' && v.trim().length > 0;
  const reviewable = (it) => !!REVIEW_SPEC[it.type];
  const complete = (it) => reviewable(it) && filled(it.title) && REVIEW_SPEC[it.type].every((anyOf) => anyOf.some((k) => filled(it.fields[k])));
  const missingOf = (it) => MISSING[it.type] || 'nghĩa';
  function statusOf(it) {
    if (it.statusSet === 'archived') return 'archived';
    if (!reviewable(it)) return 'note';
    if (!complete(it)) return 'incomplete';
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
    ['vocabulary', 'quarterly', '', { meaning: '', example: '' }, 'user', 3, '', 'B', []],
    ['collocation', 'reach an agreement', '', { meaning: '', example: '' }, 'rules', 4, '', null, []],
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
    sessions: [], sessionSeq: 0, session: null, lastEnded: null, summaryUnread: false, summaryOpen: false,
    settings: { hideAI: false, summaryNotify: true },
    panelWidth: 400, panelTab: 'now', sheet: null, modal: null, returnFocus: null,
    F: { dash: fresh(), panel: fresh() },
    lowData: false, showTable: false,
    review: idleReview(),
    suggestText: '',
  };
  function fresh() { return { q: '', group: 'all', due: false, incomplete: false, status: 'all', origin: 'all', tag: 'all', session: 'all', sort: 'new', adv: false }; }
  function idleReview() { return { active: false, mode: null, queue: [], i: 0, flipped: false, done: 0, answer: '', checked: null, lastMsg: '', match: null, extra: 0 }; }
  const byId = (id) => S.items.find((x) => x.id === id);
  const theme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

  // Lời thoại đã chốt.
  const SAVED_LINE = 'LAC cất vào kho rồi nè! 🌱';
  // Câu nhắc nghỉ — nguyên văn "Góc nghỉ nhỏ của bạn" trong V3.6 (kiểm thử so khớp từng ký tự với baseline).
  const BREAK_LINE = 'Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!';
  // Câu khi không có gì đến hạn — nguyên văn PHASE6_UX_PROPOSAL §1.
  const REST_LINE = 'Hôm nay nghỉ cũng được, kho kiến thức vẫn ở đây chờ bạn.';

  // ------------------------------------------------------------------ tiện ích hiển thị
  const fmtDate = (t) => new Date(t).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  function rel(t) {
    const d = Math.round((t - NOW) / DAY);
    if (d <= 0) return d === 0 ? 'hôm nay' : `${-d} ngày trước`;
    return `sau ${d} ngày`;
  }
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const gchip = (t) => { const g = groupOf(t); return `<span class="p6-g" style="background:${g.bg}">${esc(TYPE_LABEL[t] || g.label)}</span>`; };
  const isDue = (it) => { const st = statusOf(it); return st !== 'archived' && st !== 'incomplete' && st !== 'note' && srsOf(it).due <= NOW; };
  // Mặt sau thẻ ôn / dòng tóm tắt trên thẻ. Với mục "Chờ bổ sung" có thể rỗng — khi đó KHÔNG được đưa vào ôn.
  function backOf(it) {
    const f = it.fields;
    switch (it.type) {
      case 'grammar': return [f.pattern, f.explanation].filter(filled).join(' — ');
      case 'tip': return f.explanation || '';
      case 'errorPattern': return filled(f.right) ? `Đúng: ${f.right}` : '';
      case 'personalNote': case 'insight': return f.text || '';
      default: return f.meaning || '';
    }
  }
  const frontOf = (it) => (it.type === 'errorPattern' ? `Sai: ${it.fields.wrong || it.title}` : it.title);
  const sameTerm = (it) => S.items.filter((x) => x !== it && x.type === it.type && nKey(x.type, x.title) === nKey(it.type, it.title));
  const allSessions = () => [...Object.values(SESSIONS), ...S.sessions, S.session].filter(Boolean);
  const sessionLabel = (id) => (allSessions().find((s) => s.id === id) || {}).label || '';
  const byDue = (a, b) => srsOf(a).due - srsOf(b).due;
  function pill(it) {
    const st = statusOf(it);
    if (isDue(it)) return '<span class="p6-pill due">Đến hạn ôn</span>';
    if (st === 'incomplete') return '<span class="p6-pill todo">Chờ bổ sung</span>';
    if (st === 'note') return '<span class="p6-pill">Không ôn</span>';
    return `<span class="p6-pill">${STATUS_LABEL[st]}</span>`;
  }

  // ------------------------------------------------------------------ băng thông báo + bản đồ 7 màn hình
  function banner(legacy) {
    return `<div class="p6-banner" role="note" aria-label="Thông báo dữ liệu minh hoạ"><b>DỮ LIỆU MINH HOẠ</b><span>Prototype Phase 6 · V2 — không lưu, không kết nối máy chủ, không có AI thật.</span>
      <span class="p6-map" aria-label="Bản đồ prototype">
        <button onclick="p6.jump('bank')">1 Kho tri thức</button><button onclick="p6.jump('capture')">2 Lưu nhanh</button><button onclick="p6.jump('detail')">3 Chi tiết</button><button onclick="p6.jump('summary')">4 Tóm tắt phiên</button><button onclick="p6.jump('review')">5 Ôn tập</button><button onclick="p6.jump('progress')">6 Tiến độ</button>${S.settings.hideAI ? '' : `<button onclick="p6.jump('suggest')">7 Gợi ý / AI (concept)</button>`}
      </span>${legacy ? '<span class="p6-legacy">Trang này giữ nguyên prototype V3.6 (dữ liệu mẫu cũ). Các màn hình Phase 6 nằm ở Kho tri thức, Ôn tập thông minh, Tiến độ kho và Side panel LAC.</span>' : ''}</div>`;
  }

  // ------------------------------------------------------------------ Kho tri thức (dùng chung dashboard / side panel)
  const SORTS = { new: (a, b) => b.createdAt - a.createdAt, due: byDue, az: (a, b) => a.title.localeCompare(b.title, 'vi'), low: (a, b) => levelOf(a) - levelOf(b) };
  function filtered(ctx) {
    const f = S.F[ctx], q = fold(f.q).trim();
    return S.items.filter((it) => {
      const st = statusOf(it);
      if (f.group !== 'all' && groupOf(it.type).id !== f.group) return false;
      if (f.due && !isDue(it)) return false; // QA-UX-01: lọc thật sự, không chỉ đổi thứ tự
      if (f.incomplete && st !== 'incomplete') return false;
      if (f.status !== 'all' ? st !== f.status : st === 'archived') return false;
      if (f.origin !== 'all' && it.origin !== f.origin) return false;
      if (f.tag !== 'all' && !it.tags.includes(f.tag)) return false;
      if (f.session !== 'all' && it.sessionId !== f.session) return false;
      if (q && !fold([it.title, it.senseKey, it.note, it.tags.join(' '), ...Object.values(it.fields)].join(' ')).includes(q)) return false;
      return true;
    }).sort(SORTS[f.sort]);
  }
  const advCount = (f) => ['status', 'origin', 'tag', 'session'].filter((k) => f[k] !== 'all').length;
  const anyFilter = (f) => f.q.trim() || f.group !== 'all' || f.due || f.incomplete || advCount(f) > 0;
  function card(it, ctx) {
    const senses = sameTerm(it).length, back = backOf(it), o = ORIGIN[it.origin];
    return `<button class="p6-card" data-p6-id="${it.id}" onclick="p6.detail('${it.id}','${ctx}')">
      <span class="p6-row between">${gchip(it.type)}${it.origin !== 'user' ? `<span class="p6-small" title="${esc(o[1])}">${o[0]} ${it.origin === 'rules' ? 'gợi ý' : 'nhập file'}</span>` : ''}</span>
      <span class="t">${esc(it.title)}${it.senseKey ? `<span class="p6-sense">${esc(it.senseKey)}</span>` : ''}</span>
      <span class="m">${back ? esc(clip(back, 110)) : `<i>Chưa có ${esc(missingOf(it))}</i>`}</span>
      <span class="p6-row">${pill(it)}${senses ? `<span class="p6-small">+${senses} nghĩa khác</span>` : ''}</span>
    </button>`;
  }
  function bankView(ctx) {
    const f = S.F[ctx], live = S.items.filter((x) => statusOf(x) !== 'archived');
    const nDue = live.filter(isDue).length, nTodo = live.filter((x) => statusOf(x) === 'incomplete').length;
    const tags = [...new Set(S.items.flatMap((x) => x.tags))].sort();
    const sel = (k, label, opts) => `<label class="p6-sel"><span>${label}</span><select onchange="p6.setF('${ctx}','${k}',this.value)">${opts.map(([v, n]) => `<option value="${esc(v)}" ${f[k] === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
    const nAdv = advCount(f);
    return `<div class="p6-ctx-${ctx}">
      <div class="p6-toolbar">
        <input class="p6-search" type="search" value="${esc(f.q)}" placeholder="Tìm từ, nghĩa, ví dụ…" aria-label="Tìm trong kho (gõ không dấu cũng được)" oninput="p6.search('${ctx}',this.value)">
        <div class="p6-filters" role="group" aria-label="Bộ lọc kho">
          ${sel('group', 'Loại', [['all', `Tất cả loại (${live.length})`], ...GROUPS.map((g) => [g.id, `${g.label} (${live.filter((x) => groupOf(x.type).id === g.id).length})`])])}
          <button class="p6-chip ${f.due ? 'on' : ''}" aria-pressed="${f.due}" onclick="p6.toggleF('${ctx}','due')">Đến hạn hôm nay<span class="n">${nDue}</span></button>
          <button class="p6-chip ${f.incomplete ? 'on' : ''}" aria-pressed="${f.incomplete}" onclick="p6.toggleF('${ctx}','incomplete')">Chờ bổ sung<span class="n">${nTodo}</span></button>
          <button class="p6-chip ${nAdv ? 'on' : ''}" aria-expanded="${f.adv}" onclick="p6.toggleF('${ctx}','adv')">Lọc thêm${nAdv ? ` (${nAdv})` : ''}</button>
        </div>
        ${f.adv ? `<div class="p6-adv">
          ${sel('status', 'Trạng thái', [['all', 'Tất cả (trừ lưu trữ)'], ...STATUS])}
          ${sel('origin', 'Nguồn', [['all', 'Tất cả'], ['user', 'Bạn viết'], ['rules', 'Gợi ý đã duyệt'], ['import', 'Nhập file']])}
          ${sel('tag', 'Tag', [['all', 'Tất cả'], ...tags.map((t) => [t, t])])}
          ${sel('session', 'Phiên học', [['all', 'Tất cả'], ...allSessions().map((s) => [s.id, s.label])])}
        </div>` : ''}
      </div>
      <div id="p6-list-${ctx}">${listHtml(ctx)}</div></div>`;
  }
  function listHtml(ctx) {
    const f = S.F[ctx], r = filtered(ctx), q = f.q.trim();
    const sort = `<label class="p6-sel"><span>Sắp xếp</span><select onchange="p6.setF('${ctx}','sort',this.value)">${[['new', 'Mới nhất'], ['due', 'Đến hạn trước'], ['az', 'A–Z'], ['low', 'Cần ôn nhiều']].map(([v, n]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const headRow = `<div class="p6-row between p6-listhead"><span class="p6-small" aria-live="polite">${r.length} mục${anyFilter(f) ? ' khớp' : ''}</span><span class="p6-row">${anyFilter(f) ? `<button class="p6-link" onclick="p6.clearF('${ctx}')">Xoá lọc</button>` : ''}${sort}</span></div>`;
    if (!S.items.length) return `<div class="p6-empty">Kho còn trống. LAC mời bạn lưu mục đầu tiên nhé 🌱</div>`;
    if (!r.length) {
      return headRow + `<div class="p6-empty">${q ? `Không thấy “${esc(q)}” trong kho.` : 'Không có mục nào khớp bộ lọc.'}
        ${q && ctx === 'panel' ? `<div style="margin-top:10px"><button class="primary" onclick="p6.captureWith(${esc(JSON.stringify(q))})">＋ Lưu “${esc(clip(q, 30))}”</button></div>` : q ? '<div class="p6-small" style="margin-top:6px">Thêm mục mới trong LAC Copilot.</div>' : ''}</div>`;
    }
    return headRow + `<div class="p6-list">${r.map((it) => card(it, ctx)).join('')}</div>`;
  }

  // ------------------------------------------------------------------ Chi tiết
  const ROWS = {
    vocabulary: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']], paraphrase: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']],
    grammar: [['Cấu trúc', 'pattern'], ['Giải thích', 'explanation'], ['Ví dụ của bạn', 'example']],
    collocation: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']], phrasalVerb: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']], idiom: [['Nghĩa', 'meaning'], ['Ví dụ của bạn', 'example']],
    tip: [['Mẹo', 'explanation']], errorPattern: [['Sai', 'wrong'], ['Đúng', 'right'], ['Vì sao', 'explanation']], personalNote: [['Ghi chú', 'text']], insight: [['Nhận xét (bạn viết)', 'text']],
  };
  function detailHtml(it, ctx) {
    const s = srsOf(it), f = it.fields, ro = ctx === 'dash', edit = !ro && S.sheet && S.sheet.edit, st = statusOf(it);
    const others = sameTerm(it);
    const prov = it.origin === 'user' ? `Bạn tạo ngày ${fmtDate(it.createdAt)}${it.sessionId ? `, trong <b>${esc(sessionLabel(it.sessionId))}</b>` : ''}.`
      : it.origin === 'rules' ? `🔧 LAC gợi ý từ văn bản bạn viết, bạn đã duyệt ngày ${fmtDate(it.createdAt)}.`
      : `📥 Nhập từ file ngày ${fmtDate(it.createdAt)}.`;
    const todo = st === 'incomplete' ? `<div class="p6-box todo" role="status"><b>Chờ bổ sung</b><p style="margin:4px 0 0">Thêm ${esc(missingOf(it))} để LAC đưa mục này vào ôn tập.</p>${!ro && !edit ? `<button class="primary" style="margin-top:8px" onclick="p6.toggleEdit(true)">Bổ sung ngay</button>` : ''}</div>` : '';
    return `<div class="p6-row between"><div>${gchip(it.type)}</div><button onclick="p6.close()" aria-label="Đóng">✕</button></div>
      <h2 style="margin:10px 0 2px">${esc(it.title)}${it.senseKey ? `<span class="p6-sense">${esc(it.senseKey)}</span>` : ''}</h2>
      ${todo}
      <dl class="p6-dl">${ROWS[it.type].map(([l, k]) => `<dt>${l}</dt><dd>${edit ? `<input class="p6-search" data-k="${k}" aria-label="${l}" value="${esc(f[k] || '')}">` : esc(f[k] || '—')}</dd>`).join('')}
        ${it.tags.length ? `<dt>Tags</dt><dd>${it.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ')}</dd>` : ''}</dl>
      ${others.length ? `<div class="p6-box"><b>Các nghĩa khác của "${esc(it.title)}"</b>${others.map((x) => `<div class="p6-row between"><span>${esc(x.senseKey || '(chưa ghi nghĩa)')} — ${esc(backOf(x) || 'chờ bổ sung')}</span><button class="p6-chip" onclick="p6.detail('${x.id}','${ctx}')">Mở</button></div>`).join('')}</div>` : ''}
      ${st === 'note' ? '<p class="p6-small">Nhận xét học tập để bạn tự đọc lại, không đưa vào ôn.</p>' : st === 'incomplete' ? '' : `<div class="p6-box"><b>Học tập</b><dl class="p6-dl">
        <dt>Trạng thái</dt><dd>${STATUS_LABEL[st]}${it.statusSet ? ' (bạn chỉnh tay)' : ''}</dd>
        <dt>Đã ôn</dt><dd>${s.count ? `${s.count} lần, gần nhất ${fmtDate(s.last)}` : 'chưa ôn'}</dd>
        <dt>Lần ôn tới</dt><dd>${st === 'archived' ? '—' : isDue(it) ? 'hôm nay' : rel(s.due)}</dd></dl></div>`}
      <p class="p6-small">${prov}</p>
      ${ro ? `<div class="p6-note">Trang web chỉ để xem. Sửa, ôn hoặc xoá trong LAC Copilot. <button onclick="p6.openInPanel('${it.id}')">Mở trong LAC Copilot</button></div>`
        : edit ? `<div class="p6-row"><button class="primary" onclick="p6.saveEdit('${it.id}')">Lưu thay đổi</button><button onclick="p6.toggleEdit(false)">Huỷ</button></div>`
        : `<div class="p6-row">${isDue(it) || (st !== 'incomplete' && st !== 'note' && st !== 'archived') ? `<button class="primary" onclick="p6.reviewOne('${it.id}')">Ôn ngay</button>` : ''}<button onclick="p6.toggleEdit(true)">Sửa</button>${st !== 'incomplete' && st !== 'note' && st !== 'archived' && st !== 'mastered' ? `<button onclick="p6.setStatus('${it.id}','mastered')">Đánh dấu đã thuộc</button>` : ''}<button onclick="p6.setStatus('${it.id}','${st === 'archived' ? '' : 'archived'}')">${st === 'archived' ? 'Bỏ lưu trữ' : 'Lưu trữ'}</button><button class="p6-danger" onclick="p6.askDelete('${it.id}')">Xoá</button></div>
          ${S.sheet && S.sheet.confirmDelete ? `<div class="p6-box danger" role="alertdialog" aria-label="Xác nhận xoá"><b>Xoá "${esc(it.title)}"?</b><p>Mục sẽ bị xoá khỏi máy này. Nếu bạn đang bật đồng bộ kiến thức, mục cũng bị xoá trên các thiết bị khác và <b>không</b> tự khôi phục. Muốn giữ bản sao thì Xuất JSON trước nhé.</p><div class="p6-row"><button class="p6-danger" onclick="p6.doDelete('${it.id}')">Xoá mục này</button><button onclick="p6.askDelete(null)">Giữ lại</button></div></div>` : ''}`}`;
  }

  // ------------------------------------------------------------------ Quick Capture (nhập thủ công, Q2)
  const TYPE_OPTS = [['vocabulary', 'Từ vựng'], ['paraphrase', 'Từ vựng · Paraphrase'], ['grammar', 'Ngữ pháp'], ['collocation', 'Collocation'], ['phrasalVerb', 'Phrasal verb'], ['idiom', 'Idiom'], ['tip', 'Mẹo TOEIC'], ['errorPattern', 'Lỗi thường gặp'], ['personalNote', 'Ghi chú cá nhân'], ['insight', 'Nhận xét học tập']];
  const MEANING_LABEL = { grammar: 'Giải thích', tip: 'Nội dung mẹo', errorPattern: 'Cách viết đúng', personalNote: 'Nội dung ghi chú', insight: 'Nhận xét của bạn' };
  const TITLE_LABEL = { errorPattern: 'Cách viết sai bạn hay gặp', personalNote: 'Tiêu đề ghi chú', insight: 'Tiêu đề nhận xét', tip: 'Tên mẹo', grammar: 'Tên điểm ngữ pháp' };
  function guessType(title) {
    const t = n1(title);
    if (!t) return null;
    if (/\b(sb|sth|someone|something)\b/.test(t)) return /^(\w+) (up|off|out|over|on|in|down|away|back)\b/.test(t) ? 'phrasalVerb' : 'idiom';
    if (/^(\w+) (up|off|out|over|on|in|down|away|back|into)( \w+)?$/.test(t)) return 'phrasalVerb';
    if (t.split(' ').length === 1) return 'vocabulary';
    if (t.split(' ').length <= 4) return 'collocation';
    return null;
  }
  function fieldsFor(type, title, meaning, example) {
    switch (type) {
      case 'errorPattern': return { wrong: title, right: meaning, explanation: '' };
      case 'personalNote': case 'insight': return { text: meaning };
      case 'tip': return { explanation: meaning };
      case 'grammar': return { pattern: '', explanation: meaning, example };
      default: return { meaning, example };
    }
  }
  const sessionAttachable = () => S.session || (S.lastEnded && NOW + (Date.now() - S.lastEnded.realEnd) - S.lastEnded.endedAt <= 30 * 60000 ? S.lastEnded : null);
  function openCapture(via, title) {
    S.sheet = { kind: 'capture', title: title || '', type: (title && guessType(title)) || 'vocabulary', typeTouched: false, sense: '', meaning: '', example: '', more: false, attach: !!sessionAttachable(), actions: 1, t0: Date.now(), via, result: null, saved: null, focusTitle: true };
    if (current !== 'study') goto('study'); else render();
  }
  function captureHtml() {
    const c = S.sheet, res = c.result;
    if (c.saved) {
      const it = byId(c.saved.id) || c.saved, todo = statusOf(it) === 'incomplete';
      return `<div class="p6-row between"><b>Đã lưu ✓</b><button onclick="p6.close()" aria-label="Đóng">✕</button></div>
        <div class="p6-mascot">${lacArt}</div><p class="lac-message p6-say" aria-live="polite"></p>
        <div class="p6-box">${gchip(it.type)} <b>${esc(it.title)}</b>${it.senseKey ? `<span class="p6-sense">${esc(it.senseKey)}</span>` : ''} ${pill(it)}</div>
        ${todo ? `<div class="p6-box todo"><b>Đang ở Chờ bổ sung.</b> Thêm ${esc(missingOf(it))} khi tiện để LAC đưa vào ôn. <div style="margin-top:8px"><button onclick="p6.fillNow('${it.id}')">Bổ sung ngay</button></div></div>` : ''}
        ${c.hint ? `<div class="p6-box warn">${c.hint}</div>` : ''}
        <div class="p6-row"><button class="primary" onclick="p6.capture('again')">Lưu mục khác</button><button onclick="p6.close()">Xong</button></div>`;
    }
    const sess = sessionAttachable();
    return `<form onsubmit="event.preventDefault();p6.submitCapture()" aria-label="Lưu nhanh">
      <div class="p6-row between"><b>＋ Lưu nhanh</b><button type="button" onclick="p6.close()" aria-label="Đóng (Esc)">✕</button></div>
      <label class="p6-field"><span id="p6-cap-tlabel">${TITLE_LABEL[c.type] || 'Thuật ngữ'}</span><input id="p6-cap-title" autocomplete="off" value="${esc(c.title)}" oninput="p6.capField('title',this.value)" placeholder="vd: take over" required maxlength="200"></label>
      <label class="p6-field">Loại<select id="p6-cap-type" onchange="p6.capType(this.value)">${TYPE_OPTS.map(([v, l]) => `<option value="${v}" ${c.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <span id="p6-cap-guess" class="p6-small">${!c.typeTouched && c.title ? 'LAC đoán theo chữ bạn gõ — đổi nếu chưa đúng' : ''}</span></label>
      <label class="p6-field"><span id="p6-cap-mlabel">${MEANING_LABEL[c.type] || 'Nghĩa'}</span><input id="p6-cap-meaning" value="${esc(c.meaning)}" oninput="p6.capField('meaning',this.value)" maxlength="1000">
        <span class="p6-small">Chưa nhớ ra? Cứ lưu — LAC để mục ở <b>Chờ bổ sung</b>.</span></label>
      <details class="p6-more" ${c.more || (res && res.kind === 'sense') ? 'open' : ''} ontoggle="p6.capMore(this.open)"><summary>Thêm chi tiết <span class="p6-small">từ loại, ví dụ, phiên học</span></summary>
        <label class="p6-field">Từ loại / nghĩa này <span class="p6-small">để phân biệt nghĩa, vd "n. địa chỉ"</span><input id="p6-cap-sense" value="${esc(c.sense)}" oninput="p6.capField('sense',this.value)" maxlength="40"></label>
        <label class="p6-field">Ví dụ của bạn<textarea oninput="p6.capField('example',this.value)" placeholder="Viết một câu của riêng bạn…" maxlength="500">${esc(c.example)}</textarea>
          <span class="p6-small">Câu của bạn là tốt nhất — đừng chép câu hỏi, đáp án hay transcript nhé.</span></label>
        <label class="p6-check"><input type="checkbox" ${c.attach && sess ? 'checked' : ''} ${sess ? '' : 'disabled'} onchange="p6.capAttach(this.checked)"> Gắn vào ${sess ? esc(sess.label) : 'phiên học (không có phiên nào trong 30 phút qua)'}</label>
      </details>
      ${res ? resultHtml(res) : ''}
      <div class="p6-row" style="margin-top:12px"><button type="submit" class="primary">Lưu</button><button type="button" onclick="p6.close()">Huỷ</button><span class="p6-small">Enter để lưu</span></div></form>`;
  }
  function resultHtml(r) {
    if (r.kind === 'exact') return `<div class="p6-box warn" role="alert"><b>Mục này đã có trong kho.</b> ${gchip(r.item.type)} ${esc(r.item.title)}${r.item.senseKey ? ` — ${esc(r.item.senseKey)}` : ''}<div class="p6-row" style="margin-top:6px"><button type="button" onclick="p6.detail('${r.item.id}','panel')">Mở để bổ sung</button></div></div>`;
    if (r.kind === 'sense') return `<div class="p6-box warn" role="alert"><b>Bạn đã có "${esc(r.items[0].title)}" với nghĩa:</b><ul style="margin:6px 0">${r.items.map((x) => `<li>${esc(x.senseKey || '(chưa ghi nghĩa)')} — ${esc(backOf(x) || 'chờ bổ sung')}</li>`).join('')}</ul>Đây là nghĩa mới hay cùng nghĩa?<div class="p6-row" style="margin-top:6px"><button type="button" class="primary" onclick="p6.forceSave()">Lưu thành nghĩa mới</button><button type="button" onclick="p6.detail('${r.items[0].id}','panel')">Cùng nghĩa — mở mục cũ</button></div></div>`;
    return '';
  }
  function submitCapture(force) {
    const c = S.sheet;
    if (!c.title.trim()) { toast('Nhập thuật ngữ trước nhé'); return; }
    c.actions++;
    const key = nKey(c.type, c.title), sk = senseKey(c.sense);
    const same = S.items.filter((x) => x.type === c.type && nKey(x.type, x.title) === key);
    const exact = same.find((x) => senseKey(x.senseKey) === sk);
    if (exact) { c.result = { kind: 'exact', item: exact }; render(); lacReact('think', 'Mục này có trong kho rồi nè. Mở ra bổ sung nhé?'); return; }
    if (!force && same.length && (!sk || same.some((x) => !senseKey(x.senseKey)))) { c.result = { kind: 'sense', items: same }; c.more = true; render(); lacReact('think', 'Từ này bạn có rồi — nghĩa mới hay cùng nghĩa nhỉ?'); return; }
    const sess = c.attach ? sessionAttachable() : null;
    const it = { id: uid('k'), type: c.type, title: c.title.trim(), senseKey: c.sense.trim(), fields: fieldsFor(c.type, c.title.trim(), c.meaning.trim(), c.example.trim()),
      note: '', tags: [], origin: 'user', reviewState: 'confirmed', createdAt: NOW, updatedAt: NOW, sessionId: sess ? sess.id : null, reviewLog: [], statusSet: null, provenance: null };
    const otherType = S.items.find((x) => x.type !== c.type && nKey(x.type, x.title) === nKey(x.type, c.title));
    const near = !otherType && key.length >= 5 && S.items.find((x) => { const k = nKey(x.type, x.title); return k !== key && (lev(k, key) <= 1 || (lemma(k) === lemma(key) && !k.includes(' '))); });
    S.items.push(it);
    S.measures.push({ actions: c.actions, seconds: Math.max(1, Math.round((Date.now() - c.t0) / 1000)), via: c.via }); if (S.measures.length > 10) S.measures.shift();
    c.saved = { id: it.id };
    c.hint = otherType ? `Lưu ý nhẹ: "${esc(otherType.title)}" cũng có trong nhóm ${esc(groupOf(otherType.type).label)}.` : near ? `Có thể liên quan: <b>${esc(near.title)}</b> (${esc(groupOf(near.type).label)}). LAC không tự gộp.` : '';
    render();
    lacReact('happy', SAVED_LINE);
  }
  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

  // ------------------------------------------------------------------ Smart Review — 6 chế độ (5 chạy được trong prototype, 1 concept)
  const MODES = [
    { id: 'flash', name: 'Flashcard', desc: 'Lật thẻ rồi tự chấm 3 mức.', live: true },
    { id: 'cloze', name: 'Điền từ còn thiếu', desc: 'Điền lại từ vào chính câu ví dụ bạn đã viết.', live: true },
    { id: 'fix', name: 'Sửa lỗi sai', desc: 'Chọn cách viết đúng cho những lỗi bạn đã lưu.', live: true },
    { id: 'listen', name: 'Nghe và đoán từ', desc: 'Nghe phát âm rồi gõ lại từ. Cần giọng đọc — prototype chưa phát âm thanh.', live: false },
    { id: 'match', name: 'Ghép từ và nghĩa', desc: 'Ghép 4 cặp từ với nghĩa bạn đã ghi.', live: true },
    { id: 'mix', name: 'Ôn hỗn hợp 5 phút', desc: 'Trộn flashcard, điền từ và sửa lỗi; tối đa 10 thẻ đến hạn.', live: true },
  ];
  const VOCABISH = ['vocabulary', 'paraphrase', 'collocation', 'phrasalVerb', 'idiom'];
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function clozeOf(it) {
    const ex = it.fields.example, t = (it.title || '').trim();
    if (!VOCABISH.includes(it.type) || !filled(ex) || !t || t.includes('≈')) return null;
    let i = ex.toLowerCase().indexOf(t.toLowerCase()), len = t.length;
    if (i < 0 && !t.includes(' ')) { const m = new RegExp(`\\b${reEsc(lemma(t.toLowerCase()))}\\w*`, 'i').exec(ex); if (m) { i = m.index; len = m[0].length; } }
    if (i < 0) return null;
    return { before: ex.slice(0, i), answer: ex.slice(i, i + len), after: ex.slice(i + len) };
  }
  const usable = (it) => complete(it) && statusOf(it) !== 'archived';
  // Hàng ôn: thẻ đến hạn trước; chế độ luyện (điền từ, sửa lỗi, ghép) được thêm mục chưa đến hạn — ghi rõ là "ôn sớm".
  function pool(pred, practice, cap) {
    const due = S.items.filter((x) => isDue(x) && pred(x)).sort(byDue);
    const extra = practice ? S.items.filter((x) => usable(x) && !isDue(x) && pred(x)).sort(byDue) : [];
    const all = [...due, ...extra].slice(0, cap);
    return { items: all, extra: Math.max(0, all.length - due.length) };
  }
  function modePool(mode) {
    if (mode === 'flash') return pool(() => true, false, 10);
    if (mode === 'cloze') return pool((x) => !!clozeOf(x), true, 10);
    if (mode === 'fix') return pool((x) => x.type === 'errorPattern', true, 10);
    if (mode === 'match') {
      // Mỗi thuật ngữ chỉ một nghĩa trong một lượt ghép, tránh hai nút "address" giống hệt nhau.
      const p = pool((x) => VOCABISH.includes(x.type) && !x.type.includes('para'), true, 50), seen = new Set();
      const items = p.items.filter((x) => { const k = nKey(x.type, x.title); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
      return { items, extra: items.filter((x) => !isDue(x)).length };
    }
    if (mode === 'mix') return pool(() => true, false, 10);
    return { items: [], extra: 0 };
  }
  const kindFor = (it, i) => (it.type === 'errorPattern' ? 'fix' : clozeOf(it) && i % 2 === 0 ? 'cloze' : 'flash');
  function startMode(mode, ids) {
    clearTimeout(S.restTimer);
    let items, extra = 0;
    if (ids) items = ids.map(byId).filter((x) => x && usable(x));
    else ({ items, extra } = modePool(mode));
    S.review = { ...idleReview(), active: true, mode, extra };
    if (mode === 'match') {
      S.review.match = { ids: items.map((x) => x.id), pick: null, done: [], misses: {}, order: [...items].sort((a, b) => backOf(a).localeCompare(backOf(b), 'vi')).map((x) => x.id) };
    } else {
      S.review.queue = items.map((it, i) => ({ id: it.id, kind: mode === 'mix' ? kindFor(it, i) : mode }));
    }
    S.sheet = null; S.panelTab = 'review';
    if (current !== 'study') goto('study'); else render();
    const n = mode === 'match' ? items.length : S.review.queue.length;
    lacReact(n ? 'normal' : 'rest', n ? 'Mình ôn nhẹ vài thẻ nhé. Dừng lúc nào cũng được!' : REST_LINE, 0);
  }
  function record(it, g) {
    const R = S.review;
    it.reviewLog.push({ id: uid('r'), at: NOW + R.done * 1000 + 1, grade: g, dev: 'demo-1', seq: it.reviewLog.length + 1 });
    it.updatedAt = NOW;
    R.done++;
    R.lastMsg = `"${it.title}": lần ôn tới ${rel(srsOf(it).due)}.`;
  }
  function grade(g) {
    const R = S.review, q = R.queue[R.i], it = q && byId(q.id);
    if (!it || q.kind !== 'flash' || !R.flipped) return;
    record(it, g);
    R.i++; R.flipped = false;
    afterStep(g === 'good' ? 'happy' : g === 'hard' ? 'think' : 'oops', g === 'good' ? 'Tuyệt! Thẻ này sẽ quay lại sau vài ngày.' : g === 'hard' ? 'Ổn mà, mình gặp lại thẻ này sớm hơn chút.' : 'Không sao đâu, ngày mai mình gặp lại nhé.');
  }
  function afterStep(mood, msg) {
    const R = S.review;
    render();
    if (R.i >= R.queue.length) finishReview(); else lacReact(mood, msg);
  }
  function finishReview() {
    lacReact('cheer', `Xong ${S.review.done} thẻ rồi! 🎉`, 0);
    clearTimeout(S.restTimer);
    S.restTimer = setTimeout(() => lacReact('rest', BREAK_LINE, 0), 1600);
  }
  function answerCloze() {
    const R = S.review, q = R.queue[R.i], it = byId(q.id), c = clozeOf(it);
    if (R.checked) { R.i++; R.checked = null; R.answer = ''; afterStep('normal', 'Tiếp nhé!'); return; }
    const a = fold(R.answer).trim().replace(/\s+/g, ' ');
    if (!a) { toast('Gõ từ còn thiếu trước nhé'); return; }
    const ok = a === fold(c.answer).trim() || a === fold(it.title).trim();
    R.checked = { ok, answer: c.answer };
    record(it, ok ? 'good' : 'again');
    render();
    lacReact(ok ? 'happy' : 'oops', ok ? 'Chuẩn luôn!' : `Gần rồi! Đáp án là “${c.answer}”.`);
  }
  function answerFix(choice) {
    const R = S.review, q = R.queue[R.i], it = byId(q.id);
    if (R.checked) return;
    const ok = choice === 'right';
    R.checked = { ok, choice };
    record(it, ok ? 'good' : 'again');
    render();
    lacReact(ok ? 'happy' : 'oops', ok ? 'Đúng rồi!' : 'Chưa đúng — xem lại cách viết đúng bên dưới nhé.');
  }
  const fixOptions = (it) => (it.id.charCodeAt(it.id.length - 1) % 2 ? [['right', it.fields.right], ['wrong', it.fields.wrong]] : [['wrong', it.fields.wrong], ['right', it.fields.right]]);
  function matchPick(side, id) {
    const M = S.review.match;
    if (M.done.includes(id)) return;
    if (side === 'term') { M.pick = id; render(); return; }
    if (!M.pick) { toast('Chọn một từ ở cột trái trước nhé'); return; }
    const it = byId(M.pick);
    if (M.pick === id) {
      M.done.push(id); record(it, M.misses[id] ? 'again' : 'good'); M.pick = null;
      if (M.done.length === M.ids.length) { render(); finishReview(); return; }
      render(); lacReact('happy', 'Khớp rồi!');
    } else {
      M.misses[M.pick] = (M.misses[M.pick] || 0) + 1; render(); lacReact('oops', 'Chưa khớp, thử nghĩa khác nhé.');
    }
  }
  function modeCards(ro) {
    return `<div class="p6-modes">${MODES.map((m) => {
      const n = m.live ? (m.id === 'match' ? modePool('match').items.length : modePool(m.id).items.length) : 0;
      return `<div class="p6-mode ${m.live ? '' : 'concept'}" data-mode="${m.id}"><div class="p6-row between"><b>${m.name}</b><span class="p6-badge ${m.live ? 'live' : 'concept'}">${m.live ? 'Dùng thử được' : 'Concept — chưa hoạt động'}</span></div>
        <p class="p6-small" style="margin:4px 0 8px">${m.desc}</p>
        ${ro ? (m.live ? '' : '<span class="p6-small">Chưa gọi dịch vụ âm thanh hay AI.</span>')
          : m.live ? `<button class="${m.id === 'mix' ? 'primary' : ''}" ${n ? '' : 'disabled'} onclick="p6.startMode('${m.id}')">${n ? `Bắt đầu<span class="sr-only"> ${m.name}</span> · ${n} thẻ` : 'Chưa có thẻ phù hợp'}</button>`
          : '<button disabled aria-disabled="true">Chưa có</button>'}</div>`;
    }).join('')}</div>`;
  }
  function reviewHtml() {
    const R = S.review;
    if (!R.active) {
      const n = S.items.filter(isDue).length, todo = S.items.filter((x) => statusOf(x) === 'incomplete').length;
      return `<h3 style="margin-top:0">Ôn 5 phút với LAC</h3><p>${n ? `Có <b>${n}</b> mục đến hạn hôm nay.` : esc(REST_LINE)}</p>
        ${modeCards(false)}
        ${todo ? `<p class="p6-small">${todo} mục đang chờ bổ sung nên chưa vào ôn. <button class="p6-link" onclick="p6.showTodo()">Xem</button></p>` : ''}
        <p class="p6-small">Chỉ thẻ đến hạn được tính là ôn đúng lịch. Các chế độ luyện có thể thêm thẻ chưa đến hạn (ôn sớm); mỗi lượt vẫn ghi vào lịch ôn.</p>`;
    }
    const mode = MODES.find((m) => m.id === R.mode);
    if (R.mode === 'match') return matchHtml(mode);
    if (R.i >= R.queue.length) {
      return `<h3 style="margin-top:0">Xong rồi! 🎉</h3><div class="p6-mascot">${lacArt}</div><p class="lac-message p6-say" aria-live="polite"></p><p>Bạn đã ôn <b>${R.done}</b> thẻ (${esc(mode.name)}). ${esc(R.lastMsg)}</p><div class="p6-row"><button class="primary" onclick="p6.endReview()">Về kho</button><button onclick="p6.backToModes()">Chọn chế độ khác</button></div>`;
    }
    const q = R.queue[R.i], it = byId(q.id);
    const top = `<div class="p6-row between"><span class="p6-small">${esc(mode.name)} · thẻ ${R.i + 1}/${R.queue.length}${R.extra ? ` · ${R.extra} thẻ ôn sớm` : ''}</span><button onclick="p6.endReview()">Dừng (đã lưu)</button></div>
      <div class="p6-progressbar" style="margin:6px 0 10px" role="progressbar" aria-label="Tiến độ phiên ôn" aria-valuemin="0" aria-valuemax="${R.queue.length}" aria-valuenow="${R.i}"><i style="width:${Math.round((R.i / R.queue.length) * 100)}%"></i></div>`;
    if (q.kind === 'cloze') {
      const c = clozeOf(it);
      return top + `<form class="p6-cloze" onsubmit="event.preventDefault();p6.clozeSubmit()"><span class="p6-small">${gchip(it.type)} Điền từ còn thiếu</span>
        <p class="p6-sentence">${esc(c.before)}<span class="blank">${R.checked ? esc(c.answer) : '＿＿＿'}</span>${esc(c.after)}</p>
        <p class="p6-small">Gợi ý nghĩa: ${esc(backOf(it))}</p>
        <label class="p6-field">Từ còn thiếu<input id="p6-cloze-in" autocomplete="off" value="${esc(R.answer)}" ${R.checked ? 'readonly' : ''} oninput="p6.clozeType(this.value)"></label>
        ${R.checked ? `<div class="p6-box ${R.checked.ok ? 'ok' : 'warn'}" role="status">${R.checked.ok ? 'Đúng rồi!' : `Đáp án: <b>${esc(R.checked.answer)}</b>`}</div>` : ''}
        <div class="p6-row" style="margin-top:8px"><button type="submit" class="primary" id="p6-cloze-go">${R.checked ? 'Tiếp' : 'Kiểm tra'}</button><span class="p6-small">Enter</span></div></form>`;
    }
    if (q.kind === 'fix') {
      const opts = fixOptions(it);
      return top + `<div class="p6-fix"><span class="p6-small">${gchip(it.type)} Sửa lỗi sai</span><p style="font-weight:650;margin:10px 0">Cách viết nào đúng?</p>
        <div class="p6-grades two" role="group" aria-label="Chọn cách viết">${opts.map(([k, v], i) => `<button class="${R.checked && k === 'right' ? 'ok' : R.checked && R.checked.choice === k ? 'bad' : ''}" ${R.checked ? 'disabled' : ''} onclick="p6.fixPick('${k}')">${esc(v)} <span class="p6-small">${i + 1}</span></button>`).join('')}</div>
        ${R.checked ? `<div class="p6-box ${R.checked.ok ? 'ok' : 'warn'}" role="status">${R.checked.ok ? 'Đúng rồi!' : 'Chưa đúng.'} ${it.fields.explanation ? esc(it.fields.explanation) : ''}</div><button class="primary" id="p6-fix-next" onclick="p6.fixNext()">Tiếp</button>` : '<p class="p6-small">Phím 1 / 2 để chọn.</p>'}</div>`;
    }
    const back = backOf(it);
    return top + `<button class="p6-flash" onclick="p6.flip()" aria-describedby="p6-flip-hint">${R.flipped
        ? `<span><span class="p6-small">${gchip(it.type)}</span><span class="t" style="display:block;font-size:18px;margin:8px 0">${esc(back)}</span>${it.fields.example ? `<i>${esc(it.fields.example)}</i>` : ''}</span>`
        : `<span><span class="p6-small">${gchip(it.type)}</span><span class="t" style="display:block;margin-top:8px">${esc(frontOf(it))}</span>${it.senseKey ? `<span class="p6-sense">${esc(it.senseKey)}</span>` : ''}<span class="p6-small" style="display:block;margin-top:10px">Bấm để lật</span></span>`}</button>
      <p id="p6-flip-hint" class="p6-small" style="margin:6px 0">Phím cách: lật thẻ · 1 / 2 / 3: chấm</p>
      <div class="p6-grades" role="group" aria-label="Chấm mức nhớ"><button ${R.flipped ? '' : 'disabled'} onclick="p6.grade('again')">Chưa nhớ <span class="p6-small">1</span></button><button ${R.flipped ? '' : 'disabled'} onclick="p6.grade('hard')">Hơi nhớ <span class="p6-small">2</span></button><button class="primary" ${R.flipped ? '' : 'disabled'} onclick="p6.grade('good')">Nhớ rồi <span class="p6-small">3</span></button></div>
      ${R.lastMsg ? `<p class="p6-small">${esc(R.lastMsg)}</p>` : ''}`;
  }
  function matchHtml(mode) {
    const R = S.review, M = R.match;
    if (M.ids.length < 2) return `<p>Cần ít nhất 2 mục có nghĩa để ghép.</p><button onclick="p6.backToModes()">Chọn chế độ khác</button>`;
    if (M.done.length === M.ids.length) return `<h3 style="margin-top:0">Ghép xong! 🎉</h3><div class="p6-mascot">${lacArt}</div><p class="lac-message p6-say" aria-live="polite"></p><p>Bạn đã ghép đủ <b>${M.ids.length}</b> cặp.</p><div class="p6-row"><button class="primary" onclick="p6.endReview()">Về kho</button><button onclick="p6.backToModes()">Chọn chế độ khác</button></div>`;
    return `<div class="p6-row between"><span class="p6-small">${esc(mode.name)} · ${M.done.length}/${M.ids.length} cặp</span><button onclick="p6.endReview()">Dừng (đã lưu)</button></div>
      <p class="p6-small">Chọn một từ, rồi chọn nghĩa của nó.</p>
      <div class="p6-match"><div role="group" aria-label="Từ">${M.ids.map((id) => { const it = byId(id), d = M.done.includes(id); return `<button class="${d ? 'ok' : M.pick === id ? 'on' : ''}" ${d ? 'disabled' : ''} aria-pressed="${M.pick === id}" data-id="${id}" onclick="p6.matchPick('term','${id}')">${esc(it.title)}</button>`; }).join('')}</div>
      <div role="group" aria-label="Nghĩa">${M.order.map((id) => { const it = byId(id), d = M.done.includes(id); return `<button class="${d ? 'ok' : ''}" ${d ? 'disabled' : ''} data-id="${id}" onclick="p6.matchPick('meaning','${id}')">${esc(clip(backOf(it), 60))}</button>`; }).join('')}</div></div>`;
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
      <text x="${W / 2}" y="${H + 30}" text-anchor="middle">số tuần trước tuần này</text></svg></figure>`;
  }
  function statusBlock(items, compact) {
    const pal = STATUS_COLOR[theme()], ri = items.filter(reviewable), n = ri.length || 1, notes = items.length - ri.length;
    const c = STATUS.map(([k, l]) => [k, l, ri.filter((x) => statusOf(x) === k).length]);
    return `<div class="p6-stack" role="img" aria-label="Phân bố trạng thái học: ${c.map(([, l, v]) => `${l} ${v}`).join(', ')}">${c.filter((x) => x[2]).map(([k, l, v]) => `<span title="${esc(l)}: ${v}" style="width:${(v / n) * 100}%;background:${pal[k]}"></span>`).join('')}</div>
      <div class="p6-legend">${c.map(([k, l, v]) => `<span><i style="background:${pal[k]}"></i>${esc(l)} <b>${v}</b></span>`).join('')}</div>
      ${notes ? `<p class="p6-small" style="margin:6px 0 0">${notes} nhận xét học tập không tính vào ôn.</p>` : ''}
      ${S.showTable && !compact ? `<table class="p6-table" style="margin-top:8px"><tr><th>Trạng thái</th><th>Số mục</th></tr>${c.map(([, l, v]) => `<tr><td>${esc(l)}</td><td>${v}</td></tr>`).join('')}</table>` : ''}`;
  }
  function progressBody(compact) {
    const items = dataset(), ins = insight(items), W = weeks(items);
    const dueToday = items.filter(isDue).length, todo = items.filter((x) => statusOf(x) === 'incomplete').length;
    const metric2 = (l, v) => `<div class="card" style="padding:14px"><div class="p6-small">${l}</div><div style="font-size:26px;font-weight:750">${v}</div></div>`;
    const groups = GROUPS.map((g) => [g.label, items.filter((x) => groupOf(x.type).id === g.id).length]);
    const gmax = Math.max(1, ...groups.map((g) => g[1]));
    const soon = items.filter((x) => isDue(x) === false && complete(x) && statusOf(x) !== 'archived' && srsOf(x).due > NOW && srsOf(x).due <= NOW + 7 * DAY).sort(byDue);
    return `<div class="p6-row p6-ctl" style="margin-bottom:12px" role="group" aria-label="Bộ dữ liệu minh hoạ"><span class="p6-small">Xem với dữ liệu minh hoạ:</span><span class="p6-seg"><button class="${S.lowData ? '' : 'on'}" aria-pressed="${!S.lowData}" onclick="p6.lowData(false)">Đã học 6 tuần</button> <button class="${S.lowData ? 'on' : ''}" aria-pressed="${S.lowData}" onclick="p6.lowData(true)">Người dùng mới</button></span></div>
      <div class="grid ${compact ? 'two' : 'four'}">${metric2('Tổng số mục', items.length)}${metric2('Lượt ôn 6 tuần', W.reduce((n, w) => n + w.reviews, 0))}${metric2('Đến hạn hôm nay', dueToday)}${metric2('Chờ bổ sung', todo)}</div>
      <div class="card section p6-insight" style="padding:16px">${ins.ok ? '' : `<div class="p6-mascot">${lacArt}</div>`}<div><b>LAC nhận xét</b><p class="lac-msg-static" style="margin:6px 0 0">${esc(ins.text)}</p></div></div>
      <div class="card section" style="padding:16px"><div class="p6-row between"><b>Trạng thái học</b>${compact ? '' : `<button class="p6-chip" onclick="p6.toggleTable()">${S.showTable ? 'Ẩn bảng' : 'Xem dạng bảng'}</button>`}</div>${statusBlock(items, compact)}</div>
      ${compact ? '' : `<div class="grid two section"><div class="card" style="padding:16px">${barChart(W, 'added', 'Mục mới mỗi tuần')}</div><div class="card" style="padding:16px">${barChart(W, 'reviews', 'Lượt ôn mỗi tuần')}</div></div>
      ${S.showTable ? `<div class="card section"><table class="p6-table"><tr><th>Tuần</th><th>Mục mới</th><th>Lượt ôn</th></tr>${W.map((w) => `<tr><td>${esc(w.label)}</td><td>${w.added}</td><td>${w.reviews}</td></tr>`).join('')}</table></div>` : ''}
      <div class="grid two section"><div class="card" style="padding:16px"><b>Phân bố theo nhóm</b>${groups.map(([l, v]) => `<div class="p6-hbar" title="${esc(l)}: ${v}"><span>${esc(l)}</span><span class="track"><i style="width:${(v / gmax) * 100}%"></i></span><b>${v}</b></div>`).join('')}</div>
      <div class="card" style="padding:16px"><b>Đến hạn 7 ngày tới</b>${soon.length ? soon.slice(0, 8).map((x) => `<div class="p6-row between" style="margin:6px 0"><span>${gchip(x.type)} ${esc(x.title)}</span><span class="p6-small">${rel(srsOf(x).due)}</span></div>`).join('') : '<p class="p6-small">Không có mục nào.</p>'}</div></div>`}
      <p class="p6-small section">Số liệu mô tả việc học của bạn — không chấm điểm, không đoán điểm TOEIC.</p>`;
  }

  // ------------------------------------------------------------------ Gợi ý theo luật (E0) + concept AI
  const SAMPLE = 'Yesterday our team had to put off the product launch because we could not meet the deadline. I will follow up with the supplier next week, and we need to discuss about the new budget. Despite of the delay, I look forward to work with the marketing team. We will set up a new plan and place an order for more samples.';
  const PHRASAL = ['put off', 'follow up', 'set up', 'carry out', 'take over', 'look into', 'figure out', 'fill out', 'turn down', 'run out of', 'call off', 'bring up'];
  const COLLOC = { 'meet a deadline': ['meet the deadline'], 'place an order': [], 'make a decision': ['make the decision'], 'conduct a survey': [], 'launch a campaign': [], 'submit a report': ['submit the report'], 'reach an agreement': [] };
  const ERRORS = [
    { id: 'ERR-DISCUSS', re: /\bdiscuss about\b/i, title: 'discuss about', right: 'discuss', why: '"discuss" là ngoại động từ, không cần "about".' },
    { id: 'ERR-DESPITE', re: /\bdespite of\b/i, title: 'despite of', right: 'despite / in spite of', why: 'Dùng "despite" hoặc "in spite of", không dùng "despite of".' },
    { id: 'ERR-INFO', re: /\binformations\b/i, title: 'informations', right: 'information', why: 'Danh từ không đếm được.' },
    { id: 'ERR-EXPLAINME', re: /\bexplain me\b/i, title: 'explain me', right: 'explain to me', why: 'explain sth to sb.' },
  ];
  // QA-UX-05 — "look forward to" + động từ nguyên mẫu. Không báo khi theo sau là V-ing, mạo từ/từ hạn định/đại từ sở hữu
  // (cụm danh từ) hay một danh từ. Chỉ báo khi chắc là động từ; từ vừa là danh từ vừa là động từ chỉ báo khi có tân ngữ/giới từ đi kèm, và ở mức "cần xem kỹ".
  const LF_VERBS = new Set(['meet', 'see', 'hear', 'receive', 'join', 'speak', 'discuss', 'welcome', 'get', 'have', 'be', 'attend', 'read', 'learn', 'go', 'come', 'share', 'collaborate', 'cooperate', 'continue', 'finish', 'begin', 'do', 'make', 'write', 'send', 'serve', 'build', 'grow', 'try', 'use', 'find', 'know', 'sign', 'hire', 'deliver', 'buy', 'sell', 'host', 'celebrate', 'chat']);
  const LF_AMBIG = new Set(['work', 'visit', 'call', 'talk', 'review', 'plan', 'return', 'answer', 'reply', 'help', 'support', 'start', 'test', 'show', 'travel', 'study', 'launch', 'contact']);
  const LF_OBJ = /^(you|him|her|them|us|me|it|with|to|on|in|at|for|the|a|an|your|our|my|his|their|this|that|more|again|together)$/;
  function lookForwardHits(text) {
    const out = [], re = /\b(look|looks|looked|looking)\s+forward\s+to\s+([a-z']+)(?:\s+([a-z']+))?/gi;
    let m;
    while ((m = re.exec(text))) {
      const w = m[2].toLowerCase(), next = (m[3] || '').toLowerCase();
      if (/ing$/.test(w)) continue;
      if (LF_VERBS.has(w) && !LF_AMBIG.has(w)) out.push({ word: w, signal: 'strong' });
      else if (LF_AMBIG.has(w) && LF_OBJ.test(next)) out.push({ word: w, signal: 'weak' });
    }
    return out;
  }
  function dupOf(d) { const key = nKey(d.type, (d.title || '').trim()); return S.items.find((x) => x.type === d.type && nKey(x.type, x.title) === key) || null; }
  function runRules(text) {
    const t = ' ' + text.toLowerCase().replace(/\s+/g, ' ') + ' ', out = [];
    const add = (d) => {
      const key = nKey(d.type, d.title);
      if (S.rejected.some((r) => r.key === key && r.type === d.type)) return;
      if (out.some((o) => o.type === d.type && nKey(o.type, o.title) === key)) return;
      out.push({ id: uid('d'), sel: !dupOf(d), edit: false, meaning: '', ...d });
    };
    for (const p of PHRASAL) {
      const [v, ...rest] = p.split(' ');
      if (t.includes(' ' + p + ' ')) add({ type: 'phrasalVerb', title: p, ruleId: 'PV-LIST', signal: 'strong', reason: 'Khớp nguyên cụm trong danh sách phrasal verb có sẵn.' });
      else if (new RegExp(`\\b${v}(s|es|ed|ing|t)?\\s+${rest.join('\\s+')}\\b`).test(t)) add({ type: 'phrasalVerb', title: p, ruleId: 'PV-INFLECT', signal: 'weak', reason: 'Khớp dạng chia của động từ — bạn xem lại giúp LAC.' });
    }
    for (const [c, vars] of Object.entries(COLLOC)) {
      if (t.includes(' ' + c + ' ')) add({ type: 'collocation', title: c, ruleId: 'COL-LIST', signal: 'strong', reason: 'Khớp nguyên cụm trong danh sách collocation có sẵn.' });
      else if (vars.some((v) => t.includes(' ' + v + ' '))) add({ type: 'collocation', title: c, ruleId: 'COL-ARTICLE', signal: 'weak', reason: 'Khớp một phần (mạo từ khác) — bạn xem lại giúp LAC.' });
    }
    for (const e of ERRORS) if (e.re.test(text)) add({ type: 'errorPattern', title: e.title, ruleId: e.id, signal: 'strong', reason: `Nên dùng "${e.right}". ${e.why}`, right: e.right, why: e.why });
    const lf = lookForwardHits(text);
    if (lf.length) add({ type: 'errorPattern', title: 'look forward to + V nguyên mẫu', ruleId: 'ERR-LOOKFWD', signal: lf.some((h) => h.signal === 'strong') ? 'strong' : 'weak', reason: `Sau "look forward to" cần V-ing (bạn viết "to ${lf[0].word}"). "to" ở đây là giới từ.`, right: 'look forward to + V-ing', why: '"to" ở đây là giới từ.' });
    return out;
  }
  function suggestHtml() {
    if (S.settings.hideAI) return `<p>Tính năng gợi ý đang ẩn (Cài đặt).</p>`;
    const nSel = S.drafts.filter((d) => d.sel).length;
    return `<h3 style="margin-top:0">Gợi ý từ ghi chú của bạn</h3>
      <p class="p6-small">Dán câu hoặc ghi chú <b>bạn tự viết</b>. LAC dò theo danh sách cụm từ có sẵn ngay trên máy — không dùng AI, không gửi đi đâu. Đừng dán câu hỏi, đáp án hay transcript của STUDY4.</p>
      <label class="p6-field">Văn bản của bạn<textarea id="p6-sug-text" maxlength="4000" oninput="p6.sugText(this.value)">${esc(S.suggestText)}</textarea></label>
      <div class="p6-row" style="margin-top:8px"><button class="primary" onclick="p6.runRules()">Tìm gợi ý</button><button onclick="p6.sample()">Dùng đoạn mẫu</button></div>
      ${S.drafts.length ? `<div class="p6-row between" style="margin-top:12px"><b>${S.drafts.length} gợi ý</b><button onclick="p6.acceptSel()" ${nSel ? '' : 'disabled'}>Chấp nhận đã chọn (${nSel})</button></div>` : ''}
      ${S.drafts.map((d) => { const dup = dupOf(d); return `<div class="p6-draft" data-draft="${d.id}"><input type="checkbox" aria-label="Chọn ${esc(d.title)}" ${d.sel ? 'checked' : ''} onchange="p6.sel('${d.id}',this.checked)">
        <div><div class="p6-row">${gchip(d.type)}<b>${d.edit ? `<input class="p6-search" style="padding:4px 8px" aria-label="Sửa tên gợi ý" value="${esc(d.title)}" oninput="p6.draftField('${d.id}','title',this.value)">` : esc(d.title)}</b><span class="p6-signal ${d.signal}">${d.signal === 'strong' ? 'Khá chắc' : 'Cần xem kỹ'}</span>${dup ? '<span class="p6-pill due">Đã có trong kho</span>' : ''}</div>
        <div class="p6-small">${esc(d.reason)}</div>
        ${d.edit && d.type !== 'errorPattern' ? `<input class="p6-search" style="margin-top:6px" aria-label="Nghĩa" placeholder="Nghĩa (bạn tự ghi — để trống thì vào Chờ bổ sung)" value="${esc(d.meaning)}" oninput="p6.draftField('${d.id}','meaning',this.value)">` : ''}</div>
        <div class="acts">${dup ? `<button onclick="p6.detail('${dup.id}','panel')">Mở mục cũ</button>` : `<button class="primary" onclick="p6.accept('${d.id}')">Chấp nhận</button>`}<button onclick="p6.editDraft('${d.id}')">${d.edit ? 'Xong sửa' : 'Sửa'}</button><button onclick="p6.reject('${d.id}')">Từ chối</button></div></div>`; }).join('')}
      <p class="p6-small">Gợi ý và mục bạn từ chối chỉ nằm trên máy này — không đồng bộ, không xuất file.</p>
      <div class="p6-concept" aria-label="Ý tưởng AI chưa hoạt động"><span class="p6-ribbon">Ý tưởng — chưa hoạt động, không có AI thật</span>
        <p style="margin:0 0 8px"><b>AI Extraction Review (concept cho 6D)</b></p>
        <p class="p6-small">Nếu PO duyệt sau này: mô hình AI đề xuất mục từ văn bản bạn dán; cần đồng ý "xử lý AI" và xác nhận mỗi lần; kết quả vẫn là bản nháp chờ duyệt như trên. Điểm số mô hình chỉ dùng để sắp thứ tự cho tới khi được hiệu chuẩn.</p>
        <button disabled aria-disabled="true">Gợi ý bằng mô hình AI (chưa có)</button></div>`;
  }
  // QA-UX-03 — kiểm lại dữ liệu và trùng NGAY LÚC chấp nhận (sau khi sửa, khi duyệt hàng loạt, khi kho đã đổi từ lúc tạo gợi ý).
  function acceptDraft(d) {
    const title = (d.title || '').trim();
    if (!title || title.length > 200 || !TYPE_LABEL[d.type]) return { ok: false, why: 'tên trống hoặc quá dài' };
    if (S.rejected.some((r) => r.type === d.type && r.key === nKey(d.type, title))) return { ok: false, why: `“${title}” bạn đã từ chối trước đó` };
    const dup = dupOf({ type: d.type, title });
    if (dup) { d.sel = false; return { ok: false, why: `“${title}” đã có trong kho`, dup }; }
    const fields = d.type === 'errorPattern' ? { wrong: title, right: d.right || '', explanation: d.why || '' } : { meaning: (d.meaning || '').trim(), example: '' };
    const it = { id: uid('k'), type: d.type, title, senseKey: '', fields, note: '', tags: [], origin: 'rules', reviewState: 'confirmed', createdAt: NOW, updatedAt: NOW, sessionId: null, reviewLog: [], statusSet: null,
      provenance: { generator: 'rules', generatorVersion: 'demo-2', ruleId: d.ruleId, signal: d.signal, editedByUser: !!d.edited } };
    S.items.push(it);
    (S.ruleStats[d.ruleId] = S.ruleStats[d.ruleId] || { a: 0, r: 0 }).a++;
    S.drafts = S.drafts.filter((x) => x !== d);
    return { ok: true, item: it };
  }

  // ------------------------------------------------------------------ Side panel mô phỏng
  function nowHtml() {
    const dueN = S.items.filter(isDue).length;
    const sumCard = () => {
      const e = S.lastEnded, saved = S.items.filter((x) => x.sessionId === e.id);
      return `<div class="card" style="padding:14px"><div class="p6-row between"><b>Phiên vừa rồi</b><button onclick="p6.closeSummary()" aria-label="Đóng tóm tắt">✕</button></div>
        <p class="p6-small" style="margin:4px 0">${esc(e.label)} · khoảng ${Math.max(1, Math.round((e.realEnd - e.realStart) / 60000))} phút</p>
        ${saved.length ? `<p style="margin:8px 0 4px"><b>Bạn đã lưu ${saved.length} mục</b></p>${saved.map((x) => `<div class="p6-row" style="margin:4px 0">${gchip(x.type)} ${esc(x.title)} ${statusOf(x) === 'incomplete' ? pill(x) : ''}</div>`).join('')}`
          : `<p>Có điều gì bạn muốn nhớ từ bài này không?</p><button class="primary" onclick="p6.capture('tóm tắt')">＋ Lưu nhanh</button>`}
        <p class="p6-small" style="margin-top:8px">LAC chỉ tóm tắt những gì bạn làm, không chấm điểm.</p></div>`;
    };
    return `<div class="lac-companion" style="margin:0 0 12px;padding:8px 10px;max-width:none"><div><b>LAC</b><p class="lac-message" aria-live="polite" style="margin:2px 0"></p></div></div>
      <div class="p6-box"><b>${S.session ? '● Đang học' : 'Không có phiên đang chạy'}</b>${S.session ? `<div class="p6-small">${esc(S.session.label)}</div>` : ''}</div>
      ${S.summaryUnread && S.settings.summaryNotify && !S.summaryOpen && S.lastEnded ? `<div class="p6-box"><span>Phiên vừa rồi đã sẵn sàng để xem.</span> <button class="p6-chip" onclick="p6.openSummary()">Xem</button></div>` : ''}
      ${S.summaryOpen && S.lastEnded ? sumCard() : ''}
      <div class="p6-box"><b>${dueN ? `Đến hạn hôm nay: ${dueN} mục` : esc(REST_LINE)}</b>${dueN ? `<div class="p6-row" style="margin-top:6px"><button class="primary" onclick="p6.startMode('mix')">Ôn 5 phút</button><button onclick="p6.tab('review',true)">Chế độ khác</button></div>` : ''}</div>`;
  }
  function settingsHtml() {
    const sw = (k, label, desc) => `<label class="p6-switch"><span><b>${label}</b><br><span class="p6-small">${desc}</span></span><input type="checkbox" ${S.settings[k] ? 'checked' : ''} onchange="p6.setting('${k}',this.checked)"></label>`;
    const motionOn = document.documentElement.dataset.lacMotion !== 'off';
    const st = Object.entries(S.ruleStats);
    return `<h3 style="margin-top:0">Cài đặt</h3>
      ${sw('hideAI', 'Ẩn mọi tính năng AI / gợi ý tự động', 'Ẩn tab Gợi ý và ý tưởng AI. Mục bạn đã duyệt vẫn có nhãn 🔧 để biết nguồn gốc.')}
      ${sw('summaryNotify', 'Báo khi có tóm tắt phiên', 'Chỉ là chấm nhỏ trên tab "Bây giờ". Không tự mở, không âm thanh.')}
      <div class="p6-switch"><span><b>Chuyển động của LAC</b><br><span class="p6-small">LAC cũng tự đứng yên khi máy bật chế độ giảm chuyển động.</span></span><button onclick="p6.motion()">${motionOn ? 'Tắt chuyển động' : 'Bật chuyển động'}</button></div>
      <div class="p6-switch"><span><b>Phím tắt Lưu nhanh</b><br><span class="p6-small">Chưa đặt. Bạn có thể tự đặt ở chrome://extensions/shortcuts.</span></span></div>
      <details class="p6-more" style="margin-top:12px"><summary>Dành cho người duyệt prototype</summary>
        <p class="p6-small">Phím tắt đề xuất Alt+Shift+L chỉ được gán sau khi qua phiếu kiểm xung đột trên máy thật.</p>
        <b class="p6-small">Đo Lưu nhanh</b>${S.measures.length ? `<table class="p6-table"><tr><th>#</th><th>Thao tác</th><th>Giây</th><th>Mở bằng</th></tr>${S.measures.map((m, i) => `<tr><td>${i + 1}</td><td>${m.actions}</td><td>${m.seconds}</td><td>${esc(m.via)}</td></tr>`).join('')}</table><p class="p6-small">Trung vị ${median(S.measures.map((x) => x.seconds))} giây (mục tiêu ≤ 10) · tối đa ${Math.max(...S.measures.map((x) => x.actions))} thao tác (mục tiêu ≤ 3).</p>` : '<p class="p6-small">Chưa có lần đo nào.</p>'}
        ${st.length ? `<b class="p6-small">Gợi ý theo luật trên máy này</b><table class="p6-table"><tr><th>Luật</th><th>Chấp nhận</th><th>Từ chối</th></tr>${st.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.a}</td><td>${v.r}</td></tr>`).join('')}</table>` : ''}
        <p class="p6-small">Dữ liệu minh hoạ chỉ nằm trong bộ nhớ trang.</p><button onclick="location.reload()">Đặt lại dữ liệu minh hoạ</button></details>`;
  }
  function panelHtml() {
    const tabs = [['now', 'Bây giờ'], ['bank', 'Kho'], ['review', 'Ôn'], ['progress', 'Tiến độ'], ...(S.settings.hideAI ? [] : [['suggest', 'Gợi ý']]), ['settings', 'Cài đặt']];
    if (S.settings.hideAI && S.panelTab === 'suggest') S.panelTab = 'now';
    const body = { now: nowHtml, bank: () => bankView('panel'), review: reviewHtml, progress: () => progressBody(true), suggest: suggestHtml, settings: settingsHtml }[S.panelTab]();
    const sheet = S.sheet ? `<div class="p6-sheet p6-ctx-panel" role="dialog" aria-modal="true" aria-label="${S.sheet.kind === 'capture' ? 'Lưu nhanh' : 'Chi tiết mục'}">${S.sheet.kind === 'capture' ? captureHtml() : detailHtml(byId(S.sheet.id), 'panel')}</div>` : '';
    return `<div class="p6-frame p6-w${S.panelWidth}" style="width:${S.panelWidth}px" role="region" aria-label="Side panel LAC Copilot (mô phỏng)">
      <div class="p6-fhead">${lacArt}<div><b>LAC Copilot</b><div class="p6-small">Kho kiến thức của bạn</div></div></div>
      <div class="p6-tabs" role="tablist" aria-label="Mục của side panel" onkeydown="p6.tabKey(event)">${tabs.map(([k, l]) => `<button role="tab" id="p6-tab-${k}" aria-controls="p6-panel-body" aria-selected="${S.panelTab === k}" tabindex="${S.panelTab === k ? 0 : -1}" class="${S.panelTab === k ? 'on' : ''}" onclick="p6.tab('${k}',true)" data-tab="${k}">${l}${k === 'now' && S.summaryUnread && S.settings.summaryNotify && !S.summaryOpen ? '<span class="p6-dot" role="img" aria-label="có tóm tắt phiên mới"></span>' : ''}</button>`).join('')}</div>
      <div class="p6-fbody" id="p6-panel-body" role="tabpanel" aria-labelledby="p6-tab-${S.panelTab}">${body}</div>
      ${S.sheet ? '' : `<button class="primary p6-fab" onclick="p6.capture('nút')">＋ Lưu nhanh</button>`}${sheet}</div>`;
  }
  function panelPage() {
    return head('Side panel LAC Copilot (mô phỏng)', 'Mô phỏng extension bên cạnh trang luyện đề. Khung bên trái chỉ là minh hoạ, không phải nội dung STUDY4.') +
      `<div class="p6-sim"><div class="card p6-page"><span class="p6-tag">khung minh hoạ</span><h2 style="margin:10px 0">Trang luyện đề</h2>
        <p class="p6-small">Bấm để giả lập phiên học (prototype không đọc trang nào).</p>
        <div class="p6-row">${S.session ? `<button class="primary" onclick="p6.endSession()">Kết thúc phiên</button><span class="p6-small">● ${esc(S.session.label)}</span>` : `<button class="primary" onclick="p6.startSession()">Bắt đầu phiên minh hoạ</button>`}</div>
        <div style="margin-top:22px">${'<div class="p6-ph m"></div><div class="p6-ph"></div><div class="p6-ph s"></div>'.repeat(4)}</div></div>
      <div class="p6-frame-wrap"><div class="p6-row between p6-ctl"><span class="p6-row p6-seg" role="group" aria-label="Bề rộng side panel">${[280, 400, 600].map((w) => `<button class="${S.panelWidth === w ? 'on' : ''}" aria-pressed="${S.panelWidth === w}" onclick="p6.width(${w})">${w}px</button>`).join('')}</span><button onclick="p6.capture('giả lập phím tắt')" title="Phím tắt thật chưa được gán">Giả lập phím tắt</button></div>${panelHtml()}</div></div>`;
  }

  // ------------------------------------------------------------------ trang web (chỉ đọc — Q1)
  function dashBank() {
    return head('Kho tri thức', 'Mọi thứ bạn đã lưu. Trang này chỉ để xem — thêm, sửa và ôn trong LAC Copilot.') + `<div class="card">${bankView('dash')}</div>`;
  }
  function dashReview() {
    const due = S.items.filter(isDue).sort(byDue), todo = S.items.filter((x) => statusOf(x) === 'incomplete');
    const soon = S.items.filter((x) => complete(x) && statusOf(x) !== 'archived' && srsOf(x).due > NOW && srsOf(x).due <= NOW + 7 * DAY).sort(byDue);
    return head('Ôn tập thông minh', 'Lịch ôn của bạn. Phiên ôn chạy trong LAC Copilot; trang này chỉ để xem.') + lacPanel() +
      `<div class="grid two"><div class="card"><h2>Đến hạn hôm nay: ${due.length}</h2>${due.slice(0, 10).map((x) => `<div class="p6-row between" style="margin:6px 0"><span>${gchip(x.type)} ${esc(x.title)}</span><span class="p6-small">${STATUS_LABEL[statusOf(x)]}</span></div>`).join('') || `<p>${esc(REST_LINE)}</p>`}
        ${todo.length ? `<p class="p6-small">${todo.length} mục chờ bổ sung chưa vào lịch ôn.</p>` : ''}
        <button class="primary" style="margin-top:10px" onclick="p6.jump('review')">Mở phần Ôn trong LAC Copilot</button></div>
      <div class="card"><h2>7 ngày tới: ${soon.length}</h2>
        <table class="p6-table"><tr><th>Mục</th><th>Lần ôn tới</th></tr>${soon.slice(0, 8).map((x) => `<tr><td>${esc(x.title)}</td><td>${rel(srsOf(x).due)}</td></tr>`).join('')}</table>
        <details class="p6-more" style="margin-top:10px"><summary>Cách LAC xếp lịch</summary><p class="p6-small">"Chưa nhớ" → gặp lại sau 1 ngày; "Hơi nhớ" → khoảng cách × 1,2; "Nhớ rồi" → 1 → 3 → × hệ số dễ (bắt đầu 2,5). Ôn trên hai thiết bị thì cả hai lượt đều được tính.</p></details></div></div>
      <div class="card section"><h2>Các chế độ ôn</h2><p class="p6-small">Chế độ "Dùng thử được" chạy trong side panel của prototype. "Concept" chỉ là ý tưởng minh hoạ.</p>${modeCards(true)}</div>`;
  }
  function dashProgress() {
    return head('Tiến độ kho', 'Chỉ số mô tả từ kho của bạn — không chấm điểm, không đánh giá năng lực khi chưa đủ dữ liệu.') + progressBody(false);
  }

  // ------------------------------------------------------------------ hành động (onclick)
  const panelGo = () => (current === 'study' ? render() : goto('study'));
  window.p6 = {
    jump(k) {
      if (k === 'bank') return goto('vocab');
      if (k === 'progress') return goto('skills');
      if (k === 'capture') return openCapture('bản đồ');
      if (k === 'detail') { S.panelTab = 'bank'; S.sheet = { kind: 'detail', id: S.items[2].id }; return panelGo(); }
      if (k === 'summary') { if (!S.lastEnded) { this.startSession(true); this.endSession(true); } S.panelTab = 'now'; S.sheet = null; return panelGo(); }
      if (k === 'review') { S.panelTab = 'review'; S.sheet = null; return panelGo(); }
      if (k === 'suggest') { S.panelTab = 'suggest'; S.sheet = null; return panelGo(); }
    },
    search(ctx, v) {
      S.F[ctx].q = v; const el = document.getElementById('p6-list-' + ctx); if (el) el.innerHTML = listHtml(ctx);
      if (v.trim() && !filtered(ctx).length) lacReact('curious', 'Hmm, LAC chưa thấy mục này trong kho.');
    },
    setF(ctx, k, v) { S.F[ctx][k] = v; render(); },
    toggleF(ctx, k) { S.F[ctx][k] = !S.F[ctx][k]; render(); },
    clearF(ctx) { const adv = S.F[ctx].adv; S.F[ctx] = { ...fresh(), adv, sort: S.F[ctx].sort }; render(); },
    showTodo() { S.panelTab = 'bank'; S.F.panel = { ...fresh(), incomplete: true }; render(); },
    detail(id, ctx) {
      S.returnFocus = id;
      if (ctx === 'dash') { S.modal = id; renderModal(); return; }
      S.sheet = { kind: 'detail', id }; render();
    },
    openInPanel(id) { S.modal = null; renderModal(); S.panelTab = 'bank'; S.sheet = { kind: 'detail', id }; goto('study'); },
    close() { if (S.modal) { S.modal = null; renderModal(); } else { S.sheet = null; render(); } refocus(); },
    toggleEdit(on) {
      S.sheet.edit = on; render();
      if (on) { const inp = [...document.querySelectorAll('.p6-sheet input[data-k]')]; const f = inp.find((i) => !i.value.trim()) || inp[0]; if (f) f.focus(); }
    },
    fillNow(id) { S.sheet = { kind: 'detail', id, edit: true }; render(); const inp = [...document.querySelectorAll('.p6-sheet input[data-k]')]; const f = inp.find((i) => !i.value.trim()) || inp[0]; if (f) f.focus(); },
    saveEdit(id) {
      const it = byId(id), was = statusOf(it);
      document.querySelectorAll('.p6-sheet input[data-k]').forEach((i) => { it.fields[i.dataset.k] = i.value.trim(); });
      it.updatedAt = NOW; S.sheet.edit = false; render();
      if (was === 'incomplete' && complete(it)) { toast('Đã bổ sung — mục được đưa vào ôn'); lacReact('happy', 'Đủ rồi nè! Mục này sẽ có mặt trong lần ôn tới 🌱'); } else toast('Đã lưu thay đổi');
    },
    setStatus(id, st) { byId(id).statusSet = st || null; render(); toast(st === 'archived' ? 'Đã lưu trữ — vẫn còn trong kho' : st ? 'Đã đánh dấu đã thuộc' : 'Đã bỏ lưu trữ'); },
    askDelete(id) { S.sheet.confirmDelete = !!id; render(); },
    doDelete(id) { S.items = S.items.filter((x) => x.id !== id); S.sheet = null; render(); toast('Đã xoá mục'); },
    reviewOne(id) { const it = byId(id); if (it && complete(it)) startMode('flash', [id]); else this.fillNow(id); },
    capture(via) { openCapture(via === 'again' ? 'nút' : via); },
    captureWith(title) { openCapture('tìm kiếm', title); },
    capField(k, v) {
      S.sheet[k] = v; S.sheet.result = null;
      if (k === 'title' && !S.sheet.typeTouched) {
        const g = guessType(v);
        if (g && g !== S.sheet.type) { S.sheet.type = g; const sel = document.getElementById('p6-cap-type'); if (sel) sel.value = g; this.capLabels(); }
        const h = document.getElementById('p6-cap-guess'); if (h) h.textContent = v ? 'LAC đoán theo chữ bạn gõ — đổi nếu chưa đúng' : '';
      }
    },
    capLabels() {
      const t = S.sheet.type, a = document.getElementById('p6-cap-mlabel'), b = document.getElementById('p6-cap-tlabel');
      if (a) a.textContent = MEANING_LABEL[t] || 'Nghĩa'; if (b) b.textContent = TITLE_LABEL[t] || 'Thuật ngữ';
    },
    capType(t) { if (S.sheet.type !== t) { S.sheet.type = t; S.sheet.typeTouched = true; S.sheet.actions++; S.sheet.result = null; this.capLabels(); const h = document.getElementById('p6-cap-guess'); if (h) h.textContent = ''; } },
    capMore(open) { S.sheet.more = open; },
    capAttach(on) { S.sheet.attach = on; S.sheet.actions++; },
    submitCapture() { submitCapture(false); },
    forceSave() { S.sheet.actions++; submitCapture(true); },
    startReview(ids) { startMode('flash', ids); },
    startMode(m, ids) { startMode(m, ids); },
    backToModes() { clearTimeout(S.restTimer); S.review = idleReview(); render(); },
    flip() { S.review.flipped = !S.review.flipped; render(); },
    grade(g) { grade(g); },
    clozeType(v) { S.review.answer = v; },
    clozeSubmit() { answerCloze(); const n = document.getElementById(S.review.checked ? 'p6-cloze-go' : 'p6-cloze-in'); if (n) n.focus(); },
    fixPick(k) { answerFix(k); const n = document.getElementById('p6-fix-next'); if (n) n.focus(); },
    fixNext() { const R = S.review; if (!R.checked) return; R.i++; R.checked = null; afterStep('normal', 'Tiếp nhé!'); },
    matchPick(side, id) { matchPick(side, id); },
    endReview() { clearTimeout(S.restTimer); S.review = idleReview(); S.panelTab = 'bank'; render(); lacReact('happy', 'Đã lưu tiến độ ôn. Hẹn gặp lại nhé!'); },
    lowData(v) { S.lowData = v; render(); lacReact(v ? 'curious' : 'normal', v ? 'LAC đang làm quen với kho của bạn — học thêm ít hôm nữa là có nhận xét nhé.' : 'Cùng khám phá thêm một chút tiếng Anh nhé!'); },
    toggleTable() { S.showTable = !S.showTable; render(); },
    sugText(v) { S.suggestText = v; },
    sample() { S.suggestText = SAMPLE; render(); },
    runRules() { const v = (document.getElementById('p6-sug-text') || {}).value || S.suggestText; S.suggestText = v; if (!v.trim()) { toast('Dán hoặc gõ văn bản của bạn trước nhé'); return; } S.drafts = runRules(v); render(); if (!S.drafts.length) { toast('LAC chưa tìm thấy gợi ý nào'); lacReact('curious', 'LAC chưa thấy cụm nào quen trong đoạn này.'); } },
    sel(id, on) { const d = S.drafts.find((x) => x.id === id); if (d) { d.sel = on; render(); } },
    draftField(id, k, v) { const d = S.drafts.find((x) => x.id === id); if (d) { d[k] = v; d.edited = true; } },
    editDraft(id) { const d = S.drafts.find((x) => x.id === id); d.edit = !d.edit; render(); },
    accept(id) {
      const r = acceptDraft(S.drafts.find((x) => x.id === id)); render();
      if (r.ok) { toast(statusOf(r.item) === 'incomplete' ? 'Đã thêm vào kho · đang Chờ bổ sung nghĩa' : 'Đã thêm vào kho'); lacReact('happy', SAVED_LINE); }
      else { toast(`Không thêm: ${r.why}`); lacReact('think', 'Mục này có rồi hoặc chưa hợp lệ — LAC không thêm trùng nhé.'); }
    },
    acceptSel() {
      const sel = S.drafts.filter((d) => d.sel); let ok = 0; const skipped = [];
      for (const d of sel) { const r = acceptDraft(d); if (r.ok) ok++; else skipped.push(r.why); }
      render();
      toast(`Đã thêm ${ok} mục${skipped.length ? ` · bỏ qua ${skipped.length} (${skipped.join('; ')})` : ''}`);
      if (ok) lacReact('happy', SAVED_LINE);
    },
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
    motion() { lacToggle(); render(); },
    // QA-UX-04 — mỗi phiên minh hoạ có ID riêng.
    startSession(silent) {
      const n = ++S.sessionSeq;
      S.session = { id: uid('ses'), n, label: `Phiên minh hoạ ${n} · Part 6`, startedAt: NOW, realStart: Date.now() };
      if (!silent) { render(); lacReact('normal', 'Chúc bạn học vui! Muốn lưu gì cứ bấm Lưu nhanh nhé.', 0); }
    },
    endSession(silent) {
      if (!S.session) return;
      const e = { ...S.session, endedAt: NOW, realEnd: Date.now() };
      S.sessions.push(e); S.lastEnded = e; S.session = null; S.summaryUnread = true; S.summaryOpen = false;
      if (!silent) render();
    },
    openSummary() { S.summaryOpen = true; S.summaryUnread = false; render(); },
    closeSummary() { S.summaryOpen = false; S.summaryUnread = false; render(); },
    // Chỉ đọc, cho bộ kiểm thử: số đo Lưu nhanh và danh sách phiên (không hiện trên giao diện).
    metrics() {
      return { measures: S.measures.map((m) => ({ ...m })), sessions: S.sessions.map((s) => ({ id: s.id, label: s.label })), current: S.session && S.session.id,
        items: S.items.map((x) => ({ id: x.id, type: x.type, title: x.title, status: statusOf(x), due: isDue(x), back: backOf(x), sessionId: x.sessionId })),
        queue: S.review.queue.map((q) => ({ id: q.id, kind: q.kind })), drafts: S.drafts.map((d) => ({ title: d.title, type: d.type, ruleId: d.ruleId, sel: d.sel })) };
    },
    lint(text) { return lookForwardHits(text); },
    lines: { SAVED_LINE, BREAK_LINE, REST_LINE },
  };
  function refocus() {
    const id = S.returnFocus; S.returnFocus = null;
    const el = (id && document.querySelector(`.p6-card[data-p6-id="${id}"]`)) || document.querySelector('.p6-fab') || document.querySelector('#main h1');
    if (el) { if (!el.hasAttribute('tabindex') && el.tagName === 'H1') el.setAttribute('tabindex', '-1'); el.focus(); }
  }
  function renderModal() {
    let m = document.getElementById('p6-modal');
    if (!S.modal) { if (m) m.remove(); return; }
    if (!m) { m = document.createElement('div'); m.id = 'p6-modal'; m.className = 'p6-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', 'Chi tiết mục (chỉ xem)'); m.onclick = (e) => { if (e.target === m) window.p6.close(); }; document.body.appendChild(m); }
    m.innerHTML = `<div class="p6-dialog p6-ctx-dash">${detailHtml(byId(S.modal), 'dash')}</div>`;
    m.querySelector('button').focus();
  }

  // ------------------------------------------------------------------ bàn phím
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (S.modal || S.sheet)) { window.p6.close(); return; }
    const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '');
    const R = S.review, q = R.active && R.queue[R.i];
    if (current !== 'study' || S.panelTab !== 'review' || !q || S.sheet || typing) return;
    if (q.kind === 'flash') {
      if (e.key === ' ') { e.preventDefault(); window.p6.flip(); }
      else if (R.flipped && ['1', '2', '3'].includes(e.key)) grade({ 1: 'again', 2: 'hard', 3: 'good' }[e.key]);
    } else if (q.kind === 'fix' && !R.checked && ['1', '2'].includes(e.key)) {
      window.p6.fixPick(fixOptions(byId(q.id))[+e.key - 1][0]);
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
      if (S.sheet && S.sheet.kind === 'capture' && !S.sheet.saved && (S.sheet.focusTitle || !sig)) { S.sheet.focusTitle = false; const t = document.getElementById('p6-cap-title'); if (t) t.focus(); }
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
