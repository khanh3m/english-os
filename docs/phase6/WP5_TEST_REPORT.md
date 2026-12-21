# Phase 6C / WP5 — Báo cáo kiểm thử

> Mọi số liệu dưới đây là **đã chạy thật** trên máy cục bộ (container cloud của phiên làm việc), dữ liệu **tổng hợp**, ngày 2026-12-21.
> Không có kiểm thử trên Supabase dev, không có STUDY4 thật (trang làm bài là mock). Không test nào bị xoá, skip hay nới assertion.

## 1. Tổng hợp regression

| Bộ | Baseline (`c598cb0`) | Cuối WP5 (`24061cf`) | Kết quả cuối |
|---|---|---|---|
| Extension unit | 307 | **335** (+28) | 335 pass, 0 fail, 0 skip |
| Extension DOM | 29 | 29 | 29 pass |
| Extension E2E (Playwright 1.63.0 + Chromium, axe-core 4.14.1) | 51 | **64** (+13) | 64 pass |
| Central DB pgTAP | 391 | 391 | 391 pass |
| Central DB Node | 82 | 82 | 82 pass |
| Backend (gateway + GoTrue + PostgreSQL thật, mã extension thật) | 81 | **82** (+1: EXT13) | 82 pass (xem §1.1) |
| Edge smoke | 7 | 7 | 7 pass |
| **Tổng** | **948** | **990** (+42) | **990 pass, 0 fail, 0 skip** |

Bằng chứng (TAP rút gọn: dòng `ok`/`not ok`/tổng kết): `docs/phase6/wp5-evidence/final-{ext,db,backend}.tap.txt`, `final-edge.txt`;
baseline: `baseline-*.txt` cùng thư mục. Lệnh: như `CLAUDE.md` §Kiểm thử (DB dùng container riêng `eosdb-wp4` qua `EOS_DOCKER_CONTAINER`,
`EOS_DB_ADMIN_URL`, `EOS_DB_URL`). V3.6 SHA-256 `6f6f8724…ae89` khớp trước và sau.

### 1.1 Lần chạy backend đầu tiên — lỗi môi trường (ghi trung thực)
Lần chạy regression đầu tiên trên `24061cf`: backend **78 pass / 4 FAIL** — `TLS1`–`TLS4` (`backend/tests/tls.test.js`) không dựng được
container `postgres:17-alpine` vì `docker: … failed to bind host port 127.0.0.1:54398/tcp: address already in use` (container TLS của lần chạy
backend trước trong cùng phiên chưa giải phóng cổng). Không liên quan mã WP5 (WP5 không đổi mã backend hay cấu hình TLS). Sau khi cổng trống,
chạy lại **toàn bộ** bộ backend trên cùng mã: **82/82 pass**. Cả hai lần đều lưu: `final-backend-run1-env-port.tap.txt` (lần lỗi) và
`final-backend.tap.txt` (lần đạt). Cây làm việc lúc chạy lại chỉ khác `24061cf` ở tài liệu (`docs/`, `CLAUDE.md`, `CHANGELOG.md`).

## 2. Test mới của WP5

### 2.1 Unit — `tests/unit/wp5Engine.test.js` (13, engine thuần)
| ID | Nội dung |
|---|---|
| E1 | Lịch theo ngày: độ lệch cố định; giờ địa phương qua DST (ngày 23 h / 25 h, tiến trình con `TZ=America/New_York`); 29/02 |
| E2 | Phân nhóm từ nhật ký: quá hạn · hôm nay · mới · cần củng cố · đã vững (dẫn xuất + đánh dấu tay) · sắp tới; ưu tiên mục từng sai |
| E3 | Không phạt khi bỏ học (quá hạn 90 ngày rồi "Nhớ rồi" = cùng khoảng/ease như ôn đúng hạn) |
| E4 | Loại khỏi hàng ôn: bản nháp, bị từ chối, lưu trữ (theo nhật ký), Chờ bổ sung, nhận xét, testData; bỏ lưu trữ → quay lại |
| E5 | Kho trống / dữ liệu hỏng / reviewId trùng / chế độ `listen` → `invalid_mode` |
| E6 | Đồng hồ lệch (lượt ôn ở tương lai) → tính lại từ hiện tại, có cờ; lệch ≤ 5 phút bỏ qua |
| E7 | Hàng phiên: đến hạn → mới (≤ 5) → tối đa 10; ôn sớm chỉ khi chọn, có đánh dấu; không trùng mục |
| E8 | Điền từ: chỉ câu người dùng viết; gốc từ; mơ hồ → bỏ qua; quy tắc chấm nhất quán |
| E9 | Sửa lỗi: chọn 1 trong 2 (thứ tự ổn định) / nhớ lại; thiếu dữ liệu → không có thẻ |
| E10 | Ghép từ: mỗi thuật ngữ/nghĩa một lần; nhiều nghĩa theo `senseKey`; < 2 cặp → không tạo; xáo ổn định |
| E11 | Flashcard: không bao giờ có mặt sau trống; chỉ trường đã lưu |
| E12 | Tiến độ: chỉ dữ liệu thật; xu hướng chỉ khi ≥ 3 tuần và ≥ 20 lượt; lịch 7 ngày |
| E13 | Bộ lọc nhóm loại + nguồn khớp schema; giá trị lạ bị bỏ |

### 2.2 Unit — `tests/unit/wp5Service.test.js` (8, ReviewService + SessionTracker + fake-indexeddb)
S1 ghi lượt ôn + lịch từ nhật ký + tổng quan; S2 5 lần gửi cùng `reviewId` song song qua mutex → 1 ghi + 4 trùng (không mutex vẫn 1 dòng);
S3 tải lại giữa phiên / trùng / `review_id_conflict` / đầu vào sai; S4 giới hạn 10.000 lượt/mục, không xoá lịch sử; S5 xoá / lưu trữ giữa phiên;
S6 xuất → nhập (kể cả nhập lặp) giữ tiến độ; S7 lịch lấy từ nhật ký dù `srs` lưu kèm bị sửa; S8 phiên trống, ghép từ, ôn sớm.

### 2.3 Unit — `tests/unit/wp5Adversarial.test.js` (7)
| ID | Nội dung |
|---|---|
| A1 | 90 lượt ôn của 3 thiết bị, 50 thứ tự nhận ngẫu nhiên + 20 bản trùng → kế hoạch, hàng đợi, tiến độ **giống hệt** |
| A2 | Mục/lượt ôn rác (null, sai uuid, điểm lạ, thời điểm 1e15, trường thừa, nội dung "giống mã") → bị loại, không ném lỗi; nội dung giữ là dữ liệu |
| A3 | `reviewId`/`grade`/`knowledgeId` bị sửa tay (gồm chuỗi kiểu SQL) → `invalid_review_id`/`invalid_grade`/`unknown_knowledge`, không ghi |
| A4 | Đua ghi–xoá qua mutex (cả hai thứ tự) → không bao giờ có lượt mồ côi |
| A5 | 3.000 mục × 10.000 lượt ôn → lập kế hoạch + hàng đợi + tiến độ trong ngân sách (< 5 s; lần chạy cuối cả test ≈ 122 ms) |
| A6 | Lượt ôn ở tương lai xa → lịch không bị đẩy xa, đánh dấu bất thường |
| A7 | Tệp demo (`tools/make-wp5-demo.js`) nhập qua `JsonExport.importText` thật → 13 mục, đủ nhóm, mọi mục có thẻ demo, không testData |

### 2.4 E2E — `tests/e2e/wp5Review.e2e.test.js` (13, Chromium + extension thật)
| ID | Nội dung |
|---|---|
| E0 | Kho trống → không nút bắt đầu, không nhiệm vụ giả, có "＋ Lưu nhanh"; không có ký tự % |
| E1 | Tổng quan: nhóm, 5 chế độ dùng được, "Nghe và đoán từ" concept + nút vô hiệu, có "Ôn sớm" |
| E2 | Flashcard bằng bàn phím; chưa lật thì phím 3 không ghi; bấm 3 ba lần → 1 lượt; xong → câu nhắc nghỉ **nguyên văn**; tiến độ cập nhật |
| E3 | Mất xác nhận `REVIEW_RECORD` → `reviewId` đã lưu trước khi gửi; tải lại → gửi lại đúng `reviewId` → không trùng, đi tiếp đúng thẻ; tạm dừng → đóng side panel → mở lại → Tiếp tục; Bỏ phiên giữ lượt đã chấm |
| E4 | Điền từ: câu hiển thị là câu người dùng; trống → không ghi; sai → đáp án + "Chưa nhớ"; đúng (khác hoa/dấu câu) → "Nhớ rồi" |
| E5 | Sửa lỗi: chọn sai → cách viết đúng + giải thích từ nội dung đã lưu; Thử lại không ghi thêm; dạng nhớ lại tự kiểm |
| E6 | Ghép từ: sai rồi đúng → "Chưa nhớ"; đúng ngay → "Nhớ rồi"; mỗi mục một lượt |
| E7 | Xoá mục trong lúc đang ôn → thẻ bỏ qua, không hồi sinh, không lượt mồ côi |
| E8 | Ngoại tuyến (`context.setOffline`) → thông báo ngoại tuyến, vẫn ôn và ghi được |
| E9 | Sáng/tối × 280/400/600 px: không tràn ngang (trang chủ, flashcard, ghép từ); nút chấm trong khung và không bị che (`elementFromPoint`); ảnh `docs/phase6/wp5/` |
| E10 | axe-core WCAG 2.1 A/AA: tổng quan + bộ lọc mở, flashcard đã lật, điền từ (sau khi sai), sửa lỗi, ghép từ — sáng và tối — **0 vi phạm**; thiếu axe → thất bại |
| E11 | `prefers-reduced-motion: reduce` → phiên chạy, 0 lỗi console/pageerror |
| E12 | `lac.reviewSession` bị sửa tay/hỏng → bỏ phiên, tab vẫn mở, không ghi lượt nào |

### 2.5 Backend — `EXT13` trong `backend/tests/extension.test.js`
Hai bản extension (mã thật) trên stack cục bộ, cùng tài khoản OTP: A ôn qua `ReviewService` (bấm lặp cùng `reviewId` → trùng); B ôn cùng mục
khi **đồng hồ nhanh 2 ngày**; đồng bộ chéo → máy chủ đúng 2 lượt, lượt của B có `clockSkew=true`, `effectiveAt` không ở tương lai; **cả hai máy**
nhận `effectiveAt` máy chủ; cùng SRS; `overview()` (nhóm + lịch 7 ngày) giống nhau; không xung đột. Gửi lại `reviewId` đã đồng bộ → trùng,
0 lượt đẩy; cùng `reviewId` khác điểm → `review_id_conflict`. Tắt đồng ý kiến thức → ôn vẫn ghi cục bộ, 0 lượt gửi (trạng thái `local_only`);
bật lại → lượt đó được gửi (máy chủ 3 lượt). A xoá mục rồi đồng bộ; B (chưa đồng bộ) ôn mục đó ngoại tuyến → B tự xoá theo bia mộ kèm nhật ký,
A không hồi sinh, máy chủ 410 + không còn lượt ôn của mục, B ghi tiếp → `unknown_knowledge`.
**EXT13 thất bại trước bản sửa WP5-F01** ("bản có effectiveAt của máy chủ thắng trên cả hai máy") và đạt sau bản sửa (`4ec117c`).

## 3. Ma trận yêu cầu kiểm thử của brief → test

| Yêu cầu | Test |
|---|---|
| Tính lịch ôn, ngày giờ, múi giờ, DST, năm nhuận | E1, E3, E6, A6 |
| Tạo hàng đợi, các nhóm, ưu tiên | E2, E7, S8 |
| Các chế độ ôn | E8–E11, E2–E6 (E2E) |
| Nhiều nghĩa | E10 |
| Dữ liệu thiếu / không hợp lệ | E5, E9, A2, A3, E12 (E2E) |
| Kho trống | E5, S8, E0 (E2E) |
| Giới hạn 10.000 lượt | S4, A5 |
| Trùng `reviewId` | S2, S3, E2/E3 (E2E), EXT13 |
| Đồng hồ lệch / ngày giờ không hợp lệ | E6, A2, A6, EXT13 |
| Ghi log + tính lại SRS | S1, S7 |
| Import/export không sai tiến độ | S6, A7 |
| Offline và kết nối lại | E8 (E2E), EXT13 (đồng ý tắt/bật, ngoại tuyến rồi đồng bộ) |
| Hai thiết bị ôn cùng mục | EXT13, EXT8, EXT9 (WP4) |
| Hai thiết bị có dữ liệu cập nhật khác nhau | EXT9 (sửa nội dung đồng thời → xung đột), EXT12 |
| Xoá kiến thức trong lúc ôn / tombstone chống hồi sinh | S5, A4, E7 (E2E), EXT13, EXT10 |
| Consent tắt rồi bật | EXT13 |
| Client cũ với schema mới | EXT3b (client 0.4.0 × backend 0.1 × DB 0013), W2 (WP4); mã 0.3.1 thật × backend 0.2 vẫn là backlog BL-05 |
| E2E flashcard / điền từ / sửa lỗi / ghép từ | E2, E4, E5, E6 |
| Tạm dừng / tiếp tục; tải lại / đóng side panel giữa phiên | E3 |
| Bàn phím, sáng/tối, các chiều rộng | E2, E5, E9 |
| axe không âm thầm skip | E10 (thất bại nếu thiếu axe) |
| Adversarial: mất dữ liệu, ghi trùng, concurrency, xung đột, nhất quán log | A1–A6, S2, E3, EXT13 |

## 4. Thay đổi test hiện có (có chủ ý)
- `tests/e2e/sidepanelTabs.e2e.test.js`: thêm `'review'` vào `VIEWS` (đúng thứ tự thanh tab), thêm `MARKERS.review`, thêm hai bước `review` vào
  thứ tự chuyển tab, chờ 300 ms sau khi mở tab review (tải dữ liệu bất đồng bộ như tab Kho). Không assertion nào bị bỏ hay nới.
- Không test nào khác bị sửa.

## 5. Chưa kiểm / không thể kiểm ở đây
- Chrome thật của người dùng, Windows/macOS; trình đọc màn hình thật (chỉ axe tự động).
- Đồng bộ nhật ký ôn trên Supabase dev (cần G1–G3); mã extension 0.3.1 thật với backend 0.2 (BL-05).
- Đo cảm nhận người dùng (thời gian ôn 5 phút, mức "thư giãn") — cần phiên UX có người dùng.
