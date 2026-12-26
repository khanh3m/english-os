/*
 * LAC AI Copilot — Side Panel app
 * Views: Hiện tại (Exam Mode / Review Mode / tổng quan) · Kho kiến thức · Dữ liệu · Cài đặt (+ Chẩn đoán)
 * Side panel chỉ ĐỌC qua service worker và GỬI hành động người dùng; không tự ghi IndexedDB.
 */
(function () {
  'use strict';
  const LAC = globalThis.LAC;
  const C = LAC.Constants;
  const U = LAC.Util;
  const { el, fmtTime, fmtDateTime, fmtDur, fmtNum, fmtPct, toast, send, download, patchChildren } = LAC.UI;
  const M = C.Msg;
  const MS = C.MascotState;

  const qs = new URLSearchParams(location.search);
  const S = {
    tabId: qs.has('tabId') ? Number(qs.get('tabId')) : null,
    view: 'now',
    settings: U.deepClone(C.DEFAULT_SETTINGS),
    tabView: null,
    overview: null,
    knowledge: [],
    knowledgeLoaded: false, // WP3: phân biệt "đang tải" với "kho trống"
    kf: null, // WP3: bộ lọc kho (KnowledgeSearch.normalizeFilter, không gồm từ khoá) — nạp từ chrome.storage.local khi mở panel
    kQuery: '',
    kAdv: false, // WP3: mở khung lọc nâng cao
    kDetail: null, // WP3: knowledgeId đang xem chi tiết
    qc: null, // WP3: Quick Capture { term, type, typeTouched, sense, meaning, example, attach }
    kEditing: null,
    kMerge: null, // WP2: { a, b, keepId } — hộp gộp thủ công
    noteDrafts: {},
    reviewOpen: {},
    lastRenderKey: null,
    cloud: null, // v0.3.0: trạng thái đồng bộ đám mây (không có token)
    conflicts: [],
    devices: null,
    otp: newOtp(),
    cloudForm: false,
    cloudDraft: null, // { url, key } đang gõ, chưa lưu — CHỈ trong bộ nhớ của panel, không ghi storage/log
    account: undefined, // userId của tài khoản đang hiển thị (undefined = chưa biết) — xem syncAccount()
    ui: newUi(),
    reviewDrafts: {}, // câu cần ôn đang sửa, chưa lưu xong
    manualDrafts: {}, // kết quả tự nhập đang gõ
    kRev: 0, // tăng khi nội dung kho đổi
  };

  // ------------------------------------------------------------------ trạng thái giao diện CHƯA LƯU (CX-FS-01, CX-FS-02)
  // load() nền (STATE_CHANGED, tabs.onUpdated, chu kỳ 15 giây) dựng lại view bất kỳ lúc nào, kể cả khi không ô nào có tiêu điểm. Quy tắc:
  //  1. mọi lựa chọn/nội dung người dùng đang soạn nằm trong S (ghi ngay ở sự kiện input/change), DOM chỉ là hình chiếu của S;
  //  2. handler đọc S lúc bấm, không đọc biến của lần vẽ cũ;
  //  3. view được cập nhật bằng paint() → thẻ không đổi giữ nguyên đối tượng DOM (tiêu điểm, con trỏ, nút đang bấm).
  function newOtp() {
    return { email: '', sent: false, busy: false, code: '', label: '' };
  }
  function newUi() {
    return { includeTestData: true, json: null, ack: false, diag: null, health: null, open: {} };
  }
  /** Thuộc tính cho <details>: nhớ trạng thái mở/đóng qua các lần vẽ. */
  const keepOpen = (key) => ({ open: !!S.ui.open[key], ontoggle: (e) => (S.ui.open[key] = e.target.open) });
  /**
   * Đổi tài khoản / đăng xuất → bỏ mọi trạng thái giao diện của tài khoản trước. Phiên hết hạn (reauth) vẫn là người đó → giữ.
   * Nội dung học tập đang soạn (ghi chú, form Kho) thuộc về MÁY, không thuộc tài khoản → không đụng tới.
   */
  function syncAccount(status) {
    if (!status || status.state === 'reauth') return;
    const now = status.signedIn ? status.userId || status.emailMasked || '?' : null;
    const prev = S.account;
    S.account = now;
    if (prev === undefined || prev === now) return;
    S.cloudDraft = null;
    S.cloudForm = false;
    S.otp = newOtp();
    S.devices = null;
    S.conflicts = [];
    if (prev === null) return; // đăng nhập lần đầu: chưa có tài khoản cũ → giữ lựa chọn ở tab Dữ liệu
    S.ui = newUi();
    if (S.kdel) Object.assign(S.kdel, { open: false, types: [], from: '', to: '', scope: 'device', out: '' });
  }
  /** Cập nhật một view: chỉ thay thẻ đổi nội dung; nếu thẻ chứa ô đang có tiêu điểm phải thay thì trả tiêu điểm + vùng chọn về ô cùng id. */
  function paint(root, nodes) {
    const act = document.activeElement;
    let keep = null;
    if (act && act.id && root.contains(act)) {
      keep = { id: act.id, s: null, e: null };
      try {
        keep.s = act.selectionStart;
        keep.e = act.selectionEnd;
      } catch (_) {
        /* ô không hỗ trợ chọn chữ */
      }
    }
    patchChildren(root, nodes);
    if (!keep) return;
    const again = document.getElementById(keep.id);
    if (!again || document.activeElement === again) return;
    again.focus();
    try {
      if (keep.s != null) again.setSelectionRange(keep.s, keep.e);
    } catch (_) {
      /* ô không hỗ trợ chọn chữ */
    }
  }

  // ------------------------------------------------------------------ mascot
  const mascotBox = document.getElementById('mascot');
  mascotBox.innerHTML = `<style>${LAC.LacArt.css}</style>${LAC.LacArt.svg}`; // nội dung tĩnh của extension
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const anim = new LAC.LacAnimationController(mascotBox.querySelector('svg'), { reducedMotion: reduced });

  // ------------------------------------------------------------------ theme
  function applyTheme() {
    const t = S.settings.theme || 'auto';
    const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    // WP3 (C-08): "Ẩn mọi tính năng AI và gợi ý" — CSS ẩn mọi phần tử [data-ai-feature]; nhãn 🔧 nguồn gốc vẫn hiện.
    if (S.settings && S.settings.hideAiFeatures) document.documentElement.dataset.hideAi = '1';
    else delete document.documentElement.dataset.hideAi;
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  // WP3: nút "＋ Lưu nhanh" ở header — mở Quick Capture từ mọi tab.
  document.getElementById('qcBtn').addEventListener('click', () => openQuickCapture());
  document.getElementById('themeBtn').addEventListener('click', async () => {
    const cur = document.documentElement.dataset.theme;
    await updateSettings({ theme: cur === 'dark' ? 'light' : 'dark' });
  });

  async function updateSettings(patch) {
    const r = await send({ type: M.UPDATE_SETTINGS, patch });
    if (r.ok) {
      S.settings = r.settings;
      applyTheme();
      anim.setMotionPref(S.settings.mascot.motion);
    } else toast('Không lưu được cài đặt');
    return r;
  }

  // ------------------------------------------------------------------ tabs
  // Một nguồn sự thật duy nhất: S.view. applyView() đặt trạng thái active/aria-selected của thanh tab và thuộc tính
  // hidden của các section. Được gọi khi bấm tab VÀ ở mỗi lần render() (kể cả do làm mới nền), nên tại mọi thời điểm
  // chỉ đúng một section .view hiển thị. CSS `[hidden] { display: none !important; }` đảm bảo hidden không bị
  // `.view { display: grid }` ghi đè (lỗi v0.1.0).
  const VIEWS = ['now', 'knowledge', 'review', 'data', 'settings'];
  function applyView() {
    if (!VIEWS.includes(S.view)) S.view = 'now';
    for (const x of document.querySelectorAll('.tab')) {
      const on = x.dataset.view === S.view;
      x.classList.toggle('active', on);
      x.setAttribute('aria-selected', String(on));
    }
    for (const v of document.querySelectorAll('.view[data-view]')) v.hidden = v.dataset.view !== S.view;
  }
  for (const b of document.querySelectorAll('.tab')) {
    b.addEventListener('click', () => {
      if (S.view === 'data' && b.dataset.view !== 'data') S.ui.json = null; // rời tab → bỏ bản xem JSON (có thể rất lớn và đã cũ)
      S.view = b.dataset.view;
      applyView(); // phản hồi ngay, đồng bộ, trước mọi thao tác bất đồng bộ
      render();
      // Kho kiến thức chỉ được tải khi mở tab → tải lại để không hiển thị danh sách rỗng/cũ sau khi chuyển tab.
      if (S.view === 'review') rvTab.show().catch(() => {});
      if (S.view === 'knowledge') {
        loadKnowledge()
          .then(() => S.view === 'knowledge' && render())
          .catch(() => {});
      }
    });
  }

  // ------------------------------------------------------------------ data loading
  async function resolveTabId() {
    if (qs.has('tabId')) return S.tabId;
    try {
      const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
      return t ? t.id : null;
    } catch (_) {
      return null;
    }
  }

  async function load() {
    S.tabId = await resolveTabId();
    const [tv, ov, cs] = await Promise.all([send({ type: M.GET_TAB_VIEW, tabId: S.tabId }), send({ type: M.GET_OVERVIEW }), send({ type: M.CLOUD_STATUS })]);
    if (tv.ok) S.tabView = tv.view;
    if (cs && cs.ok) {
      S.cloud = cs.status;
      syncAccount(S.cloud);
    }
    if (S.view === 'data' && S.cloud && S.cloud.conflicts > 0) {
      const c = await send({ type: M.CLOUD_CONFLICTS });
      S.conflicts = c.ok ? c.items : [];
    } else if (!S.cloud || !S.cloud.conflicts) S.conflicts = [];
    if (ov.ok) {
      S.overview = ov.overview;
      S.settings = ov.overview.settings;
    }
    if (S.view === 'knowledge') await loadKnowledge();
    await sumView.load().catch(() => {}); // WP6: tổng kết phiên (chỉ đọc, tính lại từ dữ liệu gốc)
    applyTheme();
    render();
    if (S.view === 'review' && reviewMounted) rvTab.refreshIdle();
  }

  async function loadKnowledge() {
    const r = await send({ type: M.LIST_KNOWLEDGE });
    if (r.ok) {
      const sig = JSON.stringify(r.items);
      if (sig !== S.kSig) {
        S.kSig = sig;
        S.kRev++; // danh sách/chi tiết/hộp gộp mang data-rev → dựng lại khi BẤT KỲ trường nào đổi, kể cả trường không hiển thị
        S.knowledge = r.items;
      }
      S.knowledgeLoaded = true;
    }
    await sgView.load().catch(() => {});
  }

  // WP3: lệnh bàn phím "quick-capture" để lại cờ trong storage.session → mở "Lưu nhanh" (cờ cũ hơn 15 giây bị bỏ qua).
  async function consumeQuickCaptureFlag() {
    try {
      const area = chrome.storage && chrome.storage.session;
      if (!area) return;
      const o = await area.get(C.QUICK_CAPTURE_FLAG);
      const at = o && o[C.QUICK_CAPTURE_FLAG];
      if (!at) return;
      await area.remove(C.QUICK_CAPTURE_FLAG);
      if (Date.now() - at < 15000) openQuickCapture();
    } catch (_) {
      /* không có storage.session → bỏ qua */
    }
  }
  if (chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => area === 'session' && changes[C.QUICK_CAPTURE_FLAG] && changes[C.QUICK_CAPTURE_FLAG].newValue && consumeQuickCaptureFlag());
  }

  const reload = U.debounce(() => load().catch(() => {}), 250);
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === M.STATE_CHANGED && (msg.tabId == null || msg.tabId === S.tabId)) reload();
  });
  if (chrome.tabs && chrome.tabs.onActivated) chrome.tabs.onActivated.addListener(() => !qs.has('tabId') && reload());
  if (chrome.tabs && chrome.tabs.onUpdated) chrome.tabs.onUpdated.addListener((id, info) => id === S.tabId && info.status === 'complete' && reload());
  setInterval(() => document.visibilityState === 'visible' && reload(), 15000);

  // ------------------------------------------------------------------ header / consent
  function renderHeader() {
    const chip = document.getElementById('statusChip');
    const s = S.settings;
    if (!s.consentGiven) {
      chip.className = 'chip sun';
      chip.textContent = 'Chưa bật theo dõi';
    } else if (s.trackingPaused) {
      chip.className = 'chip paused';
      chip.textContent = 'Đang tạm dừng';
    } else {
      chip.className = 'chip ok';
      chip.textContent = cloudActive() ? 'Đang đồng hành' : 'Đang đồng hành · lưu cục bộ';
    }
    renderSyncChip();
    const consent = document.getElementById('consent');
    consent.hidden = !!s.consentGiven;
    if (!s.consentGiven) {
      consent.replaceChildren(
        el('div', { class: 'card-head' }, el('h2', { text: 'Chào bạn, mình là LAC 👋' })),
        el('p', { text: 'LAC đồng hành khi bạn luyện đề trên STUDY4: ghi lại thời gian học, tiến độ và giúp bạn tự tổng kết lỗi sai.' }),
        el(
          'ul',
          {},
          el('li', { text: 'Chỉ lưu trên máy của bạn. Không gửi dữ liệu ra ngoài.' }),
          el('li', { text: 'Không đọc cookie, mật khẩu, token hay thông tin tài khoản.' }),
          el('li', { text: 'Không đọc nội dung câu hỏi, đáp án, lời giải. Không gợi ý đáp án.' }),
          el('li', { text: 'Không tự bấm, không tự chọn đáp án, không tự nộp bài.' }),
          el('li', { text: 'Bạn có thể tạm dừng, xem, xuất và xoá dữ liệu bất cứ lúc nào.' })
        ),
        el(
          'div',
          { class: 'row' },
          el('button', {
            class: 'btn primary',
            text: 'Bắt đầu đồng hành',
            onclick: async () => {
              await updateSettings({ consentGiven: true, trackingPaused: false });
              anim.react(MS.CELEBRATE);
              toast('Đã bật. Hãy mở (hoặc tải lại) trang đề STUDY4.');
              load();
            },
          }),
          el('span', { class: 'muted', text: 'Trang đang mở cần tải lại để bắt đầu theo dõi.' })
        )
      );
    }
  }

  // ------------------------------------------------------------------ v0.3.0 — đồng bộ đám mây
  // Màu chip: chỉ "Đã đồng bộ" mới xanh — không bao giờ xanh chỉ vì đã đăng nhập.
  const SYNC_CHIP_CLASS = {
    local_only: 'chip', signed_out: 'chip', connecting: 'chip blue', syncing: 'chip blue', synced: 'chip ok', offline: 'chip paused',
    pending: 'chip sun', conflict: 'chip warn', paused: 'chip paused', reauth: 'chip warn',
  };
  function cloudActive() {
    return !!(S.cloud && S.cloud.configured && S.cloud.state !== 'local_only' && S.cloud.state !== 'signed_out');
  }
  function renderSyncChip() {
    const chip = document.getElementById('syncChip');
    if (!chip) return;
    const c = S.cloud;
    if (!c || !c.configured) {
      chip.hidden = true;
      return;
    }
    chip.hidden = false;
    chip.className = SYNC_CHIP_CLASS[c.state] || 'chip';
    chip.textContent = c.label;
    chip.title = 'Trạng thái đồng bộ đám mây — xem Cài đặt › Đồng bộ đám mây';
    chip.setAttribute('data-sync-state', c.state);
  }
  async function cloudCall(msg, okText) {
    const r = await send(msg);
    if (!r.ok) toast(r.message || 'Không thực hiện được', 4500);
    else if (okText) toast(okText);
    await load();
    return r;
  }
  function fmtAgo(t) {
    return t ? fmtDateTime(t) : '—';
  }

  function cloudCard() {
    const c = S.cloud || { configured: false };
    const sw = (checked, label, desc, onchange, disabled) =>
      el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked, disabled, onchange }), el('span', {}, el('div', { text: label }), desc ? el('div', { class: 'muted small', text: desc }) : null));
    const head = el('div', { class: 'card-head' }, el('h2', { text: 'Đồng bộ đám mây (ENGLISH OS)' }), c.configured ? el('span', { class: SYNC_CHIP_CLASS[c.state] || 'chip', id: 'cloud-state', text: c.label }) : null);
    const intro = el('p', { class: 'muted small', text: 'Mặc định TẮT. Khi bạn đăng nhập ENGLISH OS và bật đồng bộ, dữ liệu học tập (thời gian, phiên, kết quả tổng hợp, ghi chú, kho kiến thức — không có nội dung câu hỏi/đáp án, không có thông tin STUDY4) được gửi tới máy chủ ENGLISH OS của bạn. Có thể tắt bất cứ lúc nào; dữ liệu trên máy luôn được giữ.' });
    const parts = [head, intro];

    if (!c.configured || S.cloudForm) {
      const D = S.cloudDraft || {};
      const draft = (k) => (e) => (S.cloudDraft = { ...(S.cloudDraft || {}), [k]: e.target.value });
      const url = el('input', { type: 'url', placeholder: 'https://<mã-dự-án>.supabase.co', value: D.url != null ? D.url : c.supabaseUrl || '', 'aria-label': 'Địa chỉ máy chủ', id: 'cloud-url', oninput: draft('url') });
      const key = el('input', { type: 'text', placeholder: 'Khoá publishable (sb_publishable_…)', 'aria-label': 'Khoá publishable', id: 'cloud-key', autocomplete: 'off', value: D.key || '', oninput: draft('key') });
      parts.push(
        el('label', { class: 'field' }, 'Địa chỉ máy chủ', url),
        el('label', { class: 'field' }, 'Khoá publishable (công khai theo thiết kế)', key),
        el('p', { class: 'muted small', text: 'KHÔNG dán khoá bí mật, service-role, mật khẩu database hay access token vào đây — extension sẽ từ chối.' }),
        el('div', { class: 'row' }, el('button', {
          class: 'btn primary',
          id: 'cloud-save',
          text: 'Lưu & cấp quyền truy cập máy chủ',
          onclick: () => {
            const u = String(url.value || '').trim().replace(/\/+$/, '');
            const publishableKey = key.value;
            // Phải gọi permissions.request NGAY trong thao tác người dùng (không await trước đó).
            const ask = chrome.permissions && chrome.permissions.request ? chrome.permissions.request({ origins: [u + '/*'] }).catch(() => false) : Promise.resolve(false);
            ask.then(async (granted) => {
              if (!granted) return toast('Chưa cấp quyền truy cập máy chủ — đồng bộ vẫn tắt.', 4000);
              const r = await send({ type: M.CLOUD_CONFIGURE, supabaseUrl: u, publishableKey });
              if (r.ok) {
                S.cloudForm = false;
                S.cloudDraft = null;
                S.otp = newOtp();
                toast('Đã lưu cấu hình máy chủ');
              } else {
                // Lưu lỗi: giữ địa chỉ để sửa; khoá bị từ chối có thể là khoá bí mật dán nhầm → không giữ lại.
                S.cloudDraft = { url: u, key: '' };
                toast(r.message || 'Không thực hiện được', 4500);
              }
              await load();
              render();
            });
          },
        }), el('button', { class: 'btn', id: 'cloud-cancel', text: 'Huỷ', onclick: () => ((S.cloudForm = false), (S.cloudDraft = null), render()) }))
      );
      return el('div', { class: 'card', id: 'cloud-card' }, parts);
    }

    if (!c.permission) {
      parts.push(el('p', { class: 'small', text: 'Extension chưa có quyền truy cập máy chủ đã cấu hình.' }), el('button', {
        class: 'btn primary',
        text: 'Cấp quyền truy cập máy chủ',
        onclick: () => {
          chrome.permissions.request({ origins: [S.cloud.supabaseUrl + '/*'] }).then(() => load(), () => load());
        },
      }));
    }

    if (!c.signedIn) {
      if (c.state === 'reauth') parts.push(el('p', { class: 'small warn-text', text: 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Dữ liệu trên máy vẫn được giữ; hãy đăng nhập lại để đồng bộ tiếp.' }));
      const email = el('input', { type: 'email', placeholder: 'email@example.com', value: S.otp.email, 'aria-label': 'Email', id: 'cloud-email', autocomplete: 'email', oninput: (e) => (S.otp.email = e.target.value) });
      parts.push(el('label', { class: 'field' }, 'Email tài khoản ENGLISH OS (không phải tài khoản STUDY4)', email));
      if (!S.otp.sent) {
        parts.push(el('button', {
          class: 'btn primary',
          id: 'cloud-send-otp',
          text: 'Gửi mã đăng nhập',
          disabled: S.otp.busy,
          onclick: async () => {
            const o = S.otp;
            o.email = email.value;
            o.busy = true;
            const r = await send({ type: M.CLOUD_REQUEST_OTP, email: o.email });
            o.busy = false;
            if (r.ok) {
              o.sent = true;
              toast('Đã gửi mã 6 số tới ' + r.emailMasked, 4000);
            } else toast(r.message || 'Không gửi được mã', 4500);
            render();
          },
        }));
      } else {
        const code = el('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6 chữ số', 'aria-label': 'Mã xác nhận', id: 'cloud-otp', autocomplete: 'one-time-code', value: S.otp.code, oninput: (e) => (S.otp.code = e.target.value) });
        const label = el('input', { type: 'text', maxlength: '60', placeholder: 'Ví dụ: Máy ở nhà', 'aria-label': 'Tên thiết bị', id: 'cloud-device-label', value: S.otp.label, oninput: (e) => (S.otp.label = e.target.value) });
        parts.push(
          el('label', { class: 'field' }, 'Mã xác nhận trong email', code),
          el('label', { class: 'field' }, 'Tên thiết bị (để bạn nhận ra; không dùng số serial/MAC)', label),
          el('div', { class: 'row' }, el('button', {
            class: 'btn primary',
            id: 'cloud-verify',
            text: 'Đăng nhập',
            onclick: async () => {
              const r = await send({ type: M.CLOUD_VERIFY_OTP, email: S.otp.email, code: code.value, deviceLabel: label.value });
              if (r.ok) {
                S.otp = newOtp();
                toast('Đã đăng nhập ' + r.emailMasked + '. Đồng bộ vẫn TẮT cho tới khi bạn bật.', 4500);
              } else toast(r.message || 'Không đăng nhập được', 4500);
              load();
            },
          }), el('button', { class: 'btn', text: 'Nhập lại email', onclick: () => ((S.otp.sent = false), (S.otp.code = ''), render()) }))
        );
      }
      parts.push(el('button', { class: 'btn small', text: 'Đổi máy chủ', onclick: () => ((S.cloudForm = true), (S.cloudDraft = null), render()) }));
      return el('div', { class: 'card', id: 'cloud-card' }, parts);
    }

    const a = c.account || { consent: {} };
    const p = c.pending || {};
    if (c.notice && c.notice.kind === 'server_data_deleted') {
      parts.push(el('div', { class: 'warn-box small', id: 'cloud-notice' }, el('p', { text: `Dữ liệu học tập trên máy chủ đã được xoá toàn bộ (${fmtAgo(c.notice.clearedAt || c.notice.at)}). Dữ liệu cũ trên máy này được GIỮ nhưng sẽ không tự gửi lại; chỉ dữ liệu mới được đồng bộ.` }), el('button', { class: 'btn small', text: 'Đã hiểu', onclick: () => cloudCall({ type: M.CLOUD_DISMISS_NOTICE }) })));
    }
    // WP4: máy chủ khuyến nghị phiên bản extension mới hơn (chỉ thông báo; không tự cập nhật).
    if (a.upgrade && a.upgrade.recommended) parts.push(el('p', { class: 'small warn-text', id: 'cloud-upgrade', text: `Máy chủ khuyến nghị cập nhật LAC Copilot lên phiên bản ${a.upgrade.version} trở lên. Đồng bộ vẫn hoạt động với phiên bản hiện tại.` }));
    // C-12 (PO 2026-12-20): mục kiến thức bị xoá ở thiết bị khác được xoá theo trên máy này — báo cho người dùng biết.
    if (c.remoteKnowledgeDeletes) {
      parts.push(el('div', { class: 'card soft small', id: 'cloud-remote-deletes', role: 'status' }, el('p', { text: `${c.remoteKnowledgeDeletes.count} mục kiến thức đã được xoá trên máy này vì bạn đã xoá chúng ở thiết bị khác (gần nhất ${fmtAgo(c.remoteKnowledgeDeletes.at)}).` }), el('button', { class: 'btn small', text: 'Đã hiểu', onclick: () => cloudCall({ type: M.CLOUD_DISMISS_NOTICE, kind: 'remote_knowledge_deletes' }) })));
    }
    if (a.deviceRevoked) parts.push(el('p', { class: 'small warn-text', text: 'Thiết bị này đã bị thu hồi quyền đồng bộ. Dữ liệu trên máy vẫn được giữ nguyên. Đăng xuất rồi đăng nhập lại để đăng ký thiết bị mới.' }));
    parts.push(
      el('dl', { class: 'kv' },
        el('dt', { text: 'Tài khoản' }), el('dd', { text: c.emailMasked || '—' }),
        el('dt', { text: 'Thiết bị' }), el('dd', { text: a.deviceLabel || '—' }),
        el('dt', { text: 'Lần đồng bộ gần nhất' }), el('dd', { id: 'cloud-last', text: c.lastRun ? `${fmtAgo(c.lastRun.finishedAt || c.lastRun.at)}${c.lastRun.error ? ' · ' + c.lastRun.error.message : ''}` : 'Chưa đồng bộ' }),
        el('dt', { text: 'Chờ đồng bộ' }), el('dd', { id: 'cloud-pending', text: `${p.events || 0} sự kiện · ${p.entities || 0} bản ghi${p.reviews ? ` · ${p.reviews} lượt ôn` : ''}${p.deletes ? ` · ${p.deletes} lệnh xoá` : ''}` }),
        el('dt', { text: 'Chỉ trên máy' }), el('dd', { text: `${p.localOnly || 0} sự kiện (lịch sử trước khi bật / ngoài phạm vi)` }),
        p.dead ? el('dt', { text: 'Lỗi vĩnh viễn' }) : null, p.dead ? el('dd', {}, `${p.dead} sự kiện `, el('button', { class: 'btn small', text: 'Thử lại', onclick: () => cloudCall({ type: M.CLOUD_RETRY_DEAD }, 'Đã đưa lại vào hàng đợi') })) : null
      ),
      sw(!!a.consent.activity, 'Đồng bộ hoạt động học tập', 'Phiên học, thời gian, sự kiện tiến độ, kết quả tổng hợp.', (e) => cloudCall({ type: M.CLOUD_SET_CONSENT, scope: 'activity', granted: e.target.checked }, e.target.checked ? 'Đã bật đồng bộ hoạt động' : 'Đã tắt — dừng gửi ngay')),
      sw(!!a.consent.knowledge, 'Đồng bộ ghi chú & kho kiến thức', 'Ghi chú bạn tự viết, câu cần ôn, kho kiến thức (đồng bộ hai chiều giữa các thiết bị).', (e) => cloudCall({ type: M.CLOUD_SET_CONSENT, scope: 'knowledge', granted: e.target.checked }, e.target.checked ? 'Đã bật đồng bộ kiến thức' : 'Đã tắt — dừng gửi ngay')),
      sw(!!a.includeHistory, 'Đưa cả lịch sử trên máy lên', 'Mặc định chỉ dữ liệu tạo SAU khi bật đồng bộ. Bật mục này để gửi cả dữ liệu cũ trên máy (không bao giờ gồm dữ liệu của tài khoản khác).', (e) => cloudCall({ type: M.CLOUD_SET_OPTIONS, includeHistory: e.target.checked })),
      sw(!!a.paused, 'Tạm dừng đồng bộ', 'Giữ đăng nhập nhưng không gửi/nhận gì.', (e) => cloudCall({ type: M.CLOUD_SET_OPTIONS, paused: e.target.checked })),
      el('div', { class: 'row', style: 'margin-top:6px' },
        el('button', { class: 'btn primary', id: 'cloud-sync-now', text: 'Đồng bộ ngay', onclick: () => cloudCall({ type: M.CLOUD_SYNC_NOW }) }),
        el('button', { class: 'btn', id: 'cloud-sign-out', text: 'Đăng xuất', onclick: () => cloudCall({ type: M.CLOUD_SIGN_OUT }, 'Đã đăng xuất. Dữ liệu trên máy vẫn được giữ.') })
      )
    );

    const devBox = el('div', { id: 'cloud-devices' });
    if (S.devices) {
      devBox.append(el('table', { class: 't' }, el('tbody', {}, S.devices.map((d) => el('tr', { 'data-device': d.deviceId },
        el('td', {}, el('div', { text: d.label + (d.deviceId === a.deviceId ? ' (máy này)' : '') }), el('div', { class: 'muted small', text: `${d.revokedAt ? 'đã thu hồi' : 'hoạt động'} · gần nhất ${fmtAgo(d.lastSeenAt && Date.parse(d.lastSeenAt))}` })),
        el('td', {}, d.revokedAt ? null : el('button', { class: 'btn small', text: 'Thu hồi', onclick: async () => {
          if (!confirm(`Thu hồi thiết bị "${d.label}"? Thiết bị đó sẽ dừng đồng bộ; dữ liệu đã có trên máy chủ giữ nguyên.`)) return;
          await cloudCall({ type: M.CLOUD_REVOKE_DEVICE, deviceId: d.deviceId }, 'Đã thu hồi');
          S.devices = null;
          render();
        } }))
      )))));
    }
    const exp = c.exportJob;
    parts.push(el('details', { class: 'privacy', id: 'cloud-privacy', ...keepOpen('cloud') }, el('summary', { text: 'Thiết bị, xuất & xoá dữ liệu trên máy chủ' }),
      el('div', { class: 'row' }, el('button', { class: 'btn small', text: 'Xem thiết bị', onclick: async () => {
        const r = await send({ type: M.CLOUD_DEVICES });
        if (!r.ok) return toast(r.message || 'Không tải được', 4000);
        S.devices = r.items;
        render();
      } })),
      devBox,
      el('h3', { text: 'Xuất dữ liệu đám mây' }),
      el('p', { class: 'muted small', text: 'Khác với "Xuất JSON" (sao lưu dữ liệu trên máy): đây là bản sao toàn bộ dữ liệu của bạn trên máy chủ, tải theo từng trang và tiếp tục được nếu bị gián đoạn.' }),
      el('div', { class: 'row' },
        el('button', { class: 'btn small', id: 'cloud-export', text: exp && exp.status === 'running' ? `Đang xuất… ${exp.progress ? exp.progress.rows + ' dòng' : ''}` : 'Bắt đầu xuất', disabled: exp && exp.status === 'running', onclick: () => cloudCall({ type: M.CLOUD_EXPORT_START }, 'Đang xuất trong nền') }),
        exp && exp.status === 'done' ? el('button', { class: 'btn small primary', text: 'Tải file', onclick: async () => {
          const r = await send({ type: M.CLOUD_EXPORT_GET });
          if (!r.ok || !r.bundle) return toast('Chưa có bản xuất');
          download('english-os-cloud-export.json', JSON.stringify(r.bundle, null, 2));
        } }) : null,
        exp ? el('button', { class: 'btn small', text: 'Xoá bản xuất trên máy', onclick: () => cloudCall({ type: M.CLOUD_EXPORT_CLEAR }) }) : null
      ),
      exp && exp.error ? el('p', { class: 'small warn-text', text: exp.error.message }) : null,
      el('h3', { text: 'Xoá dữ liệu trên máy chủ' }),
      el('p', { class: 'muted small', text: 'Xoá toàn bộ dữ liệu học tập của bạn trên máy chủ (giữ tài khoản). KHÔNG xoá dữ liệu trên máy này. Các thiết bị khác sẽ dừng lại và xác nhận trước khi đồng bộ tiếp; dữ liệu đã xoá không tự quay lại. Xoá tài khoản là thao tác riêng (do quản trị máy chủ bật).' }),
      el('button', { class: 'btn danger small', id: 'cloud-delete-all', text: 'Xoá toàn bộ dữ liệu trên máy chủ', onclick: async () => {
        const ans = prompt('Gõ XOA MAY CHU để xác nhận xoá toàn bộ dữ liệu học tập trên máy chủ (dữ liệu trên máy này giữ nguyên):');
        if (ans !== 'XOA MAY CHU') return toast('Đã huỷ');
        await cloudCall({ type: M.CLOUD_DELETE_SERVER_ALL, confirm: 'DELETE_ALL_MY_LEARNING_DATA' }, 'Đã xoá dữ liệu trên máy chủ');
      } })
    ));
    return el('div', { class: 'card', id: 'cloud-card' }, parts);
  }

  const CONFLICT_LABEL = {
    revision_required: 'Bản này đã có trên máy chủ (từ thiết bị khác) với nội dung khác',
    revision_conflict: 'Bản trên máy chủ đã được sửa ở thiết bị khác trong khi bạn cũng sửa',
    remote_changed: 'Bản trên máy chủ đã được sửa ở thiết bị khác trong khi bạn cũng sửa',
    stale_snapshot: 'Bản trên máy cũ hơn bản trên máy chủ',
    status_regression: 'Trạng thái trên máy lùi so với máy chủ',
    duplicate_knowledge: 'Trùng một mục kiến thức đã có trên máy chủ',
    deleted_on_server: 'Bản này đã bị xoá trên máy chủ',
  };
  const TYPE_LABEL = { note: 'Ghi chú', review_item: 'Câu cần ôn', knowledge: 'Kiến thức', session: 'Phiên học', result: 'Kết quả' };
  function entityText(type, r) {
    if (!r) return '(không có)';
    if (type === 'note') return r.text || '';
    if (type === 'review_item') return [r.questionNumber != null ? 'Câu ' + r.questionNumber : null, r.errorCategory, r.status, r.note].filter(Boolean).join(' · ');
    if (type === 'knowledge') return [r.title, r.note, (r.tags || []).join(', ')].filter(Boolean).join(' · ');
    return r.testTitle || r.testId || '';
  }

  /** v0.3.0 — xung đột cần người dùng chọn (không bao giờ tự ghi đè). */
  function conflictsCard() {
    if (!S.conflicts || !S.conflicts.length) return null;
    const act = (id, choice, merged) => cloudCall({ type: M.CLOUD_RESOLVE_CONFLICT, id, choice, merged }, 'Đã xử lý');
    return el('div', { class: 'card warn-box', id: 'conflicts-card' },
      el('h2', { text: `Cần xử lý xung đột (${S.conflicts.length})` }),
      el('p', { class: 'muted small', text: 'LAC không tự chọn bản nào thắng. Chọn cách xử lý cho từng mục; các mục khác vẫn đồng bộ bình thường.' }),
      S.conflicts.map((c) => el('div', { class: 'conflict', 'data-conflict': c.id },
        el('div', { class: 'small' }, el('b', { text: TYPE_LABEL[c.type] || c.type }), ' — ', CONFLICT_LABEL[c.reason] || c.reason),
        el('div', { class: 'muted small', text: 'Trên máy này: ' + entityText(c.type, c.local) }),
        c.server ? el('div', { class: 'muted small', text: 'Trên máy chủ: ' + entityText(c.type, c.server) }) : null,
        c.reason === 'deleted_on_server'
          ? el('div', { class: 'row' },
              el('button', { class: 'btn small', text: 'Xoá trên máy này', onclick: () => act(c.id, 'delete_local') }),
              el('button', { class: 'btn small', text: 'Giữ chỉ trên máy này', onclick: () => act(c.id, 'keep_local') }))
          : el('div', { class: 'row' },
              el('button', { class: 'btn small', text: 'Giữ bản trên máy', onclick: () => act(c.id, 'local') }),
              el('button', { class: 'btn small', text: 'Dùng bản máy chủ', onclick: () => act(c.id, 'server') }),
              ['note', 'review_item', 'knowledge'].includes(c.type) && c.local && c.server
                ? el('button', { class: 'btn small', text: 'Gộp cả hai', onclick: () => {
                    const cur = S.conflicts.find((x) => x.id === c.id) || c;
                    const merged = mergeSuggestion(cur.type, cur.local, cur.server);
                    if (!confirm('Gộp thành:\n\n' + entityText(c.type, merged) + '\n\nDùng bản gộp này?')) return;
                    act(c.id, 'merge', merged);
                  } })
                : null)
      ))
    );
  }
  function mergeSuggestion(type, local, server) {
    const join = (a, b) => (a && b && a !== b ? `${a}\n---\n${b}` : a || b || '');
    if (type === 'note') return { ...server, ...local, text: join(local.text, server.text) };
    if (type === 'review_item') return { ...server, ...local, note: join(local.note, server.note) || null };
    return { ...server, ...local, note: join(local.note, server.note) || null, tags: [...new Set([...(local.tags || []), ...(server.tags || [])])].slice(0, 20) };
  }

  // ------------------------------------------------------------------ NOW view
  const PAGE_LABEL = {
    HOME: 'Trang chủ STUDY4',
    TEST_LIST: 'Danh sách đề',
    TEST_INFO: 'Thông tin đề',
    ANALYTICS: 'Thống kê STUDY4',
    AUTH: 'Trang đăng nhập',
    ERROR: 'Trang lỗi',
    UNKNOWN: 'Trang chưa nhận diện',
    EXAM_RETAKE: 'Làm lại câu sai (chưa hỗ trợ)',
    REVIEW_EMBED: 'Chi tiết câu hỏi',
  };

  function liveTime(session) {
    if (!session || !session.time) return null;
    const t = { ...session.time };
    if (session.status === 'ACTIVE' && S.tabView && S.tabView.tab && S.tabView.tab.sessionId === session.sessionId) {
      const insts = Object.values(session.instances || {}).filter((i) => !i.endedAt && i.time);
      const latest = insts.sort((a, b) => (b.time.measuredUntil || 0) - (a.time.measuredUntil || 0))[0];
      if (latest && Date.now() - latest.lastSeenAt < 60000) {
        const extra = Math.max(0, Math.min(60000, Date.now() - (latest.time.measuredUntil || Date.now())));
        t.visibleMs += extra;
        t.wallClockMs += extra;
      }
    }
    return t;
  }

  /**
   * v0.2.0: tách rõ số ĐO TRỰC TIẾP (đồng hồ + trạng thái hiển thị của trang) và số ƯỚC TÍNH (suy từ tương tác/audio).
   * Tổng không trùng lặp theo ngày nằm ở thẻ "Hôm nay".
   */
  function timeCard(session, title) {
    const t = liveTime(session);
    if (!t) return null;
    const quietMin = Math.round((S.settings.time.quietGraceSec || 300) / 60);
    const row = (label, ms, hint) => [el('dt', { text: label, title: hint || '' }), el('dd', { text: fmtDur(ms || 0) })];
    return el(
      'div',
      { class: 'card time-card' },
      el('div', { class: 'card-head' }, el('h3', { text: title || 'Thời gian học' }), el('span', { class: 'chip', text: 'đo + ước tính' })),
      el(
        'div',
        { class: 'grid2' },
        el('div', { class: 'stat' }, el('b', { 'data-live': 'visible', text: fmtDur(t.visibleMs) }), el('span', { text: 'Thời gian hiển thị trang' }), el('em', { class: 'measure', text: 'đo trực tiếp' })),
        el(
          'div',
          { class: 'stat', title: 'Thời gian trang hiển thị và có tương tác, audio đang phát, hoặc khoảng lặng ngắn (≤ ngưỡng đọc bài). Đây là ước tính, không phải thời gian tập trung tuyệt đối.' },
          el('b', { text: fmtDur(t.estimatedFocusedMs) }),
          el('span', { text: 'Ước tính tập trung ⓘ' }),
          el('em', { class: 'measure est', text: 'ước tính' })
        )
      ),
      el(
        'details',
        keepOpen('time:' + (title || '')),
        el('summary', { text: 'Chi tiết thời gian' }),
        el('h4', { class: 'kv-head', text: 'Đo trực tiếp' }),
        el(
          'dl',
          { class: 'kv' },
          ...row('Thời gian phiên (từ lúc mở trang)', t.wallClockMs, 'Đồng hồ thực từ khi trang được mở tới lần đo gần nhất'),
          ...row('Trang đang hiển thị', t.visibleMs),
          ...row('Tab bị ẩn / thu nhỏ', t.hiddenMs),
          ...row('Audio đang phát', t.audioMs),
          ...row('Máy ngủ / tạm ngưng (không tính)', t.suspendedMs, 'Khoảng trống bất thường giữa hai lần đo, ví dụ máy tính ngủ')
        ),
        el('h4', { class: 'kv-head', text: 'Ước tính (suy từ tương tác)' }),
        el(
          'dl',
          { class: 'kv' },
          ...row('Có tương tác', t.interactionMs),
          ...row('Không hoạt động (idle)', t.idleMs, `Trang hiển thị nhưng không có tương tác/audio lâu hơn ${quietMin} phút`),
          ...row('Tập trung ước tính', t.estimatedFocusedMs)
        ),
        el('p', { class: 'muted small', text: `Khoảng lặng ngắn hơn ${quietMin} phút vẫn được tính là đang học (ví dụ đọc đoạn văn dài). Thời gian "Hôm nay" là tổng không trùng lặp giữa các tab.` })
      )
    );
  }

  /*
   * CX-G1-01 / WP6-F04 (Phase 6C Final Stabilization): ô ghi chú là thành phần BỀN theo phiên — cùng một nút DOM qua mọi lần vẽ lại.
   * Trước đây mỗi lần render tạo ô mới từ S.tabView; lưu xong thì bản nháp bị xoá NGAY trong khi S.tabView chỉ được làm mới ở lần
   * load() sau → quay lại "Hiện tại" trong khoảng đó thấy ô rỗng, và noteId (biến cục bộ của lần vẽ trước) mất nên gõ tiếp sinh
   * ghi chú TRÙNG (tái hiện tất định: tests/e2e/noteDraft.e2e.test.js FS-B1). Quy tắc:
   *  - đang soạn hoặc đang lưu → nội dung trong ô là nguồn sự thật, trạng thái nạp về không ghi đè;
   *  - trạng thái nạp về chưa phản ánh lần lưu gần nhất của chính ô này (khác chữ và cũ hơn) → giữ nội dung đã lưu;
   *  - còn lại (không soạn) → hiển thị theo trạng thái (vd. ghi chú được sửa từ nơi khác);
   *  - lưu tuần tự: gõ thêm trong lúc đang lưu → lưu tiếp sau đó với CÙNG noteId (không có hai lệnh tạo song song).
   */
  const noteEds = new Map();
  function noteEditor(sessionId, existing, label) {
    const key = sessionId;
    const lab = label || 'Ghi chú cá nhân';
    let ed = noteEds.get(key);
    if (!ed) {
      ed = { noteId: null, savedText: null, savedAt: 0, saving: false, again: false, dirty: false };
      ed.status = el('span', { class: 'muted small' });
      ed.h3 = el('h3', { text: lab });
      ed.ta = el('textarea', { 'aria-label': lab, placeholder: 'Ghi chú riêng của bạn (chỉ lưu trên máy)…' });
      ed.node = el('div', { class: 'card' }, el('div', { class: 'card-head' }, ed.h3, ed.status), ed.ta);
      const flush = async () => {
        if (ed.saving) {
          ed.again = true;
          return;
        }
        ed.saving = true;
        const text = ed.ta.value;
        ed.status.textContent = 'Đang lưu…';
        const r = await send({ type: M.SAVE_NOTE, tabId: S.tabId, note: { noteId: ed.noteId, sessionId, scope: 'session', text } });
        ed.saving = false;
        if (r.ok) {
          ed.noteId = r.noteId || ed.noteId;
          ed.savedText = text;
          ed.savedAt = Date.now();
          if (ed.ta.value === text) {
            ed.dirty = false;
            delete S.noteDrafts[key];
          }
          ed.status.textContent = `Đã lưu lúc ${fmtTime(ed.savedAt)}`;
        } else ed.status.textContent = 'Chưa lưu được — sẽ thử lại khi bạn gõ tiếp';
        if (ed.again) {
          ed.again = false;
          flush();
        }
      };
      const save = U.debounce(flush, 900);
      ed.ta.addEventListener('input', () => {
        ed.dirty = true;
        S.noteDrafts[key] = ed.ta.value;
        ed.status.textContent = 'Đang soạn…';
        save();
      });
      if (S.noteDrafts[key] != null) {
        ed.ta.value = S.noteDrafts[key];
        ed.dirty = true;
      }
      noteEds.set(key, ed);
      if (noteEds.size > 30) for (const [k, e] of noteEds) if (noteEds.size > 30 && k !== key && !e.dirty && !e.saving) noteEds.delete(k);
    }
    if (ed.h3.textContent !== lab) {
      ed.h3.textContent = lab;
      ed.ta.setAttribute('aria-label', lab);
    }
    if (existing && existing.noteId && !ed.noteId) ed.noteId = existing.noteId;
    if (ed.dirty || ed.saving) return ed.node;
    const behind = ed.savedAt > 0 && (!existing || (existing.text !== ed.savedText && (existing.updatedAt || 0) < ed.savedAt));
    if (behind) return ed.node;
    const text = existing ? existing.text || '' : '';
    if (ed.ta.value !== text) ed.ta.value = text;
    ed.status.textContent = existing ? `Đã lưu lúc ${fmtTime(existing.updatedAt)}` : 'Chưa có ghi chú';
    return ed.node;
  }

  function saveStatusCard(tv) {
    const q = tv.queueStats || {};
    const tab = tv.tab || {};
    return el(
      'div',
      { class: 'card mint' },
      el('h3', { text: 'Trạng thái lưu dữ liệu' }),
      el('p', { class: 'small', text: tab.lastPersistedAt ? `Đã lưu cục bộ lúc ${fmtTime(tab.lastPersistedAt)}` : 'Chưa có sự kiện mới cần lưu' }),
      el('p', { class: 'muted small', text: `${q.pending || 0} sự kiện chờ đồng bộ — hiện chỉ lưu trên máy (đồng bộ chưa bật, chưa có máy chủ).` }),
      tab.outboxPending ? el('p', { class: 'muted small', text: `${tab.outboxPending} sự kiện đang chờ gửi từ trang (sẽ tự gửi lại).` }) : null
    );
  }

  const LIVENESS_NOTE = {
    UNKNOWN: 'Tín hiệu từ trang đang chậm (tab có thể đang ẩn). LAC chưa kết luận gì.',
    STALE: 'Phiên này đã mất tín hiệu — LAC dừng tính giờ ở tín hiệu cuối cùng. Nếu bạn vẫn đang làm bài, LAC sẽ tự nối lại khi trang gửi tín hiệu.',
    PAUSED: 'Đang tạm dừng theo dõi — LAC không ghi thêm dữ liệu.',
    INTERRUPTED: 'Phiên đã gián đoạn (rời trang hoặc đóng tab).',
  };

  function examView(tv) {
    const s = tv.session;
    const p = s.progress || {};
    const pct = p.totalQuestions && p.answeredCount != null ? Math.round((p.answeredCount / p.totalQuestions) * 100) : null;
    const startLabel = { RELOAD: 'Tải lại trang', BACK_FORWARD: 'Quay lại trang', BFCACHE: 'Quay lại trang', RESTORED_STATE: 'Bài được khôi phục', NEW: 'Phiên mới' }[s.startKind] || s.startKind;
    const marked = Object.values(s.markedQuestions || {}).sort((a, b) => (a.questionNumber || 0) - (b.questionNumber || 0));
    const note = (tv.notes || [])[0];
    return [
      el(
        'div',
        { class: 'card soft' },
        el('div', { class: 'row' }, el('span', { class: 'chip blue', text: 'Exam Mode' }), el('span', { class: 'chip sun', text: s.mode === 'FULL' ? 'Full Test' : s.mode === 'PRACTICE' ? 'Practice' : 'Chưa rõ chế độ' }), el('span', { class: 'chip', text: startLabel }), s.testData ? el('span', { class: 'chip warn', text: 'Dữ liệu thử nghiệm' }) : null),
        el('h2', { style: 'margin-top:8px', text: s.testTitle || `Đề #${s.testId}` }),
        el('p', { class: 'muted', text: `Part đang hiển thị: ${s.currentPart || 'Chưa xác định'}` }),
        LIVENESS_NOTE[tv.liveness] ? el('p', { class: 'small', id: 'liveness-note', 'data-liveness': tv.liveness, text: LIVENESS_NOTE[tv.liveness] }) : null,
        s.concurrentWith && s.concurrentWith.length ? el('p', { class: 'small', text: '⚠️ Đề này cũng đang mở ở tab khác. LAC ghi mỗi tab thành một phiên riêng.' }) : null,
        s.linkCandidates && s.linkCandidates.length ? el('p', { class: 'muted small', text: `Có ${s.linkCandidates.length} phiên trước đó có thể liên quan (không tự gộp).` }) : null,
        el('p', { class: 'muted small', text: 'LAC không gợi ý đáp án và không đọc nội dung câu hỏi trong lúc làm bài.' })
      ),
      el(
        'div',
        { class: 'card' },
        el('div', { class: 'card-head' }, el('h3', { text: 'Tiến độ làm bài' }), el('span', { class: 'muted small', text: pct != null ? `${pct}%` : '' })),
        el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': pct != null ? String(pct) : null }, el('i', { style: `width:${pct || 0}%` })),
        el('p', { class: 'small', style: 'margin-top:6px', text: p.totalQuestions != null ? `${fmtNum(p.answeredCount)} / ${p.totalQuestions} câu đã chọn đáp án` : 'Chưa xác định được tổng số câu (selector chưa khớp)' }),
        el('p', { class: 'small', text: `Câu đã đánh dấu: ${p.markedCount != null ? p.markedCount : 'Chưa xác định'}` }),
        marked.length ? el('div', { class: 'chips' }, marked.map((m) => el('span', { class: 'tag marked', text: `Câu ${m.questionNumber != null ? m.questionNumber : '?'}` }))) : null
      ),
      timeCard(s),
      noteEditor(s.sessionId, note),
      saveStatusCard(tv),
    ];
  }

  function summaryTable(summary, statusLabel) {
    const fs = summary.fieldStatus || {};
    const mark = (k) => (fs[k] === 'derived' ? ' (tính)' : fs[k] === 'manual' ? ' (tự nhập)' : '');
    const v = (k, f = fmtNum) => (summary[k] == null ? (fs[k] === 'not_collected' ? 'Chưa thu thập' : fs[k] === 'undefined' ? 'Không xác định' : 'Thiếu dữ liệu') : f(summary[k]) + mark(k));
    return el(
      'dl',
      { class: 'kv' },
      el('dt', { text: 'Tổng số câu' }),
      el('dd', { text: v('totalQuestions') }),
      el('dt', { text: 'Đúng' }),
      el('dd', { text: v('correctCount') }),
      el('dt', { text: 'Sai' }),
      el('dd', { text: v('wrongCount') }),
      el('dt', { text: 'Bỏ trống' }),
      el('dd', { text: v('skippedCount') }),
      el('dt', { text: 'Đã làm' }),
      el('dd', { text: v('attemptedCount') }),
      el('dt', { text: 'Độ chính xác (STUDY4 báo)' }),
      el('dd', { text: v('study4ReportedAccuracy', fmtPct) }),
      el('dt', { text: 'Trên số câu đã làm' }),
      el('dd', { text: v('attemptedAccuracy', fmtPct) }),
      el('dt', { text: 'Trên tổng số câu' }),
      el('dd', { text: v('overallAccuracy', fmtPct) }),
      el('dt', { text: 'Thời gian hoàn thành' }),
      el('dd', { text: v('completionDurationSec', (x) => fmtDur(x * 1000)) }),
      el('dt', { text: 'Điểm quy đổi (TOEIC/IELTS)' }),
      el('dd', { class: 'unverified', text: 'Chưa xác minh', title: 'LAC không tự quy đổi điểm; STUDY4 chưa được khảo sát phần điểm quy đổi.' }),
      statusLabel ? el('dt', { text: 'Nguồn' }) : null,
      statusLabel ? el('dd', { text: statusLabel }) : null
    );
  }

  function manualForm(tv) {
    const s = tv.session;
    const r = tv.result;
    const f = {};
    const dk = `${s.sessionId}|${r ? r.resultId : s.resultId || ''}`;
    const field = (k, label) => {
      f[k] = el('input', { type: 'number', min: '0', step: '1', inputmode: 'numeric', value: (S.manualDrafts[dk] || {})[k] || '', oninput: (e) => (S.manualDrafts[dk] = { ...(S.manualDrafts[dk] || {}), [k]: e.target.value }) });
      return el('label', { class: 'field' }, label, f[k]);
    };
    return el(
      'details',
      keepOpen('manual:' + dk),
      el('summary', { text: 'Tự nhập kết quả của bạn' }),
      el('div', { class: 'grid2', style: 'margin-top:6px' }, field('totalQuestions', 'Tổng số câu'), field('correctCount', 'Số câu đúng'), field('wrongCount', 'Số câu sai'), field('skippedCount', 'Bỏ trống'), field('completionDurationSec', 'Thời gian (giây)')),
      el('button', {
        class: 'btn soft small',
        style: 'margin-top:6px',
        text: 'Lưu kết quả tự nhập',
        onclick: async () => {
          const values = {};
          for (const [k, i] of Object.entries(f)) values[k] = i.value;
          const res = await send({ type: M.SAVE_MANUAL_RESULT, tabId: S.tabId, data: { sessionId: s.sessionId, resultId: r ? r.resultId : s.resultId, values } });
          const why = {
            count_exceeds_total: 'Không lưu được: số câu đúng/sai/bỏ trống lớn hơn tổng số câu',
            sum_exceeds_total: 'Không lưu được: đúng + sai + bỏ trống lớn hơn tổng số câu',
            invalid_result_id: 'Không lưu được: mã kết quả không hợp lệ',
            missing_test_id: 'Không lưu được: phiên này chưa xác định được đề (testId)',
          };
          if (res.ok) {
            delete S.manualDrafts[dk];
            delete S.ui.open['manual:' + dk];
          }
          toast(res.ok ? 'Đã lưu kết quả tự nhập' : why[res.error] || 'Không lưu được');
          load();
        },
      })
    );
  }

  function tagStatsCard(tagStats) {
    if (!tagStats || !tagStats.groups || !tagStats.groups.length) return null;
    const g = tagStats.groups.find((x) => x.scope === 'overview') || tagStats.groups[0];
    return el(
      'div',
      { class: 'card' },
      el('h3', { text: 'Thống kê theo dạng câu hỏi (STUDY4)' }),
      el(
        'table',
        { class: 't' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Dạng' }), el('th', { text: 'Đ' }), el('th', { text: 'S' }), el('th', { text: 'BT' }), el('th', { text: '%' }))),
        el(
          'tbody',
          {},
          g.rows.map((r) => el('tr', {}, el('td', { text: r.tagLabel }), el('td', { class: 'n', text: fmtNum(r.correctCount, '—') }), el('td', { class: 'n', text: fmtNum(r.wrongCount, '—') }), el('td', { class: 'n', text: fmtNum(r.skippedCount, '—') }), el('td', { class: 'n', text: fmtPct(r.study4ReportedAccuracy) })))
        )
      )
    );
  }

  function reviewItemView(tv, stored) {
    const s = tv.session;
    const r = tv.result;
    // Phần đang sửa chưa lưu xong đè lên bản đã lưu; xoá khi lưu xong VÀ S.tabView đã được đọc lại sau lần lưu đó.
    const dk = `${s.sessionId}|${stored.qid || ''}|${stored.questionNumber}`;
    const item = { ...stored, ...(S.reviewDrafts[dk] || {}) };
    const edit = (patch) => (S.reviewDrafts[dk] = { ...(S.reviewDrafts[dk] || {}), ...patch });
    const srcLabel = { marked: 'đã đánh dấu', wrong: 'sai', unanswered: 'bỏ trống', manual: 'tự thêm', saved: 'đã lưu' };
    const cat = el('select', { 'aria-label': 'Phân loại lỗi' }, el('option', { value: '', text: '— Phân loại lỗi —' }), C.ErrorCategory.map((c) => el('option', { value: c.id, text: c.label, selected: item.errorCategory === c.id })));
    const note = el('textarea', { placeholder: 'Vì sao mình sai / cần nhớ gì?', value: item.note || '', style: 'min-height:52px' });
    const done = el('input', { type: 'checkbox', checked: item.status === 'done' });
    const save = async (silent) => {
      const sent = S.reviewDrafts[dk];
      const res = await send({
        type: M.SAVE_REVIEW_ITEM,
        tabId: S.tabId,
        item: {
          reviewItemId: item.reviewItemId,
          sessionId: s.sessionId,
          resultId: r ? r.resultId : s.resultId,
          qid: item.qid,
          questionNumber: item.questionNumber,
          partLabel: item.partLabel,
          sources: item.sources,
          errorCategory: cat.value || null,
          note: note.value,
          status: done.checked ? 'done' : 'todo',
        },
      });
      if (!silent) toast(res.ok ? 'Đã lưu' : 'Không lưu được');
      if (!res.ok) return;
      item.reviewItemId = res.reviewItemId;
      const fresh = await send({ type: M.GET_TAB_VIEW, tabId: S.tabId });
      if (fresh.ok) S.tabView = fresh.view;
      if (fresh.ok && S.reviewDrafts[dk] === sent) delete S.reviewDrafts[dk];
    };
    const saveDeb = U.debounce(() => save(true), 900);
    cat.addEventListener('change', () => (edit({ errorCategory: cat.value || null }), save()));
    done.addEventListener('change', () => (edit({ status: done.checked ? 'done' : 'todo' }), save()));
    note.addEventListener('input', () => (edit({ note: note.value }), saveDeb()));
    return el(
      'div',
      { class: 'qitem' + (item.status === 'done' ? ' done' : '') },
      el('div', { class: 'row' }, el('span', { class: 'qnum', text: `Câu ${item.questionNumber != null ? item.questionNumber : '?'}` }), item.partLabel ? el('span', { class: 'muted small', text: item.partLabel }) : null, item.sources.map((x) => el('span', { class: `tag ${x}`, text: srcLabel[x] || x }))),
      el('div', { class: 'grid2', style: 'margin-top:6px' }, cat, el('label', { class: 'switch small' }, done, 'Đã ôn xong')),
      note,
      el('div', { class: 'row', style: 'margin-top:4px' }, el('button', { class: 'btn small soft', text: 'Lưu vào kho kiến thức', onclick: () => openKnowledgeForm({ source: { sessionId: s.sessionId, testId: s.testId, resultId: r ? r.resultId : s.resultId, qid: item.qid, questionNumber: item.questionNumber, partLabel: item.partLabel }, errorCategory: cat.value || null }) }))
    );
  }

  const LINK_REASON = {
    possible_timeout_autosubmit: 'Có thể STUDY4 tự nộp khi hết giờ (chưa xác minh)',
    no_submit_intent: 'LAC không thấy bạn bấm nộp bài',
    submit_intent_canceled: 'Lần bấm nộp gần nhất đã bị hủy',
    submit_intent_unresolved: 'Không rõ lần bấm nộp gần nhất có thành công không',
    submit_intent_expired: 'Lần bấm nộp đã quá lâu',
    weak_navigation_evidence: 'Thiếu bằng chứng điều hướng từ trang làm bài',
  };

  /** v0.1.1: kết quả chưa ghép → người dùng tự xác nhận (LAC không tự chuyển phiên sang "đã nộp" khi mơ hồ). */
  function linkCard(tv) {
    const pl = tv.pendingLink;
    if (!pl || !pl.candidates.length) return null;
    return el(
      'div',
      { class: 'card', id: 'link-card' },
      el('h3', { text: 'Đây có phải bài bạn vừa nộp?' }),
      el('p', { class: 'muted small', text: 'LAC chưa đủ bằng chứng để tự ghép kết quả này với một phiên làm bài. Chỉ xác nhận nếu đúng là bạn vừa nộp bài trong phiên dưới đây.' }),
      pl.candidates.map((c) =>
        el(
          'div',
          { class: 'row', style: 'margin-top:6px' },
          el('div', { style: 'flex:1' }, el('div', { class: 'small', text: `Bắt đầu ${fmtDateTime(c.startedAt)} · tín hiệu cuối ${fmtTime(c.lastSeenAt)}` }), el('div', { class: 'muted small', text: [c.suggested ? 'LAC gợi ý' : null, c.reason ? LINK_REASON[c.reason] || c.reason : null, c.answeredCount != null ? `${c.answeredCount} câu đã làm` : null].filter(Boolean).join(' · ') || 'Phiên cùng đề' })),
          el('button', {
            class: 'btn small',
            'data-session-id': c.sessionId,
            text: 'Đúng, ghép vào phiên này',
            onclick: async () => {
              const res = await send({ type: M.CONFIRM_RESULT_LINK, tabId: S.tabId, data: { resultId: pl.resultId, sessionId: c.sessionId } });
              toast(res.ok ? 'Đã ghép kết quả với phiên làm bài' : 'Không ghép được: ' + (res.error || ''));
              load();
            },
          })
        )
      )
    );
  }

  function reviewView(tv) {
    const s = tv.session;
    const r = tv.result;
    const es = tv.examSession;
    const summary = r && r.summary;
    const collected = r && (r.summaryStatus === 'collected' || r.summaryStatus === 'manual');
    const isTD = s.testData || (r && r.testData);
    const list = tv.reviewList || [];
    const addInput = el('input', { type: 'number', min: '1', placeholder: 'Số câu', 'aria-label': 'Số câu cần ôn', style: 'width:90px', value: S.addDraft && S.addDraft.sid === s.sessionId ? S.addDraft.v : '', oninput: (e) => (S.addDraft = { sid: s.sessionId, v: e.target.value }) });
    const f = S.settings.features;
    return [
      el(
        'div',
        { class: 'card lav' },
        el('div', { class: 'row' }, el('span', { class: 'chip blue', text: 'Review Mode' }), r && (r.origin === 'submitted' || r.origin === 'user_linked') ? el('span', { class: 'chip ok', text: r.origin === 'user_linked' ? 'Bài đã nộp (bạn xác nhận)' : 'Bài vừa nộp' }) : el('span', { class: 'chip', text: 'Xem lại kết quả' }), isTD ? el('span', { class: 'chip warn', text: 'Dữ liệu thử nghiệm — không tính vào phân tích' }) : null),
        el('h2', { style: 'margin-top:8px', text: s.testTitle || (r && r.testTitle) || `Đề #${s.testId}` }),
        el('p', { class: 'muted small', text: `Mã kết quả: ${s.resultId || '—'}` })
      ),
      el(
        'div',
        { class: 'card' },
        el('h3', { text: 'Kết quả luyện đề' }),
        collected
          ? summaryTable(summary, r.summaryStatus === 'manual' ? 'Bạn tự nhập' : 'Trang kết quả STUDY4')
          : el(
              'div',
              {},
              el('p', { class: 'small', text: f.collectResultSummary ? 'Chưa đọc được số liệu ở trang kết quả (mở trang kết quả để LAC ghi nhận).' : 'Tự động đọc kết quả đang TẮT (chưa xác nhận quyền theo điều khoản STUDY4).' }),
              el('p', { class: 'muted small', text: 'Bạn có thể tự nhập, hoặc bật thử nghiệm trong Cài đặt.' })
            ),
        manualForm(tv)
      ),
      es ? timeCard(es, 'Thời gian làm bài (phiên đã ghép)') : el('div', { class: 'card' }, el('p', { class: 'muted small', text: 'Không có phiên làm bài khớp với kết quả này (kết quả cũ, mở lại, hoặc làm khi LAC chưa bật). LAC không tự suy đoán.' })),
      !es ? linkCard(tv) : null,
      tagStatsCard(r && r.tagStats),
      el(
        'div',
        { class: 'card' },
        el('div', { class: 'card-head' }, el('h3', { text: `Câu cần ôn (${list.length})` })),
        !f.collectReviewStatus ? el('p', { class: 'muted small', text: 'Danh sách gồm câu bạn đã đánh dấu khi làm bài và câu bạn tự thêm. (Tự đọc câu sai/bỏ trống đang tắt.)' }) : null,
        list.length ? el('div', { class: 'qlist' }, list.map((it) => reviewItemView(tv, it))) : el('p', { class: 'empty', text: 'Chưa có câu nào. Thêm số câu bạn muốn ôn bên dưới.' }),
        el(
          'div',
          { class: 'row', style: 'margin-top:8px' },
          addInput,
          el('button', {
            class: 'btn small',
            text: 'Thêm câu cần ôn',
            onclick: async () => {
              const n = U.parseIntSafe(addInput.value);
              if (n == null) return toast('Nhập số thứ tự câu');
              const res = await send({ type: M.SAVE_REVIEW_ITEM, tabId: S.tabId, item: { sessionId: s.sessionId, resultId: r ? r.resultId : s.resultId, questionNumber: n, sources: ['manual'] } });
              if (res.ok) S.addDraft = null;
              toast(res.ok ? `Đã thêm câu ${n}` : 'Không thêm được');
              load();
            },
          })
        )
      ),
      noteEditor(s.sessionId, (tv.notes || []).find((n) => n.sessionId === s.sessionId && n.scope === 'session'), 'Ghi chú ôn tập'),
      saveStatusCard(tv),
    ];
  }

  function todayCard() {
    const o = S.overview;
    if (!o) return null;
    const t = o.today;
    return el(
      'div',
      { class: 'card sun' },
      el('h3', { text: 'Hôm nay' }),
      t.sessions
        ? el('p', { id: 'today-unique', text: `Bạn đã dành ${fmtDur(t.uniqueVisibleMs)} cho tiếng Anh trên STUDY4 · ${t.examSessions} lượt luyện đề.` })
        : el('p', { text: 'Chưa có phiên học nào hôm nay. Khi bạn sẵn sàng, LAC ở đây cùng bạn.' }),
      t.sessions ? el('p', { class: 'muted small', text: `Ước tính tập trung (không trùng lặp): ${fmtDur(t.uniqueFocusedMs)}${t.intervalsApproximate ? ' (gần đúng)' : ''}.` }) : null,
      t.overlapVisibleMs > 0
        ? el('p', { class: 'muted small', id: 'today-overlap', text: `${fmtDur(t.overlapVisibleMs)} học song song ở nhiều tab/cửa sổ chỉ được tính một lần (tổng theo từng phiên: ${fmtDur(t.sessionSumVisibleMs)}).` })
        : null,
      t.unverifiedLegacyVisibleMs > 0
        ? el('p', { class: 'muted small', text: `${fmtDur(t.unverifiedLegacyVisibleMs)} từ dữ liệu phiên bản cũ chưa có mốc thời gian chi tiết — chưa tính vào tổng, không suy đoán trùng lặp.` })
        : null,
      o.testDataSessions ? el('p', { class: 'muted small', text: `${o.testDataSessions} phiên dữ liệu thử nghiệm không được tính.` }) : null
    );
  }

  function recentCard() {
    const o = S.overview;
    if (!o || !o.recent.length) return null;
    const kind = { EXAM: 'Làm bài', REVIEW: 'Xem lại', VISIT: 'Mở trang' };
    const st = { ACTIVE: 'đang học', UNKNOWN: 'tín hiệu chậm', STALE: 'mất tín hiệu', PAUSED: 'tạm dừng theo dõi', COMPLETED: 'đã nộp', INTERRUPTED: 'đã rời trang' };
    return el(
      'div',
      { class: 'card' },
      el('h3', { text: 'Phiên gần đây' }),
      el(
        'table',
        { class: 't' },
        el(
          'tbody',
          {},
          o.recent.slice(0, 8).map((s) => el('tr', {}, el('td', {}, el('div', { text: s.testTitle || `Đề #${s.testId}` }), el('div', { class: 'muted small', 'data-liveness': s.liveness || '', text: `${kind[s.kind] || s.kind} · ${st[s.liveness] || s.status}${s.testData ? ' · thử nghiệm' : ''}` })), el('td', { class: 'n small', text: fmtDateTime(s.lastSeenAt) })))
        )
      )
    );
  }

  /**
   * v0.2.0 — mức tương thích của trang đang mở (nhỏ gọn; chi tiết khả năng nằm trong phần thu gọn).
   * Không hiển thị gì với trang không áp dụng (danh sách đề, thống kê…).
   */
  function compatCard(tv) {
    const c = tv && tv.tab && tv.tab.detection && tv.tab.detection.compat;
    const Cp = LAC.Compatibility;
    if (!c || !Cp || c.supportLevel === 'NOT_APPLICABLE') return null;
    const L = Cp.LABELS;
    const off = Object.entries(c.capabilities || {}).filter(([, v]) => !v.available);
    const tone = { SUPPORTED: 'blue', LIMITED_SUPPORT: 'sun', UNVERIFIED: 'warn' }[c.supportLevel] || '';
    return el(
      'div',
      { class: 'card compat', id: 'compat-card', 'data-support': c.supportLevel },
      el(
        'div',
        { class: 'row' },
        el('span', { class: 'chip ' + tone, text: L.supportLevel[c.supportLevel] || c.supportLevel }),
        el('span', { class: 'chip', text: L.examFamily[c.examFamily] || c.examFamily }),
        c.section ? el('span', { class: 'chip', text: c.section }) : null
      ),
      L.supportHint[c.supportLevel] ? el('p', { class: 'muted small', text: L.supportHint[c.supportLevel] }) : null,
      off.length
        ? el(
            'details',
            keepOpen('compat'),
            el('summary', { text: `${off.length} chức năng đang tắt trên trang này` }),
            el('ul', { class: 'small caps-off' }, off.map(([k, v]) => el('li', {}, el('b', { text: ((Cp.CAPABILITIES[k] || {}).label || k) + ': ' }), v.reason || '')))
          )
        : null
    );
  }

  function renderNow({ focus } = {}) {
    const root = document.getElementById('view-now');
    const keep = focus || (document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null);
    const tv = S.tabView;
    const parts = [];
    if (!tv || !tv.tab) {
      parts.push(el('div', { class: 'card soft' }, el('h2', { text: 'Sẵn sàng đồng hành' }), el('p', { class: 'muted', text: 'Mở một đề trên study4.com/tests/… để LAC hiển thị Exam Mode hoặc Review Mode.' })));
      anim.setBase(S.settings.consentGiven ? MS.IDLE : MS.RELAX);
    } else if (tv.mode === 'exam' && tv.session) {
      parts.push(...examView(tv));
      anim.setExamMode(true);
      anim.setBase(MS.FOCUS);
    } else if (tv.mode === 'review' && tv.session) {
      anim.setExamMode(false);
      parts.push(...reviewView(tv));
      const justDone = tv.result && tv.result.origin === 'submitted' && Date.now() - (tv.result.firstSeenAt || 0) < 60000;
      if (justDone && S.lastCelebrated !== tv.result.resultId) {
        S.lastCelebrated = tv.result.resultId;
        anim.react(MS.CELEBRATE);
      }
      anim.setBase(MS.TEACHER);
    } else if (tv.mode === 'visit' && tv.session) {
      anim.setExamMode(true);
      parts.push(el('div', { class: 'card soft' }, el('span', { class: 'chip sun', text: 'Layout TOEIC v2' }), el('h2', { style: 'margin-top:8px', text: tv.session.testTitle || `Đề #${tv.session.testId}` }), el('p', { class: 'small', text: 'Giao diện TOEIC v2 chưa được hỗ trợ đầy đủ: LAC chỉ ghi thời gian mở trang, không xác định đã bắt đầu thi hay chưa.' })), timeCard(tv.session, 'Thời gian mở trang'));
      anim.setBase(MS.FOCUS);
    } else {
      anim.setExamMode(false);
      const pt = tv.tab.pageType;
      const learning = ['EXAM_PRACTICE', 'EXAM_FULL', 'EXAM_V2', 'RESULT', 'REVIEW'].includes(pt);
      parts.push(
        el(
          'div',
          { class: 'card soft' },
          el('h2', { text: PAGE_LABEL[pt] || (learning ? 'Trang học STUDY4' : 'STUDY4') }),
          learning && (!S.settings.consentGiven || S.settings.trackingPaused)
            ? el('p', { class: 'small', text: S.settings.trackingPaused ? 'Theo dõi đang tạm dừng — LAC không ghi trang này.' : 'Bật đồng hành ở phía trên rồi tải lại trang để LAC ghi phiên học.' })
            : learning
              ? el('p', { class: 'muted small', text: 'Đang chờ trang gửi dữ liệu… (nếu vừa cài/cập nhật extension, hãy tải lại trang).' })
              : el('p', { class: 'muted small', text: 'LAC chỉ theo dõi trang làm bài, trang kết quả và trang chữa đề.' })
        )
      );
      anim.setBase(MS.IDLE);
    }
    // WP6: dòng "Phiên vừa rồi đã sẵn sàng để xem." + thẻ tổng kết (khi người dùng mở) — không tự mở, không popup.
    const sum = sumView.nodes();
    parts.push(...sum.slice(0, 3));
    parts.push(compatCard(tv));
    // "Phiên gần đây" (lịch sử) nằm ở tab Dữ liệu; tab Hiện tại chỉ giữ thông tin phiên hiện tại + "Hôm nay".
    parts.push(todayCard());
    parts.push(sum[3]); // WP6.4: tổng kết các phiên trước (thu gọn)
    // WP6-F04: chỉ thay thẻ thực sự đổi — load() nền không được gỡ nút người dùng đang bấm (ô ghi chú bền: noteEditor).
    patchChildren(root, parts);
    if (keep && document.activeElement && document.activeElement.id !== keep) {
      const t = root.querySelector('#' + CSS.escape(keep));
      if (t) t.focus({ preventScroll: false });
    }
  }

  // ------------------------------------------------------------------ KNOWLEDGE view
  const K_FIELDS = {
    vocabulary: [['term', 'Từ / cụm từ'], ['partOfSpeech', 'Từ loại'], ['meaningVi', 'Nghĩa tiếng Việt'], ['example', 'Ví dụ do bạn tự viết']],
    grammar: [['point', 'Chủ điểm ngữ pháp'], ['rule', 'Quy tắc (theo cách bạn hiểu)'], ['example', 'Ví dụ do bạn tự viết']],
    collocation: [['phrase', 'Collocation'], ['meaningVi', 'Nghĩa'], ['example', 'Ví dụ do bạn tự viết']],
    paraphrase: [['original', 'Cách nói A'], ['paraphrase', 'Cách nói B (paraphrase)'], ['context', 'Ngữ cảnh']],
    tip: [['content', 'Mẹo'], ['appliesToPart', 'Áp dụng cho Part']],
    // WP5: hai ô TUỲ CHỌN câu sai / câu đúng (schema 1.3.0 đã cho phép, KM.REVIEW_SPEC) → chế độ "Sửa lỗi sai" dạng chọn đáp án.
    errorPattern: [['category', 'Loại lỗi'], ['description', 'Mô tả lỗi'], ['remedy', 'Cách khắc phục'], ['wrong', 'Câu sai do bạn tự viết (tuỳ chọn)'], ['right', 'Câu đúng (tuỳ chọn)']],
    personalNote: [['content', 'Nội dung ghi chú']],
    // WP3: 3 loại của schema 1.3.0 (trường khớp KM.REVIEW_SPEC: cần meaningVi để ôn; insight không đưa vào ôn).
    phrasalVerb: [['term', 'Phrasal verb'], ['meaningVi', 'Nghĩa tiếng Việt'], ['example', 'Ví dụ do bạn tự viết']],
    idiom: [['term', 'Idiom'], ['meaningVi', 'Nghĩa tiếng Việt'], ['example', 'Ví dụ do bạn tự viết']],
    insight: [['content', 'Nhận xét của bạn']],
  };
  const K_LONG = ['example', 'rule', 'description', 'content', 'remedy'];

  // ── WP3 (Track A): tìm / lọc cục bộ, nhãn trạng thái và nguồn.
  const KS = LAC.KnowledgeSearch;
  const KMx = LAC.KnowledgeModel;
  const K_TYPE_LABEL = Object.fromEntries(C.KnowledgeTypes.map((t) => [t.id, t.label]));
  const K_STATUS = { new: 'Mới', learning: 'Đang học', reviewing: 'Đang ôn', mastered: 'Đã thuộc', archived: 'Lưu trữ', incomplete: 'Chờ bổ sung', note: 'Ghi chú' };
  const K_ORIGIN = { user: '✍️ Tự viết', rules: '🔧 Theo quy tắc', import: '📥 Nhập từ file' };
  const K_QUICK = [['due_today', 'Đến hạn hôm nay'], ['new_week', 'Mới tuần này'], ['my_errors', 'Lỗi sai của tôi']];
  const K_SORT = [['newest', 'Mới nhất'], ['due', 'Đến hạn trước'], ['az', 'A–Z'], ['level', 'Mức thấp nhất trước']];
  const hideAi = () => !!(S.settings && S.settings.hideAiFeatures);
  const kStatus = (k) => KMx.displayStatus(k);
  const kSyncOn = () => !!(S.cloud && S.cloud.signedIn && S.cloud.account && S.cloud.account.consent && S.cloud.account.consent.knowledge);
  // Bộ lọc gần nhất được nhớ trên máy (chrome.storage.local, khoá "knowledgeFilter" — bị xoá cùng "Xoá dữ liệu cục bộ").
  // KHÔNG nhớ từ khoá, thẻ, đề, khoảng ngày (có thể chứa nội dung cá nhân) — chỉ nhóm, trạng thái, mức, nguồn, lọc nhanh, sắp xếp.
  const KF_KEY = 'knowledgeFilter';
  const KF_KEEP = ['groups', 'statuses', 'levelMin', 'levelMax', 'origins', 'quick', 'sort'];
  const keepKf = (o) => {
    const keep = {};
    for (const k of KF_KEEP) if (o && typeof o === 'object' && k in o) keep[k] = o[k];
    return KS.normalizeFilter(keep);
  };
  async function loadKf() {
    try {
      const o = await chrome.storage.local.get(KF_KEY);
      return keepKf(o && o[KF_KEY]);
    } catch (_) {
      return KS.normalizeFilter({});
    }
  }
  function setKf(patch, { rerender = true } = {}) {
    S.kfTouched = true;
    S.kf = KS.normalizeFilter({ ...(S.kf || KS.EMPTY), ...patch, q: '' });
    const keep = Object.fromEntries(KF_KEEP.map((k) => [k, S.kf[k]]));
    Promise.resolve()
      .then(() => chrome.storage.local.set({ [KF_KEY]: keep }))
      .catch(() => {}); // không lưu được → chỉ nhớ trong phiên
    if (rerender) render();
  }

  function openKnowledgeForm(prefill) {
    S.kEditing = { type: 'vocabulary', fields: {}, masteryLevel: 0, note: '', ...(prefill || {}) };
    S.kDetail = null;
    S.qc = null;
    document.querySelector('.tab[data-view="knowledge"]').click();
  }

  /**
   * Form Kho giữ nội dung trong chính các ô nhập → dùng lại CÙNG nút DOM cho cùng một lần soạn (khoá = đối tượng trạng thái), thay vì
   * dựng form trống ở mỗi lần vẽ. `variant` đổi (vd. phiên học khác, kho vừa đổi) → dựng lại từ trạng thái trong S.
   */
  const formNodes = new WeakMap();
  function sticky(state, build, variant = '') {
    const hit = formNodes.get(state);
    if (hit && hit.variant === variant) return hit.node;
    const node = build();
    if (node) formNodes.set(state, { variant, node });
    return node;
  }

  function knowledgeForm() {
    const k = S.kEditing;
    // WP3: đủ 10 loại lưu trữ (schema 1.3.0), nhãn theo 9 nhóm hiển thị.
    const type = el('select', { 'aria-label': 'Loại kiến thức' }, C.KnowledgeTypes.map((t) => el('option', { value: t.id, text: t.label, selected: t.id === k.type })));
    const box = el('div', { class: 'view' });
    const inputs = {};
    const drawFields = () => {
      for (const f of Object.keys(inputs)) delete inputs[f];
      box.replaceChildren(
        ...K_FIELDS[type.value].map(([f, label]) => {
          inputs[f] = el(K_LONG.includes(f) ? 'textarea' : 'input', { type: 'text', value: (k.fields || {})[f] || '', style: 'min-height:48px' });
          return el('label', { class: 'field' }, label, inputs[f]);
        })
      );
    };
    type.addEventListener('change', drawFields);
    drawFields();
    const lvlLabel = el('span', { class: 'small' });
    const lvl = el('input', { type: 'range', min: '0', max: '5', step: '1', value: String(k.masteryLevel || (k.mastery && k.mastery.level) || 0), 'aria-label': 'Mức độ nắm vững' });
    const setLvl = () => (lvlLabel.textContent = (C.MasteryLevel.find((m) => m.level === Number(lvl.value)) || {}).label);
    lvl.addEventListener('input', setLvl);
    setLvl();
    const note = el('textarea', { placeholder: 'Ghi chú thêm', 'aria-label': 'Ghi chú thêm', value: k.note || '' });
    // WP3: thẻ được giữ khi sửa (trước đây form không gửi tags → sửa mục làm mất thẻ).
    const tagsIn = el('input', { type: 'text', id: 'k-tags', value: (k.tags || []).join(', '), placeholder: 'vd. part5, công-việc', 'aria-describedby': 'k-tags-hint' });
    // WP2: senseKey phân biệt các nghĩa / từ loại của cùng một thuật ngữ (tuỳ chọn).
    const sense = el('input', { type: 'text', id: 'k-sense', maxlength: String(C.KnowledgeLimits.senseKeyMax), value: k.senseKey || '', placeholder: 'vd. n. địa chỉ', 'aria-describedby': 'k-sense-hint' });
    const dupBox = el('div', { id: 'k-dup', 'aria-live': 'polite' });
    let senseConfirmed = false;
    const src = k.source && (k.source.questionNumber != null || k.source.testId) ? el('p', { class: 'muted small', text: `Nguồn: đề #${k.source.testId || '?'}${k.source.questionNumber != null ? ' · câu ' + k.source.questionNumber : ''}` }) : null;
    return el(
      'div',
      { class: 'card' },
      el('div', { class: 'card-head' }, el('h2', { text: k.knowledgeId ? 'Sửa kiến thức' : 'Thêm kiến thức' }), el('button', { class: 'btn small', text: 'Đóng', onclick: () => ((S.kEditing = null), render()) })),
      el('p', { class: 'muted small', text: 'Hãy viết bằng lời của bạn. LAC không sao chép lời giải, transcript hay đáp án của STUDY4.' }),
      el('label', { class: 'field' }, 'Loại', type),
      box,
      el('label', { class: 'field' }, 'Từ loại / nghĩa này (tuỳ chọn)', sense, el('span', { class: 'muted small', id: 'k-sense-hint', text: 'Dùng khi một từ có nhiều nghĩa, ví dụ "address": n. địa chỉ / v. giải quyết.' })),
      el('label', { class: 'field' }, 'Mức độ nắm vững (chỉ để bạn tự theo dõi)', el('div', { class: 'row' }, lvl, lvlLabel)),
      note,
      el('label', { class: 'field' }, 'Thẻ (tuỳ chọn, cách nhau bằng dấu phẩy)', tagsIn, el('span', { class: 'muted small', id: 'k-tags-hint', text: `Tối đa ${C.KnowledgeLimits.tagsMax} thẻ.` })),
      src,
      dupBox,
      el('div', { class: 'row', style: 'margin-top:6px' }, el('button', {
        class: 'btn primary',
        id: 'k-save',
        text: 'Lưu',
        onclick: async () => {
          const fields = {};
          for (const [f, i] of Object.entries(inputs)) fields[f] = i.value;
          const tags = [...new Set(tagsIn.value.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, C.KnowledgeLimits.tagsMax);
          const item = { knowledgeId: k.knowledgeId, type: type.value, fields, senseKey: sense.value, masteryLevel: Number(lvl.value), note: note.value, tags, errorCategory: k.errorCategory || null, source: k.source || null };
          // WP2 (contract C-03): kiểm trùng TRƯỚC khi lưu. Chỉ trùng mục bị chặn; cùng thuật ngữ chưa phân nghĩa → hỏi.
          const chk = await send({ type: M.KNOWLEDGE_CHECK_DUPLICATE, item });
          const d = chk.ok ? chk.result : null;
          if (d && d.exact) return showExactDuplicate(dupBox, d.exact);
          if (d && d.senseAmbiguous && !senseConfirmed) {
            return showSenseQuestion(dupBox, d.otherSenses, () => {
              senseConfirmed = true;
              document.getElementById('k-save').click();
            });
          }
          const res = await send({ type: M.SAVE_KNOWLEDGE, item });
          if (res.ok) {
            toast(['Đã lưu vào kho kiến thức', d ? dupNotice(d) : ''].filter(Boolean).join(' · '));
            anim.react(MS.CELEBRATE);
            S.kEditing = null;
            await loadKnowledge();
            render();
          } else if (res.error === 'duplicate_knowledge') toast('Mục này đã có trong kho — hãy sửa mục cũ thay vì thêm mới');
          else toast('Không lưu được');
        },
      }))
    );
  }

  // ------------------------------------------------------------------ WP2: trùng mục, hỏi nghĩa, gộp thủ công
  const senseLabel = (x) => (x.senseKey ? `${x.title} (${x.senseKey})` : `${x.title} (chưa ghi nghĩa)`);
  const findK = (id) => S.knowledge.find((x) => x.knowledgeId === id);
  const itemLabel = (x) => (x.senseKey ? `${x.title} (${x.senseKey})` : x.title);
  const fieldLabel = (type, f) => ((K_FIELDS[type] || []).find((x) => x[0] === f) || [f, f])[1];
  function showExactDuplicate(box, ex) {
    const full = findK(ex.knowledgeId);
    box.replaceChildren(
      el('div', { class: 'card warn', role: 'alert' },
        el('p', { text: `Mục này đã có trong kho: “${senseLabel(ex)}”. LAC không lưu bản trùng.` }),
        el('div', { class: 'row' }, el('button', { class: 'btn small primary', text: 'Mở để bổ sung', onclick: () => full && openKnowledgeForm({ ...full, masteryLevel: full.mastery && full.mastery.level }) })))
    );
  }
  function showSenseQuestion(box, senses, onNewSense) {
    box.replaceChildren(
      el('div', { class: 'card soft', role: 'group', 'aria-label': 'Nghĩa mới hay cùng nghĩa' },
        el('p', { text: `Bạn đã có: ${senses.map(senseLabel).join('; ')}. Đây là nghĩa mới hay cùng nghĩa?` }),
        el('div', { class: 'row' },
          el('button', { class: 'btn small primary', id: 'k-new-sense', text: 'Lưu thành nghĩa mới', onclick: onNewSense }),
          ...senses.slice(0, 3).map((x) => el('button', { class: 'btn small', text: `Cùng nghĩa: mở “${senseLabel(x)}”`, onclick: () => { const f = findK(x.knowledgeId); if (f) openKnowledgeForm({ ...f, masteryLevel: f.mastery && f.mastery.level }); } }))),
        el('p', { class: 'muted small', text: 'Mẹo: điền ô "Từ loại / nghĩa này" để LAC phân biệt các nghĩa.' }))
    );
    const b = document.getElementById('k-new-sense');
    if (b) b.focus();
  }
  function dupNotice(d) {
    const out = [];
    if (d.otherSenses.length) out.push(`đã có ${d.otherSenses.length} nghĩa khác của từ này`);
    if (d.otherTypes.length) out.push(`“${d.otherTypes[0].title}” cũng có ở loại khác`);
    // WP3 (K13): gợi ý gần trùng là một gợi ý → ẩn khi bật hideAiFeatures.
    if (d.near.length && !hideAi()) out.push(`có thể liên quan: ${d.near.slice(0, 3).map((x) => x.title).join(', ')}`);
    return out.join(' · ');
  }
  const MERGE_WARN = { fields_truncated: 'Quá 20 trường — một số trường của mục bị gộp không được giữ.', tags_truncated: 'Quá 10 thẻ — chỉ giữ 10 thẻ đầu.', note_truncated: 'Ghi chú gộp quá 3.000 ký tự — phần cuối bị cắt.' };
  const MERGE_ERR = { merge_stale: 'Dữ liệu vừa thay đổi — hãy xem trước lại.', merge_type_mismatch: 'Chỉ gộp được hai mục cùng loại.', merge_not_found: 'Không tìm thấy mục.', merge_same_item: 'Hãy chọn hai mục khác nhau.' };
  function mergeCard() {
    const m = S.kMerge;
    const a = findK(m.a);
    if (!a) return null;
    const KMm = LAC.KnowledgeModel;
    const ak = KMm.normalizeKey(a.type, a.title);
    // Ứng viên: cùng loại; ưu tiên cùng thuật ngữ / gần trùng.
    const cands = S.knowledge
      .filter((x) => x.type === a.type && x.knowledgeId !== a.knowledgeId)
      .map((x) => { const xk = KMm.normalizeKey(x.type, x.title); return { x, score: xk === ak ? 0 : KMm.isNear(ak, xk) ? 1 : 2 }; })
      .sort((p, q) => p.score - q.score || String(p.x.title).localeCompare(String(q.x.title)))
      .slice(0, 50);
    const pick = el('select', { id: 'k-merge-with', 'aria-label': 'Gộp với mục' }, el('option', { value: '', text: '— chọn mục —' }), cands.map(({ x, score }) => el('option', { value: x.knowledgeId, text: (score < 2 ? '★ ' : '') + itemLabel(x), selected: m.b === x.knowledgeId })));
    const body = el('div', { id: 'k-merge-preview', 'aria-live': 'polite' });
    const close = () => ((S.kMerge = null), render());
    const doPreview = async () => {
      const b = findK(pick.value);
      if (!b) return body.replaceChildren(el('p', { class: 'muted small', text: 'Chọn một mục để xem trước.' }));
      const keep = KMm.defaultKeep(a, b, (a.srs && a.srs.reviewCount) || 0, (b.srs && b.srs.reviewCount) || 0);
      const keepId = m.keepId && [a.knowledgeId, b.knowledgeId].includes(m.keepId) ? m.keepId : keep.knowledgeId;
      const dropId = keepId === a.knowledgeId ? b.knowledgeId : a.knowledgeId;
      const r = await send({ type: M.KNOWLEDGE_MERGE_PREVIEW, data: { keepId, dropId } });
      if (!r.ok) return body.replaceChildren(el('p', { class: 'small', text: MERGE_ERR[r.error] || 'Không xem trước được.' }));
      const p = r.preview;
      const keepRec = findK(keepId);
      body.replaceChildren(
        el('fieldset', { class: 'field' }, el('legend', { text: 'Giữ lại mục' }),
          ...[keepId, dropId].map((id) => el('label', { class: 'row small' }, el('input', { type: 'radio', name: 'k-keep', value: id, checked: id === keepId, onchange: () => { S.kMerge.keepId = id; S.kMerge.b = pick.value; doPreview(); } }), itemLabel(findK(id))))),
        el('div', { class: 'qitem' },
          el('b', { text: itemLabel(p.record) }),
          ...Object.entries(p.record.fields || {}).filter(([, v]) => v).map(([f, v]) => el('p', { class: 'small' }, el('span', { class: 'muted', text: fieldLabel(p.record.type, f) + ': ' }), v)),
          p.record.tags.length ? el('p', { class: 'small muted', text: 'Thẻ: ' + p.record.tags.join(', ') }) : null,
          p.record.note ? el('p', { class: 'small muted', text: p.record.note }) : null),
        el('p', { class: 'small', id: 'k-merge-scope', text: `“${p.dropped.title}” sẽ bị xoá sau khi gộp${p.droppedReviewCount ? ` và ${p.droppedReviewCount} lượt ôn của nó không được chuyển sang` : ''}. Nếu đang bật đồng bộ kiến thức, mục bị gộp cũng sẽ bị xoá ở các thiết bị khác và không tự khôi phục.` }),
        ...p.warnings.map((w) => el('p', { class: 'small', role: 'note', text: MERGE_WARN[w] || w })),
        el('div', { class: 'row' },
          el('button', { class: 'btn small primary', id: 'k-merge-confirm', text: 'Gộp', onclick: async () => {
            const res = await send({ type: M.KNOWLEDGE_MERGE, data: { keepId, dropId, keepUpdatedAt: p.keepUpdatedAt, dropUpdatedAt: p.dropUpdatedAt } });
            if (!res.ok) return toast(MERGE_ERR[res.error] || 'Không gộp được');
            toast(`Đã gộp vào “${keepRec ? keepRec.title : ''}”`);
            S.kMerge = null;
            await loadKnowledge();
            render();
          } }),
          el('button', { class: 'btn small', text: 'Huỷ', onclick: close }))
      );
    };
    pick.addEventListener('change', () => { S.kMerge.b = pick.value; S.kMerge.keepId = null; doPreview(); });
    if (m.b) setTimeout(doPreview, 0);
    return el('div', { class: 'card', id: 'k-merge' },
      el('div', { class: 'card-head' }, el('h2', { text: 'Gộp mục' }), el('button', { class: 'btn small', text: 'Đóng', onclick: close })),
      el('p', { class: 'muted small', text: `Gộp “${itemLabel(a)}” với một mục cùng loại. LAC không bao giờ tự gộp — bạn xem trước rồi mới xác nhận.` }),
      el('label', { class: 'field' }, 'Gộp với', pick),
      body);
  }

  // ------------------------------------------------------------------ WP3: Quick Capture (≤ 3 thao tác: mở → gõ → Enter)
  function openQuickCapture() {
    S.qc = { term: '', type: 'vocabulary', typeTouched: false, sense: '', meaning: '', example: '', attach: true };
    S.kEditing = null;
    S.kDetail = null;
    S.view = 'knowledge';
    applyView();
    render();
    loadKnowledge()
      .then(() => S.view === 'knowledge' && S.qc && render())
      .catch(() => {});
    setTimeout(() => {
      const t = document.getElementById('qc-term');
      if (t) t.focus();
    }, 0);
  }
  /** Phiên đang học của tab (để gắn mục vào phiên) — chỉ phiên đề STUDY4 có sessionId. */
  function captureSession() {
    const s = S.tabView && S.tabView.session;
    return s && s.sessionId && s.testId ? s : null;
  }
  function quickCaptureCard() {
    const q = S.qc;
    const groups = C.KnowledgeGroups;
    const groupOf = (type) => (groups.find((g) => g.types.includes(type)) || groups[0]).id;
    const sess = captureSession();
    const term = el('input', { type: 'text', id: 'qc-term', value: q.term, maxlength: String(C.KnowledgeLimits.titleMax), autocomplete: 'off', 'aria-label': 'Thuật ngữ', placeholder: 'vd. take over, deadline…' });
    const chipBox = el('div', { class: 'chips', role: 'group', 'aria-label': 'Loại' });
    const paraBox = el('label', { class: 'row small', id: 'qc-para' });
    const guessNote = el('span', { class: 'muted small', id: 'qc-guess', 'data-ai-feature': '', 'aria-live': 'polite' });
    const drawChips = () => {
      const g = groupOf(q.type);
      chipBox.replaceChildren(
        ...groups.map((x) =>
          el('button', {
            type: 'button',
            class: 'chip-btn' + (x.id === g ? ' on' : ''),
            'aria-pressed': String(x.id === g),
            'data-group': x.id,
            text: x.label,
            onclick: () => {
              q.type = x.types[0];
              q.typeTouched = true;
              guessNote.textContent = '';
              drawChips();
            },
          })
        )
      );
      // Nhóm "Từ vựng" gồm cả Paraphrase: một ô đánh dấu để chọn kiểu con.
      paraBox.replaceChildren(
        ...(g === 'vocabulary'
          ? [el('input', { type: 'checkbox', id: 'qc-paraphrase', checked: q.type === 'paraphrase', onchange: (e) => ((q.type = e.target.checked ? 'paraphrase' : 'vocabulary'), (q.typeTouched = true)) }), 'Đây là một cách nói khác (paraphrase)']
          : [])
      );
    };
    drawChips();
    term.addEventListener('input', () => {
      q.term = term.value;
      // Đoán loại từ CHÍNH chữ người dùng gõ (quy tắc đơn giản, chạy trên máy). Tắt khi bật "Ẩn mọi tính năng AI và gợi ý".
      if (!q.typeTouched && !hideAi()) {
        const t = KS.guessType(term.value);
        if (t && t !== q.type) {
          q.type = t;
          drawChips();
          guessNote.textContent = `LAC đoán: ${K_TYPE_LABEL[t]} — bấm loại khác nếu chưa đúng.`;
        }
      }
    });
    const bind = (key, attrs, tag = 'input') => {
      const x = el(tag, { ...attrs, value: q[key] });
      x.addEventListener('input', () => (q[key] = x.value));
      return x;
    };
    const sense = bind('sense', { type: 'text', id: 'qc-sense', maxlength: String(C.KnowledgeLimits.senseKeyMax), placeholder: 'vd. n. địa chỉ', 'aria-label': 'Từ loại / nghĩa này (tuỳ chọn)' });
    const meaning = bind('meaning', { type: 'text', id: 'qc-meaning', maxlength: String(C.KnowledgeLimits.fieldValueMax), placeholder: 'Nghĩa hoặc ghi chú ngắn', 'aria-label': 'Nghĩa hoặc ghi chú' });
    const example = bind('example', { id: 'qc-example', maxlength: String(C.KnowledgeLimits.contextTextMax), placeholder: 'Một câu do chính bạn đặt', 'aria-label': 'Ví dụ của bạn', 'aria-describedby': 'qc-example-hint', rows: '2' }, 'textarea');
    const attach = sess ? el('input', { type: 'checkbox', id: 'qc-attach', checked: q.attach, onchange: (e) => (q.attach = e.target.checked) }) : null;
    const dupBox = el('div', { id: 'qc-dup', 'aria-live': 'polite' });
    let senseConfirmed = false;
    const close = () => ((S.qc = null), render());
    const save = async () => {
      const t = q.term.trim();
      if (!t) {
        toast('Hãy gõ thuật ngữ trước');
        return document.getElementById('qc-term') && document.getElementById('qc-term').focus();
      }
      const fields = buildQuickFields(q.type, t, q.meaning.trim());
      const ex = q.example.trim();
      const item = {
        type: q.type,
        title: t,
        fields,
        senseKey: q.sense,
        masteryLevel: 0,
        note: '',
        tags: [],
        context: ex ? { text: ex, authoredBy: 'user', sourceKind: 'own_sentence' } : null,
        source: sess && q.attach ? { sessionId: sess.sessionId, testId: sess.testId } : null,
      };
      const chk = await send({ type: M.KNOWLEDGE_CHECK_DUPLICATE, item });
      const d = chk.ok ? chk.result : null;
      if (d && d.exact) return showExactDuplicate(dupBox, d.exact);
      if (d && d.senseAmbiguous && !senseConfirmed) {
        return showSenseQuestion(dupBox, d.otherSenses, () => {
          senseConfirmed = true;
          save();
        });
      }
      const res = await send({ type: M.SAVE_KNOWLEDGE, item });
      if (res.ok) {
        toast(['Đã lưu vào kho', d ? dupNotice(d) : ''].filter(Boolean).join(' · '));
        anim.react(MS.CELEBRATE);
        S.qc = null;
        await loadKnowledge();
        render();
      } else if (res.error === 'duplicate_knowledge') toast('Mục này đã có trong kho — hãy mở mục cũ để bổ sung');
      else toast(knowledgeErrorText(res.error));
    };
    // Enter ở các ô một dòng = Lưu (ô ví dụ nhiều dòng: Ctrl/⌘ + Enter).
    for (const x of [term, sense, meaning]) x.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && (e.preventDefault(), save()));
    example.addEventListener('keydown', (e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && (e.preventDefault(), save()));
    return el(
      'div',
      { class: 'card', id: 'qc-card', role: 'region', 'aria-label': 'Lưu nhanh' },
      el('div', { class: 'card-head' }, el('h2', { text: '＋ Lưu nhanh' }), el('button', { class: 'btn small', type: 'button', text: 'Đóng', onclick: close })),
      el('label', { class: 'field' }, 'Thuật ngữ', term),
      chipBox,
      paraBox,
      guessNote,
      el('label', { class: 'field' }, 'Từ loại / nghĩa này (tuỳ chọn)', sense),
      el('label', { class: 'field' }, 'Nghĩa / ghi chú', meaning),
      el('label', { class: 'field' }, 'Ví dụ của bạn (tuỳ chọn)', example, el('span', { class: 'muted small', id: 'qc-example-hint', text: 'Đừng chép câu hỏi, đáp án hay transcript nhé — câu của bạn là tốt nhất.' })),
      attach ? el('label', { class: 'switch' }, attach, el('span', {}, el('div', { text: 'Gắn vào phiên đang học' }), el('div', { class: 'muted small', text: sess.testTitle || `Đề #${sess.testId}` }))) : null,
      dupBox,
      el('div', { class: 'row', style: 'margin-top:6px' }, el('button', { class: 'btn primary', type: 'button', id: 'qc-save', text: 'Lưu (Enter)', onclick: save }), el('button', { class: 'btn small', type: 'button', text: 'Mở form đầy đủ', onclick: () => openKnowledgeForm({ type: q.type, fields: buildQuickFields(q.type, q.term.trim(), q.meaning.trim()), senseKey: q.sense }) }))
    );
  }
  /** Ánh xạ "thuật ngữ + nghĩa/ghi chú" của Quick Capture vào trường của từng loại (khớp KM.REVIEW_SPEC → đủ để ôn khi có nghĩa). */
  function buildQuickFields(type, term, meaning) {
    const m = meaning || '';
    switch (type) {
      case 'vocabulary':
      case 'phrasalVerb':
      case 'idiom':
        return { term, meaningVi: m };
      case 'collocation':
        return { phrase: term, meaningVi: m };
      case 'paraphrase':
        return { original: term, paraphrase: m };
      case 'grammar':
        return { point: term, rule: m };
      case 'tip':
        return { content: [term, m].filter(Boolean).join('\n') };
      case 'errorPattern':
        return { category: term, description: m };
      case 'personalNote':
      case 'insight':
        return { content: [term, m].filter(Boolean).join('\n') };
      default:
        return { term, meaningVi: m };
    }
  }
  const KNOWLEDGE_ERR = {
    knowledge_limit: 'Kho đã đạt giới hạn 20.000 mục.',
    sense_key_too_long: 'Phần "từ loại / nghĩa" quá dài (tối đa 40 ký tự).',
    title_too_long: 'Thuật ngữ quá dài (tối đa 200 ký tự).',
    context_too_long: 'Câu ví dụ quá dài (tối đa 500 ký tự).',
    unknown_knowledge: 'Không tìm thấy mục — có thể đã bị xoá.',
    invalid_status: 'Trạng thái không hợp lệ.',
  };
  const knowledgeErrorText = (code) => KNOWLEDGE_ERR[code] || 'Không lưu được';

  // ------------------------------------------------------------------ WP3: Chi tiết mục
  const fmtDay = (ts) => (Number.isFinite(ts) ? new Date(ts).toLocaleDateString('vi-VN') : '—');
  function knowledgeDetail() {
    const k = findK(S.kDetail);
    if (!k) {
      S.kDetail = null;
      return null;
    }
    const st = kStatus(k);
    const ready = KMx.reviewReadiness(k);
    const close = () => ((S.kDetail = null), render());
    const tk = KMx.termKey(k);
    const senses = tk ? S.knowledge.filter((x) => x.knowledgeId !== k.knowledgeId && KMx.termKey(x) === tk) : [];
    const senseIds = new Set(senses.map((x) => x.knowledgeId));
    const related = S.knowledge
      .filter((x) => x.knowledgeId !== k.knowledgeId && !senseIds.has(x.knowledgeId))
      .map((x) => {
        const sameTag = (k.tags || []).find((t) => (x.tags || []).includes(t));
        const sameSession = k.source && k.source.sessionId && x.source && x.source.sessionId === k.source.sessionId;
        return sameTag ? { x, why: `cùng thẻ “${sameTag}”` } : sameSession ? { x, why: 'cùng phiên học' } : null;
      })
      .filter(Boolean)
      .slice(0, 5);
    // "Có thể liên quan" (gần trùng chính tả, theo quy tắc) — ẩn khi bật "Ẩn mọi tính năng AI và gợi ý" (K13).
    const nk = KMx.normalizeKey(k.type, k.title);
    const near = hideAi() || !nk ? [] : S.knowledge.filter((x) => x.type === k.type && x.knowledgeId !== k.knowledgeId && !senseIds.has(x.knowledgeId) && KMx.isNear(nk, KMx.normalizeKey(x.type, x.title))).slice(0, 3);
    const link = (x, extra) => el('button', { type: 'button', class: 'linkish', text: itemLabel(x) + (extra ? ` · ${extra}` : ''), onclick: () => ((S.kDetail = x.knowledgeId), render()) });
    const setStatus = async (status, okText) => {
      const r = await send({ type: M.KNOWLEDGE_SET_STATUS, knowledgeId: k.knowledgeId, status });
      if (!r.ok) return toast(knowledgeErrorText(r.error));
      toast(okText);
      await loadKnowledge();
      render();
    };
    const missing = ready === 'incomplete' ? KMx.missingForReview(k).map((g) => g.map((f) => (f === 'title' ? 'tiêu đề' : fieldLabel(k.type, f))).join(' hoặc ')) : [];
    const lastAt = (k.srs && k.srs.lastReviewedAt) || (k.mastery && k.mastery.lastReviewedAt) || null;
    const dueAt = k.srs && Number.isFinite(k.srs.dueAt) ? k.srs.dueAt : null;
    const ex = k.context && k.context.text ? k.context.text : null;
    const src = k.source || {};
    return el(
      'div',
      { class: 'card', id: 'k-detail', role: 'region', 'aria-label': `Chi tiết: ${itemLabel(k)}` },
      el('div', { class: 'card-head' }, el('h2', { text: itemLabel(k) }), el('button', { class: 'btn small', type: 'button', text: 'Đóng', onclick: close })),
      el('div', { class: 'row' }, el('span', { class: 'tag', text: K_TYPE_LABEL[k.type] || k.type }), el('span', { class: 'tag st-' + st, id: 'k-detail-status', text: K_STATUS[st] || st }), el('span', { class: 'muted small', text: K_ORIGIN[k.origin || 'user'] || '' })),
      missing.length ? el('p', { class: 'small warn-text', text: `Chờ bổ sung: thiếu ${missing.join(', ')} — bổ sung để đưa vào ôn tập.` }) : null,
      ...Object.entries(k.fields || {})
        .filter(([, v]) => v)
        .map(([f, v]) => el('p', { class: 'small' }, el('span', { class: 'muted', text: fieldLabel(k.type, f) + ': ' }), v)),
      ex ? el('div', { class: 'qitem' }, el('p', { class: 'muted small', text: 'Ví dụ của bạn' }), el('p', { class: 'small', text: ex })) : null,
      k.note ? el('p', { class: 'muted small', text: k.note }) : null,
      (k.tags || []).length ? el('p', { class: 'small muted', text: 'Thẻ: ' + k.tags.join(', ') }) : null,
      senses.length ? el('div', {}, el('h3', { text: 'Các nghĩa khác của từ này' }), el('div', { class: 'stack' }, senses.map((x) => link(x)))) : null,
      el('h3', { text: 'Nguồn gốc' }),
      el(
        'dl',
        { class: 'kv' },
        el('dt', { text: 'Tạo ngày' }), el('dd', { text: fmtDay(k.createdAt) }),
        el('dt', { text: 'Cách tạo' }), el('dd', { text: K_ORIGIN[k.origin || 'user'] || '—' }),
        src.testId ? el('dt', { text: 'Từ phiên học' }) : null,
        src.testId ? el('dd', { text: `Đề #${src.testId}${src.questionNumber != null ? ' · câu ' + src.questionNumber : ''}` }) : null
      ),
      el('h3', { text: 'Học tập' }),
      el(
        'dl',
        { class: 'kv' },
        el('dt', { text: 'Trạng thái' }), el('dd', { text: K_STATUS[st] || st }),
        el('dt', { text: 'Mức' }), el('dd', { text: `${(k.mastery && k.mastery.level) || 0}/5 · ${(k.mastery && k.mastery.label) || 'Mới gặp'}` }),
        el('dt', { text: 'Lần ôn gần nhất' }), el('dd', { text: lastAt ? fmtDateTime(lastAt) : 'Chưa ôn' }),
        el('dt', { text: 'Lần ôn tới' }), el('dd', { text: dueAt ? fmtDateTime(dueAt) : ready === 'ready' && st !== 'archived' ? 'Chưa lên lịch' : '—' })
      ),
      related.length || near.length
        ? el('div', {}, el('h3', { text: 'Liên quan' }), el('div', { class: 'stack' }, ...related.map(({ x, why }) => link(x, why)), ...near.map((x) => el('span', { 'data-ai-feature': '' }, link(x, 'có thể liên quan')))))
        : null,
      el(
        'div',
        { class: 'row', style: 'margin-top:8px' },
        el('button', { class: 'btn small', type: 'button', text: 'Sửa', onclick: () => openKnowledgeForm({ ...k, masteryLevel: k.mastery && k.mastery.level }) }),
        ready === 'ready' && st !== 'mastered' ? el('button', { class: 'btn small', type: 'button', id: 'k-mark-mastered', text: 'Đánh dấu đã thuộc', onclick: () => setStatus('mastered', 'Đã đánh dấu đã thuộc') }) : null,
        st === 'archived'
          ? el('button', { class: 'btn small', type: 'button', id: 'k-unarchive', text: 'Bỏ lưu trữ', onclick: () => setStatus(null, 'Đã bỏ lưu trữ') })
          : el('button', { class: 'btn small', type: 'button', id: 'k-archive', text: 'Lưu trữ', onclick: () => setStatus('archived', 'Đã lưu trữ — mục không vào hàng ôn') }),
        el('button', { class: 'btn small danger', type: 'button', id: 'k-detail-delete', text: 'Xoá', onclick: () => deleteKnowledgeItem(k) })
      )
    );
  }
  /** Xoá một mục — hộp xác nhận nêu rõ PHẠM VI (contract C-12): máy này; nếu bật đồng bộ kiến thức thì cả máy chủ và thiết bị khác. */
  async function deleteKnowledgeItem(k) {
    const scope = kSyncOn()
      ? `Xoá “${itemLabel(k)}”?\n\nMục sẽ bị xoá trên máy này. Vì bạn đang bật đồng bộ kiến thức, mục cũng sẽ bị xoá trên máy chủ và ở các thiết bị khác khi chúng đồng bộ. Nhật ký ôn của mục bị xoá theo. Không tự khôi phục.`
      : `Xoá “${itemLabel(k)}”?\n\nMục và nhật ký ôn của nó sẽ bị xoá trên máy này. Không tự khôi phục.`;
    if (!confirm(scope)) return;
    const r = await send({ type: M.DELETE_KNOWLEDGE, knowledgeId: k.knowledgeId });
    if (!r.ok) return toast('Không xoá được');
    if (S.kDetail === k.knowledgeId) S.kDetail = null;
    toast('Đã xoá mục');
    await loadKnowledge();
    render();
  }

  // ------------------------------------------------------------------ WP3: thanh tìm / lọc / sắp xếp
  function knowledgeFilters(f, counts) {
    const quick = el(
      'div',
      { class: 'chips', role: 'group', 'aria-label': 'Lọc nhanh' },
      K_QUICK.map(([id, label]) => el('button', { type: 'button', class: 'chip-btn' + (f.quick === id ? ' on' : ''), 'aria-pressed': String(f.quick === id), 'data-quick': id, text: `${label} (${counts.quick[id]})`, onclick: () => setKf({ quick: f.quick === id ? '' : id }) }))
    );
    const groups = el(
      'div',
      { class: 'chips', role: 'group', 'aria-label': 'Nhóm' },
      C.KnowledgeGroups.map((g) => {
        const on = f.groups.includes(g.id);
        return el('button', { type: 'button', class: 'chip-btn' + (on ? ' on' : ''), 'aria-pressed': String(on), 'data-group': g.id, text: `${g.label} (${counts.groups[g.id] || 0})`, onclick: () => setKf({ groups: on ? f.groups.filter((x) => x !== g.id) : [...f.groups, g.id] }) });
      })
    );
    const sort = el('select', { id: 'k-sort', 'aria-label': 'Sắp xếp', onchange: (e) => setKf({ sort: e.target.value }) }, K_SORT.map(([v, l]) => el('option', { value: v, text: l, selected: f.sort === v })));
    const adv = KS.activeCount({ ...f, groups: [], quick: '' });
    const advBtn = el('button', { type: 'button', class: 'btn small', id: 'k-adv-toggle', 'aria-expanded': String(!!S.kAdv), 'aria-controls': 'k-adv', text: `Lọc nâng cao${adv ? ` (${adv})` : ''}`, onclick: () => ((S.kAdv = !S.kAdv), render()) });
    const any = KS.activeCount(f) > 0;
    const parts = [quick, groups, el('div', { class: 'row' }, el('label', { class: 'row small' }, 'Sắp xếp', sort), advBtn, any ? el('button', { type: 'button', class: 'btn small', id: 'k-clear', text: 'Xoá bộ lọc', onclick: () => setKf({ ...KS.EMPTY, sort: f.sort }) }) : null)];
    if (S.kAdv) {
      const fac = KS.facets(S.knowledge);
      const check = (key, value, label) => {
        const on = f[key].includes(value);
        return el('label', { class: 'row small' }, el('input', { type: 'checkbox', checked: on, onchange: () => setKf({ [key]: on ? f[key].filter((x) => x !== value) : [...f[key], value] }) }), label);
      };
      const lv = (value, key, aria) => el('select', { 'aria-label': aria, onchange: (e) => setKf({ [key]: Number(e.target.value) }) }, [0, 1, 2, 3, 4, 5].map((n) => el('option', { value: String(n), text: String(n), selected: value === n })));
      const pick = (key, list, aria, all) => el('select', { 'aria-label': aria, onchange: (e) => setKf({ [key]: e.target.value }) }, el('option', { value: '', text: all }), list.map((x) => el('option', { value: x.value, text: `${key === 'testId' ? 'Đề #' : ''}${x.value} (${x.count})`, selected: f[key] === x.value })));
      const date = (key, aria) => el('input', { type: 'date', value: f[key], 'aria-label': aria, onchange: (e) => setKf({ [key]: e.target.value }) });
      parts.push(
        el(
          'div',
          { id: 'k-adv', class: 'kadv' },
          el('fieldset', {}, el('legend', { text: 'Trạng thái' }), el('div', { class: 'chips' }, Object.entries(K_STATUS).map(([id, label]) => check('statuses', id, label)))),
          el('fieldset', {}, el('legend', { text: 'Mức' }), el('div', { class: 'row small' }, 'từ', lv(f.levelMin, 'levelMin', 'Mức thấp nhất'), 'đến', lv(f.levelMax, 'levelMax', 'Mức cao nhất'))),
          el('fieldset', {}, el('legend', { text: 'Nguồn' }), el('div', { class: 'chips' }, C.KnowledgeOrigin.map((o) => check('origins', o, K_ORIGIN[o])))),
          fac.tags.length ? el('label', { class: 'field' }, 'Thẻ', pick('tag', fac.tags, 'Lọc theo thẻ', 'Mọi thẻ')) : null,
          fac.tests.length ? el('label', { class: 'field' }, 'Đề', pick('testId', fac.tests, 'Lọc theo đề', 'Mọi đề')) : null,
          el('fieldset', {}, el('legend', { text: 'Ngày tạo' }), el('div', { class: 'row small' }, 'từ', date('from', 'Tạo từ ngày'), 'đến', date('to', 'Tạo đến ngày')))
        )
      );
    }
    return parts;
  }

  function renderKnowledge() {
    const root = document.getElementById('view-knowledge');
    if (!S.kf) S.kf = KS.normalizeFilter({});
    const q = S.kQuery || '';
    const f = KS.normalizeFilter({ ...S.kf, q });
    const now = Date.now();
    const items = KS.apply(S.knowledge, f, now);
    // Số đếm của chip: tính trên kho đã áp các điều kiện KHÁC (từ khoá + lọc nâng cao) để con số khớp kết quả khi bấm.
    const base = KS.apply(S.knowledge, { ...f, groups: [], quick: '' }, now);
    const counts = { groups: {}, quick: {} };
    for (const g of C.KnowledgeGroups) counts.groups[g.id] = base.filter((k) => g.types.includes(k.type)).length;
    const baseG = f.groups.length ? KS.apply(S.knowledge, { ...f, quick: '' }, now) : base;
    for (const [id] of K_QUICK) counts.quick[id] = KS.apply(baseG, { quick: id }, now).length;
    const search = el('input', { type: 'search', id: 'k-search', placeholder: 'Tìm trong kho (gõ không dấu cũng được)…', 'aria-label': 'Tìm trong kho kiến thức', value: q });
    // Tìm khi gõ nhưng không vẽ lại cả ô nhập (giữ con trỏ): chỉ vẽ lại sau 250ms ngừng gõ.
    let tmr = null;
    search.addEventListener('input', () => {
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        S.kQuery = search.value;
        render();
        const again = document.getElementById('k-search');
        if (again) {
          again.focus();
          again.setSelectionRange(again.value.length, again.value.length);
        }
      }, 250);
    });
    const filtered = q.trim() || KS.activeCount(f) > 0;
    const loading = S.knowledgeLoaded === false;
    const empty = loading
      ? el('p', { class: 'empty', role: 'status', text: 'Đang tải kho kiến thức…' })
      : el(
          'div',
          { class: 'empty', id: 'k-empty' },
          el('p', { text: S.knowledge.length ? 'Không có mục nào khớp bộ lọc / từ khoá.' : 'Kho còn trống. Bấm "＋ Lưu nhanh" để ghi một từ trong vài giây, hoặc "+ Thêm" để điền form đầy đủ — từ vựng, ngữ pháp, phrasal verb, idiom, lỗi sai cần ôn, ghi chú cá nhân… Từ Review Mode, bấm "Lưu vào kho kiến thức" ở câu bạn muốn ghi nhớ.' }),
          S.knowledge.length && filtered ? el('button', { type: 'button', class: 'btn small', text: 'Xoá bộ lọc và từ khoá', onclick: () => ((S.kQuery = ''), setKf({ ...KS.EMPTY, sort: f.sort })) }) : null
        );
    const sess = captureSession();
    const detail = S.kDetail ? knowledgeDetail() : null;
    if (detail) detail.setAttribute('data-rev', String(S.kRev));
    // paint(): thẻ không đổi giữ nguyên; ô đang gõ không mất con trỏ khi kho vừa tải xong.
    paint(
      root,
      [
        S.qc ? sticky(S.qc, quickCaptureCard, `${sess ? sess.sessionId + '|' + (sess.testTitle || '') : ''}|${hideAi()}`) : null,
        S.kEditing ? sticky(S.kEditing, knowledgeForm) : null,
        S.kMerge ? sticky(S.kMerge, mergeCard, String(S.kRev)) : null,
        detail,
        sgView.node(), // WP8c: gợi ý theo luật (null khi đóng hoặc khi bật "Ẩn mọi tính năng AI và gợi ý")
        el(
          'div',
          { class: 'card' },
          el('div', { class: 'card-head' }, el('h2', { text: `Kho kiến thức (${S.knowledge.length})` }), el('div', { class: 'row' }, el('button', { class: 'btn small soft', type: 'button', id: 'k-quick', text: '＋ Lưu nhanh', onclick: openQuickCapture }), el('button', { class: 'btn small soft', type: 'button', text: '+ Thêm', onclick: () => openKnowledgeForm({}) }), hideAi() ? null : el('button', { class: 'btn small soft', type: 'button', id: 'k-suggest', 'data-ai-feature': '', 'aria-expanded': String(sgView.isOpen()), text: '🔧 Gợi ý', onclick: () => (sgView.isOpen() ? sgView.close() : sgView.open()) }))),
          el('div', { class: 'kfilters one' }, search),
          ...knowledgeFilters(f, counts),
          filtered ? el('p', { class: 'muted small', id: 'k-count', role: 'status', text: `Hiển thị ${items.length}/${S.knowledge.length} mục` }) : null
        ),
        items.length
          ? el(
              'div',
              { class: 'qlist', id: 'k-list', 'data-rev': String(S.kRev) },
              items.slice(0, 200).map((k) => {
                const st = kStatus(k);
                return el(
                  'div',
                  { class: 'qitem', 'data-kid': k.knowledgeId },
                  el(
                    'div',
                    { class: 'row' },
                    el('span', { class: 'tag', text: K_TYPE_LABEL[k.type] || k.type }),
                    el('button', { type: 'button', class: 'linkish ktitle', 'aria-label': `Xem chi tiết “${itemLabel(k)}”`, onclick: () => ((S.kDetail = k.knowledgeId), (S.kEditing = null), render(), window.scrollTo(0, 0)) }, el('b', { text: k.title || '(chưa đặt tên)' })),
                    k.senseKey ? el('span', { class: 'muted small', text: `(${k.senseKey})` }) : null,
                    el('span', { class: 'tag st-' + st, text: K_STATUS[st] || st }),
                    k.origin === 'rules' ? el('span', { class: 'muted small', title: 'Tạo theo quy tắc', text: '🔧' }) : k.origin === 'import' ? el('span', { class: 'muted small', title: 'Nhập từ file', text: '📥' }) : null,
                    el('span', { class: 'muted small', text: k.mastery ? k.mastery.label : '' }),
                    k.testData ? el('span', { class: 'tag unanswered', text: 'thử nghiệm' }) : null
                  ),
                  ...Object.entries(k.fields || {})
                    .filter(([, v]) => v)
                    .slice(0, 3)
                    .map(([f2, v]) => el('p', { class: 'small' }, el('span', { class: 'muted', text: fieldLabel(k.type, f2) + ': ' }), v)),
                  k.note ? el('p', { class: 'muted small', text: k.note }) : null,
                  el(
                    'div',
                    { class: 'row' },
                    el('button', { class: 'btn small', type: 'button', text: 'Sửa', onclick: () => openKnowledgeForm({ ...k, masteryLevel: k.mastery && k.mastery.level }) }),
                    el('button', { class: 'btn small', type: 'button', text: 'Gộp…', 'aria-label': `Gộp “${k.title}” với mục khác`, onclick: () => { S.kMerge = { a: k.knowledgeId, b: null, keepId: null }; render(); } }),
                    el('button', { class: 'btn small danger', type: 'button', text: 'Xoá', 'aria-label': `Xoá “${itemLabel(k)}”`, onclick: () => deleteKnowledgeItem(k) })
                  )
                );
              }),
              items.length > 200 ? el('p', { class: 'muted small', text: `Đang hiện 200/${items.length} mục đầu — hãy thu hẹp bằng từ khoá hoặc bộ lọc.` }) : null
            )
          : empty,
      ].filter(Boolean)
    );
  }

  // ------------------------------------------------------------------ DATA view
  function renderData() {
    const root = document.getElementById('view-data');
    const o = S.overview || { recent: [], queueStats: {} };
    const q = o.queueStats || {};
    // CX-FS-01: phạm vi xuất nằm ở S.ui.includeTestData; hai nút xuất (JSON, CSV — khác thẻ) đọc giá trị này LÚC BẤM.
    const incTD = el('input', { type: 'checkbox', id: 'export-test-data', checked: S.ui.includeTestData, onchange: (e) => (S.ui.includeTestData = e.target.checked) });
    const pre = el('pre', { class: 'json', hidden: S.ui.json == null, text: S.ui.json || '' });
    const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const MAX = 10 * 1024 * 1024;
      const IMPORT_ERR = {
        file_too_large: 'File lớn hơn 10 MB',
        malformed_json: 'File không phải JSON hợp lệ',
        wrong_format: 'File không phải bản xuất của LAC',
        incompatible_version: 'Phiên bản dữ liệu không tương thích',
        schema_invalid: 'Dữ liệu không đúng lược đồ',
        duplicate_id: 'File có mã trùng lặp',
        orphan_event: 'File có sự kiện không thuộc phiên nào',
        orphan_review_log: 'File có lượt ôn không thuộc mục kiến thức nào',
        review_test_data_mismatch: 'File có lượt ôn dữ liệu thử gắn vào mục học thật',
        review_log_limit: 'Một mục kiến thức sẽ vượt 10.000 lượt ôn sau khi nhập', // CX-WP11-01
      };
      try {
        if (f.size > MAX) {
          toast('Không nhập: file lớn hơn 10 MB. Dữ liệu hiện có không thay đổi.', 4000);
        } else {
          // Gửi NGUYÊN VĂN nội dung file; service worker tự giới hạn dung lượng, parse và kiểm tra theo DATA_SCHEMA.
          const r = await send({ type: M.IMPORT, text: await f.text() });
          if (r.ok) S.ui.json = null;
          if (r.ok) toast(`Đã nhập: ${r.counts.sessions} phiên, ${r.counts.events} sự kiện (bỏ qua ${r.counts.skipped} mục đã có)`, 4000);
          else {
            const first = (r.details || [])[0];
            toast(`Không nhập: ${IMPORT_ERR[r.error] || r.error}${first ? ` (${first.path}: ${first.message})` : ''}. Dữ liệu hiện có không thay đổi.`, 6000);
          }
        }
        load();
      } catch (e) {
        toast('Không đọc được file. Dữ liệu hiện có không thay đổi.');
      }
      file.value = '';
    });
    // ── WP4 (Track B): kho kiến thức — xuất CSV (K10) và xoá theo nhóm loại/khoảng ngày tạo, trên máy này hoặc chỉ trên máy chủ (C-12).
    function knowledgeDataCard() {
      const KERR = {
        filter_required: 'Chọn ít nhất một loại hoặc một mốc ngày',
        invalid_types: 'Loại kiến thức không hợp lệ',
        invalid_range: 'Khoảng ngày không hợp lệ (ngày bắt đầu phải trước ngày kết thúc)',
      };
      // Trạng thái form giữ trong S → không mất khi side panel render lại (làm mới nền / chuyển tab).
      const F = (S.kdel = S.kdel || { open: false, types: [], from: '', to: '', scope: 'device', out: '' });
      const typeBoxes = C.KnowledgeTypes.map((t) => el('label', { class: 'switch small' }, el('input', {
        type: 'checkbox', value: t.id, 'data-ktype': t.id, checked: F.types.includes(t.id),
        onchange: (e) => (F.types = e.target.checked ? [...new Set([...F.types, t.id])] : F.types.filter((x) => x !== t.id)),
      }), t.label));
      const from = el('input', { type: 'date', id: 'kdel-from', 'aria-label': 'Tạo từ ngày', value: F.from, onchange: (e) => (F.from = e.target.value) });
      const to = el('input', { type: 'date', id: 'kdel-to', 'aria-label': 'Tạo đến hết ngày', value: F.to, onchange: (e) => (F.to = e.target.value) });
      const canServer = !!(S.cloud && S.cloud.configured && S.cloud.signedIn);
      const knowledgeSync = () => !!(cloudActive() && S.cloud.account && S.cloud.account.consent && S.cloud.account.consent.knowledge); // tính lúc bấm
      const scope = el('select', { id: 'kdel-scope', 'aria-label': 'Phạm vi xoá', onchange: (e) => (F.scope = e.target.value) },
        el('option', { value: 'device', text: 'Máy này', selected: F.scope !== 'server' }),
        canServer ? el('option', { value: 'server', text: 'Chỉ trên máy chủ ENGLISH OS', selected: F.scope === 'server' }) : null);
      const out = el('p', { class: 'small', id: 'kdel-preview', role: 'status', text: F.out });
      const say = (t) => ((F.out = t), out.isConnected ? (out.textContent = t) : render());
      const dayStart = (v) => (v ? new Date(v + 'T00:00:00').getTime() : null); // nửa đêm giờ máy
      const filter = () => ({
        types: typeBoxes.map((l) => l.querySelector('input')).filter((i) => i.checked).map((i) => i.value),
        from: dayStart(from.value),
        to: to.value ? dayStart(to.value) + 24 * 3600 * 1000 : null, // "đến hết ngày" → [from, to)
      });
      const describe = (f) => {
        const lab = Object.fromEntries(C.KnowledgeTypes.map((t) => [t.id, t.label]));
        const parts = [];
        if (f.types.length) parts.push('loại: ' + f.types.map((t) => lab[t] || t).join(', '));
        if (from.value) parts.push('tạo từ ' + from.value);
        if (to.value) parts.push('đến hết ' + to.value);
        return parts.join('; ') || '(chưa chọn)';
      };
      const previewBtn = el('button', { class: 'btn small', id: 'kdel-preview-btn', text: 'Xem trước', onclick: async () => {
        if (scope.value === 'server') return say('Máy chủ không cho xem trước: số mục bị xoá sẽ hiển thị sau khi xoá.');
        const r = await send({ type: M.PRIVACY_DELETE_KNOWLEDGE, filter: filter(), dryRun: true });
        say(r.ok ? `${r.preview.count} mục khớp (kèm ${r.preview.reviews} lượt ôn) trên máy này.` : KERR[r.error] || r.message || 'Không xem trước được');
      } });
      const delBtn = el('button', { class: 'btn danger small', id: 'kdel-run', text: 'Xoá các mục khớp', onclick: async () => {
        const f = filter();
        if (scope.value === 'server') {
          const ans = prompt(`Xoá trên MÁY CHỦ mọi mục kiến thức khớp (${describe(f)}).\nDữ liệu trên máy này KHÔNG bị xoá; thiết bị khác đang bật đồng bộ kiến thức sẽ tự xoá bản của chúng ở lần đồng bộ tới.\nGõ XOA KIEN THUC để xác nhận:`);
          if (ans !== 'XOA KIEN THUC') return toast('Đã huỷ');
          const r = await send({ type: M.CLOUD_DELETE_SERVER_KNOWLEDGE, filter: f, confirm: 'DELETE_KNOWLEDGE_SELECTION' });
          if (!r.ok) return toast(KERR[r.error] || r.message || 'Không xoá được', 4500);
          toast(`Đã xoá ${(r.result && r.result.deleted) || 0} mục trên máy chủ`, 4000);
          Object.assign(F, { types: [], from: '', to: '', out: '' });
          return load();
        }
        const pv = await send({ type: M.PRIVACY_DELETE_KNOWLEDGE, filter: f, dryRun: true });
        if (!pv.ok) return toast(KERR[pv.error] || pv.message || 'Không xoá được', 4500);
        if (!pv.preview.count) return toast('Không có mục nào khớp');
        const where = knowledgeSync()
          ? 'Đồng bộ kiến thức đang BẬT: các mục này cũng sẽ bị xoá trên máy chủ ở lần đồng bộ tới, và thiết bị khác đang bật đồng bộ kiến thức sẽ tự xoá bản của chúng.'
          : 'Chỉ xoá trên máy này; dữ liệu trên máy chủ (nếu có) không bị ảnh hưởng.';
        if (!confirm(`Xoá ${pv.preview.count} mục kiến thức (kèm ${pv.preview.reviews} lượt ôn) trên máy này — ${describe(f)}.\n${where}\nKhông hoàn tác được (trừ khi bạn có bản xuất JSON).`)) return toast('Đã huỷ');
        const r = await send({ type: M.PRIVACY_DELETE_KNOWLEDGE, filter: f });
        toast(r.ok ? `Đã xoá ${r.deleted} mục kiến thức` : KERR[r.error] || r.message || 'Không xoá được', 4000);
        if (r.ok) Object.assign(F, { types: [], from: '', to: '', out: '' }), (S.ui.json = null); // xoá xong → bỏ chọn bộ lọc (tránh bấm nhầm lần hai)
        load();
      } });
      return el('div', { class: 'card', id: 'knowledge-data-card' },
        el('h3', { text: 'Kho kiến thức: xuất CSV & xoá theo nhóm' }),
        el('p', { class: 'muted small', text: 'CSV mở được bằng Excel/Google Sheets: một dòng mỗi mục đã xác nhận (không gồm bản nháp hay mục đã từ chối).' }),
        el('button', { class: 'btn small', id: 'export-csv', text: 'Xuất CSV kho kiến thức', onclick: async () => {
          const r = await send({ type: M.EXPORT_CSV, includeTestData: S.ui.includeTestData });
          if (!r.ok) return toast('Không xuất được');
          const d = new Date();
          const name = `lac-knowledge-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`;
          // Tải trực tiếp với MIME text/csv (ui.download() cố định application/json — không sửa file dùng chung).
          const url = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv;charset=utf-8' }));
          const link = el('a', { href: url, download: name });
          document.body.appendChild(link);
          link.click();
          setTimeout(() => (URL.revokeObjectURL(url), link.remove()), 1000);
          toast(`Đã tạo file ${name} (${r.rows} mục)`);
        } }),
        el('details', { class: 'privacy', id: 'kdel', open: F.open, ontoggle: (e) => (F.open = e.target.open) },
          el('summary', { text: 'Xoá kiến thức theo loại hoặc khoảng ngày' }),
          el('fieldset', { class: 'grid2' }, el('legend', { class: 'small', text: 'Loại (bỏ trống = mọi loại)' }), typeBoxes),
          el('label', { class: 'field' }, 'Tạo từ ngày', from),
          el('label', { class: 'field' }, 'Tạo đến hết ngày', to),
          el('label', { class: 'field' }, 'Phạm vi', scope),
          el('div', { class: 'row' }, previewBtn, delBtn),
          out)
      );
    }
    paint(
      root,
      [
      el(
        'div',
        { class: 'card' },
        el('h2', { text: 'Dữ liệu trên máy của bạn' }),
        el('div', { class: 'grid2', style: 'margin:8px 0' }, el('div', { class: 'stat' }, el('b', { text: String(q.total || 0) }), el('span', { text: 'sự kiện đã lưu' })), el('div', { class: 'stat' }, el('b', { text: String(cloudActive() && S.cloud.pending ? S.cloud.pending.total : q.pending || 0) }), el('span', { text: cloudActive() ? 'chờ đồng bộ lên máy chủ' : 'chưa đồng bộ (đồng bộ đám mây đang tắt)' }))),
        el('p', { class: 'muted small', id: 'data-sync-note', text: cloudActive() ? `Đồng bộ đám mây: ${S.cloud.label}. Dữ liệu vẫn luôn được giữ trên máy này.` : 'Mọi thứ nằm trong trình duyệt này. Đồng bộ với ENGLISH OS chỉ bắt đầu khi bạn đăng nhập và bật (Cài đặt › Đồng bộ đám mây).' }),
        validateBox()
      ),
      el(
        'div',
        { class: 'card', id: 'backup-card' },
        el('h3', { text: 'Sao lưu & khôi phục' }),
        el('p', { class: 'muted small', text: 'Nên xuất JSON trước khi cập nhật extension. Nhập JSON chỉ THÊM mục chưa có (không ghi đè, không xoá); file sai định dạng bị từ chối toàn bộ và dữ liệu hiện có giữ nguyên.' }),
        el('label', { class: 'switch small' }, incTD, 'Kèm dữ liệu thử nghiệm (được đánh dấu testData)'),
        el(
          'div',
          { class: 'row' },
          el('button', {
            class: 'btn primary',
            text: 'Xuất JSON',
            onclick: async () => {
              const r = await send({ type: M.EXPORT, includeTestData: S.ui.includeTestData });
              if (!r.ok) return toast('Không xuất được');
              const d = new Date();
              const name = `lac-export-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
              download(name, JSON.stringify(r.bundle, null, 2));
              toast('Đã tạo file ' + name);
            },
          }),
          el('button', {
            class: 'btn',
            text: 'Xem dữ liệu',
            onclick: async () => {
              if (S.ui.json != null) return (S.ui.json = null), render();
              const ui = S.ui;
              const r = await send({ type: M.EXPORT, includeTestData: true });
              ui.json = r.ok ? JSON.stringify(r.bundle, null, 2) : 'Không đọc được';
              render();
            },
          }),
          el('button', { class: 'btn', text: 'Nhập JSON', onclick: () => file.click() }),
          file
        ),
        pre
      ),
      conflictsCard(),
      recentCard(), // lịch sử phiên gần đây (trạng thái tín hiệu + thời điểm cuối)
      el(
        'div',
        { class: 'card' },
        el('h3', { text: 'Phiên học & dữ liệu thử nghiệm' }),
        o.recent.length
          ? el(
              'table',
              { class: 't' },
              el(
                'tbody',
                {},
                o.recent.map((s) =>
                  el(
                    'tr',
                    { 'data-session-id': s.sessionId },
                    el('td', {}, el('div', { text: s.testTitle || `Đề #${s.testId}` }), el('div', { class: 'muted small', text: `${s.kind} · ${s.status} · ${fmtDateTime(s.startedAt)}` })),
                    el('td', {}, el('label', { class: 'switch small', title: 'Đánh dấu là dữ liệu thử nghiệm (không tính vào phân tích)' }, el('input', {
                      type: 'checkbox',
                      checked: s.testData,
                      onchange: async (e) => {
                        await send({ type: M.FLAG_TEST_DATA, data: { sessionId: s.sessionId, testData: e.target.checked } });
                        load();
                      },
                    }), 'thử nghiệm'))
                  )
                )
              )
            )
          : el('p', { class: 'empty', text: 'Chưa có phiên nào.' })
      ),
      el(
        'div',
        { class: 'card' },
        el('h3', { text: 'Xoá dữ liệu' }),
        el('p', { class: 'muted small', text: 'Xoá toàn bộ phiên học, sự kiện, ghi chú và kho kiến thức trên máy này. Cài đặt được giữ lại. KHÔNG xoá dữ liệu trên máy chủ (xem Cài đặt › Đồng bộ đám mây).' }),
        el('button', {
          class: 'btn danger',
          text: 'Xoá toàn bộ dữ liệu cục bộ',
          onclick: async () => {
            const ans = prompt('Gõ XOA để xác nhận xoá toàn bộ dữ liệu LAC trên máy này:');
            if (ans !== 'XOA') return toast('Đã huỷ');
            const r = await send({ type: M.CLEAR_ALL, keepSettings: true });
            S.ui.json = null;
            toast(r.ok ? 'Đã xoá dữ liệu cục bộ' : 'Không xoá được');
            load();
          },
        })
      ),
      // WP4 (Track B): xuất CSV + xoá kiến thức theo nhóm — đặt cuối để không đổi thứ tự các thẻ có sẵn.
      knowledgeDataCard()
      ].filter(Boolean)
    );
  }

  /** v0.2.0 — trạng thái kiểm tra dữ liệu cục bộ (chỉ đọc). */
  function validateBox() {
    const out = el('p', { class: 'small', id: 'validate-status', text: S.lastValidation ? validationText(S.lastValidation) : 'Chưa kiểm tra trong lần mở này.' });
    return el(
      'div',
      { class: 'validate' },
      el('button', {
        class: 'btn small',
        text: 'Kiểm tra tính hợp lệ của dữ liệu',
        onclick: async () => {
          out.textContent = 'Đang kiểm tra…';
          const r = await send({ type: M.VALIDATE_DATA });
          S.lastValidation = r.ok ? r : null;
          if (!r.ok && out.isConnected) out.textContent = 'Không kiểm tra được.';
          else render();
        },
      }),
      out
    );
  }
  function validationText(r) {
    const c = r.counts || {};
    const base = `${c.sessions || 0} phiên · ${c.events || 0} sự kiện · ${c.knowledge || 0} mục kiến thức · schema ${r.schemaVersion}`;
    const mig = r.migrations && r.migrations.pending && r.migrations.pending.length ? ` · còn ${r.migrations.pending.length} bước chuyển đổi dữ liệu chưa xong` : '';
    return r.valid ? `✓ Hợp lệ — ${base}${mig}` : `✗ Có dữ liệu không đúng lược đồ (${r.error}${r.details && r.details[0] ? ': ' + r.details[0].path : ''}) — ${base}. LAC không tự sửa/xoá; hãy xuất JSON và báo lỗi.`;
  }

  // ------------------------------------------------------------------ SETTINGS view
  function renderSettings() {
    const root = document.getElementById('view-settings');
    const s = S.settings;
    const f = s.features;
    const sw = (checked, label, desc, onchange, disabled) =>
      el('label', { class: 'switch' }, el('input', { type: 'checkbox', checked, disabled, onchange }), el('span', {}, el('div', { text: label }), desc ? el('div', { class: 'muted small', text: desc }) : null));
    const sel = (value, options, onchange, aria) => el('select', { onchange, 'aria-label': aria }, options.map(([v, l]) => el('option', { value: v, text: l, selected: String(value) === String(v) })));
    const ack = el('input', { type: 'checkbox', id: 'exp-ack', checked: S.ui.ack, onchange: (e) => (S.ui.ack = e.target.checked) });
    const experimental = (key, label, desc) =>
      sw(!!f[key], label, desc, async (e) => {
        if (e.target.checked && !S.ui.ack) {
          e.target.checked = false;
          return toast('Hãy tick xác nhận phía trên trước khi bật', 3000);
        }
        await updateSettings({ features: { [key]: e.target.checked } });
        render();
      });
    const diagPre = el('pre', { class: 'json', hidden: S.ui.diag == null, text: S.ui.diag || '' });
    const healthBox = el('div', {}, S.ui.health && S.ui.health.tabId === S.tabId ? healthView(S.ui.health.r) : null);
    paint(root, [
      el(
        'div',
        { class: 'card' },
        el('h2', { text: 'Theo dõi & quyền riêng tư' }),
        sw(s.consentGiven && !s.trackingPaused, 'Đồng hành khi luyện đề', 'Tắt = tạm dừng: LAC ngừng ghi mọi sự kiện cho tới khi bạn bật lại.', async (e) => {
          await updateSettings(e.target.checked ? { consentGiven: true, trackingPaused: false } : { trackingPaused: true });
          render();
        }),
        s.consentGiven ? el('button', { class: 'btn small', text: 'Rút lại đồng ý', onclick: async () => (await updateSettings({ consentGiven: false }), render()) }) : null,
        el(
          'details',
          { class: 'privacy', ...keepOpen('what') },
          el('summary', { text: 'LAC thu thập gì?' }),
          el(
            'ul',
            { class: 'small' },
            el('li', { text: 'Có: thời gian học, loại trang, mã đề/kết quả, số câu đã chọn (không phải đáp án bạn chọn), câu đã đánh dấu, ghi chú bạn tự viết.' }),
            el('li', { text: 'Không: cookie, token, mật khẩu, thông tin tài khoản, nội dung câu hỏi, đáp án, transcript, lời giải, phím bạn gõ.' }),
            el('li', { text: 'Mặc định không gửi gì ra ngoài. Chỉ khi bạn đăng nhập ENGLISH OS và bật đồng bộ (bên dưới), dữ liệu học tập mới được gửi tới máy chủ ENGLISH OS của bạn. Không AI API.' }),
            el('li', { text: 'Bạn có thể tạm dừng, rút lại đồng ý, xuất hoặc xoá dữ liệu bất cứ lúc nào (tab Dữ liệu).' })
          )
        )
      ),
      cloudCard(),
      el(
        'div',
        { class: 'card' },
        el('h2', { text: 'Giao diện' }),
        el('label', { class: 'field' }, 'Chế độ màu', sel(s.theme, [['auto', 'Theo hệ thống'], ['light', 'Sáng'], ['dark', 'Tối']], (e) => updateSettings({ theme: e.target.value }), 'Chế độ màu')),
        sw(s.mascot.enabled, 'Hiện mascot LAC trên trang STUDY4', null, (e) => updateSettings({ mascot: { enabled: e.target.checked } })),
        el('label', { class: 'field' }, 'Mascot trong lúc làm bài', sel(s.mascot.examBehavior, [['collapsed', 'Thu gọn (khuyên dùng)'], ['hidden', 'Ẩn hoàn toàn'], ['normal', 'Bình thường']], (e) => updateSettings({ mascot: { examBehavior: e.target.value } }), 'Mascot trong lúc làm bài')),
        el('label', { class: 'field' }, 'Chuyển động', sel(s.mascot.motion, [['auto', 'Tự động (tôn trọng cài đặt giảm chuyển động)'], ['on', 'Bật'], ['off', 'Tắt']], (e) => updateSettings({ mascot: { motion: e.target.value } }), 'Chuyển động')),
        el('div', { class: 'row', style: 'margin-top:6px' }, el('button', { class: 'btn small', text: 'Đặt lại vị trí mascot', onclick: () => updateSettings({ mascot: { position: null, collapsed: false } }).then(() => toast('Đã đặt lại vị trí')) }), el('button', {
          class: 'btn small',
          text: 'Hiện lại mascot ở tab này',
          onclick: async () => {
            try {
              await chrome.tabs.sendMessage(S.tabId, { type: M.MASCOT_COMMAND, command: 'show' });
              toast('Đã hiện lại mascot');
            } catch (_) {
              toast('Tab hiện tại không phải trang STUDY4');
            }
          },
        })),
        el('p', { class: 'muted small', text: 'LAC không bao giờ phát âm thanh.' })
      ),
      el(
        'div',
        { class: 'card', id: 'k-settings' },
        el('h2', { text: 'Kho kiến thức' }),
        sw(!!s.hideAiFeatures, 'Ẩn mọi tính năng AI và gợi ý', 'Không đoán loại khi Lưu nhanh, không gợi ý mục "có thể liên quan", ẩn màn "🔧 Gợi ý" trong Kho. Nhãn 🔧 (mục tạo theo quy tắc) vẫn hiện để bạn biết nguồn gốc.', async (e) => {
          await updateSettings({ hideAiFeatures: e.target.checked });
          render();
        }),
        // WP6 (C-08, UX §2.9): thông báo tổng kết phiên — chỉ chấm nhỏ; tắt thì vẫn xem lại được ở tab "Hiện tại".
        sw(s.sessionSummaryNotice !== false, 'Báo khi có tổng kết phiên', 'Chỉ là chấm nhỏ trên tab "Hiện tại". Không tự mở, không âm thanh. Tắt thì bạn vẫn xem lại được tổng kết các phiên trước.', async (e) => {
          await updateSettings({ sessionSummaryNotice: e.target.checked });
          await sumView.load().catch(() => {});
          render();
        })
      ),
      el(
        'div',
        { class: 'card' },
        el('h2', { text: 'Thời gian học' }),
        el('label', { class: 'field' }, 'Khoảng lặng vẫn tính là đang học (đọc bài, suy nghĩ)', sel(s.time.quietGraceSec, [[120, '2 phút'], [300, '5 phút'], [600, '10 phút'], [900, '15 phút']], (e) => updateSettings({ time: { quietGraceSec: Number(e.target.value) } }), 'Ngưỡng khoảng lặng')),
        el('p', { class: 'muted small', text: 'Áp dụng cho trang mở sau khi đổi. "Ước tính tập trung" luôn là ước tính.' })
      ),
      el(
        'div',
        { class: 'card warn-box' },
        el('h2', { text: 'Thu thập dữ liệu kết quả (thử nghiệm)' }),
        el('p', { class: 'small', text: 'Điều khoản STUDY4 (mục 4, 13.2(h)) hạn chế việc dùng công cụ sao chép/khai thác dữ liệu. Phạm vi cho phép với số liệu kết quả của chính bạn CHƯA được xác nhận, nên các tính năng dưới đây TẮT mặc định.' }),
        el('p', { class: 'muted small', text: 'Kể cả khi bật, LAC chỉ đọc số liệu tổng hợp/trạng thái đúng-sai theo mã câu — không đọc đáp án đúng, transcript, lời giải hay nội dung câu hỏi.' }),
        el('label', { class: 'switch' }, ack, el('span', { class: 'small', text: 'Tôi đã đọc điều khoản STUDY4 và chỉ dùng cho mục đích học tập cá nhân.' })),
        experimental('collectResultSummary', 'Đọc số liệu tổng ở trang kết quả', 'Đúng/sai/bỏ trống, độ chính xác, thời gian hoàn thành.'),
        experimental('collectTagStats', 'Đọc bảng thống kê theo dạng câu hỏi', 'Nhãn dạng câu + số đúng/sai/bỏ qua.'),
        experimental('collectReviewStatus', 'Đọc trạng thái đúng/sai/bỏ trống ở trang chữa đề', 'Để tự lập danh sách câu cần ôn.'),
        el('div', { 'data-ai-feature': '' }, sw(false, 'Giải thích lỗi sai bằng AI', 'Chưa có (LAC không gọi AI API).', null, true))
      ),
      el(
        'div',
        { class: 'card', id: 'ext-info' },
        el('h2', { text: 'Thông tin extension' }),
        el(
          'dl',
          { class: 'kv' },
          el('dt', { text: 'Phiên bản' }),
          el('dd', { text: C.EXTENSION_VERSION }),
          el('dt', { text: 'Lược đồ dữ liệu' }),
          el('dd', { text: C.SCHEMA_VERSION }),
          el('dt', { text: 'Bộ selector STUDY4' }),
          el('dd', { text: LAC.SelectorConfig.selectorVersion }),
          el('dt', { text: 'Đồng bộ' }),
          el('dd', { text: S.cloud && S.cloud.configured ? S.cloud.label : 'Tắt (chỉ lưu trên máy)' })
        )
      ),
      el(
        'details',
        { class: 'card diag', id: 'diag-section', ...keepOpen('diag') },
        el('summary', { text: 'Chẩn đoán kỹ thuật (dành cho báo lỗi)' }),
        el('p', { class: 'muted small', text: 'Báo cáo chỉ chứa thông tin kỹ thuật (loại trang, selector, số đếm, lỗi) — không chứa nội dung trang hay dữ liệu tài khoản.' }),
        el('div', { class: 'row' }, el('button', {
          class: 'btn small',
          text: 'Kiểm tra selector trang hiện tại',
          onclick: async () => {
            const tabId = S.tabId;
            S.ui.health = { tabId, r: await send({ type: M.RUN_HEALTH_CHECK, tabId }) };
            render();
          },
        }), el('button', {
          class: 'btn small',
          text: 'Báo cáo chẩn đoán',
          onclick: async () => {
            const r = await send({ type: M.GET_DIAGNOSTICS, tabId: S.tabId });
            S.ui.diag = JSON.stringify(r.ok ? r.report : r, null, 2);
            render();
          },
        })),
        healthBox,
        diagPre
      )
    ]);
  }
  function healthView(r) {
    if (!r.ok) return el('p', { class: 'muted small', text: 'Không kết nối được trang (không phải STUDY4 /tests/ hoặc cần tải lại trang).' });
    const h = r.health;
    return [
      el('p', { class: 'small', text: `Loại trang: ${r.detection.pageType} (độ tin cậy ${r.detection.confidence}) · selector ${h.selectorVersion} · ${h.healthy ? 'đủ selector bắt buộc' : 'THIẾU: ' + h.missingRequired.join(', ')}` }),
      r.detection.compat
        ? el('p', { class: 'small', id: 'health-compat', text: `Trạng thái: ${r.detection.compat.pageState} · ${r.detection.compat.examFamily} · ${r.detection.compat.layoutFamily} · hỗ trợ ${r.detection.compat.supportLevel} · xác minh ${r.detection.compat.verificationStatus}` })
        : null,
      el('table', { class: 't' }, el('tbody', {}, Object.entries(h.keys).map(([k, v]) => el('tr', {}, el('td', { class: 'small', text: k }), el('td', { class: 'small', text: v.status }), el('td', { class: 'n small', text: v.found ? `✓ ${v.count}${v.usedFallback ? ' (dự phòng)' : ''}` : v.status === 'UNVERIFIED' ? '— chưa xác minh' : '✗' })))))
    ];
  }

  /** WP6.2: chấm nhỏ trên tab "Hiện tại" khi có tổng kết phiên mới (không âm thanh, không animation, không tự mở). */
  function renderSummaryDot() {
    const tab = document.querySelector('.tab[data-view="now"]');
    if (!tab) return;
    let d = tab.querySelector('.tab-dot');
    const on = sumView.dot();
    if (on && !d) {
      d = el('span', { class: 'tab-dot', id: 'sum-dot' }, el('span', { class: 'sr-only', text: ' (có tổng kết phiên mới)' }));
      tab.appendChild(d);
    } else if (!on && d) d.remove();
  }

  function render() {
    applyView();
    renderHeader();
    renderSummaryDot();
    if (S.view === 'now') renderNow();
    else if (S.view === 'knowledge') renderKnowledge();
    else if (S.view === 'review') renderReview();
    else if (S.view === 'data') renderData();
    else renderSettings();
  }

  // ------------------------------------------------------------------ Phase 6C WP5: tab "Ôn tập" (sidepanel/review.js)
  const rvTab = LAC.ReviewView.create({
    anim,
    view: () => S.view,
    cloud: () => S.cloud,
    openQuickCapture: () => openQuickCapture(),
    openKnowledge: (patch) => {
      S.view = 'knowledge';
      setKf(patch || {}, { rerender: false });
      applyView();
      render();
      loadKnowledge()
        .then(() => S.view === 'knowledge' && render())
        .catch(() => {});
    },
  });
  // ------------------------------------------------------------------ Phase 6C WP8c: gợi ý theo luật (sidepanel/suggest.js)
  const sgView = LAC.SuggestView.create({
    hidden: hideAi,
    rerender: ({ focus } = {}) => {
      if (S.view !== 'knowledge') return;
      render();
      const x = focus && document.getElementById(focus);
      if (x) x.focus();
    },
    saved: async () => {
      anim.react(MS.CELEBRATE);
      await loadKnowledge();
    },
    openItem: (id) => {
      S.kDetail = id;
      S.kEditing = null;
      render();
      window.scrollTo(0, 0);
    },
  });
  // ------------------------------------------------------------------ Phase 6C WP6: tổng kết phiên (sidepanel/summary.js)
  const sumView = LAC.SummaryView.create({
    anim,
    rerender: ({ focus } = {}) => {
      renderSummaryDot();
      if (S.view === 'now') renderNow({ focus });
    },
    openQuickCapture: () => openQuickCapture(),
    openReview: ({ sessionId, label, early }) => {
      S.view = 'review';
      applyView();
      render();
      rvTab.focusSession({ sessionId, label, early }).catch(() => {});
    },
  });

  let reviewMounted = false;
  function renderReview() {
    if (!reviewMounted) {
      rvTab.mount(document.getElementById('view-review'));
      reviewMounted = true;
    } else rvTab.draw();
  }

  // Đồng hồ trực tiếp: chỉ cập nhật con số, không vẽ lại toàn bộ (giữ nguyên nội dung đang gõ).
  setInterval(() => {
    if (S.view !== 'now' || !S.tabView || !S.tabView.session) return;
    const t = liveTime(S.tabView.session);
    const b = document.querySelector('[data-live="visible"]');
    if (t && b) b.textContent = fmtDur(t.visibleMs);
  }, 1000);

  // Chỉ vẽ lại "Hiện tại" khi không đang gõ để không mất con trỏ.
  const origReload = load;
  load = async function guardedLoad() {
    const a = document.activeElement;
    const typing = a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox') || a.tagName === 'SELECT');
    if (typing && S.view !== 'data') {
      S.tabId = await resolveTabId();
      const tv = await send({ type: M.GET_TAB_VIEW, tabId: S.tabId });
      if (tv.ok) S.tabView = tv.view;
      // Đang gõ thì không vẽ lại — trừ khi tài khoản vừa đổi: bản nháp của tài khoản trước phải biến mất ngay, không đợi rời ô.
      const cs = await send({ type: M.CLOUD_STATUS });
      if (cs && cs.ok) {
        const prev = S.account;
        S.cloud = cs.status;
        syncAccount(S.cloud);
        if (prev !== undefined && S.account !== prev) render();
      }
      return;
    }
    return origReload();
  };

  loadKf().then((kf) => {
    if (S.kfTouched) return; // người dùng đã đổi bộ lọc trước khi kịp nạp → giữ lựa chọn mới
    S.kf = kf;
    if (S.view === 'knowledge') render();
  });
  load().then(() => {
    document.body.setAttribute('data-ready', '1');
    consumeQuickCaptureFlag();
  });
})();
