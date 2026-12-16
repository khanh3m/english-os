/*
 * LAC AI Copilot — tiện ích UI cho Side Panel.
 * Mọi nội dung động được gán qua textContent (không innerHTML với dữ liệu) → không có XSS từ tên đề/ghi chú.
 */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const U = LAC.Util;

  function el(tag, attrs, ...children) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style') e.setAttribute('style', v);
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else if (k === 'selected') e.selected = !!v;
      else if (k === 'disabled') e.disabled = !!v;
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      e.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return e;
  }

  const fmtTime = (ts) => (ts ? new Date(ts).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');
  const fmtDateTime = (ts) =>
    ts ? new Date(ts).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const fmtDur = (ms) => U.formatDuration(ms);
  const fmtNum = (v, unknown = 'Chưa xác định') => (v == null ? unknown : String(v));
  const fmtPct = (v) => (v == null ? '—' : `${v}%`);

  let toastT = null;
  function toast(text, ms = 2200) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), ms);
  }

  async function send(msg) {
    try {
      const res = await chrome.runtime.sendMessage(msg);
      return res || { ok: false, error: 'no_response' };
    } catch (e) {
      return { ok: false, error: (e && e.message) || 'send_failed' };
    }
  }

  function download(filename, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  }

  LAC.UI = { el, fmtTime, fmtDateTime, fmtDur, fmtNum, fmtPct, toast, send, download };
})(typeof globalThis !== 'undefined' ? globalThis : self);
