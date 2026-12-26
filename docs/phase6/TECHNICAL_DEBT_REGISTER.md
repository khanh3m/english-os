# Sổ nợ kỹ thuật

Ngày 2026-12-26, mã `819adc6`. Chỉ phân tích, không sửa mã. Bằng chứng lấy từ đọc mã hôm nay, trừ chỗ ghi "Báo cáo".

**Ưu tiên:** P0 chặn ngay · P1 xử lý trước G2 hoặc trước phát hành 0.4.0 · P2 trước khi mở rộng người dùng · P3 khi tiện · DEFERRED BY PO.

**Không có mục P0 đã biết trong mã nguồn.** Việc đang chặn dự án là nghiệm thu và phê duyệt, không phải nợ kỹ thuật.

## 1. P1

| ID | Vấn đề | File, bằng chứng | Ảnh hưởng | Đề xuất | Khi nào | Cần PO |
|---|---|---|---|---|---|---|
| TDR-01 | Không có CI | Repo không có `.github/` | 1143 test chỉ chạy khi có Agent nhớ chạy | Workflow chạy unit, DOM, DB, backend trên nhánh `feature/*` | Sau QA | Có |
| TDR-02 | Sản phẩm nằm ngoài `main` | `main` = `70e9cb8`; PR #1–#4 mở; 5B trở đi chưa có PR | Khó biết bản nào là chuẩn; merge càng lâu càng khó | Kế hoạch merge một lần sau QA (D5) | Sau QA | Có |
| TDR-03 | Runbook lệch với công cụ và máy Windows | RB-01…RB-08 trong `G1_PO_DECISION_PACKAGE.md` | G1 có thể dừng vì lỗi giả | **Đã sửa 2026-12-26**; chờ Antigravity rà | Trước G1 | Có, tới khi rà xong |
| TDR-04 | Dev chạy backend cũ có lỗi đã biết | TD-02: đếm cả dữ liệu thử, xuất dữ liệu trả 400 khi generation 0, cách lấy IP | Lỗi còn trên dev tới khi deploy | G2 | G2 | Có |
| TDR-05 | Cách lấy IP qua proxy thật chưa quan sát | TD-04, `EOS_CLIENT_IP_SOURCE` | Giới hạn theo IP có thể bị né | Quan sát header sau deploy | G2 | Có |
| TDR-06 | Chưa thử trên Chrome thật | TD-05: service worker bị tắt, nâng cấp 0.3.1 → 0.4.0, nhiều cửa sổ | Lỗi chỉ xuất hiện ở máy người dùng | Bộ kiểm CU-01…CU-06 của Antigravity | Trước phát hành 0.4.0 | Có |
| TDR-07 | Extension phát hành còn quyền tới máy local | `manifest.json`: `127.0.0.1:54321`, `localhost:54321` trong quyền host và CSP | Quyền thừa ở bản người dùng | Bước đóng gói bỏ hai mục này | Phát hành 0.4.0 | Không |

## 2. P2

| ID | Vấn đề | File, bằng chứng | Ảnh hưởng | Đề xuất | Khi nào | Cần PO |
|---|---|---|---|---|---|---|
| TDR-08 | File quá lớn | `sidepanel.js` 2.325 dòng; `sessionTracker.js` 1.592; `cloudSync.js` 1.439 | Dễ hồi quy: ba đợt sửa gần đây đều chạm side panel | Tách theo tab, không đổi hành vi, giữ nguyên test | Sau 0.4.0 | Có |
| TDR-09 | Vẽ lại toàn bộ khi tải nền | `sidepanel.js`; nội dung chưa lưu phải nằm trong `S` hoặc `sticky()` | Ô nhập mới quên quy tắc sẽ mất nội dung như CX-FS-02 | Test quét mọi ô nhập; ghi quy tắc cho người viết mới (đã có trong CLAUDE.md) | WP8c | Không |
| TDR-10 | SRS viết hai lần, JS và SQL | `reviewLog.js`; `eos.srs_replay` (thay thân 3 lần) | Đổi thuật toán phải sửa hai nơi | Giữ bộ vector dùng chung; mỗi lần đổi cần ADR | Khi đổi SRS | Có |
| TDR-11 | Hằng số lặp | 20.000 mục, 10.000 lượt, 3.650 ngày ở `constants.js`, trong thân hàm SQL và `db_meta` | Lệch giới hạn giữa máy và máy chủ | Test so ba nơi | Lần sửa DB kế tiếp | Không |
| TDR-12 | Mẫu địa chỉ máy chủ lặp | `ORIGIN_RE` ở `authClient.js:12` và `connected.js:13` | Đổi tên miền phải sửa hai nơi; V3.7 đóng băng | Sinh từ một nguồn khi có V3.9 | Khi đổi tên miền | Có |
| TDR-13 | Mã dự án dev ghi cứng ở hai công cụ | `remote.mjs`, `remote-deploy.mjs` | Có chủ đích để tránh nhầm dự án; khi có production phải thiết kế lại | Cấu hình theo môi trường có danh sách cho phép | Trước production | Có |
| TDR-14 | Lô event của một người xếp hàng, giữ kết nối trong pool 3 | Đã đo local: `TDR14_PERFORMANCE_REPORT.md` | 3 thiết bị: 60 → 181 ms mỗi lô; người dùng khác cũng chậm theo | Antigravity chấp nhận ở local; đo lại trên cloud ở WP7 | WP7 | Không |
| TDR-15 | Không có giám sát, dọn dẹp chưa bật | `eos.run_maintenance` chưa có lịch (C7) | Bảng đếm và biên nhận tăng dần tới 500 MB của gói Free | Duyệt O3, O4 | Sau G1 | Có |
| TDR-16 | Extension ID phụ thuộc đường dẫn cài | Manifest không có `key` | Đổi thư mục thì ID đổi, dữ liệu nằm lại ở ID cũ | `WP0_EXTENSION_ID_PLAN.md`, phương án B | Trước máy thứ hai | Có |
| TDR-17 | Token web ở `sessionStorage`, CSP `unsafe-inline` | `docs/phase5/KNOWN_LIMITATIONS.md` §2 | Lỗi XSS sẽ đọc được token | Tách script khỏi HTML ở phiên bản web mới | Trước production | Có |
| TDR-18 | Chỉnh đồng hồ khi offline | TD-03 | Phân loại sai bản ghi quanh mốc xoá | Ghi thế hệ dữ liệu vào từng bản ghi (đổi schema) | Schema 1.4 | Có |
| TDR-19 | Không có `.gitattributes` | RB-04 | SHA migration lệch khi lấy mã trên Windows | **Đã thêm** trên nhánh readiness; có test PK-3 | — | Không |
| TDR-20 | Tài liệu lỗi thời | `README.md` ghi extension 0.2.0, DB 0.1.0, "chưa có backend"; `OPENAPI.json` ghi "CHƯA deploy" dù 0.1.0 đã deploy; mô tả trong `central-db/package.json` ghi 0.1.0 | Người mới hiểu sai trạng thái | Cập nhật khi QA xong | Nhóm A | Không |

## 3. P3

| ID | Vấn đề | Bằng chứng | Đề xuất |
|---|---|---|---|
| TDR-21 | axe chưa quét hộp gộp và thẻ xoá theo nhóm | BL-01 | Thêm test |
| TDR-22 | Xoá theo ngày dùng nửa đêm giờ máy | BL-07, WP5-F06 | Ghi chú trên UI, test múi giờ |
| TDR-23 | Hạn mức xoá 5 lần/giờ làm lệnh chờ, UI chưa nói rõ | BL-08 | Hiện số lệnh đang chờ |
| TDR-24 | JS và SQL đếm độ dài emoji khác nhau | T6 | Thống nhất khi sửa schema |
| TDR-25 | Nhật ký ôn không ghi chế độ ôn | WP5-F03 | Schema 1.4 |
| TDR-26 | Công cụ migration chặn `BEGIN ATOMIC` | TD-07 | Để nguyên tới khi cần |
| TDR-27 | V3.7 còn lỗi kế thừa (`performance`, số tuần cũ) | WP8-F01, WP8-QA-F02 | Thay bằng V3.8 khi có G2 |
| TDR-28 | Test cập nhật bị bỏ qua nếu chạy ngoài Git | BL-13 | Đóng gói bản cũ vào fixture |
| TDR-29 | Tên test G1R-1 còn ghi "0011" | BL-10 | Đổi tên |
| TDR-30 | Ảnh chụp G1 chỉ so nội dung ba nhóm bảng | RB-08 | **Đã thêm** `g1-integrity-supplement.sql` (16 bảng) |
| TDR-31 | Đường quay lại backend 0.1.0 chưa thử trên cloud | Lệnh `rollback` đã có, test local RB1–RB8 (`G2_DEPLOY_PLAN.md` §5) | Chạy `--dry-run` trên máy sẽ deploy trước G2 |

## 4. DEFERRED BY PO

| Mục | Quyết định |
|---|---|
| WP8-F04 / BL-16: `/progress`, `/due` phát lại toàn kho (đo lại 2026-12-26, 6 lượt ôn/mục: 2,7 giây ở 5.000 mục, 10,8 giây ở 20.000; giới hạn 15 giây) | Phase 10; đo dữ liệu lớn trước phát hành |
| WP7 | Hoãn |
| Prototype WP-UX V2 khác SRS thật | Giữ nguyên |
| BL-15: phục hồi bản sửa bị xoá theo bia mộ | Chỉ làm nếu PO muốn |

## 5. Mock, prototype, concept còn lại

| Nơi | Nội dung | Có nhãn |
|---|---|---|
| V3.8 | Daily Digest, Góc giải trí, STUDY4 Copilot; bảng mẫu của Kho, Ôn tập, Tiến độ khi bấm xem | Có |
| V3.8 | Trò chuyện với LAC, Năng lực theo kỹ năng | Có, "Concept" |
| Extension | Nghe và đoán từ | Có, nút vô hiệu |
| Extension | Kho bản nháp và gợi ý bị từ chối: có chỗ lưu, chưa có chức năng dùng | Không hiển thị |
| `frontend/prototype6`, `prototypes/` | Prototype WP-UX | Có |

## 6. Chưa kiểm trong phiên này

`npm audit`; độ ổn định của các gói phụ thuộc; hiệu năng thật trên dev; giới hạn thật của gói Free. Phụ thuộc chính đã ghim phiên bản (`pg` 8.23.1, `jose` 6.3.1, `playwright` 1.63.0, `axe-core` 4.14.1); `ajv`, `jsdom`, `fake-indexeddb` dùng khoảng `^` nhưng có lockfile.
