#!/usr/bin/env node
/*
 * Sinh MOCK FIXTURES mô phỏng CẤU TRÚC DOM STUDY4 (theo STUDY4_DOM_REPORT.md, Phase 1).
 * - Nội dung là giả (placeholder). KHÔNG chứa câu hỏi/đáp án/lời giải thật của STUDY4.
 * - Chèn chuỗi canh gác "SECRET_*" vào nội dung câu hỏi, đáp án, transcript, giải thích, token, hồ sơ…
 *   Kiểm thử privacy khẳng định các chuỗi này KHÔNG BAO GIỜ xuất hiện trong dữ liệu LAC lưu/xuất.
 * - Script nhỏ trong fixture mô phỏng hành vi STUDY4: đổi tab Part, class done/marked, hộp xác nhận nộp bài, khôi phục bài.
 */
const fs = require('fs');
const path = require('path');
const OUT = __dirname;

const TEST_ID = 900001;
const SLUG = 'mock-toeic-test-a';
const TITLE = 'Mock TOEIC Test A';

const CSS = `
body{margin:0;font:15px/1.5 Arial,sans-serif;color:#222;background:#fafafa}
.topnav1.topnav-wrapper{position:fixed;top:0;left:0;right:0;height:56px;background:#fff;border-bottom:1px solid #ddd;z-index:1000;display:flex;align-items:center;gap:16px;padding:0 20px}
.content-wrapper{padding-top:72px}
.container{max-width:1140px;margin:0 auto;padding:0 15px}
.contentblock{background:#fff;border:1px solid #eee;border-radius:8px;padding:16px}
.test-wrapper{display:flex;flex-direction:row;align-items:flex-start}
.test-content{flex:1;min-width:0}
.test-navigation{width:200px;margin-left:16px;position:sticky;top:72px;z-index:99;background:#fff;border:1px solid #eee;padding:10px}
.tab-pane{display:none}.tab-pane.active{display:block}
#pills-tab{display:flex;gap:6px;list-style:none;padding:0}
#pills-tab .nav-link{display:block;padding:6px 10px;border-radius:6px;background:#eef}
#pills-tab .nav-link.active{background:#35f;color:#fff}
.question-wrapper{padding:14px;border-bottom:1px solid #eee;min-height:140px}
.question-number{display:inline-block;width:32px;height:32px;border-radius:50%;background:#eef;text-align:center;line-height:32px;cursor:pointer}
.question-number.marked{background:#fc6}
.plyr{height:42px;background:#dde;border-radius:6px;margin:6px 0}
.test-questions-listitem{display:inline-block;width:28px;height:28px;margin:2px;border:1px solid #ccc;text-align:center;line-height:28px;font-size:12px}
.test-questions-listitem.done{background:#cdf}.test-questions-listitem.marked{border-color:#f90}
.test-questions-listitem.correct{background:#cfc}.test-questions-listitem.wrong{background:#fcc}
.site-elevator{position:fixed;right:20px;bottom:20px;width:44px;height:44px;border-radius:50%;background:#35f;z-index:50}
.jqdictionary-wrapper{position:fixed;left:30%;top:30%;width:300px;height:200px;background:#fff;border:1px solid #999;display:none;z-index:2000}
.collapse{display:none}
dialog.test-confirmation{padding:20px}
@media(max-width:768px){.test-wrapper{flex-wrap:wrap}.test-navigation{width:100%;margin:0;position:static}}
`;

const topnav = `<div class="topnav1 topnav-wrapper"><a href="/">STUDY4</a><a href="/tests/">Đề thi online</a><span class="user-name">SECRET_PROFILE_NAME</span><a href="/my-account/">Tài khoản</a><a href="/logout/">Đăng xuất</a></div>`;
const topnavLoggedOut = `<div class="topnav1 topnav-wrapper"><a href="/">STUDY4</a><a href="/tests/">Đề thi online</a><a href="/login/?next=/tests/">Đăng nhập</a></div>`;
const extras = `<div class="site-elevator" title="Lên đầu trang"></div><div class="jqdictionary-wrapper">Từ điển</div>`;

const page = (title, body, { script = '', loggedOut = false } = {}) => `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="turbolinks-cache-control" content="no-cache"><title>${title}</title><style>${CSS}</style></head>
<body>${loggedOut ? topnavLoggedOut : topnav}<div class="content-wrapper"><div class="container">${body}</div></div>${extras}
${script ? `<script>${script}</script>` : ''}</body></html>
`;

// ---------------------------------------------------------------- exam pages
let qidSeq = 310880;
function questionItem(qid, num, { audio = false, text = true, options = 'ABCD' } = {}) {
  const ctx = audio
    ? `<div class="context-wrapper"><div class="context-content context-audio"><div class="plyr plyr--audio"><audio class="post-audio-item" preload="none"></audio></div></div></div>`
    : '<div class="context-wrapper"></div>';
  const opts = options
    .split('')
    .map(
      (o) =>
        `<div class="form-check"><input data-type="question-answer" class="form-check-input" data-qid="${qid}" type="radio" name="question-${qid}" id="question-${qid}-${o}" value="${o}"><label class="form-check-label" for="question-${qid}-${o}">${o}. SECRET_OPTION_${qid}_${o}</label></div>`
    )
    .join('');
  return `<div class="question-item-wrapper">${ctx}<div class="question-wrapper" data-qid="${qid}" id="question-wrapper-${qid}">
<div class="question-number" data-qid="${qid}" data-markable="true"><strong>${num}</strong></div>
<div class="question-content text-highlightable">${text ? `<div class="question-text"><p>SECRET_QTEXT_${qid} placeholder question</p></div>` : ''}<div class="question-answers">${opts}</div></div></div></div>`;
}

function examPage({ mode, parts, singleAudio, timeLimit, query }) {
  let num = 0;
  const navParts = [];
  const tabs = [];
  const panes = [];
  parts.forEach((p, i) => {
    const items = [];
    const navItems = [];
    for (let k = 0; k < p.count; k++) {
      const qid = qidSeq++;
      num++;
      items.push(questionItem(qid, num, { audio: !singleAudio && p.listening, text: !p.listening, options: p.options || 'ABCD' }));
      navItems.push(`<span class="test-questions-listitem" id="test-questions-lisitem-${qid}" data-qid="${qid}">${num}</span>`);
    }
    const next = parts[i + 1];
    tabs.push(`<li class="nav-item"><a class="nav-link${i === 0 ? ' active' : ''}" id="pills-${p.id}-tab" data-toggle="pill" href="#partcontent-${p.id}">Part ${p.n}</a></li>`);
    panes.push(
      `<div class="tab-pane${i === 0 ? ' active show' : ''}" id="partcontent-${p.id}"><div class="context-wrapper"></div><div class="test-questions-wrapper">${items.join('')}</div>${
        next ? `<div class="nextpart-wrapper"><a class="nextpart" href="#" data-nextpart_id="${next.id}">TIẾP THEO</a></div>` : ''
      }</div>`
    );
    navParts.push(`<div class="test-questions-list-part"><h6 id="part-${p.n}">Part ${p.n}</h6><div class="test-questions-list-wrapper">${navItems.join('')}</div></div>`);
  });
  const topAudio = singleAudio
    ? `<div class="context-wrapper"><div class="context-content context-audio"><div class="plyr plyr--audio"><audio class="post-audio-item" preload="none"></audio></div></div></div>`
    : '';
  const body = `<form class="test-form" method="post" action="/tests/${TEST_ID}/finish/?${query}">
<input type="hidden" name="csrfmiddlewaretoken" value="SECRET_CSRF_TOKEN"><input type="hidden" name="uid" value="SECRET_UID"><input type="hidden" name="start_time" value="1797405905.911"><input type="hidden" name="end_time" value="0"><input type="hidden" name="time_limit" value="${timeLimit}"><input type="hidden" name="timeleft_value" value="119.85"><input type="hidden" name="extra_data" value="SECRET_EXTRA_DATA">
<div class="test-wrapper"><div id="test-content" class="test-content contentblock"><div class="highlight-toggle-box">Highlight nội dung</div>${topAudio}
<ul id="pills-tab" class="nav nav-pills">${tabs.join('')}</ul><div id="pills-tabContent" class="tab-content">${panes.join('')}</div></div>
<div id="test-navigation" class="test-navigation"><div id="test-navigation__inner"><div class="timeleft-wrapper">${mode === 'FULL' ? 'Thời gian còn lại:' : 'Thời gian làm bài:'} <span id="timeleft" class="timeleft">${mode === 'FULL' ? '120:00' : '00:00'}</span></div>
<button id="submit-test" type="submit" class="btn btn-primary">NỘP BÀI</button>
<span class="link" data-toggle="collapse">Khôi phục/lưu bài làm</span><div id="restoreTest" class="collapse show" style="display:block"><div id="legacy-save-status"></div><div id="restore-test-btn" role="button">Khôi phục</div><div id="save-test-btn" role="button">Lưu</div></div>
<p class="text-warning">Chú ý: bạn có thể click vào số thứ tự câu hỏi trong bài để đánh dấu review</p>
<div class="test-questions-list">${navParts.join('')}</div></div></div></div></form>
<div id="legacy-test-persistence-root"></div>`;
  return body;
}

const EXAM_SCRIPT = `
(function(){
  var tabs = document.querySelectorAll('#pills-tab a.nav-link');
  function activate(a){ tabs.forEach(function(x){x.classList.remove('active')}); a.classList.add('active');
    document.querySelectorAll('#pills-tabContent > .tab-pane').forEach(function(p){p.classList.remove('active','show')});
    var p = document.querySelector(a.getAttribute('href')); if (p) p.classList.add('active','show'); }
  tabs.forEach(function(a){ a.addEventListener('click', function(e){ e.preventDefault(); activate(a); }); });
  document.querySelectorAll('a.nextpart').forEach(function(n){ n.addEventListener('click', function(e){ e.preventDefault(); activate(document.getElementById('pills-' + n.getAttribute('data-nextpart_id') + '-tab')); }); });
  document.addEventListener('change', function(e){ var r = e.target; if (r.matches && r.matches('input[data-type="question-answer"]')) { var n = document.getElementById('test-questions-lisitem-' + r.getAttribute('data-qid')); if (n) n.classList.add('done'); } });
  document.querySelectorAll('.question-number[data-markable]').forEach(function(n){ n.addEventListener('click', function(){ n.classList.toggle('marked'); var it = document.getElementById('test-questions-lisitem-' + n.getAttribute('data-qid')); if (it) it.classList.toggle('marked'); }); });
  var rb = document.getElementById('restore-test-btn');
  if (rb) rb.addEventListener('click', function(){ // khôi phục bằng JS: gán checked, KHÔNG phát change (giống STUDY4)
    var radios = document.querySelectorAll('input[data-type="question-answer"][value="B"]');
    for (var i = 0; i < Math.min(2, radios.length); i++) { radios[i].checked = true; var it = document.getElementById('test-questions-lisitem-' + radios[i].getAttribute('data-qid')); if (it) it.classList.add('done'); }
  });
  var form = document.querySelector('form.test-form'); var confirmed = false;
  if (form) form.addEventListener('submit', function(e){
    if (confirmed) return; e.preventDefault();
    var root = document.getElementById('legacy-test-persistence-root');
    var d = document.createElement('dialog'); d.className = 'modal test-confirmation _dialog_16kl3_1';
    d.innerHTML = '<p>Bạn có chắc muốn nộp bài?</p><button type="button" class="_cancel_16kl3_9" data-act="cancel">Hủy</button> <button type="button" class="_ok_16kl3_9" data-act="ok">Nộp bài</button>';
    root.appendChild(d); if (d.showModal) { try { d.showModal(); } catch (_) { d.setAttribute('open', ''); } } else d.setAttribute('open', '');
    d.addEventListener('click', function(ev){ var act = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-act'); if (!act) return;
      if (d.close) { try { d.close(); } catch (_) {} } d.removeAttribute('open'); d.remove();
      if (act === 'ok') { confirmed = true; HTMLFormElement.prototype.submit.call(form); } });
  });
  var left = 7200; setInterval(function(){ left--; var t = document.getElementById('timeleft'); if (t) t.textContent = Math.floor(left/60) + ':' + String(left%60).padStart(2,'0'); }, 1000);
})();`;

// ---------------------------------------------------------------- result / review
function resultPage({ resultId, testId = TEST_ID, slug = SLUG, title = TITLE }) {
  const tagRows = [
    ['[Part 1] Tranh tả người', 1, 1, 1, '50.00%', [[1, 'correct'], [2, 'wrong'], [3, '']]],
    ['[Part 5] Câu hỏi từ loại', 2, 3, 2, '40.00%', [[4, 'correct'], [5, 'wrong'], [6, 'wrong'], [7, 'correct'], [8, 'wrong'], [9, ''], [10, '']]],
  ];
  const rows = tagRows
    .map(
      ([label, c, w, s, acc, qs]) =>
        `<tr><td>${label}</td><td>${c}</td><td>${w}</td><td>${s}</td><td>${acc}</td><td>${qs
          .map(([n, st]) => `<a class="result-question-item${st ? ' ' + st : ''}" data-href="/tests/${testId}/results/${resultId}/q/${310880 + n}/?view=embed">${n}</a>`)
          .join(' ')}</td></tr>`
    )
    .join('');
  const answers = Array.from({ length: 10 }, (_, i) => {
    const st = [0, 3, 6].includes(i) ? 'correct' : [1, 4, 5, 7].includes(i) ? 'wrong' : 'unanswer';
    const icon = st === 'correct' ? 'text-correct ph ph-check' : st === 'wrong' ? 'text-wrong ph ph-x' : 'text-unanswer ph ph-minus';
    return `<div class="result-answers-item"><span class="question-number"><strong>${i + 1}</strong></span><span><span class="text-answerkey">SECRET_ANSWERKEY_${i + 1}</span>: <i class="mr-1">${st === 'unanswer' ? 'chưa trả lời' : 'SECRET_USERCHOICE'}</i><span class="${icon}"></span></span> <a class="result-answer-detail" data-toggle="modal" data-target="#result-modal" data-href="/tests/${testId}/results/${resultId}/q/${310881 + i}/?view=embed">[Chi tiết]</a></div>`;
  }).join('');
  const body = `<div class="contentblock">
<div class="alert alert-warning">Tạo mục tiêu học tập</div>
<h1 class="h2 mb-3">Kết quả luyện tập: ${title} <span>Part 1</span> <span>Part 5</span></h1>
<div class="mb-3"><a href="#result-answers">Xem đáp án</a> <a href="/tests/${testId}/${slug}/">Tới trang đề thi</a></div>
<div class="result-score-details"><div class="row"><div class="col-md-3"><div class="result-stats-box">
<div class="result-stats-item"><span class="result-stats-icon ph ph-check"></span><span class="result-stats-label">Kết quả làm bài</span><span class="result-stats-text">3/10</span></div>
<div class="result-stats-item"><span class="result-stats-icon ph ph-target"></span><span class="result-stats-label">Độ chính xác (#đúng/#tổng)</span><span class="result-stats-text">30.0%</span></div>
<div class="result-stats-item"><span class="result-stats-icon ph ph-clock"></span><span class="result-stats-label">Thời gian hoàn thành</span><span class="result-stats-text">0:05:12</span></div>
</div></div><div class="col-md-9"><div class="row">
<div class="col"><div class="result-score-box"><div class="result-score-icontext text-correct">Trả lời đúng</div><div class="result-score-text">3</div><div class="result-score-sub">câu hỏi</div></div></div>
<div class="col"><div class="result-score-box"><div class="result-score-icontext text-wrong">Trả lời sai</div><div class="result-score-text">4</div><div class="result-score-sub">câu hỏi</div></div></div>
<div class="col"><div class="result-score-box"><div class="result-score-icontext text-unanswered">Bỏ qua</div><div class="result-score-text">3</div><div class="result-score-sub">câu hỏi</div></div></div>
</div></div></div></div>
<h4>Phân tích chi tiết</h4>
<ul class="nav nav-horizontal nav-pills"><li><a href="#nav-partpart-1">Part 1</a></li><li><a href="#nav-overview">Tổng quát</a></li></ul>
<div id="nav-tabContent" class="tab-content"><div id="nav-overview" class="tab-pane active"><div class="table-wrapper"><table class="table table-striped"><thead><tr><th>Phân loại câu hỏi</th><th>Số câu đúng</th><th>Số câu sai</th><th>Số câu bỏ qua</th><th>Độ chính xác</th><th>Danh sách câu hỏi</th></tr></thead><tbody>${rows}</tbody></table></div></div></div>
<h4 id="result-answers">Đáp án</h4><a href="/tests/${testId}/${slug}/results/${resultId}/details/">Xem chi tiết đáp án</a> <a href="/tests/${testId}/${slug}/results/${resultId}/retake/">Làm lại các câu sai</a>
<h5 id="part-1">Part 1</h5><div class="result-answers-list">${answers}</div>
</div><div id="result-modal" class="modal" style="display:none"><iframe title="chi tiết"></iframe></div>`;
  return page(`Kết quả thi: ${title} - STUDY4`, body);
}

function reviewPage({ resultId }) {
  const statuses = ['correct', 'wrong', 'unanswered', 'unanswered', 'wrong', 'correct'];
  let items = '';
  let nav = '';
  statuses.forEach((st, i) => {
    const qid = 410000 + i;
    const opts = 'ABCD'
      .split('')
      .map((o) => {
        const checked = (st === 'correct' && o === 'A') || (st === 'wrong' && o === 'C');
        const cls = checked ? (st === 'correct' ? ' correct' : ' wrong') : '';
        return `<div class="form-check"><input class="form-check-input${cls}" type="radio" disabled ${checked ? 'checked' : ''} name="question-${qid}" id="question-${qid}-${o}" value="${o}" data-qid="${qid}"><label class="form-check-label" for="question-${qid}-${o}">${o}. SECRET_OPTION_${qid}_${o}</label></div>`;
      })
      .join('');
    items += `<div class="question-item-wrapper"><div class="context-wrapper text-searchable"><div class="context-content context-audio"><div class="plyr"><audio class="post-audio-item" preload="none"></audio></div></div>
<div class="context-content context-transcript text-highlightable"><p><a data-toggle="collapse" href="#transcript-uuid${i}">Hiện Transcript</a></p><div id="transcript-uuid${i}" class="collapse"><div><p>SECRET_TRANSCRIPT_${qid}</p></div></div></div></div>
<div class="question-wrapper" data-qid="${qid}" id="question-wrapper-${qid}"><div class="question-number"><strong>${i + 1}</strong></div><div class="question-content text-highlightable"><div class="question-text"></div><div class="question-answers">${opts}</div>${
      st !== 'correct' ? `<div class="mt-2 text-success">Đáp án đúng: SECRET_CORRECT_${qid}</div>` : ''
    }</div></div>
<div class="question-explanation-wrapper"><p><a data-toggle="collapse" href="#questionexplanation-${qid}">Giải thích chi tiết đáp án</a></p><div id="questionexplanation-${qid}" class="collapse text-highlightable"><p><b>Dịch nghĩa:</b></p><div><p>SECRET_EXPLANATION_${qid}</p></div></div></div></div>`;
    nav += `<span class="test-questions-listitem ${st}" id="test-questions-lisitem-${qid}" data-qid="${qid}">${i + 1}</span>`;
  });
  const body = `<div class="test-wrapper"><div id="test-content" class="test-content contentblock"><ul id="pills-tab" class="nav nav-pills"><li><a class="nav-link active" id="pills-19042-tab" href="#partcontent-19042">Part 1</a></li></ul>
<div id="pills-tabContent" class="tab-content"><div class="tab-pane active show" id="partcontent-19042"><div class="test-questions-wrapper">${items}</div></div></div></div>
<div id="test-navigation" class="test-navigation"><div id="test-navigation__inner"><div class="test-questions-list"><div class="test-questions-list-part"><h6 id="part-1">Part 1</h6><div class="test-questions-list-wrapper">${nav}</div></div></div></div></div></div>
<div class="highlight-action" style="display:none">Note | Flashcard | Tra từ</div>`;
  const script = `document.querySelectorAll('a[data-toggle=collapse]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();var t=document.querySelector(a.getAttribute('href'));if(t)t.style.display=t.style.display==='block'?'none':'block';});});`;
  return page(`Đáp án chi tiết: ${TITLE} - STUDY4`, body, { script });
}

// ---------------------------------------------------------------- other pages
const testInfo = page(
  `${TITLE} - STUDY4`,
  `<div class="practice-test-wrapper contentblock"><div><span class="tag gray">TOEIC</span></div><h1 id="${SLUG}">${TITLE}</h1>
<div id="nav-tabContent" class="tab-content"><div id="test-info" class="tab-pane active">120 phút | 7 phần thi | 200 câu hỏi | 0 bình luận</div></div>
<div id="nav-practice"><form action="/tests/${TEST_ID}/practice/" method="get"><div class="form-check"><input id="part-19042" class="form-check-input" type="checkbox" name="part" value="19042"><div class="checkbox-group-content"><label class="form-check-label" for="part-19042">Part 1 (6 câu hỏi)</label><div><span class="tag gray">[Part 1] Tranh tả người</span></div></div></div><select name="time_limit"><option value="">-- Chọn thời gian --</option></select><select name="layout"><option value="">Mặc định</option><option value="toeic-v2">TOEIC Test v2</option></select><button type="submit">LUYỆN TẬP</button></form></div>
<div id="nav-taketest"><form action="/tests/${TEST_ID}/start/" method="get"><select name="layout"><option value="">Mặc định</option></select><button type="submit">BẮT ĐẦU THI</button></form></div></div>`
);
const testList = page('Đề thi online - STUDY4', `<div class="testitem-wrapper"><a href="/tests/${TEST_ID}/${SLUG}/"><h2 class="testitem-title">${TITLE}</h2></a><div class="testitem-tags"><span class="tag">#TOEIC</span></div></div><ul class="pagination"><li><a class="page-link" href="?page=2">2</a></li></ul>`);
const analytics = page(
  'Thống kê kết quả luyện thi - STUDY4',
  `<h1>Thống kê kết quả luyện thi</h1><div class="result-score-box-wrapper"><div class="result-score-box"><div class="result-score-icontext">Số đề đã làm</div><div class="result-score-text">3</div></div></div><div id="nav-tabContent-sections"><table class="table table-sm table-striped"><tr><td>16/12/2026</td><td>${TITLE}</td><td>3/10</td><td>0:05:12</td><td><a href="/tests/${TEST_ID}/${SLUG}/results/50000001/">Xem chi tiết</a></td></tr></table></div>`
);
const login = page('Đăng nhập - STUDY4', `<form method="post"><input type="hidden" name="csrfmiddlewaretoken" value="SECRET_CSRF_TOKEN"><input name="username"><input type="password" name="password"><button>Đăng nhập</button></form>`, { loggedOut: true });
const error404 = page('404 - Không tìm thấy trang - STUDY4', `<h1>404</h1><p>Trang bạn tìm không tồn tại.</p>`);
const examLoggedOut = page('Đăng nhập để làm bài - STUDY4', `<div class="contentblock"><p>Bạn cần đăng nhập để làm bài.</p><a href="/login/?next=/tests/${TEST_ID}/start/">Đăng nhập</a></div>`, { loggedOut: true });
const examV2 = page(
  `${TITLE} - STUDY4`,
  `<div id="toeic-test-root"><div class="_root_4mh57_1"><div class="_card_4mh57_12"><h2>${TITLE}</h2><p>Nhấn bắt đầu khi bạn sẵn sàng.</p><button class="_start_4mh57_30" type="button">Bắt đầu</button></div></div></div>`
);
const examMissing = page(
  `Mock Test B - STUDY4`,
  `<form class="test-form" method="post" action="/tests/900002/finish/?part=1"><input type="hidden" name="time_limit" value="0"><div class="test-wrapper"><div id="test-content" class="test-content contentblock"><ul id="pills-tab-renamed"><li><a class="nav-link active" href="#partcontent-1">Part 1</a></li></ul><div class="q-renamed" data-id="1"><b>1</b><input type="radio" name="answer-1" value="A"></div></div></div></form>`
);

qidSeq = 310880;
const examPractice = page(
  `${TITLE} - STUDY4`,
  examPage({ mode: 'PRACTICE', singleAudio: false, timeLimit: '0', query: 'part=19042&part=19046&time_limit=&layout=', parts: [{ id: 19042, n: 1, count: 3, listening: true }, { id: 19046, n: 5, count: 3 }] }),
  { script: EXAM_SCRIPT }
);
qidSeq = 320000;
const examFull = page(
  `${TITLE} - STUDY4`,
  examPage({
    mode: 'FULL',
    singleAudio: true,
    timeLimit: '120.0',
    query: 'layout=',
    parts: [
      { id: 19042, n: 1, count: 2, listening: true },
      { id: 19043, n: 2, count: 2, listening: true, options: 'ABC' },
      { id: 19044, n: 3, count: 2, listening: true },
      { id: 19045, n: 4, count: 2, listening: true },
      { id: 19046, n: 5, count: 2 },
      { id: 19047, n: 6, count: 2 },
      { id: 19048, n: 7, count: 2 },
    ],
  }),
  { script: EXAM_SCRIPT }
);

const files = {
  'exam-practice.html': examPractice,
  'exam-full.html': examFull,
  'exam-full-v2.html': examV2,
  'exam-missing-selectors.html': examMissing,
  'exam-logged-out.html': examLoggedOut,
  'result-practice.template.html': resultPage({ resultId: '{{RESULT_ID}}', testId: '{{TEST_ID}}', slug: '{{SLUG}}' }),
  'review-practice.template.html': reviewPage({ resultId: '{{RESULT_ID}}' }),
  'test-info.html': testInfo,
  'test-list.html': testList,
  'analytics.html': analytics,
  'login.html': login,
  'error-404.html': error404,
};
for (const [name, html] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), html);
fs.writeFileSync(
  path.join(OUT, 'fixtures.json'),
  JSON.stringify(
    {
      note: 'Mock fixtures — cấu trúc theo STUDY4_DOM_REPORT.md, nội dung giả. Không phải trang STUDY4 thật.',
      testId: TEST_ID,
      slug: SLUG,
      title: TITLE,
      sentinels: ['SECRET_QTEXT_', 'SECRET_OPTION_', 'SECRET_ANSWERKEY_', 'SECRET_USERCHOICE', 'SECRET_TRANSCRIPT_', 'SECRET_EXPLANATION_', 'SECRET_CORRECT_', 'SECRET_CSRF_TOKEN', 'SECRET_UID', 'SECRET_EXTRA_DATA', 'SECRET_PROFILE_NAME'],
    },
    null,
    2
  )
);
console.log('fixtures written:', Object.keys(files).length);
