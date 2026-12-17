# Phase 6 — Tiêu chí nghiệm thu

> Mỗi tiêu chí ghi cách kiểm và mức bằng chứng: **Tự động** (test chạy thật, không skip), **Cloud dev** (chạy thật trên `english-os-dev`, có phê duyệt), **Người dùng** (thao tác thật, có ghi nhận).
> Không tuyên bố production. Không tuyên bố "kiểm thử trên STUDY4" khi chỉ chạy fixture.

## 6A — Discovery (bộ tài liệu này)

| ID | Tiêu chí | Kiểm |
|---|---|---|
| A6A-1 | Có đủ 8 tài liệu, mỗi chức năng được phân loại theo 4 mức | PO đọc |
| A6A-2 | Có Work Package, phụ thuộc, rủi ro, thứ tự | PO đọc |
| A6A-3 | Không có thay đổi mã, cloud hay baseline; chỉ thêm tài liệu trên nhánh riêng | `git diff --stat f145047..HEAD` chỉ có `docs/phase6/*` |

## 6B — Knowledge Bank cốt lõi

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| K1 | Lưu được đủ 9 loại; mỗi mục có origin, ngày tạo/sửa, trạng thái học, mức, liên kết phiên (tuỳ chọn) | Tự động (unit + E2E) |
| K2 | Quick Capture ≤ 3 thao tác. Trung vị ≤ 10 giây trên 10 lần đo của người dùng | Tự động (đếm thao tác) + Người dùng (đo) |
| K3 | Trên trang STUDY4 (fixture **và** STUDY4 thật), Quick Capture chỉ nhận cụm ≤ 6 từ / 60 ký tự; payload không chứa câu hỏi, đáp án hay transcript | Tự động (quét payload) + Người dùng (STUDY4 thật) |
| K4 | Trùng chắc chắn bị chặn, khác loại thì cảnh báo, gần trùng thì gợi ý; không tự gộp | Tự động (bảng giá trị N1–N4) |
| K5 | Tìm/lọc đúng theo từ khoá (kể cả bỏ dấu), loại, tag, trạng thái, mức, nguồn, phiên; 1.000 mục cho kết quả < 100 ms trên máy dev | Tự động (đo) |
| K6 | Migration IndexedDB 1.2 → 1.3 giữ nguyên 100% mục cũ; giá trị mặc định đúng | Tự động (dữ liệu tổng hợp) |
| K7 | Migration `0011` áp trên DB test: pgTAP mới đạt; 10 migration cũ không đổi checksum | Tự động |
| K8 | Client 1.2 (v0.3.1) vẫn đồng bộ được với DB 0.3.0 và backend 0.2.0 | Tự động (contract) |
| K9 | Bản ghi draft/rejected không bao giờ rời máy; máy chủ từ chối nếu nhận được | Tự động (unit + pgTAP) |
| K10 | Xoá một mục, xoá theo loại, xoá toàn bộ: bia mộ lan sang thiết bị khác, không hồi sinh | Tự động (cục bộ) + Cloud dev (WP7) |
| K11 | Xuất JSON/CSV đầy đủ, nhập lại không mất mục | Tự động |
| K12 | Áp `0011` lên dev và deploy backend 0.2.0 theo kế hoạch đã duyệt; verify sau áp đạt | Cloud dev (phê duyệt G1, G2) |

## 6C — Học và tổng hợp

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| L1 | SRS khớp bảng giá trị trong ADR-0006; "Ôn 5 phút" dừng hoặc tiếp tục không mất tiến độ | Tự động |
| L2 | Knowledge Progress khớp số đếm cục bộ và `GET /v1/knowledge/progress` | Tự động + Cloud dev |
| L3 | Session Learning Summary chỉ hiển thị số liệu có thật; không có câu suy luận điểm yếu (kiểm danh sách cụm cấm) | Tự động + review nội dung |
| L4 | Đa thiết bị (2 profile): sửa song song → xung đột hiển thị, không mất; ngoại tuyến giữa lô → không mất, không trùng | Cloud dev (dữ liệu tổng hợp, phê duyệt G3) |
| L5 | Gửi lại cùng lô lên cloud → `duplicate`; cùng `eventId` khác nội dung → `event_conflict`; số dòng không tăng | Cloud dev |
| L6 | V3.8 = V3.6 + `frontend/src` đảo ngược đúng từng byte; trang Kho tri thức, Tiến độ, Ôn tập dùng dữ liệu thật; trang còn mẫu vẫn ghi nhãn | Tự động (FE) + Người dùng |
| L7 | Spike AI trên máy có báo cáo go/no-go với số đo trên ≥ 30 mẫu tự viết | Người dùng + báo cáo |
| L8 | (nếu go) AI Review: mỗi đề xuất có provenance, độ tin cậy; xác nhận/sửa/từ chối hoạt động; đề xuất bị từ chối không lặp lại; tỷ lệ chấp nhận đo được | Tự động + Người dùng |

## 6D — AI mở rộng (chỉ khi được duyệt)

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| X1 | `POST /v1/ai/extract` từ chối khi chưa có `ai_processing`; không lưu văn bản đầu vào (chỉ hash) | Tự động + Cloud dev |
| X2 | Key provider không có trong extension, trình duyệt hay repo | Quét bí mật + review |
| X3 | Chi phí trong hạn mức PO duyệt; có giới hạn ngày | Cloud dev (số đo) |

## Tiêu chí chung (mọi WP)

- Toàn bộ test hiện có vẫn đạt:
  - extension 252;
  - central-db 208 pgTAP + 36 Node;
  - backend 48 (+ TLS4);
  - edge smoke 7.
- Không xoá test có ý nghĩa.
- `npm audit` không có lỗ hổng mức high trở lên.
- Quét bí mật sạch.
- SHA-256 của V3.6 không đổi.
- Báo cáo ghi rõ: đã chạy thật / chỉ kiểm tra tĩnh / chưa kiểm thử / chờ phê duyệt.
