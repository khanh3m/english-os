# Phase 6 — Tiêu chí nghiệm thu

> Đã cập nhật theo Phase 6A review của PO (2026-12-17).
> Mỗi tiêu chí ghi cách kiểm và mức bằng chứng: **Tự động** (test chạy thật, không skip), **Cloud dev** (chạy thật trên `english-os-dev`, có phê duyệt), **Người dùng** (thao tác thật, có ghi nhận).
> Không tuyên bố production. Không tuyên bố "kiểm thử trên STUDY4" khi chỉ chạy fixture.

## 6A — Discovery

| ID | Tiêu chí | Kiểm |
|---|---|---|
| A6A-1 | Đủ 8 tài liệu; mỗi chức năng phân loại 4 mức | PO đọc — **đã chấp nhận định hướng** |
| A6A-2 | Có Work Package, phụ thuộc, rủi ro, thứ tự | PO đọc — đã chấp nhận |
| A6A-3 | Không thay đổi mã, cloud hay baseline | `git diff --stat f145047..400e790` chỉ có `docs/phase6/*` — đã đối chiếu (PO/ChatGPT) |
| A6A-4 | Tài liệu phản ánh Q1–Q4, quyết định UX và refinement 1–7 | PO đọc (Architecture §12 liệt kê chỗ xử lý) |

## WP0 — Đóng Phase 5B (không cloud)

| ID | Tiêu chí | Kiểm |
|---|---|---|
| W0-1 | §0 báo cáo 5B khớp trạng thái cuối (§12–§17), ghi PO chấp nhận phạm vi Development | PO đọc |
| W0-2 | Gói phát hành 5B tái tạo được từ commit `f145047` (`git archive`); SHA256SUMS khớp; không có `.env`, khoá, token, dump, dữ liệu thật | Lệnh kiểm trong `release/phase5b/README` + quét |
| W0-3 | Kế hoạch Extension ID bảo toàn ID hiện tại hoặc có đường di chuyển dữ liệu an toàn; không đổi manifest | PO đọc; `git diff` không chạm `lac-copilot/extension/manifest.json` |
| W0-4 | Nội dung Draft PR 5B sẵn sàng, chưa tạo PR | PO đọc |
| W0-5 | Checklist phân loại: đã làm / trì hoãn / chờ phê duyệt | PO đọc |
| W0-6 | Không thao tác cloud, không xoá dữ liệu, không đổi secret/signup/consent/cron, không merge | Báo cáo + nhật ký lệnh |

## WP-UX — Prototype

| ID | Tiêu chí | Kiểm |
|---|---|---|
| UX-1 | Một file HTML tự chứa, dựng trên shell/card/màu/font/mascot/animation của V3.6; V3.6 không đổi SHA | Tự động (hash) + PO xem |
| UX-2 | Đủ 7 màn hình: Knowledge Bank, Quick Capture, Detail, Session Summary, Smart Review, Progress, AI Extraction Review (concept) | PO xem |
| UX-3 | Không có lệnh gọi mạng (không `fetch`/`XMLHttpRequest`/WebSocket tới máy chủ nào); dữ liệu demo gắn nhãn "Dữ liệu minh hoạ" trên mọi màn hình | Tự động (quét mã + Playwright chặn mạng) |
| UX-4 | Concept AI có băng rôn "chưa hoạt động"; không hiện % độ tin cậy | PO xem + quét chuỗi |
| UX-5 | Chạy được ở 280/400/600 px (khung side panel) và desktop; điều hướng bàn phím | Tự động (ảnh chụp Playwright) |
| UX-6 | Mỗi lần cập nhật gửi đầy đủ file HTML | Quy trình |

## 6B — Knowledge Bank cốt lõi

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| K1 | Lưu được đủ 9 nhóm UI / 10 enum (`paraphrase` hiển thị trong Từ vựng, không đổi dữ liệu); mỗi mục có origin, ngày tạo/sửa, trạng thái học, mức, liên kết phiên (tuỳ chọn) | Tự động |
| K2 | Quick Capture thủ công ≤ 3 thao tác; trung vị ≤ 10 giây trên 10 lần đo của người dùng | Tự động (đếm thao tác) + Người dùng |
| K3 | Không có đường nào lấy nội dung từ vùng chọn hay DOM STUDY4 vào kho; payload và file xuất không chứa câu hỏi, đáp án, transcript (fixture **và** STUDY4 thật) | Tự động (quét) + Người dùng |
| K4 | Trùng mục `(type, normalizedKey, senseKey)` bị chặn; cùng thuật ngữ khác nghĩa lưu được; khác loại/gần trùng chỉ cảnh báo; **không** tự gộp | Tự động (bảng giá trị) |
| K5 | Tìm/lọc đúng (kể cả bỏ dấu); 1.000 mục cho kết quả < 100 ms trên máy dev | Tự động (đo) |
| K6 | Migration IndexedDB 1.2 → 1.3 giữ 100% mục cũ; mặc định đúng | Tự động (dữ liệu tổng hợp) |
| K7 | Migration `0011` áp trên DB test: pgTAP mới đạt; 10 migration cũ không đổi checksum | Tự động |
| K8 | Ma trận tương thích Architecture §3.2 đạt: client 1.2 kéo/sửa/đồng bộ **không làm mất** trường 1.3; mục loại mới không gửi xuống client 1.2; gửi lại lô → `duplicate` | Tự động (contract) |
| K9 | Bản nháp/mục bị từ chối không rời thiết bị: không vào outbox, không vào file xuất, không vào chẩn đoán; máy chủ từ chối nếu nhận | Tự động (unit + E2E quét file + pgTAP) |
| K10 | Xoá một mục / theo nhóm / toàn bộ: bia mộ lan sang thiết bị khác, không hồi sinh | Tự động + Cloud dev (WP7) |
| K11 | Xuất JSON/CSV đầy đủ (CSV giữ enum gốc), nhập lại không mất mục | Tự động |
| K12 | Ma trận nhất quán (Architecture §10) sinh tự động và không có ô thiếu ngoài danh sách chủ đích | Tự động |
| K13 | Công tắc "Ẩn mọi tính năng AI" ẩn mọi nút/hàng chờ/thông báo gợi ý | Tự động (DOM) |
| K14 | Phím tắt: ma trận UX §3.1 có kết quả ghi nhận; nếu có xung đột thì không đặt `suggested_key` | Người dùng + báo cáo |
| K15 | Áp `0011` lên dev và deploy backend 0.2.0 theo kế hoạch đã duyệt; verify sau áp đạt | Cloud dev (G1, G2) |

## 6C — Học và tổng hợp

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| L1 | SRS phát lại cho cùng kết quả với mọi hoán vị thứ tự nhận; timestamp bằng nhau có thứ tự toàn phần; lệch đồng hồ > 5 phút bị kẹp và gắn cờ; "Ôn 5 phút" dừng/tiếp không mất lượt | Tự động |
| L2 | Progress khớp số đếm cục bộ và `GET /v1/knowledge/progress`; dưới ngưỡng đủ dữ liệu không có câu nhận xét | Tự động + Cloud dev |
| L3 | Session Summary chỉ là chấm thông báo, không tự mở; không có câu suy luận điểm yếu (danh sách cụm cấm) | Tự động |
| L4 | Đa thiết bị (2 profile): sửa song song → xung đột hiển thị, không mất; ôn song song → cả hai lượt được tính; ngoại tuyến giữa lô → không mất, không trùng | Cloud dev (dữ liệu tổng hợp, G3) |
| L5 | Gửi lại cùng lô lên cloud → `duplicate`; cùng `eventId` khác nội dung → `event_conflict`; số dòng không tăng | Cloud dev |
| L6 | V3.8 = V3.6 + `frontend/src`, đảo ngược đúng từng byte; trang Kho/Tiến độ/Ôn tập dùng dữ liệu thật, **không có thao tác ghi**; trang còn mẫu vẫn ghi nhãn | Tự động (FE) + Người dùng |
| L8 | Gợi ý E0: mỗi đề xuất có provenance `generator=rules` + `ruleId`, tín hiệu strong/weak (không %); xác nhận/sửa/từ chối hoạt động; đề xuất bị từ chối không lặp lại; tỷ lệ chấp nhận đo theo `ruleId` | Tự động + Người dùng |

## 6D — có điều kiện

| ID | Tiêu chí | Bằng chứng |
|---|---|---|
| D1 | Ghi từ web chỉ mở khi L4, L5, K10 đạt | Cloud dev |
| X1 | (nếu AI mô hình được duyệt) không gửi gì khi chưa có `ai_processing`; không lưu văn bản đầu vào | Tự động + Cloud dev |
| X2 | Key provider không có trong extension, trình duyệt hay repo | Quét bí mật |
| X3 | Điểm số mô hình không hiển thị như xác suất khi chưa hiệu chuẩn | Review + test UI |

## Email Notification

N1–N14, một bản duy nhất tại `docs/mvp/EMAIL_NOTIFICATION_PLAN.md` §9.

## Tiêu chí chung (mọi WP)

- Toàn bộ test hiện có vẫn đạt: extension 252; central-db 208 pgTAP + 36 Node; backend 49 (gồm TLS4); edge smoke 7. Không xoá test có ý nghĩa.
- `npm audit` không có lỗ hổng mức high trở lên; quét bí mật sạch.
- SHA-256 của V3.6 không đổi.
- Báo cáo ghi rõ: đã chạy thật / chỉ kiểm tra tĩnh / chưa kiểm thử / chờ phê duyệt.
