# IPV-03 · Bàn giao để Product Owner xem xét

Phạm vi Phase 5B `143db491a6d144a60a5b71d773c7b175fd1fb1e0`. Đây là đề xuất ưu tiên.
[Xem sổ lỗi](FINDINGS.md) và [ma trận kiểm tra](IPV-03.md).

## Nên xử lý trước khi phát hành tính năng bị ảnh hưởng

**QA-03 · P2** — Với import lịch sử, event hợp lệ dùng t/z thường bị từ chối vĩnh viễn.
Trong 19 event chỉ có 18 lên DB. Bản thứ 19 còn ở máy. Đối chiếu schemaValidator, SyncPolicy.eventToWire
và eos.try_timestamptz. Kiểm cả chiều thiếu giây, biên ±1 giây và gửi lại event dead sau khi thống nhất parser.

## Trong đợt hardening đã lên kế hoạch

QA-01 và QA-02 đã xác minh sửa trên v0.3.1. Giữ test ngày nhuận, import nguyên tử, lọc email và dữ liệu chẩn đoán cũ.
Chưa có bằng chứng cần mở lại hai lỗi này.

## Bảo trì ưu tiên thấp

- QA-04 — Để metadata image trống khi chưa xác định. Kiểm cả Docker và PostgreSQL native.
- QA-05 — Kiểm tra favicon của V3.7 trên Chromium đầy đủ. Giữ FE2 kiểm console và FE4 kiểm giới hạn file.

## Cần thêm bằng chứng

Chưa biết tần suất QA-03 trong dữ liệu thực. Chưa thấy mất dữ liệu cục bộ hay rò rỉ diagnostics.
Cần đối chiếu lại FE2 sau khi favicon được phục vụ để xác nhận không còn nguồn 404 khác.

## Blocker môi trường riêng

FE3 bị policy file://. Edge Runtime ban đầu lỗi CA khi tải jose, đã chạy được với CA hệ thống. Thiếu stack Supabase CLI đầy đủ.
Không suy ra lỗi cloud từ các blocker này. Không thực hiện thao tác cloud, tạo issue hoặc gửi cho Claude.
