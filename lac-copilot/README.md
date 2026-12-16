# LAC AI Copilot v0.1.0

Tiện ích Chrome (Manifest V3) đồng hành cùng **ENGLISH OS – Learn with LAC** khi bạn luyện đề TOEIC trên STUDY4.
Phiên bản 0.1 **chỉ lưu dữ liệu trên máy**. Không có máy chủ, không gọi AI API, không gửi dữ liệu ra ngoài.

> **Trạng thái kiểm thử:** v0.1 mới được kiểm thử bằng **mock fixtures** (unit test, mock DOM test và E2E trên Chromium thật với trang STUDY4 giả lập).
> **Chưa kiểm thử trên STUDY4 thật.** Xem [TEST_REPORT.md](TEST_REPORT.md) và [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## LAC làm gì

| Khi bạn ở… | LAC hiển thị / ghi lại |
|---|---|
| Trang làm bài (layout mặc định) — **Exam Mode** | Tên đề, Full Test/Practice, Part đang hiển thị, thời gian học, tiến độ (số câu đã chọn đáp án/tổng), câu đã đánh dấu, ghi chú cá nhân, trạng thái lưu dữ liệu. Không gợi ý đáp án, không đọc nội dung câu hỏi, không tự bấm hay nộp bài. Mascot thu gọn, không phát âm thanh. |
| Trang làm bài layout `toeic-v2` | Chỉ ghi thời gian (phiên VISIT). Không giả định là đã bắt đầu thi. |
| Trang kết quả / chữa đề — **Review Mode** | Kết quả (tự nhập tay, hoặc tự đọc nếu bạn bật thử nghiệm), số đúng/sai/bỏ trống, thời gian, thống kê theo tag, danh sách câu cần ôn, phân loại lỗi, ghi chú, lưu vào kho kiến thức. |
| Side panel | 4 mục: Hiện tại · Kho kiến thức (Vocabulary, Grammar, Collocation, Paraphrase, Tip, Error Pattern + mức thành thạo 0–5) · Dữ liệu (xem/xuất/nhập/xoá, đánh dấu dữ liệu thử nghiệm) · Cài đặt (đồng ý/tạm dừng, giao diện sáng/tối, mascot, chẩn đoán). |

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
├── release/lac-copilot-v0.1.zip
├── docs/screenshots/        (ảnh chụp từ E2E trên mock)
├── README.md · INSTALL_GUIDE.md · TEST_REPORT.md · ARCHITECTURE.md
├── DATA_SCHEMA.json · CHANGELOG.md · KNOWN_LIMITATIONS.md
└── STUDY4_DOM_PROBE_V1.1.js
```

## Cài đặt nhanh

Xem chi tiết từng bước trong [INSTALL_GUIDE.md](INSTALL_GUIDE.md).

1. Giải nén `release/lac-copilot-v0.1.zip`.
2. Mở `chrome://extensions` → bật **Developer mode** → **Load unpacked** → chọn thư mục `lac-copilot-v0.1/extension`.
3. Bấm biểu tượng LAC trên thanh công cụ → **Bắt đầu đồng hành**.

## Dành cho nhà phát triển

Yêu cầu Node.js ≥ 20 (đã dùng Node 22).

```bash
npm install
```

```bash
npm run build        # trích mascot từ baseline + sinh selectorConfig.js từ selectors.json
```

```bash
npm test             # unit + mock DOM + E2E (E2E cần Chromium của Playwright)
```

```bash
node tools/build-schema.js && npm run package   # sinh DATA_SCHEMA.json và release/lac-copilot-v0.1.zip
```

Khi STUDY4 đổi giao diện: chạy `STUDY4_DOM_PROBE_V1.1.js` trên trang thật, sửa `extension/config/selectors.json`, tăng `selectorVersion`, rồi chạy `npm run build`.

## Tài liệu

- [ARCHITECTURE.md](ARCHITECTURE.md): kiến trúc, luồng dữ liệu, quy tắc phiên, cách chuẩn bị cho đồng bộ.
- [DATA_SCHEMA.json](DATA_SCHEMA.json): JSON Schema của mọi bản ghi và file xuất.
- [TEST_REPORT.md](TEST_REPORT.md): kết quả kiểm thử thật, phân loại unit / mock DOM / E2E.
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md): những gì chưa làm được hoặc chưa xác minh.
- [CHANGELOG.md](CHANGELOG.md)
