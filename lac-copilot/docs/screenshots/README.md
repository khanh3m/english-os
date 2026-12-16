# Ảnh chụp — MOCK (mức B)

**Mọi ảnh trong thư mục này được chụp tự động bằng Chromium headless (Playwright) trên trang STUDY4 GIẢ LẬP (mock fixtures)
và dữ liệu giả.** Đây không phải ảnh chụp trên STUDY4 thật hay Chrome bản phát hành.

| Thư mục / file | Nội dung | Sinh bởi |
|---|---|---|
| `tabs/{light,dark}-{280,320,360,400,480,600}-{now,knowledge,data,settings}.png` | 4 tab Side Panel × 6 độ rộng × sáng/tối (48 ảnh, v0.2.0) | `tests/e2e/sidepanelTabs.e2e.test.js` |
| `tabs/before-fix-settings-light.png` | Lỗi tab chồng nhau trước bản sửa P1 (v0.1.1) | ghi lại khi tái hiện lỗi |
| `sidepanel-*.png`, `exam-page-mascot.png`, `mascot-controls-*.png` | Màn hình chính, mascot trên trang làm bài giả lập | `tests/e2e/extension.e2e.test.js`, `mascotControls.e2e.test.js` |

Chạy lại `npm run test:e2e` sẽ ghi đè các ảnh này.
