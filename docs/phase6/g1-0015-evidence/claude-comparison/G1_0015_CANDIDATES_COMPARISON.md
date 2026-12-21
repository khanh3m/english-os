> Bản sao từ nhánh tham chiếu `feature/g1-stabilization-0015` @ `2667ae8` (chỉ để đối chiếu; PO đã chọn bản Codex). Trong bản sao này,
> đường dẫn `evidence/candidates/…` tương ứng thư mục hiện tại; log đổi đuôi thành `.log.txt` (`*.log` bị `.gitignore` loại).

# Hai ứng viên migration 0015 — so sánh kỹ thuật để PO chọn

> Tài liệu chỉ đối chiếu, **không** chọn thay PO và **không** sửa nhánh Codex (chỉ đọc `origin/codex/*`). Chạy thật trên container cục bộ,
> dữ liệu tổng hợp. Gói G1 chỉ được chứa **một** migration 0015.

| | Ứng viên A — Claude | Ứng viên B — Codex |
|---|---|---|
| Nhánh / commit | `feature/g1-stabilization-0015` @ `a4f3170` (mã) / `f5f1ae4` (tài liệu) | `codex/dev-g1-stabilization-0015` @ `ba88a75`; tích hợp WP8: `codex/integration-g1-0015-wp8` @ `914e748` |
| File | `20261221000300_g1_stabilization.sql` (437 dòng) | `20261222000100_g1_stabilization.sql` (192 dòng) |
| SHA-256 | `4841e63df0056437dfaf6f6dbdceee530cadcf221cffc3bda8085bafbee260d5` | `40a4b734548733c0402dd1935faa253cc3b853c682ad353e97c061cd49fb54a2` |
| `db_version` | 0.3.4 | 0.3.4 |

## Khác biệt thiết kế

| Vấn đề | A | B |
|---|---|---|
| G1-F-01 cơ chế | Khoá `eos:user_data:<uid>`: mọi lô (sự kiện, ảnh chụp, nhật ký ôn) qua `begin_sync_batch` lấy S; 4 hàm xoá lấy X | Hàm xoá lấy lại khoá loại lô có sẵn (`eos:knowledge_cap:` / `eos:snapshot:<loại>:`) |
| Lô **sự kiện** vs xoá phiên | Tuần tự hoá | **Không** có khoá chung (lô sự kiện không lấy `eos:snapshot:session:`) |
| Nhật ký ôn vs xoá mục | Tuần tự hoá → `deleted_on_server` | Không chờ → `constraint:knowledge_review_log_user_id_knowledge_id_fkey` (không mất dữ liệu, nhưng mã từ chối khác hợp đồng) |
| `apply_snapshot` kiểm lại bia mộ sau khoá | Có | Không |
| Mức cô lập ≠ READ COMMITTED | Từ chối `0A000` | Không kiểm |
| `delete_my_account_data` | Có khoá | Không đổi |
| G1-F-02 `ensure_profile` | 3 hàm | 3 hàm |
| G1-F-03 cùng `reviewId` khác nội dung | `eos:review_conflict` (không âm thầm chọn) | `distinct on` — chọn một bản |
| WP12-F01 | Sửa | Không (giữ theo audit) |
| WP6-F04 | Sửa mã side panel (`patchChildren`) + test xác định WP6-E10b | Chỉ đổi cách đo trong test WP6-E10 (chờ phần tử hiển thị trong một khung hình); mã side panel không đổi |

## Kiểm chéo (chạy thật)

| Kiểm | Trên A | Trên B | Bằng chứng |
|---|---|---|---|
| Bộ `g1_stabilization.test.js` của A (14 ca) | 14/14 | 9/14 — thất bại G1S-3 (xoá phiên ↔ event muộn), G1S-5 (nhật ký ôn), G1S-9 (mức cô lập), G1S-11 (`review_conflict`), G1S-12 (BL-14) | `evidence/candidates/g1_stabilization.test.on-codex-ba88a75.log.txt` |
| Test Codex thêm (`wp1_2_multidevice.test.js` G1-F01, G1-F02) | **11/11** | (Codex báo đạt) | `evidence/candidates/codex-wp1_2_multidevice.test.on-claude-f5f1ae4.log.txt` |
| Probe xoá phiên chưa commit + event muộn của phiên | Lô chờ khoá → `deleted_on_server`, **0** event mồ côi | Lô **không** chờ → event được nhận; sau commit: **1 event sống + bia mộ phiên** (split-brain, trái Q1) | `evidence/candidates/probe-session-late-event.{test.js,results.txt}` |

Các thất bại G1S-9/11/12 trên B là khác biệt phạm vi (B không làm các mục đó), không phải lỗi hồi quy. G1S-3 và probe xoá phiên là
**trường hợp split-brain còn lại** của G1-F-01 trên B.

## Lựa chọn cho PO

1. **Chọn A** làm 0015 của gói G1; tích hợp A với WP8 (`c1c7654`) trên nhánh tích hợp mới; nhánh Codex giữ làm tham chiếu.
2. **Chọn B**; cần bổ sung (trong B hoặc migration tiếp) khoá chung cho lô sự kiện ↔ xoá phiên và nhật ký ôn ↔ xoá mục trước khi
   tái nghiệm thu.
3. Hợp nhất: lấy A làm nền, đối chiếu từng điểm B có mà A không có (ví dụ test `wp1_2_multidevice` G1-F01/F02 — đã đạt trên A).
