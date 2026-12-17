# Mô hình xung đột đồng bộ — Phase 5

> Không dùng last-write-wins ở bất kỳ đâu. Máy chủ không bao giờ ghi đè một bản mới hơn bằng một bản cũ hơn; client không bao giờ ghi đè
> bản trên máy bằng bản máy chủ khi bản trên máy có thay đổi chưa đồng bộ. Mọi trường hợp mơ hồ thành **một hàng xung đột** để người dùng quyết định.
> Trạng thái: đã kiểm thử bằng unit test (máy chủ giả) và EXT3 trên stack cục bộ thật. Chưa chạy trên Supabase cloud.

## 1. Đối tượng và phạm vi

| Loại | Hướng | Ghi chú |
|---|---|---|
| event | chỉ đẩy lên | Chỉ-thêm. Trùng `(user_id, event_id)` → `duplicate`; cùng id khác nội dung → `event_conflict` (không ghi đè). Không có xung đột người dùng. |
| session, result | chỉ đẩy lên | Ảnh chụp do một thiết bị tạo; không kéo về trong v0.3.0. |
| note, review_item, knowledge | hai chiều | Người dùng có thể sửa trên nhiều thiết bị → revision + kéo về + xung đột. |

## 2. Quy tắc phía máy chủ (`eos.apply_snapshot`)

| Tình huống | Kết quả | `retryable` |
|---|---|---|
| Khoá có bia mộ (đã xoá trên máy chủ) | rejected `deleted_on_server` | không |
| Chưa có bản ghi | accepted, revision 1 | — |
| `baseRevision` = revision hiện tại | accepted, revision + 1 | — |
| `baseRevision` ≠ revision hiện tại | rejected `revision_conflict` + `currentRevision` | có (sau khi gộp) |
| Không `baseRevision`, nội dung giống hệt | `unchanged` (retry an toàn) | — |
| Không `baseRevision`, thiết bị khác | rejected `revision_required` + `currentRevision` | có (sau khi gộp) |
| Không `baseRevision`, cùng thiết bị, `updatedAt` không mới hơn | rejected `stale_snapshot` | không |
| Session `COMPLETED` → trạng thái khác | rejected `status_regression` | không |
| Bỏ cờ `testData` đã gắn | rejected | không |
| Kiến thức trùng `(type, title_key)` với khoá khác (schema ≥ 1.2.0) | rejected `duplicate_knowledge` | không |

Revision máy chủ trả trong `receipt.revisions{key: rev}`; client lưu vào store `entitySync` theo `(accountId, type, key)`.

## 3. Quy tắc phía client

### 3.1 Khi đẩy lên (`_applyEntityReceipt`)
- Được nhận → cập nhật `entitySync.revision` + `hash` của bản đã gửi.
- Lý do thuộc `CONFLICT_REASONS` = `revision_required, revision_conflict, stale_snapshot, deleted_on_server, status_regression,
  duplicate_knowledge, remote_changed` → tạo hàng xung đột (không tự thử lại).
- Lý do khác (hợp lệ hoá) → ghi `rejectedHash` + `rejectReason`; bản ghi không bị gửi lại cho tới khi nội dung đổi. Hiển thị trong trạng thái.
- Đã có xung đột cho cùng khoá với lý do cụ thể → lý do `remote_changed` sau đó **không ghi đè** lý do gốc.

### 3.2 Khi kéo về (`_applyPulled`)
| Trên máy | Sổ entitySync | Hành vi |
|---|---|---|
| không có | chưa từng đồng bộ | chèn bản máy chủ |
| không có | đã từng đồng bộ (người dùng đã xoá trên máy) | **không chèn lại**, đánh dấu `localDeleted` |
| có, băm = bản máy chủ | — | chỉ cập nhật revision |
| có, chưa sửa kể từ lần đồng bộ (băm = băm đã đồng bộ) | — | nhận bản máy chủ |
| có, đã sửa | — | xung đột `remote_changed` |
| revision kéo về ≤ revision đã biết | — | bỏ qua (chính máy này vừa gửi) |

### 3.3 Bia mộ (`_pullTombstones`)
Bia mộ **không bao giờ tự xoá** dữ liệu trên máy. Nếu bản ghi còn trên máy → xung đột `deleted_on_server`; người dùng chọn
"Xoá trên máy này" (`delete_local`) hoặc "Giữ chỉ trên máy này" (`keep_local`, không gửi lại nữa).

## 4. Giải quyết (`resolveConflict(id, choice)`)

Trước khi giải quyết `local/server/merge`, client tải bản hiện tại `GET /v1/entities/{type}/{key}` (410 → chuyển thành `deleted_on_server`).

| Lựa chọn | Hành vi |
|---|---|
| `local` | Giữ bản trên máy, gửi đè **có chủ đích** với `baseRevision` = revision hiện tại của máy chủ. |
| `server` | Thay bản trên máy bằng bản máy chủ. |
| `merge` | Ghi bản gộp người dùng đã xác nhận, gửi với `baseRevision` hiện tại. Gợi ý gộp (`suggestMerge`): note nối `text`; review_item nối `note`; knowledge nối `note` + hợp `tags` (≤ 20). Người dùng xem trước rồi mới xác nhận. |
| `delete_local` | Chỉ cho `deleted_on_server`: xoá trên máy này. |
| `keep_local` | Giữ chỉ trên máy, đánh dấu `localOnly`, không đồng bộ nữa. |

Nếu máy chủ đổi tiếp trong lúc giải quyết, lần gửi trả `revision_conflict` → hàng xung đột mới. Không có vòng lặp tự động.

## 5. Xoá và tái xuất hiện

- Xoá trên máy **không** xoá trên máy chủ; xoá trên máy chủ (`DELETE /v1/entities/...` hoặc delete-all) **không** xoá trên máy.
- "Không dữ liệu đã xoá nào tự quay lại": bia mộ chặn đẩy lên (`deleted_on_server`); `localDeleted` chặn kéo về; EOS10 `generationCutoff`
  chặn gửi lại dữ liệu trước mốc xoá toàn bộ (`SYNC_ARCHITECTURE.md` §7). Kiểm bằng EXT4 và unit test cloudSync.

## 6. UI

Tab **Dữ liệu** của side panel có thẻ "Cần xử lý xung đột (n)": loại, lý do tiếng Việt, nội dung "Trên máy này" / "Trên máy chủ",
các nút "Giữ bản trên máy" / "Dùng bản máy chủ" / "Gộp cả hai" (xem trước bản gộp, xác nhận) hoặc "Xoá trên máy này" / "Giữ chỉ trên máy này". Chip trạng thái chuyển `conflict` ("Cần xử lý xung đột") — không bao giờ xanh khi còn xung đột.
