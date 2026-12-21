# Phase 6C / WP8 — Báo cáo kiểm thử

> Tất cả số liệu dưới đây là **chạy thật** trên stack cục bộ (Postgres `supabase/postgres:17.12.0.006`, GoTrue, gateway Node, Chromium
> Playwright), **dữ liệu tổng hợp**. Không có test nào bị xoá, nới assertion hay skip. Không có thử nghiệm trên Supabase remote hay STUDY4 thật.

## 1. Tổng hợp

| Bộ | Baseline `944fec8` (trước WP8) | Cuối WP8 (``4906064``) |
|---|---|---|
| central-db pgTAP | 405 / 405 | **405 / 405** |
| central-db Node | 86 / 86 | **86 / 86** |
| Extension unit | 358 / 358 | **358 / 358** |
| Extension DOM | 29 / 29 | **29 / 29** |
| Extension E2E (Playwright, axe) | 77 / 77 | **77 / 77** |
| Backend (`npm test`) | 83 / 83 | **97 / 97** (83 cũ + `wp8` 7 + `frontend-v38` 7) |
| Edge smoke (Deno edge-runtime) | 7 / 7 | **7 / 7** |
| **Tổng** | **1045 / 1045, 0 skip** | **1059 / 1059, 0 skip, 0 fail** |

Ghi chú checkpoint: DB và extension chạy ở `733d089`; các commit sau đó (`6b75848` nhãn trang Hôm nay, `4906064` test FE8) chỉ đổi
`frontend/src/v38.js`, hai HTML dựng và `backend/tests/frontend-v38.test.js` — không chạm mã DB/extension. Backend + edge chạy lại đầy đủ ở
`4906064` (97/97, 7/7; trước đó cũng 97/97, 7/7 ở `6b75848`).

**Một lần không đạt được ghi lại (không ẩn):** sau `6b75848`, chạy lại riêng FE8 cho 6/7 — FE8-2 axe báo `color-contrast` ở nút
"Lịch sử học" (giao diện tối) do axe đo khi `transition: background .16s` của V3.6 đang chạy. Sửa test chờ CSS transition kết thúc
(`4906064`, vẫn yêu cầu 0 vi phạm); sau đó FE8 7/7 ba lần liên tiếp và backend đầy đủ 97/97. Log: `fe8-rerun-before-transition-fix.tap.txt`,
`fe8-after-fix-run{1,2,3}.tap.txt` (WP8-F08).

Log: `docs/phase6/wp8-evidence/` (`baseline-*` = `944fec8`, `final-*` = cuối WP8, `wp8-api-*` = sau commit API `922a66d`). V3.6 SHA-256 `6f6f8724…ae89` và V3.7 `e0b50920…eaf5` không đổi (FE8-1).

## 2. Ma trận yêu cầu → test

| Yêu cầu brief | Test | Kết quả |
|---|---|---|
| API: auth bắt buộc, chỉ GET | P1 (401 thiếu/sai token, 405 POST) | PASS |
| API: kho trống, số 0 thật, không dữ liệu mẫu | P2 | PASS |
| So khớp SRS DB / backend / hiển thị | P3 (so với `reviewEngine.js` **thật** của extension trên cùng dữ liệu kéo về: nhóm từng mục, đếm, loại trừ, lượt ôn, lịch 7 ngày, byGroup, dueAt, clockAnomaly, phân trang); FE8-2 (số trên trang = API) | PASS |
| 2 tài khoản / tenant isolation | P4 (B không thấy dữ liệu A; số của A không đổi khi B có dữ liệu; con trỏ của A dùng cho B không lộ gì) | PASS |
| Tham số sai; DB chưa đủ phiên bản | P5 (400 có lý do; DB 0.3.2 và 0.3.0 → 503 `db_version_unsupported`); FE8-4 (trang báo "máy chủ chưa cập nhật") | PASS |
| Dữ liệu lớn, phân trang | P6 (600 mục + 1 200 lượt ôn: keyset 200/trang không trùng/sót, thứ tự ổn định, thời gian đo thật) | PASS |
| Không testData; xoá; bản nháp | P7 (mục xoá biến mất, `draft_not_syncable`, lượt ôn testData trên mục thật bị từ chối; truy vấn dưới `authenticated`) | PASS |
| V3.6 bất biến, đảo ngược từng byte; V3.7 không đổi; demo tách riêng; câu nghỉ V3.6 | FE8-1 | PASS |
| Kho / Ôn tập / Tiến độ / Lịch sử / Hôm nay từ dữ liệu thật | FE8-2 (extension thật đồng bộ → đăng nhập OTP trên trang → so số với API; thẻ kho = `totals.knowledge`; "+1 nghĩa khác"; tìm không dấu; lọc; lịch sử có phiên, bắt đầu…kết thúc, 2 mục kiến thức) | PASS |
| Không dữ liệu minh hoạ trong Connected Mode | FE8-2 (0 nhãn minh hoạ trên 5 trang dữ liệu thật) | PASS |
| Không ghi từ dashboard | FE8-1 (mọi `EOSC.api` trong `v38.js` là GET); FE8-2 (đếm yêu cầu khác GET trong suốt phiên: 0); FE8-6 (bản demo: ghi → `demo_read_only`) | PASS |
| XSS | FE8-2 (tiêu đề chứa thẻ HTML hiển thị dạng chữ, không thực thi) | PASS |
| Bàn phím | FE8-2 (`/` focus ô tìm; Enter mở chi tiết; Esc đóng; focus trả về thẻ; hộp thoại không có ô nhập). Bẫy Tab trong hộp thoại có trong mã, chưa có test tự động riêng; FE8-5 (`/` không chiếm khi gõ trong contentEditable) | PASS |
| axe | FE8-2: 5 trang Connected × sáng/tối + hộp thoại chi tiết, 0 vi phạm. Probe thủ công (không commit) mọi trang bản demo + file mode: 0 vi phạm | PASS |
| Responsive, reduced motion | FE8-3 (390 / 768 px không tràn ngang; `prefers-reduced-motion` → spinner `animation: none`) | PASS |
| Kho trống | FE8-3 (tài khoản mới: "Kho … chưa có mục nào", số 0 thật, thời gian "—", câu nghỉ V3.6 vẫn có) | PASS |
| Phiên hết hạn / API không phản hồi / mất mạng / chưa đăng nhập | FE8-4 (refresh thất bại → "Phiên đăng nhập đã hết hạn" + "Đăng nhập lại"; yêu cầu tới máy chủ bị từ chối → trạng thái "không kết nối được"; `setOffline` → banner ngoại tuyến; đăng xuất → "Chưa đăng nhập") | PASS |
| IDA-07-001…004 | FE8-5 | PASS |
| Bản demo độc lập | FE8-6 (0 yêu cầu mạng, banner mọi trang, không nhãn "Dữ liệu thật") | PASS |
| Máy chủ tĩnh + CSP | FE8-7 (`/v3.8`, `/v3.8-demo` có CSP; `/` vẫn V3.7) | PASS |
| Regression toàn hệ thống | §1 | PASS (1059/1059) |

## 3. Hiệu năng API (đo thật, cục bộ)
| Phép đo | Kết quả |
|---|---|
| `progress` 600 mục + 1 200 lượt, SQL trực tiếp | 2 312 ms → **~133 ms** sau `MATERIALIZED` |
| `progress` 5 000 mục qua API (probe thủ công) | ~1,2 s |
| `due?group=all&limit=200` 5 000 mục | ~0,9–1,4 s / trang |
| `due?limit=50` 5 000 mục | ~0,8–1,3 s |

Probe 5 000 mục không phải test tự động (thời gian chạy dài); kịch bản ở `backend/.local/` (gitignore), không commit.

## 4. Không kiểm / giới hạn kiểm thử
- Không chạy trên Supabase remote (DB dev vẫn 0.2.0) — theo brief.
- Không trình duyệt khác Chromium, không thiết bị di động thật.
- Không có STUDY4 thật; dữ liệu do mã extension thật sinh từ dữ liệu tổng hợp.
- axe trên bản demo là probe thủ công (kết quả 0 vi phạm, không có trong bộ test tự động); bản Connected có axe trong FE8-2.
