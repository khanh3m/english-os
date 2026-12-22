# G1 Stabilization · 0015

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

Mã [ba88a75](https://github.com/khanh3m/english-os/commit/ba88a75c91aec28266ce06443610882ec0561b80) trên nền WP6. [Migration 0015](../../central-db/supabase/migrations/20261222000100_g1_stabilization.sql) đưa DB local lên 0.3.4, giữ metadata SRS 2 và 21 bảng. Không sửa dữ liệu nhật ký, bảng, grants hoặc migration đã ghim.

## Lý do và cách sửa

1. Xoá theo nhóm hoặc khoá đơn có thể chèn tombstone giữa lúc ingest kiểm tra tombstone và ghi dòng. 0015 dùng cùng advisory lock theo user với 0012 trước khi ghi profile và xử lý dòng. Knowledge dùng knowledge_cap. Các snapshot khác dùng snapshot theo loại. Xoá toàn bộ lấy thứ tự cố định knowledge, note, result, review_item, session. Chưa chứng minh mọi đường ghi khác như ingest event đều tuần tự hoá theo khoá snapshot.
2. Ba RPC xoá gọi ensure_profile sau xác nhận và kiểm tra tham số chính, trước khi ghi privacy_requests. Tài khoản Auth mới có profile tối thiểu để lưu audit. Không tạo consent. Giao dịch lỗi rollback toàn bộ.
3. srs_replay gộp theo reviewId trước thứ tự phát lại ADR-0006. Với cùng nội dung ưu tiên effectiveAt máy chủ. Giữ riêng phần tử cũ thiếu ID. applied đếm số bước đã xử lý, kể cả status_set. Không sửa công thức ôn sớm ADR-0007. Chi phí sắp xếp tăng, chưa benchmark kho lớn. Không coi parity trên vector hợp lệ là bằng chứng cho mọi payload sai schema hoặc mọi xung đột nội dung cùng ID.
4. remote.mjs nhận thêm 15/0.3.4. VERIFY_SQL và verifyChecks yêu cầu srs_algorithm_version bằng 2 từ 14. remote-deploy kiểm metadata ở điều kiện backend, báo chưa đủ G1 với DB cũ tương thích. FULL_DB_VERSION là 0.3.4. /v1/sync/status thêm capabilities.srsAlgorithmVersion dạng số suy ra từ dbVersion (từ 0.3.3 là 2). Metadata bị thay ngoài quy trình cần được phát hiện bằng verify. Không nâng phiên bản extension hay backend.
5. WP6-E10 lấy hình học của ba nút trong một lần đọc DOM sau khi font sẵn sàng. Chờ tối đa 5 giây để tất cả nút hiện diện, có kích thước, hiển thị. Tràn khung vẫn fail ngay. Không sửa CSS hay giao diện. Giả thuyết render thay DOM giữa các lần đo chưa được chứng minh trực tiếp.

## Điều kiện vận hành

Kế hoạch cũ chỉ đến 0014, đã đánh dấu không thực thi và bổ sung SHA 0015. Nếu một bước lỗi, dừng, kiểm history, metadata, checksum, snapshot và quyền. Không áp đè migration đã ghi. Cần PO phê duyệt riêng cho runbook cập nhật, cửa sổ dừng ghi, người giữ backup và xử lý sai lệch. Không thực thi bất kỳ bước remote nào trong đợt này.
