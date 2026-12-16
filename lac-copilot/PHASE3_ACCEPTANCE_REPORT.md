# PHASE 3 — Báo cáo nghiệm thu (v0.2.0)

Ngày: 2026-12-16 · Nhánh: `feature/phase3-integration` (tách từ `claude/zen-darwin-ww7sa7` @ `3d5ebdc`, v0.1.1)

## Kết luận: **CONDITIONAL PASS**

- Mọi hạng mục có thể kiểm ở **mức A** (unit / mock DOM) và **mức B** (Chromium thật + trang STUDY4 giả lập) đã làm và **206/206 test đạt, 0 lỗi, 0 bỏ qua**.
- **Mức C (STUDY4 thật) chưa thực hiện** — môi trường phát triển không truy cập được study4.com và brief cấm tạo lượt làm bài trên tài khoản.
  Vì vậy **không** kết luận "sẵn sàng phát hành". Điều kiện để chuyển sang PASS: người dùng chạy `REAL_WORLD_TEST_CHECKLIST.md`
  (bước 2–5, 11–13, 17–18 đạt) và không phát sinh lỗi P0/P1.
- Không còn lỗi P0/P1 đã biết ở mức A/B. Còn 1 mục P3 mở (listener sau tạm dừng, `PERFORMANCE_REPORT.md` §2).

## Baseline

`english-os-v3.6-animated-lac.html` SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` —
kiểm **trước** (pre-flight) và **sau** Phase 3: khớp. File không bị sửa; nhận diện Animated LAC và bảng màu xanh – trắng – vàng pastel giữ nguyên.

## Đối chiếu từng mục của brief

| § | Yêu cầu | Trạng thái | Bằng chứng |
|---|---|---|---|
| 0 | Pre-flight Phase 2.1 | Xong — không P0/P1 | `PHASE3_PREFLIGHT_REPORT.md` |
| 1 | Khoá baseline | Xong | Test `baseline … không bị chỉnh sửa` (đạt) |
| 2 | Cổng an toàn A/B/C | Tuân thủ — mọi báo cáo ghi rõ mức; không tạo/nộp bài thật; không đọc cookie/token/CSRF/uid/hồ sơ | `SECURITY_PRIVACY_REPORT.md`, quét `SECRET_*` |
| 3 | Compatibility Engine + ma trận | Xong (A, B) — IELTS không dùng cấu trúc/điểm TOEIC; chưa xác minh → LIMITED/UNVERIFIED; không suy ra "đang thi" từ URL | `shared/compatibility.js`, `STUDY4_COMPATIBILITY_MATRIX.md`, 13 + 7 test |
| 4 | Exam Mode thụ động, thời gian tách bạch | Xong — "đo trực tiếp" vs "ước tính" bằng tiếng Việt | side panel `timeCard`, test thời gian |
| 5 | Ghép kết quả, ca mơ hồ | Xong — 11 test hồi quy mới; điểm quy đổi "Chưa xác minh"; testData chỉ `39997781` | `phase3Regression.test.js` |
| 6 | Review Mode & Kho kiến thức | Xong — 5 danh mục, đếm, nguồn gốc (`origin: user`), thêm/sửa/xoá, chống trùng, lưu bền; không AI, không lặp lại ngắt quãng | test kho kiến thức |
| 7 | Side Panel 4 tab, cấu trúc nội dung | Xong — Dữ liệu: lịch sử, thống kê, xuất/nhập, kiểm tra hợp lệ, sao lưu & khôi phục, xoá; Cài đặt: giao diện, mascot, theo dõi & quyền riêng tư, thông tin extension, chẩn đoán thu gọn | `sidepanelTabs.e2e` |
| 8 | Responsive 280–600 | Xong (B, trang `sidepanel.html` trong tab) | 12 cấu hình × 4 tab, 48 ảnh mock |
| 9 | Mascot | Xong (B) — giữ thiết kế; hover từng nút 0,15→1 / 200 ms; `prefers-reduced-motion`; né vùng cứng/mềm/dropdown; thiếu chỗ → thu nhỏ → tạm ẩn (quy tắc ghi trong `mascotHost.js`); Side Panel gốc mở được trong Chromium headless | `mascotPlacement.e2e`, `mascotControls.e2e`. **Chưa** thử Chrome bản phát hành |
| 10 | Toàn vẹn dữ liệu & migration | Xong (A, B) — migration có phiên bản, theo lô, tiếp tục khi ngắt, không xoá/reset; cập nhật v0.1.0/v0.1.1 → v0.2.0 tại chỗ giữ dữ liệu và ID | `migrations.test.js`, `updateCompat.e2e`, `TEST_REPORT.md` §2 |
| 11 | Hiệu năng | Đo thật (B, mock, 1 lần); không bịa CPU/RAM/FPS/độ trễ | `PERFORMANCE_REPORT.md`, `docs/perf/*.json` |
| 12 | Bảo mật & quyền riêng tư | Xong — sửa P1 đặc quyền tin nhắn; câu hỏi điều khoản STUDY4 ghi là **mở** | `SECURITY_PRIVACY_REPORT.md` |
| 13 | Hợp đồng backend | Chỉ tài liệu; không bảng, không worker, không server, không auth, không đồng bộ | `BACKEND_INTEGRATION_CONTRACT.md` |
| 14 | Kiểm thử | 206 test (143 A-unit, 27 A-DOM, 36 B-E2E); không xoá/tắt test; bỏ qua = 0 | `TEST_REPORT.md` |
| 15 | Checklist thực tế | Xong — 18 bước tiếng Việt, mong đợi + dấu hiệu lỗi | `REAL_WORLD_TEST_CHECKLIST.md` |
| 16 | Phân loại lỗi P0–P3 | Có trong `TEST_REPORT.md` §3 và checklist | — |
| 17 | Git | Nhánh `feature/phase3-integration`, commit từng phần, không force push, không merge `main` | §Git bên dưới |
| 18 | Gói & tài liệu | `release/lac-copilot-v0.2.0-install.zip`, `release/lac-copilot-v0.2.0-source.zip` + tài liệu liệt kê ở README | `npm run package` |

## Lỗi phát hiện & xử lý trong Phase 3

| Mức | Lỗi | Kết quả |
|---|---|---|
| P1 | Content script gọi được lệnh dành cho side panel | Sửa: allowlist 5 lệnh cho tab |
| P1 | `Db.write` không nguyên tử | Sửa: kiểm tra trước + abort |
| P1 (tài liệu) | Hướng dẫn cập nhật "Load unpacked thư mục mới" → ID mới, dữ liệu trông như mất | Sửa INSTALL_GUIDE; checklist bước 1–3 kiểm ID |
| P2 | Mascot ghost đè nội dung ở màn hình hẹp; đè vùng mềm ở trang chữa đề ≤ 966 px | Sửa |
| P2 | IELTS / layout lạ bị xử lý như TOEIC | Sửa (Compatibility Engine) |
| P3 | Công cụ đo hiệu năng đo sai lần đầu | Sửa, đo lại |
| P3 | Listener tăng sau tạm dừng (không ép GC) | **Mở** |

## Việc còn lại (không thuộc Phase 3 hoặc cần người dùng)

1. **Mức C**: chạy `REAL_WORLD_TEST_CHECKLIST.md` trên Chrome + STUDY4 thật, với buổi luyện đề vốn có.
2. Xác nhận điều khoản STUDY4 (5 câu hỏi ở `SECURITY_PRIVACY_REPORT.md` §7) trước khi bật tính năng thử nghiệm cho người khác.
3. Khảo sát DOM thật của IELTS và TOEIC v2 để nâng mức hỗ trợ (hiện UNVERIFIED / LIMITED).
4. Đo hiệu năng trên Chrome thật, phiên 2 giờ.
5. Phase 4 (backend/đồng bộ) **chưa bắt đầu** theo yêu cầu.

## Git

- Nhánh: `feature/phase3-integration` — https://github.com/khanh3m/english-os/tree/feature/phase3-integration
- Commit Phase 3: `6762ad2` pre-flight · `669953e` Compatibility Engine + migration + v0.2.0 · `9f3e55a` kho kiến thức / nhãn thời gian /
  router · `26f44a4` mascot + responsive · `63f11fa` test cập nhật, đo hiệu năng, tài liệu bảo mật/backend/tương thích · commit tài liệu nghiệm thu & gói (cuối nhánh).
- Không force push. Không merge vào `main`. Pull request (nếu tạo được) chỉ để xem xét.
