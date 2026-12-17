# LAC AI Copilot v0.3.0

Tiện ích Chrome (Manifest V3) đồng hành cùng **ENGLISH OS – Learn with LAC** khi bạn luyện đề TOEIC trên STUDY4.
Phiên bản 0.3.0 mặc định **chỉ lưu dữ liệu trên máy**. Có thể bật đồng bộ đám mây ENGLISH OS (Supabase) **sau khi** đăng nhập và cấp hai đồng ý riêng —
mặc định TẮT, chưa nối dự án cloud nào, chưa kiểm thử trên STUDY4 thật. Không gọi AI API. Xem `../docs/phase5/INSTALL_GUIDE.md`.

> **v0.2.0 (Phase 3):** Compatibility Engine (TOEIC / IELTS / layout), nâng cấp dữ liệu có phiên bản, kiểm thử tích hợp & QA — xem [CHANGELOG.md](CHANGELOG.md) và [PHASE3_ACCEPTANCE_REPORT.md](PHASE3_ACCEPTANCE_REPORT.md).
>
> **Trạng thái kiểm thử:** v0.2.0 mới được kiểm thử bằng **mock fixtures** (unit test, mock DOM test và E2E trên Chromium thật với trang STUDY4 giả lập).
> **Chưa kiểm thử trên STUDY4 thật.** Xem [TEST_REPORT.md](TEST_REPORT.md) và [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## LAC làm gì

| Khi bạn ở… | LAC hiển thị / ghi lại |
|---|---|
| Trang làm bài (layout mặc định) — **Exam Mode** | Tên đề, Full Test/Practice, Part đang hiển thị, thời gian học, tiến độ (số câu đã chọn đáp án/tổng), câu đã đánh dấu, ghi chú cá nhân, trạng thái lưu dữ liệu. Không gợi ý đáp án, không đọc nội dung câu hỏi, không tự bấm hay nộp bài. Mascot thu gọn, không phát âm thanh. |
| Trang làm bài layout `toeic-v2` | Chỉ ghi thời gian (phiên VISIT). Không giả định là đã bắt đầu thi. |
| Trang kết quả / chữa đề — **Review Mode** | Kết quả (tự nhập tay, hoặc tự đọc nếu bạn bật thử nghiệm), số đúng/sai/bỏ trống, thời gian, thống kê theo tag, danh sách câu cần ôn, phân loại lỗi, ghi chú, lưu vào kho kiến thức. |
| Side panel | Hôm nay: thời gian học **không cộng trùng** khi mở nhiều tab. Mỗi lúc chỉ hiển thị một tab. Lịch sử "Phiên gần đây" kèm trạng thái tín hiệu (đang học / tín hiệu chậm / mất tín hiệu / tạm dừng) nằm ở tab Dữ liệu. 4 mục: Hiện tại · Kho kiến thức (Vocabulary, Grammar, Collocation, Paraphrase, Tip, Error Pattern + mức thành thạo 0–5) · Dữ liệu (xem/xuất/nhập/xoá, đánh dấu dữ liệu thử nghiệm) · Cài đặt (đồng ý/tạm dừng, giao diện sáng/tối, mascot, chẩn đoán). |

## Nguyên tắc an toàn (mặc định)

- Quyền tối thiểu: `storage`, `sidePanel`. Content script chỉ chạy trên `https://study4.com/tests/*` và `https://www.study4.com/tests/*`. Không có `host_permissions`.
- CSP của trang extension có `connect-src 'none'`: trang extension không thể gửi request mạng.
- Không đọc cookie, token, mật khẩu, userId, hidden input. Không đọc nội dung phím gõ. Không gọi API riêng của STUDY4.
- **Chưa đồng ý thì không ghi gì.** Có nút tạm dừng, rút đồng ý, xem, xuất, xoá dữ liệu.
- Tính năng tự đọc kết quả, bảng tag, trạng thái đúng/sai ở trang chữa đề: **TẮT mặc định**. Lý do: chưa xác nhận được điều khoản STUDY4 cho phép.
- Baseline `english-os-v3.6-animated-lac.html` không bị sửa. Hình mascot được trích (chỉ đọc) từ file này lúc build.

## Cấu trúc thư mục

```
lac-copilot/
├── extension/               ← thư mục chọn khi "Load unpacked"
│   ├── manifest.json
│   ├── config/selectors.json   (nguồn sự thật cho selector + route, có selectorVersion)
│   ├── assets/icons, assets/lac
│   └── src/{shared,content,background,sidepanel}
├── tests/{unit,dom,e2e,fixtures,helpers}
├── tools/                   (build-config, extract-lac-art, make-icons, build-schema, package)
├── release/lac-copilot-v0.2.0-install.zip · lac-copilot-v0.2.0-source.zip
├── docs/screenshots/        (ảnh chụp từ E2E trên mock)
├── README.md · INSTALL_GUIDE.md · TESTING.md · TEST_REPORT.md · ACCEPTANCE_FIX_REPORT.md · ARCHITECTURE.md
├── DATA_SCHEMA.json · CHANGELOG.md · KNOWN_LIMITATIONS.md
└── STUDY4_DOM_PROBE_V1.1.js
```

## Cài đặt nhanh

Xem chi tiết từng bước trong [INSTALL_GUIDE.md](INSTALL_GUIDE.md).

1. Giải nén `lac-copilot-v0.2.0-install.zip`.
2. Mở `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `lac-copilot-v0.2.0/extension`.
3. Bấm biểu tượng LAC trên thanh công cụ → **Bắt đầu đồng hành**.

## Dành cho nhà phát triển

Yêu cầu Node.js ≥ 20 (đã dùng Node 22). Hướng dẫn đầy đủ để chạy lại toàn bộ test: [TESTING.md](TESTING.md).

```bash
npm ci
```

```bash
npx playwright install chromium
```

```bash
npm run build        # trích mascot từ baseline + sinh selectorConfig.js từ selectors.json
```

```bash
npm test             # unit + mock DOM + E2E (E2E cần Chromium của Playwright)
```

```bash
npm run package      # sinh DATA_SCHEMA.json + dataSchema.js, rồi release/lac-copilot-v0.2.0-{install,source}.zip
```

Khi STUDY4 đổi giao diện: chạy `STUDY4_DOM_PROBE_V1.1.js` trên trang thật, sửa `extension/config/selectors.json`, tăng `selectorVersion`, rồi chạy `npm run build`.

## Tài liệu

- [ARCHITECTURE.md](ARCHITECTURE.md): kiến trúc, luồng dữ liệu, quy tắc phiên, cách chuẩn bị cho đồng bộ.
- [DATA_SCHEMA.json](DATA_SCHEMA.json): JSON Schema (1.2.0, strict) của mọi bản ghi và file xuất; bản nhúng `extension/src/shared/dataSchema.js` dùng để kiểm tra file nhập.
- [TESTING.md](TESTING.md): cài dependencies và chạy lại toàn bộ test.
- [ACCEPTANCE_FIX_REPORT.md](ACCEPTANCE_FIX_REPORT.md): báo cáo sửa lỗi nghiệm thu Phase 2.1.
- [TEST_REPORT.md](TEST_REPORT.md): kết quả kiểm thử thật, phân loại unit / mock DOM / E2E.
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md): những gì chưa làm được hoặc chưa xác minh.
- [STUDY4_COMPATIBILITY_MATRIX.md](STUDY4_COMPATIBILITY_MATRIX.md): mức hỗ trợ theo loại đề / layout, cách giảm chức năng.
- [REAL_WORLD_TEST_CHECKLIST.md](REAL_WORLD_TEST_CHECKLIST.md): checklist 18 bước kiểm thử trên STUDY4 thật (người dùng thực hiện).
- [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md) · [SECURITY_PRIVACY_REPORT.md](SECURITY_PRIVACY_REPORT.md) · [BACKEND_INTEGRATION_CONTRACT.md](BACKEND_INTEGRATION_CONTRACT.md)
- [PHASE3_PREFLIGHT_REPORT.md](PHASE3_PREFLIGHT_REPORT.md) · [PHASE3_ACCEPTANCE_REPORT.md](PHASE3_ACCEPTANCE_REPORT.md)
- [CHANGELOG.md](CHANGELOG.md)
