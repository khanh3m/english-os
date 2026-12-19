/* AUTO-GENERATED từ config/selectors.json bởi tools/build-config.js — KHÔNG sửa tay. */
(function (root) {
  'use strict';
  const LAC = (root.LAC = root.LAC || {});
  const SelectorConfig = {
    "selectorVersion": "s4-default-2026.12.16.2",
    "source": "STUDY4_SELECTOR_MAP.json — Phase 1 Technical Discovery (2026-12-16), layout mặc định",
    "statusLegend": {
      "VERIFIED": "Đã thấy trong DOM thật ở Phase 1",
      "FALLBACK": "Selector dự phòng do LAC đề xuất, chưa xác minh — chỉ dùng khi selector chính không khớp",
      "UNVERIFIED": "Chưa khảo sát; selectors rỗng → luôn trả về null"
    },
    "routes": {
      "auth": "^/(?:login|logout|signup|register)(?:/|$)",
      "reviewEmbed": "^/tests/(\\d+)/results/(\\d+)/q/(\\d+)(?:/|$)",
      "retake": "^/tests/(\\d+)/([^/]+)/results/(\\d+)/retake(?:/|$)",
      "review": "^/tests/(\\d+)/([^/]+)/results/(\\d+)/details(?:/|$)",
      "result": "^/tests/(\\d+)/([^/]+)/results/(\\d+)/?$",
      "analytics": "^/tests/analytics(?:/|$)",
      "examPractice": "^/tests/(\\d+)/practice(?:/|$)",
      "examFull": "^/tests/(\\d+)/start(?:/|$)",
      "examSubmit": "^/tests/(\\d+)/finish(?:/|$)",
      "testInfo": "^/tests/(\\d+)/([^/]+)/?$",
      "testList": "^/tests/(?:[a-z0-9-]+/)?$",
      "account": "^/my-account(?:/|$)",
      "home": "^/$"
    },
    "keys": {
      "global.logoutLink": {
        "selectors": [
          "a[href=\"/logout/\"]"
        ],
        "status": "VERIFIED"
      },
      "global.loginLink": {
        "selectors": [
          "a[href^=\"/login/\"]"
        ],
        "status": "VERIFIED"
      },
      "global.modalOpen": {
        "selectors": [
          "body.modal-open",
          ".modal.show",
          "dialog[open]"
        ],
        "status": "VERIFIED"
      },
      "exam.form": {
        "selectors": [
          "form.test-form"
        ],
        "status": "VERIFIED",
        "required": true
      },
      "exam.testContent": {
        "selectors": [
          "#test-content"
        ],
        "status": "VERIFIED",
        "required": true
      },
      "exam.partTabContainer": {
        "selectors": [
          "#pills-tab"
        ],
        "status": "VERIFIED"
      },
      "exam.partTab": {
        "selectors": [
          "#pills-tab a.nav-link[href^=\"#partcontent-\"]",
          "#pills-tab .nav-link"
        ],
        "status": "VERIFIED"
      },
      "exam.activePartTab": {
        "selectors": [
          "#pills-tab a.nav-link.active",
          "#pills-tab .nav-link.active"
        ],
        "status": "VERIFIED"
      },
      "exam.questionWrapper": {
        "selectors": [
          ".question-wrapper[data-qid]",
          "[id^=\"question-wrapper-\"]"
        ],
        "status": "VERIFIED",
        "required": true
      },
      "exam.questionNumber": {
        "selectors": [
          ".question-number > strong",
          ".question-number"
        ],
        "status": "VERIFIED"
      },
      "exam.answerRadio": {
        "selectors": [
          "input[type=radio][data-type=\"question-answer\"]",
          "input[type=radio][name^=\"question-\"]"
        ],
        "status": "VERIFIED"
      },
      "exam.markable": {
        "selectors": [
          ".question-number[data-markable]"
        ],
        "status": "VERIFIED"
      },
      "exam.navList": {
        "selectors": [
          ".test-questions-list",
          "#test-navigation"
        ],
        "status": "VERIFIED"
      },
      "exam.navItem": {
        "selectors": [
          ".test-questions-listitem[data-qid]"
        ],
        "status": "VERIFIED"
      },
      "exam.navItemMarked": {
        "selectors": [
          ".test-questions-listitem.marked"
        ],
        "status": "VERIFIED"
      },
      "exam.submitButton": {
        "selectors": [
          "#submit-test"
        ],
        "status": "VERIFIED"
      },
      "exam.timer": {
        "selectors": [
          "#timeleft"
        ],
        "status": "VERIFIED"
      },
      "exam.timeLimitInput": {
        "selectors": [
          "form.test-form input[name=time_limit]"
        ],
        "status": "VERIFIED"
      },
      "exam.restoreButton": {
        "selectors": [
          "#restore-test-btn"
        ],
        "status": "VERIFIED"
      },
      "exam.submitDialog": {
        "selectors": [
          "dialog.modal.test-confirmation",
          "#legacy-test-persistence-root dialog"
        ],
        "status": "VERIFIED"
      },
      "exam.submitDialogRoot": {
        "selectors": [
          "#legacy-test-persistence-root"
        ],
        "status": "VERIFIED"
      },
      "exam.audio": {
        "selectors": [
          "audio.post-audio-item",
          "audio"
        ],
        "status": "VERIFIED"
      },
      "examV2.root": {
        "selectors": [
          "#toeic-test-root"
        ],
        "status": "VERIFIED"
      },
      "result.container": {
        "selectors": [
          ".result-score-details"
        ],
        "status": "VERIFIED",
        "required": true
      },
      "result.heading": {
        "selectors": [
          ".contentblock > h1",
          "h1"
        ],
        "status": "VERIFIED"
      },
      "result.statsItem": {
        "selectors": [
          ".result-stats-box .result-stats-item",
          ".result-stats-item"
        ],
        "status": "VERIFIED"
      },
      "result.statsLabel": {
        "selectors": [
          ".result-stats-label"
        ],
        "status": "VERIFIED"
      },
      "result.statsValue": {
        "selectors": [
          ".result-stats-text"
        ],
        "status": "VERIFIED"
      },
      "result.scoreBox": {
        "selectors": [
          ".result-score-details .result-score-box",
          ".result-score-box"
        ],
        "status": "VERIFIED"
      },
      "result.scoreBoxLabel": {
        "selectors": [
          ".result-score-icontext"
        ],
        "status": "VERIFIED"
      },
      "result.scoreBoxValue": {
        "selectors": [
          ".result-score-text"
        ],
        "status": "VERIFIED"
      },
      "result.tagTable": {
        "selectors": [
          "#nav-tabContent [id^=\"nav-partpart-\"] table.table",
          "#nav-overview table.table"
        ],
        "status": "VERIFIED"
      },
      "result.tagQuestionItem": {
        "selectors": [
          "a.result-question-item"
        ],
        "status": "VERIFIED"
      },
      "result.detailLink": {
        "selectors": [
          "a.result-answer-detail[data-href]",
          "a.result-question-item[data-href]"
        ],
        "status": "VERIFIED"
      },
      "result.toeicScore": {
        "selectors": [],
        "status": "UNVERIFIED"
      },
      "result.listeningScore": {
        "selectors": [],
        "status": "UNVERIFIED"
      },
      "result.readingScore": {
        "selectors": [],
        "status": "UNVERIFIED"
      },
      "review.testContent": {
        "selectors": [
          "#test-content"
        ],
        "status": "VERIFIED",
        "required": true
      },
      "review.navItem": {
        "selectors": [
          ".test-questions-listitem[data-qid]"
        ],
        "status": "VERIFIED"
      },
      "review.disabledRadio": {
        "selectors": [
          "input[type=radio][disabled]"
        ],
        "status": "VERIFIED"
      },
      "review.explanationToggle": {
        "selectors": [
          "a[data-toggle=collapse][href^=\"#questionexplanation-\"]",
          "a[href^=\"#questionexplanation-\"]"
        ],
        "status": "VERIFIED"
      },
      "review.transcriptToggle": {
        "selectors": [
          "a[href^=\"#transcript-\"]"
        ],
        "status": "VERIFIED"
      },
      "review.vocabulary": {
        "selectors": [],
        "status": "UNVERIFIED"
      },
      "review.grammar": {
        "selectors": [],
        "status": "UNVERIFIED"
      },
      "review.questionTags": {
        "selectors": [],
        "status": "UNVERIFIED"
      },
      "testInfo.container": {
        "selectors": [
          ".practice-test-wrapper.contentblock"
        ],
        "status": "VERIFIED"
      },
      "testInfo.examTag": {
        "selectors": [
          ".practice-test-wrapper.contentblock > div > span.tag.gray"
        ],
        "status": "VERIFIED",
        "note": "Nhãn loại đề (vd \"TOEIC\") — STUDY4_DOM_REPORT §2; chỉ dùng để phân loại TOEIC/IELTS"
      },
      "testList.card": {
        "selectors": [
          ".testitem-wrapper"
        ],
        "status": "VERIFIED"
      },
      "analytics.historyTable": {
        "selectors": [
          "#nav-tabContent-sections table.table.table-sm.table-striped"
        ],
        "status": "VERIFIED"
      },
      "protect.hard": {
        "selectors": [
          "#test-navigation",
          "#submit-test",
          ".timeleft-wrapper",
          ".plyr",
          ".context-audio",
          ".jqdictionary-wrapper",
          ".site-elevator",
          ".highlight-toggle-box",
          ".highlight-action",
          "#pills-tab",
          ".topnav1.topnav-wrapper",
          ".nextpart-wrapper"
        ],
        "status": "VERIFIED",
        "note": "Vùng mascot tuyệt đối không được che. Dùng queryAllEvery (lấy mọi selector)."
      },
      "protect.soft": {
        "selectors": [
          ".question-wrapper",
          ".question-group-wrapper",
          ".result-score-details",
          ".result-answers-list"
        ],
        "status": "VERIFIED",
        "note": "Câu hỏi/nội dung: mascot chuyển sang trạng thái mờ nếu buộc phải chồng lên."
      },
      "protect.dropdown": {
        "selectors": [
          ".dropdown-menu.show"
        ],
        "status": "FALLBACK",
        "note": "v0.2.0: menu thả xuống Bootstrap đang mở (STUDY4 dùng Bootstrap — STUDY4_DOM_REPORT §1.5). Chưa thấy trên trang làm bài ở Phase 1; chỉ dùng để mascot TRÁNH, không đọc nội dung."
      },
      "protect.overlay": {
        "selectors": [
          "body.modal-open",
          ".modal.show",
          "dialog[open]",
          "#result-modal.show",
          "#highlight-modal.show"
        ],
        "status": "VERIFIED",
        "note": "Khi có modal/hộp xác nhận, mascot tự ẩn."
      }
    },
    "doNotRead": [
      "input[name=csrfmiddlewaretoken]",
      "input[name=uid]",
      "input[name=extra_data]",
      "input[name=start_time]",
      "input[name=timeleft_value]",
      ".text-answerkey",
      ".question-text",
      ".question-answers label",
      ".context-transcript",
      ".question-explanation-wrapper"
    ]
  };
  LAC.SelectorConfig = SelectorConfig;
  if (typeof module !== 'undefined' && module.exports) module.exports = SelectorConfig;
})(typeof globalThis !== 'undefined' ? globalThis : self);
