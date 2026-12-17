# CONSENT MODEL — ENGLISH OS Central Database v0.1.0

## 1. Nguyên tắc

1. **Không tự cấp đồng ý.** Đăng ký thiết bị, tạo hồ sơ, cài extension — không cái nào tạo bản ghi đồng ý (kiểm thử: 050 #1).
2. **Theo dõi cục bộ ≠ đồng bộ từ xa.** Đồng ý của extension v0.2.0 (`settings.consentGiven`) chỉ cho phép theo dõi **trên máy**. Nó không bao giờ được
   hiểu là đồng ý gửi dữ liệu lên máy chủ (050 #3–4).
3. **Tách theo mục đích.** Hoạt động học và nội dung kiến thức cá nhân là hai đồng ý khác nhau; phân tích tuỳ chọn và AI là hai đồng ý riêng, chưa dùng.
4. **Chỉ-thêm, có phiên bản chính sách.** Mỗi lần cấp/thu hồi = một bản ghi mới với `policy_version`; lịch sử không bị sửa (trigger chặn UPDATE).
5. **Thu hồi có hiệu lực ngay** cho lần đồng bộ tiếp theo (050 #15). Thu hồi **không** tự xoá dữ liệu đã gửi — xoá là hành động riêng, rõ ràng.
6. Extension v0.2.0 **chưa** có luồng đồng ý đồng bộ — Phase 4 không bật đồng bộ, không thu thập kết quả STUDY4 tự động.

## 2. Loại đồng ý (`consent_records.consent_type`)

| Loại | Cho phép | Hàm/thực thể bị chặn nếu thiếu | Dùng ở v0.1.0 |
|---|---|---|---|
| `local_tracking` | Ghi nhận việc người dùng đã đồng ý theo dõi cục bộ (bản sao của lựa chọn trên extension) | không chặn hàm máy chủ nào | tuỳ chọn, chỉ để lưu vết |
| `remote_sync_activity` | Gửi event, phiên, kết quả lên máy chủ | `ingest_event_batch`, `ingest_entity_snapshots('session'|'result')` → `eos:consent_required` | có |
| `remote_sync_knowledge` | Gửi nội dung tự viết: ghi chú, câu cần ôn (kèm ghi chú/loại lỗi), kiến thức | `ingest_entity_snapshots('note'|'review_item'|'knowledge')` | có |
| `optional_analytics` | (dự phòng) thống kê sản phẩm ẩn danh | không có tính năng nào dùng | **không** |
| `ai_processing` | (dự phòng) xử lý bằng AI | không có tính năng nào dùng; không có AI ở Phase 4 | **không** |

Payload event của ghi chú/kiến thức chỉ có siêu dữ liệu (id, độ dài, loại) — nội dung chỉ đi qua ảnh chụp cần `remote_sync_knowledge`.

## 3. Bản ghi

| Cột | Ý nghĩa |
|---|---|
| `consent_type`, `status` (`granted`/`revoked`) | loại + trạng thái của bản ghi này |
| `policy_version` | phiên bản văn bản chính sách người dùng đã thấy (vd `draft-0.1`) |
| `scope` | JSONB ≤ 2 KB, khoá an toàn — phạm vi tuỳ chọn (vd `{"includeTestData": false}`) |
| `effective_at` | thời điểm có hiệu lực (máy chủ) |
| `revoked_at` | chỉ có ở bản ghi `revoked` |
| `device_id` | thiết bị nơi người dùng thao tác (tuỳ chọn; set null nếu thiết bị bị xoá) |
| `recorded_at`, `record_seq` | đồng hồ máy chủ + thứ tự đơn điệu (phân định bản mới nhất khi trùng thời điểm — BUG-4 đã sửa) |

Trạng thái hiện tại: `eos.v_consent_current` (bản mới nhất theo `effective_at, record_seq`, kèm `last_granted_at`).

## 4. Ranh giới

| Hành động | Cần |
|---|---|
| Theo dõi trên máy | đồng ý cục bộ của extension (không liên quan máy chủ) |
| Đồng bộ hoạt động | thiết bị hoạt động + `remote_sync_activity` + thế hệ dữ liệu khớp |
| Đồng bộ kiến thức | như trên + `remote_sync_knowledge` |
| Phân tích tuỳ chọn, AI | không khả dụng |
| Xuất / xoá dữ liệu của mình | chỉ cần đăng nhập (quyền của chủ dữ liệu, không phụ thuộc đồng ý) |

## 5. Việc của Phase 5

Màn hình đồng ý trong extension/web (văn bản theo `DATA_PRIVACY_POLICY_DRAFT.md` sau khi được duyệt), gọi `eos.record_consent`, hiển thị trạng thái,
cho thu hồi; không bật đồng bộ khi chưa có `remote_sync_activity`.
