# Phase 6C Final Stabilization — Báo cáo

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.
>
> **Đính chính:** nhận định "thứ tự khoá cố định → không deadlock" chỉ đúng cho xoá ↔ nạp. Nạp ↔ nạp có deadlock (G1-FINAL-F01), sửa bằng 0017.

> **Trạng thái: Stabilization Complete (Local) — Independent QA Pending. G1 vẫn NO-GO.** Chỉ phát triển và kiểm thử local, dữ liệu
> tổng hợp. Không thực thi G1/G2/G3, không truy cập Supabase remote, không yêu cầu PAT, không deploy, không sửa secrets, không merge main,
> không sửa nhánh Codex/Antigravity, không bắt đầu WP8c/WP9/WP10/Phase 08. Đồng bộ từ xa cho người dùng thật **chưa** hoạt động. Không
> tuyên bố sẵn sàng production. Dừng chờ PO chuyển nghiệm thu độc lập.

## 1. Điểm xuất phát và vai trò
- PO khôi phục Claude Code làm Main Developer / Tech Lead; Codex = Independent QA; Antigravity = Independent Deep Audit.
- Baseline: `feature/phase6c-integration-wp8-g1` @ `b433212` (mã nền Codex `914e748`), regression 1062/1062. Giữ **0015 bản Codex**
  làm nền — không quay lại ứng viên 0015 của Claude (`feature/g1-stabilization-0015` chỉ dùng tham chiếu, chọn lọc từng phần).
- Kiểm trạng thái khi nhận: nhánh và SHA khớp; cây làm việc sạch; migration 0001–0015 khớp checksum; V3.6/V3.7 khớp SHA.

## 2. Nhánh và commit

| Commit | Nội dung |
|---|---|
| `1a2f27e` | **A** — migration tiến 0016 (DB 0.3.5): khoá xoá ↔ nạp theo người dùng (INT-G1-R01, R02), chặn mức cô lập (R04), `srs_replay` báo xung đột (R03), WP12-F01; BL-14 (R05); WP12-F02 `remote.mjs`; công cụ remote/deploy nhận 16/0.3.5; test FS-0…FS-18, pgTAP 120; kế hoạch G1 §R |
| `52c7808` | **B** — side panel: `patchChildren` (WP6-F04 gốc / R06), ô ghi chú bền theo phiên (CX-G1-01); test `noteDraft`, WP6-E10b, DOM |
| `33c5efc` | **C** — V3.8: WP8-QA-F01…F05, WP8-F01 (đổi tên hàm trang trong bản dựng); backend `clockAnomaly` (F04); FE8-8/9/10 |
| `39a085c` | **D** — tab Ôn tập cùng lớp WP6-F04 (WP5-E13, phát hiện trong regression lần 1); hằng số OPS4 theo gói 16 |
| HEAD | Tài liệu bàn giao, bằng chứng, gói extension xem trước, CLAUDE.md |

Nhánh: `feature/phase6c-final-stabilization` — https://github.com/khanh3m/english-os/tree/feature/phase6c-final-stabilization ·
so sánh với baseline: https://github.com/khanh3m/english-os/compare/b433212...feature/phase6c-final-stabilization

## 3. Nhiệm vụ A — Database / G1

**Nguyên nhân INT-G1-R01.** 0015 (Codex) khoá theo *loại* bản chụp/giới hạn kiến thức; đường nạp **event** không lấy khoá nào chung với
xoá phiên → lô event của phiên đang bị xoá (chưa commit) không chờ, được nhận, sau commit còn event sống + bia mộ phiên.

**Sửa (0016, không đổi kiến trúc).** Một khoá tư vấn theo người dùng `eos:user_data:<uid>` (`hashtextextended`):
- `begin_sync_batch` — đường vào chung của `ingest_event_batch`, `ingest_entity_snapshots`, `ingest_review_log` — lấy **chia sẻ** trước mọi
  kiểm tra (thiết bị, đồng ý, thế hệ dữ liệu, bia mộ). Nhiều thiết bị vẫn nạp song song với nhau.
- `delete_my_records`, `delete_my_knowledge_by_filter`, `delete_all_my_learning_data`, `delete_my_account_data` lấy **độc quyền** sau khoá
  loại của 0015 (xoá tài khoản: trước `for update` trên `profiles`).
- Thứ tự khoá toàn cục cố định (ghi ở đầu 0016) → không chu trình → không deadlock (FS-6, FS-18 bão đồng thời: 0 deadlock).
- READ COMMITTED là điều kiện đúng của "chờ khoá rồi đọc bia mộ" → mức khác bị từ chối `eos:isolation_unsupported` (R04).
- Q1 "bia mộ thắng" giữ nguyên: lô đến sau xoá → `deleted_on_server` / `resync_required`; xoá đến sau lô → xoá luôn dòng vừa ghi.
- Lỗi chờ khoá (55P03) → backend đã ánh xạ 503 có thể thử lại; không ghi dở (FS-8).

**Các mục khác:** R02 (hệ quả khoá: `deleted_on_server` thay `constraint:…fkey`), R03 (`srs_replay` → `eos:review_conflict`; đã xác minh
là yêu cầu nghiệp vụ trong brief PO G1, không phải chỉ lựa chọn của ứng viên Claude), R05/BL-14 (phiên bản thống nhất 0.3.5), WP12-F01,
WP12-F02. Chi tiết và bằng chứng trước/sau: `PHASE6C_FINAL_FINDING_CLOSURE_MATRIX.md` §1.

**Không đổi:** 0001–0015 và checksum; bảng/cột/RLS/grant; ADR-0006/0007; hợp đồng client. 0016 chỉ `create or replace` 7 hàm (cùng chữ ký,
ACL, `search_path = ''`) + `db_meta`. Schema xuất lại: 21 bảng, 15 view, 115 hàm (`central-db/schema/eos_schema.{sql,json}`).

**Kế hoạch G1** (`WP1_G1_MIGRATION_PLAN.md` §R): gói 0011…0016 kèm SHA, thay đổi từng bước, xử lý dừng ở 14/15 (ở 15 split-brain vẫn còn →
giữ tạm dừng đồng bộ cho tới 16), diễn tập đã chạy.

## 4. Nhiệm vụ B — Side Panel

- **WP6-F04 / INT-G1-R06 — nguyên nhân gốc:** mỗi `load()` nền (STATE_CHANGED, `tabs.onUpdated` complete, chu kỳ 15 giây) gọi `render()`;
  `renderNow` dùng `root.replaceChildren` thay toàn bộ `#view-now` → nút đang hiển thị bị tách khỏi DOM dù nội dung y hệt. Sửa bằng
  `LAC.UI.patchChildren`/`sameTree` (chọn lọc từ nhánh tham chiếu): nút giống hệt giữ nguyên đối tượng DOM; nút đổi được thay đúng vị trí.
  Cách đo WP6-E10 của Codex giữ nguyên; **không** tăng timeout.
- **CX-G1-01 — tái hiện tất định** (`noteDraft` FS-B1 theo kịch bản Codex): trên `b433212` ô ghi chú rỗng và sinh ghi chú thứ hai.
  Nguyên nhân: ô dựng lại mỗi lần vẽ, lưu xong xoá bản nháp trong khi trạng thái tab còn cũ; `noteId` mất. Sửa: thành phần soạn bền theo
  phiên, nội dung đang soạn/đang lưu là nguồn sự thật, lưu tuần tự, không ghi đè bằng trạng thái cũ hơn lần lưu gần nhất.
- **FS-RV-01 — tab Ôn tập (phát hiện trong regression lần 1):** WP5-E9 chập chờn. Cùng lớp nguyên nhân (`review.js` `draw()`
  `replaceChildren`). Viết WP5-E13 tái hiện tất định (4/4 nút bị gỡ) rồi sửa bằng `patchChildren`.
- Kho / Dữ liệu / Cài đặt cùng mẫu vẽ lại nhưng chưa có ca tái hiện — ghi rủi ro, không mở rộng phạm vi.

## 5. Nhiệm vụ C — Dashboard V3.8
Chỉ sửa lớp `frontend/src/v38.js`, `frontend/build-v38.mjs` và backend `knowledgeProgress.js`; V3.6, V3.7, `connected.js` không đổi.
- **F01:** `v38AcctSync()` theo `userId` của phiên: đổi tài khoản/đăng xuất xoá tên, tìm kiếm, bộ lọc, sắp xếp, bản mẫu, hộp thoại, múi giờ,
  bộ nhớ đệm. Yêu cầu mang vé (tài khoản + thế hệ + đối tượng bộ nhớ đệm); kết quả về muộn bị bỏ, không ghi sang tài khoản mới.
- **F02:** tuần/tháng hiện tại theo `week_start` (thứ Hai) / `month_start` (ngày 1); không có → "—".
- **F03:** mọi ngày giờ (Kho, chi tiết, Lịch sử, lịch 7 ngày) theo múi giờ hồ sơ.
- **F04:** `clockAnomaly` = mục có lượt ôn bị máy chủ kẹp (`clock_skew`); test so với oracle thật.
- **F05:** số từ API ép `Number()`, chuỗi thuộc tính `esc()` toàn bộ.
- **WP8-F01 (kiểm thực tế):** V3.6 khai báo `function performance(){…}` ở phạm vi toàn cục → che `window.performance`. Bản dựng V3.8 đổi tên
  thành `v36PerfPage`; trên trang thật `performance.now/mark/PerformanceObserver` chạy, axe chạy không cần hoán đổi. V3.7 vẫn còn lỗi.
- **WP8-F04:** giữ backlog Phase 10, không thêm migration tối ưu.

## 6. Kiểm thử (tóm tắt — chi tiết `PHASE6C_FINAL_STABILIZATION_TEST_REPORT.md`)
Regression đầy đủ chạy thật trên `39a085c`; lần 1 (trên `33c5efc`) có 3 sai lệch đã xử lý và ghi lại. Probe gốc trước/sau, đồng thời nhiều
vòng cả hai thứ tự, diễn tập gói 10 → 16 có dữ liệu, sao lưu/khôi phục, tương thích backend 0.1/0.2 và extension 0.3.1/0.4.0 — đều local.

## 7. Bàn giao
| Tệp | Mục đích |
|---|---|
| `PHASE6C_FINAL_STABILIZATION_TEST_REPORT.md` | Số liệu test, sai lệch, probe trước/sau, lệnh chạy |
| `PHASE6C_FINAL_FINDING_CLOSURE_MATRIX.md` | Từng finding: sửa, bằng chứng, trạng thái |
| `G1_FINAL_REQA_HANDOFF.md` | Antigravity — tái nghiệm thu DB/G1 |
| `PHASE06_07_FINAL_QA_HANDOFF.md` | Codex — nghiệm thu side panel, V3.8, backend |
| `WP1_G1_MIGRATION_PLAN.md` §R | Gói G1 0011…0016, runbook đề xuất (chờ PO) |
| `docs/phase6/fs-demo/lac-copilot-v0.4.0-final-stabilization-preview-install.zip` | Extension xem trước (không phát hành); SHA `SHA256SUMS.txt` |
| `english-os-v3.8-connected-lac.html`, `docs/phase6/wp8-demo/english-os-v3.8-demo-lac.html` | V3.8 Connected + demo HTML mới; hướng dẫn `V38_USER_GUIDE.md` |
| `docs/phase6/wp8/`, `wp5/`, `wp6/` | Ảnh giao diện thật (Chromium, dữ liệu tổng hợp) |
| `docs/phase6/fs-evidence/` | Log trước/sau, regression, probe, `checksums.sha256` |

## 8. Còn mở / chờ quyết định
1. PO chuyển tái nghiệm thu độc lập (Antigravity: DB/G1; Codex: phần còn lại).
2. G1 (áp 0011…0016) — sau tái nghiệm thu; cần PAT mới quyền tối thiểu, thời hạn ngắn (không yêu cầu ở phase này).
3. Rủi ro còn lại: Kho/Dữ liệu/Cài đặt vẽ lại toàn bộ khi nạp nền; V3.7 giữ lỗi kế thừa; WP8-F04 (Phase 10); IDA-06-004.
