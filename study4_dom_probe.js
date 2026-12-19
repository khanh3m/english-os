/*
 * STUDY4 DOM PROBE — READ-ONLY (Phase 1 Technical Discovery, LAC AI Copilot)
 *
 * Cách dùng: mở trang STUDY4 cần khảo sát -> F12 -> tab Console -> dán toàn bộ file -> Enter.
 * Kết quả JSON được copy vào clipboard (nếu trình duyệt cho phép) và in ra Console.
 *
 * Script này KHÔNG: đọc cookie, localStorage, sessionStorage, token, mật khẩu;
 * KHÔNG gọi API; KHÔNG click, KHÔNG chọn đáp án, KHÔNG nộp bài; KHÔNG gửi dữ liệu đi đâu.
 * Chỉ ghi lại TÊN thẻ / id / class / thuộc tính cấu trúc và tối đa 60 ký tự văn bản mẫu.
 */
(() => {
  const MAX_TXT = 60;
  const txt = (el) => (el ? (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, MAX_TXT) : null);
  const sig = (el) => {
    if (!el) return null;
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean);
    if (cls.length) s += '.' + cls.join('.');
    return s;
  };
  const SAFE_ATTRS = /^(id|class|name|type|role|for|href|src|data-[\w-]+|aria-(selected|controls|expanded|checked)|value|checked|disabled)$/;
  const attrs = (el) => {
    const o = {};
    for (const a of el.attributes) {
      if (!SAFE_ATTRS.test(a.name)) continue;
      if (a.name === 'name' && /csrf|token/i.test(a.value)) continue;
      if (/csrf|token|session/i.test(a.name)) continue;
      // WP1.2 (IDA-01-001): thuộc tính value chỉ được chép với checkbox/radio hoặc các input không nhạy cảm đã biết
      // (part, time_limit). Input ẩn / mật khẩu / email / có tên kiểu csrf-token-secret không bao giờ chép value.
      if (a.name === 'value') {
        const t = String(el.getAttribute('type') || '').toLowerCase();
        const n = String(el.getAttribute('name') || '');
        const sensitive = /^(hidden|password|email|tel)$/.test(t) || /csrf|token|pass|secret|email|session|key|auth/i.test(n);
        const allowed = /^(checkbox|radio)$/.test(t) || /^(part|time_limit)$/.test(n);
        if (sensitive || !allowed) continue;
      }
      o[a.name] = a.value.slice(0, 120);
    }
    return o;
  };
  // Cây cấu trúc rút gọn: mỗi cấp chỉ lấy tối đa N con, gộp các con trùng chữ ký
  const tree = (el, depth = 0, maxDepth = 6, maxKids = 6) => {
    if (!el || depth > maxDepth) return null;
    const kids = [...el.children].filter((c) => !['SCRIPT', 'STYLE', 'SVG', 'PATH', 'BR'].includes(c.tagName));
    const groups = new Map();
    for (const k of kids) {
      const s = sig(k);
      if (!groups.has(s)) groups.set(s, { el: k, count: 0 });
      groups.get(s).count++;
    }
    return {
      sig: sig(el),
      attrs: attrs(el),
      sample: el.children.length === 0 ? txt(el) : undefined,
      children: [...groups.values()].slice(0, maxKids).map((g) => ({ count: g.count, ...tree(g.el, depth + 1, maxDepth, maxKids) })),
    };
  };
  const count = (s) => { try { return document.querySelectorAll(s).length; } catch { return 'invalid'; } };
  const first = (s) => { try { const e = document.querySelector(s); return e ? { sig: sig(e), attrs: attrs(e), sample: txt(e) } : null; } catch { return 'invalid'; } };

  const CANDIDATES = [
    // đã biết
    '.test-form', '.test-wrapper', '#test-content', '.contentblock', '.highlight-toggle-box', '.context-wrapper',
    '#pills-tab', '#pills-tabContent', '#test-navigation', '.test-navigation',
    // dò thêm (chỉ đếm, không giả định là đúng)
    '#pills-tab .nav-link', '#pills-tab .nav-link.active', '#pills-tabContent .tab-pane', '#pills-tabContent .tab-pane.active',
    '[id^=question-wrapper]', '[id^=question-]', '[data-qid]', '[data-question-id]', '.question-wrapper', '.question-item', '.question-number', '.question-text', '.question-answers',
    '.question-group-wrapper', '.question-twocols', '.context-content', '.context-transcript',
    'input[type=radio]', 'input[type=radio]:checked', '.form-check', '.form-check-label',
    'audio', 'audio source', 'img', '.test-questions-list', '.test-questions-list-wrapper', '.test-questions-listpart',
    '[class*=timer]', '[id*=timer]', '[class*=countdown]', 'button[type=submit]', '#submit-test', '[class*=submit]',
    // trang kết quả / chữa đề (chưa xác minh)
    '.result-stats', '.result-score-box', '.result-stats-item', '[class*=result]', '[class*=score]',
    '.text-correct', '.text-wrong', '.correct', '.wrong', '.incorrect', '[class*=correct]', '[class*=wrong]',
    '.question-explanation-wrapper', '[class*=explanation]', '[class*=transcript]', '[class*=translation]', '.tag', '.tags', 'table',
    'a[href*=details]', 'a[href*=results]', 'a[href*=review]',
  ];

  const report = {
    probeVersion: '1.0',
    url: location.pathname + location.search, // không lấy hash/host
    title: document.title,
    bodyClass: document.body.className,
    loggedIn: !!document.querySelector('a[href*="logout"]') || !document.querySelector('a[href^="/login/"]'),
    frameworks: {
      jquery: window.jQuery?.fn?.jquery || null,
      bootstrapModal: typeof window.jQuery?.fn?.modal === 'function',
      turbolinksMeta: !!document.querySelector('meta[name="turbolinks-cache-control"]'),
      turbolinksGlobal: typeof window.Turbolinks !== 'undefined',
      turboGlobal: typeof window.Turbo !== 'undefined',
    },
    forms: [...document.forms].map((f) => ({ sig: sig(f), action: f.getAttribute('action'), method: f.method, fieldNames: [...new Set([...f.elements].map((e) => e.name).filter((n) => n && !/csrf|token/i.test(n)))] })),
    candidates: Object.fromEntries(CANDIDATES.map((s) => [s, { count: count(s), first: first(s) }])),
    partTabs: [...document.querySelectorAll('#pills-tab a, #pills-tab button')].map((a) => ({ sig: sig(a), attrs: attrs(a), text: txt(a) })),
    radioNameSample: [...new Set([...document.querySelectorAll('input[type=radio]')].map((r) => r.name))].slice(0, 5),
    radioTotal: count('input[type=radio]'),
    radioGroups: new Set([...document.querySelectorAll('input[type=radio]')].map((r) => r.name)).size,
    audio: [...document.querySelectorAll('audio')].slice(0, 3).map((a) => ({ sig: sig(a), parent: sig(a.parentElement), hasSrc: !!(a.currentSrc || a.querySelector('source')) })),
    structure: {
      testContent: tree(document.querySelector('#test-content'), 0, 7, 5),
      navigation: tree(document.querySelector('#test-navigation'), 0, 5, 5),
      main: document.querySelector('#test-content') ? null : tree(document.querySelector('.content-wrapper, main, .container, body'), 0, 6, 6),
    },
  };

  const json = JSON.stringify(report, null, 2);
  console.log(json);
  try { copy(json); console.log('%c[STUDY4 PROBE] Đã copy kết quả vào clipboard. Dán vào file .json và gửi lại.', 'color:green;font-weight:bold'); }
  catch { console.log('[STUDY4 PROBE] Không copy tự động được — hãy chuột phải vào JSON phía trên > Copy object.'); }
  return report;
})();
