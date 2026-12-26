# Phối hợp nhiều Agent

Kiểm remote lần cuối 2026-12-26. Các nhánh QA chỉ được đọc.

## 1. Vai trò

| Bên | Vai trò | Trạng thái |
|---|---|---|
| PO | Phê duyệt cuối | Đã giao chuẩn bị vận hành G1; chưa duyệt thực thi |
| Claude Code | Lead Developer, kiến trúc | Xong chuẩn bị G1, chờ rà độc lập |
| Codex | QA độc lập ứng dụng | **Đã báo cáo**: PASS local, 3 finding đã đóng |
| Antigravity | Audit database, G1 | **Đã báo cáo** 0017 và gói 0011–0017: CONDITIONAL GO. Cần rà runbook mới |
| ChatGPT | Hỗ trợ PO | Không có dữ liệu trong repo |

## 2. Báo cáo cho `819adc6`

| Nhánh | Trên remote | Kết luận |
|---|---|---|
| `codex/qa-phase6c-final-remediation` @ `c4f5fe3` | Có | Ứng dụng: **PASS local, GO** trong phạm vi đã thử; 1143/1143; E2E 90/90 × 5 vòng; không finding mới. G2 và phát hành 0.4.0: NO-GO lúc này |
| `antigravity/g1-final-remediation-reaudit` @ `5da0be1` | Có | 0017: PASS. Gói 0011–0017: PASS local. Runbook: CONDITIONAL. Tổng: **CONDITIONAL GO** |

**Đối chiếu báo cáo Antigravity với hồ sơ của tôi**

| Điểm | Antigravity | Của tôi | Nhận xét |
|---|---|---|---|
| Test database | 551/551 | 551/551 tại `819adc6` | Trùng |
| Deadlock trên 0016 → 0017 | 35, 32, 35 trên 35 → 0 | 30/30 → 0/30 | Trùng xu hướng |
| Event, 8 thiết bị | Thông lượng giảm khoảng 70% | Giảm 74% | Trùng |
| Lượt ôn, 8 thiết bị | 0017 nhanh hơn 49% | Nhanh hơn 9%, tôi coi là nhiễu | Cùng chiều, khác độ lớn; lô 10 so với lô 50 |
| Khoá khác bộ test cũ | Thêm 4 loại đồng thời và xoá ↔ nạp: 0 lỗi | Chưa có | Bằng chứng mới của họ |
| RB-08 | 8 bảng còn lại chỉ so số dòng | Giống vậy | **Cả hai chưa đủ**: 9 bảng khác không được xem. Đã bổ sung |
| `/progress` chậm, người dùng khác bị ảnh hưởng | Không đánh giá | Có trong TDR14 | Còn mở, không chặn G1 |

**Báo cáo Codex:** cùng tổng 1143 với hồ sơ của tôi. Họ chạy một phần trong môi trường thay thế (PostgreSQL native, Edge native, cổng TLS riêng) và ghi rõ các lần lỗi hạ tầng. Góp ý cho WP7 và G2 đã đưa vào kế hoạch: M12 (thu hồi đồng ý), M13 (đổi tài khoản), M14 (nâng cấp tại chỗ), lưu danh sách ID, và chốt phương án quay lại 0.1.0.

Tôi đọc báo cáo và log của hai bên, không chạy lại script của họ. Báo cáo không có finding mới cho migration, nên **chưa cần 0018**.

## 3. Lịch sử nghiệm thu

| Nhánh QA | Bản kiểm | Kết luận của họ |
|---|---|---|
| `codex/independent-support` @ `23e9f02` | 5B `f145047` | Tái xác minh IPV-02, IPV-03 |
| `backup/ipv-04-validation` @ `8c231a8` (Antigravity) | `5a6c606`, `14653aa` | 5B: PASS local. WP-UX V2: CONDITIONAL PASS |
| `antigravity/qa-phase6b-wp1` @ `490b515` | WP1 `decfbc8` | G1 NO-GO |
| `codex/qa-phase6b-wp1-1` @ `214412f` | WP1.1 `f64d572` | NO-GO; 697/739, 41 ca bị chặn do môi trường |
| `codex/qa-phase6b-wp1-2` @ `f3cf7d2` | WP1.2 `4c8db4c` | CONDITIONAL PASS |
| `antigravity/independent-deep-audit` @ `f1d7ea0` | tới WP1.2 | PASS local; PO chấp nhận |
| `antigravity/g1-migration-readiness-audit` @ `c8b4787` | 0011–0014, `944fec8` | NO-GO |
| `antigravity/qa-wp8-dashboard-v38` @ `9750a12` | WP8 `c1c7654` | CONDITIONAL PASS |
| `antigravity/g1-final-requa` @ `645f6ae` | 0011–0016, `ac005a5` | **G1 Local GO**; 1115/1115 |
| `codex/qa-phase06-07-final` @ `6796d70` | `ac005a5` | **FAIL**, 3 finding; 1115/1115 |
| `codex/qa-phase6c-final-remediation` @ `c4f5fe3` | `819adc6` | **PASS local**; 1143/1143 |
| `antigravity/g1-final-remediation-reaudit` @ `5da0be1` | 0011–0017, `819adc6` | **CONDITIONAL GO**; DB 551/551 |

Hai kết luận trên `ac005a5` không mâu thuẫn: Antigravity xét database, Codex xét giao diện.

## 4. Trạng thái finding

| Finding | Mức | Người mở | Bản sửa | Test giữ lại | Người đóng |
|---|---|---|---|---|---|
| CX-FS-01 | Cao | Codex | Giữ lựa chọn xuất trong trạng thái panel | VD-1, 2, 7 | **Đã đóng** bởi Codex |
| CX-FS-02 | Trung bình | Codex | Giữ nội dung chưa lưu | VD-3…8 | **Đã đóng** bởi Codex |
| CX-FS-03 = G1-FINAL-F02 | Thấp | Codex, Antigravity | `55P03` → 503 | LT1–4 | **Đã đóng** bởi Codex; Antigravity DEEP-05 đạt |
| G1-FINAL-F01 | Trung bình | Antigravity | Migration 0017 | FR-1…9 | **Đã đóng** bởi Antigravity |
| G1-FINAL-F03 | Thấp | Antigravity | Runbook thống nhất | FR-10 | **Đã đóng** bởi Antigravity; RB-01…08 mở riêng |
| RB-01…RB-08 | Cao đến Thấp | Claude, Antigravity xác nhận | Runbook 2026-12-26 | PK-1…4, G1R-1 | Antigravity (chờ rà lại) |

Developer không tự đóng mục nào.

Mở nhưng không chờ QA: IDA-05-004, IDA-06-004 (cần cloud); WP6-F04 theo dõi; WP8-F04 (PO hoãn); BL-01…BL-16 phần chưa làm.

## 5. Điểm mới đề nghị QA xem

| Gửi | Nội dung |
|---|---|
| Antigravity | Rà runbook mới theo `G1_RUNBOOK_CLOSURE_MATRIX.md`; ba file công cụ G1 vừa đổi; lệnh `rollback` của `remote-deploy.mjs` (mới, chưa ai rà) |
| Codex | Xem lại G2 §5 (lệnh `rollback`, có sau bản họ đã rà) và M12–M14 của WP7. Test `downgradeSafety.e2e.test.js` (mới). Ô nhập mới sau này có thể mất nội dung nếu không theo quy tắc `sticky()` (TDR-09) |

Tôi không gửi trực tiếp; PO chuyển nếu đồng ý.

## 6. Khi có báo cáo mới

1. Đọc bằng chứng, chạy lại ở local trên đúng commit.
2. Phân tích nguyên nhân và đề xuất; nêu rõ có cần migration 0018 không.
3. Chờ PO giao trước khi sửa. Bản sửa nằm trên nhánh mới, không ghi đè `819adc6`.
4. Finding ở 0011–0017: chỉ sửa bằng 0018, vì QA đã ghim SHA. PO quyết nếu muốn khác.

## 7. Phân vùng để không đụng nhau

| Vùng | Chủ | Ai khác |
|---|---|---|
| `feature/phase6c-final-remediation` | Đóng băng cho QA | Không ai đẩy |
| `codex/*`, `antigravity/*` | Chủ nhánh | Claude chỉ đọc |
| `feature/g1-readiness-preparation` | Claude: tài liệu, công cụ vận hành, test. Không mã sản phẩm | — |
| Supabase dev, secret, PAT | PO | Không ai trước G1 |
