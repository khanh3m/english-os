# Báo cáo nghiệm thu — Phase 5 (Backend, Authentication & Auto Sync)

> Ngày 2026-12-17. Nhánh `feature/phase5-backend-sync` → PR xếp chồng trên `feature/phase4-central-database`.
> **Kết luận: CONDITIONAL PASS** — Level A đạt; Level B chờ người dùng phê duyệt triển khai dev; Level C chờ người dùng kiểm thử trên STUDY4 thật.
> Không tuyên bố sẵn sàng production. Không có đồng bộ từ xa nào đang hoạt động cho người dùng thật.

## 1. Mức nghiệm thu

| Level | Định nghĩa | Kết quả | Bằng chứng |
|---|---|---|---|
| **A** | Tự động, cục bộ: unit/DOM/E2E extension, pgTAP/Node DB, backend + tích hợp trên PostgreSQL/GoTrue thật, Chromium | **PASS** — 521/521 + edge smoke 7/7 (tổng 528), 0 skip | `PHASE5_TEST_REPORT.md` |
| **B** | Dự án Supabase dev `english-os-dev` (eu-west-1): migration, deploy, đồng bộ thật giữa extension ↔ cloud ↔ V3.7 | **CHƯA CHẠY — chờ phê duyệt** | `SUPABASE_SETUP_GUIDE.md`, `REMOTE_MIGRATION_PLAN.md`, checklist bước 6–24 |
| **C** | STUDY4 thật trên Chrome của người dùng | **CHƯA CHẠY — chờ người dùng** | checklist bước 1–5, 10 |

Tổng 521 = extension 238 (173 + 27 + 38) + database 238 (208 + 30) + backend 45; cộng edge smoke 7 chạy riêng = 528.
(Bản trước ghi nhầm "566" — lỗi cộng trong báo cáo, không phải số test; người dùng phát hiện ngày 2026-12-17, đã sửa.)

## 2. Đối chiếu yêu cầu brief

| Mục brief | Trạng thái | Ghi chú |
|---|---|---|
| 0 Pre-flight | Implemented · Tested | `PHASE5_PREFLIGHT_REPORT.md` |
| 1 DB-001…009 (gồm DB-009 HEARTBEAT) | Implemented · Tested | HEARTBEAT không gửi, không failed/dead (unit + SY4) |
| 2 V3.6 không sửa; V3.7 Connected | Implemented · Tested | SHA V3.6 không đổi; FE1 đảo ngược từng byte; file HTML đầy đủ đã gửi |
| 3–4 Supabase dev, chỉ migration tiến | Implemented (cục bộ) · **Pending authorization** (remote) | Không thao tác remote nào; supabase.com bị chặn từ môi trường làm việc |
| 5 Kiến trúc | Implemented | ADR-0002 (Edge Function + vai trò `eos_api`) |
| 6 API | Implemented · Tested | `API_REFERENCE.md`, `OPENAPI.json` |
| 7 Auth (OTP, JWT, refresh không race, logout, chuyển tài khoản) | Implemented · Tested | AU1–AU8, cloudSync, EXT5 |
| 8 Thiết bị | Implemented · Tested | UUID máy chủ; thu hồi → dừng, giữ dữ liệu, không retry |
| 9 Đồng ý (2 loại, OFF, không tự gửi lịch sử, thu hồi dừng ngay) | Implemented · Tested | |
| 10 RemoteAdapter + hợp đồng biên nhận + giới hạn | Implemented · Tested | SY2, SY5 |
| 11 batchId bền | Implemented · Tested | unit (mất phản hồi, SW restart, đồng thời), EXT2 |
| 12 alarms/startup/online, backoff, inflight | Implemented · Tested | không xoá âm thầm dữ liệu chưa đồng bộ |
| 13–14 Entity queue, không LWW | Implemented · Tested | `SYNC_CONFLICT_MODEL.md`, EXT3 |
| 15 EOS10, không dữ liệu nào tự quay lại | Implemented · Tested | EXT4, SY8–SY9 |
| 16 Export | Implemented · Tested | SY11, unit xuất đám mây |
| 17 429 | Implemented · Tested | HT5, unit 503/Retry-After |
| 18 Lỗi tiếng Việt | Implemented · Tested | HT4 |
| 19 Frontend V3.7 | Implemented · Tested | FE2–FE4; chạy qua máy chủ cục bộ |
| 20 Side panel (4 tab, trạng thái, mascot, câu nghỉ) | Implemented · Tested | E2E; chip chỉ xanh khi `synced` |
| 21 Analytics (unknown ≠ 0, không suy TOEIC) | Implemented · Tested | SY10, FE2 |
| 22–23 Observability, dọn biên nhận | Implemented · Tested | request ID (HT3), log sạch (AU8), MT1–MT3; lịch cron **Pending authorization** |
| 24–28 Báo cáo | Implemented | bảo mật, test, checklist 24 bước, hiệu năng (đo cục bộ thật), chi phí |
| 29 Commit từng bước, push, PR xếp chồng | Implemented | không force push, không merge |
| 31 Deliverables | Implemented | gói + manifest + SHA256SUMS ở `release/phase5/` |

## 3. Lỗi phát hiện và đã sửa trong Phase 5

Năm lỗi (2 trường bắt buộc bị thiếu khi gửi, biên cửa sổ đồng ý, chi phí lượt rảnh, lý do xung đột) — chi tiết `PHASE5_TEST_REPORT.md` §3.
Không còn lỗi P0/P1 đã biết ở Level A.

## 4. Điều kiện để nâng thành PASS

1. Người dùng phê duyệt và hoàn tất thiết lập dự án dev (các bước có bí mật do người dùng tự làm).
2. Level B: checklist bước 6–24 đạt, không P0/P1.
3. Level C: bước 1–5 và 10 đạt trên STUDY4 thật.

## 5. Không thuộc phạm vi / không làm

Phase 6; production; dự án Supabase thứ hai; gói trả phí; đổi region; dữ liệu học tập thật trong test; seed dữ liệu tổng hợp lên cloud.
