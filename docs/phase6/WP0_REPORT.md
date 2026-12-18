# WP0 — Báo cáo đóng Phase 5B (2026-12-18)

> Phạm vi do PO cho phép (Phase 6A review): C1, C12, kế hoạch Extension ID, nội dung Draft PR 5B, phân loại checklist tồn đọng.
> **Không** thao tác cloud, không xoá dữ liệu, không đổi signup/consent/manifest/secret, không cron, không migration cloud, không merge PR, không yêu cầu PAT. Không đụng nhánh `codex/*`.

## 1. Kết quả

| Việc | Trạng thái | Bằng chứng |
|---|---|---|
| **Cập nhật tài liệu 6A** theo Q1–Q4, quyết định UX, refinement 1–7, thêm WP-UX | ✅ Xong | commit `54eea57`; Architecture §12 liệt kê chỗ xử lý từng refinement |
| **C1** — §0 báo cáo 5B khớp trạng thái cuối | ✅ Xong | commit `5a6c606` trên `feature/phase5b-supabase-cloud`: sửa dòng 7 (CORS đã sửa), 8 (OTP thật đã kiểm qua S3/S8), 9 (smoke 5/5), 12 (PR chưa tạo); thêm dòng 13–14, kết luận "PO chấp nhận — Development", §18 đóng giai đoạn; đánh dấu §12.5/§15.5 là lịch sử |
| **C12** — gói phát hành + checksum | ✅ Xong | `release/phase5b/english-os-phase5b-f145047-source.zip` (11,8 MB, 317 file) + `PHASE5B_RELEASE_MANIFEST.json` + `README.md`; `SHA256SUMS.txt` kiểm đạt 8/8 |
| **Kế hoạch Extension ID** | ✅ Xong (chỉ kế hoạch) | `WP0_EXTENSION_ID_PLAN.md`; manifest không đổi |
| **Nội dung Draft PR 5B** | ✅ Xong (chưa tạo PR) | `WP0_PHASE5B_DRAFT_PR.md` |
| **Phân loại checklist** | ✅ Xong | `PHASE5B_CLOSEOUT_CHECKLIST.md` §1–§2 |
| **Kế hoạch WP-UX** | ✅ Xong (chưa bắt đầu prototype) | `WPUX_PROTOTYPE_PLAN.md` |

## 2. Đã kiểm (đã chạy thật trong container)

- Gói mã nguồn dựng **hai lần** bằng cùng lệnh `git archive` → cùng SHA-256 `0fea5387…f250` (git 2.43.0).
- Danh sách file trong zip khớp `git ls-tree f145047` (đã loại `release/` và `*.zip`); SHA-256 từng file khớp nội dung blob trong git (317/317).
- SHA-256 V3.6 trong gói và trong repo = `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`.
- Quét chuỗi giống bí mật trong gói: chỉ thấy một JWT **giả** trong test làm sạch chẩn đoán (`qaV031Regression.test.js`); `central-db/.env.example` chỉ là mẫu biến môi trường cục bộ.
- `git diff 143db49 f145047 -- lac-copilot` rỗng → giữ nguyên gói `lac-copilot` v0.3.1 (checksum cũ vẫn khớp).
- `git diff` của WP0 không chạm `lac-copilot/extension/manifest.json`, mã nguồn, migration hay cấu hình cloud.

**Chưa kiểm:** chạy lại các bộ test từ chính gói mã nguồn (WP0 không đổi mã; số test tham chiếu là số đã chạy ở Phase 5B).

## 3. Phân loại việc tồn

| Nhóm | Mục |
|---|---|
| ✅ Hoàn thành trong WP0 | C1, C12, kế hoạch C4, nội dung PR cho C9, phân loại checklist, cập nhật 6A, kế hoạch WP-UX |
| ⏸ Trì hoãn có chủ đích | C5, C6 → WP7; C8 → WP1 (migration 0011, cũng phục vụ tương thích client cũ) |
| ⛔ Chờ phê duyệt PO | C2 xoá dữ liệu E7; C3 bật lại consent; C4 thực hiện (Phương án B); C7 cron; C9 tạo Draft PR; C11 tắt signup |
| 👤 Người dùng tự làm khi tiện | C10 xoá network secret vô hiệu |

Hướng dẫn từng bước cho các việc người dùng làm: checklist §3.

## 4. Phát hiện quan trọng trong WP0

1. **Extension ID hiện tại không thể giữ bằng `key`**: ID unpacked suy từ đường dẫn thư mục; ID từ `key` suy từ khoá công khai. Muốn giữ ID → giữ nguyên đường dẫn (Phương án A). Muốn ID cố định mọi máy → ID mới + quy trình xuất/nhập (Phương án B), phải kiểm bằng dữ liệu tổng hợp trước.
2. **Rủi ro mất trường khi client cũ sửa dữ liệu mới** (kiểm tĩnh mã v0.3.1): `saveKnowledge` dựng lại bản ghi từ form, máy chủ ghi đè toàn bộ cột theo ảnh chụp → nếu không thiết kế bảo vệ, client 1.2 sẽ xoá trường 1.3. Đã đưa vào Architecture §3.2 (chiếu theo schema thiết bị + quyền sở hữu cột theo phiên bản) và tiêu chí K8.
3. **Ràng buộc trùng hiện tại `(type, title_key)` chặn "address (n)" và "address (v)"** → thêm `senseKey` ở 6B (Architecture §4).

## 5. Commit và nhánh

| Nhánh | Commit | Nội dung |
|---|---|---|
| `feature/phase5b-supabase-cloud` | `5a6c606` | C1 + C12 (để Draft PR 5B có báo cáo và gói cuối) |
| `feature/phase6a-discovery` | `54eea57` | Cập nhật tài liệu 6A |
| `feature/phase6a-discovery` | merge commit | Nhập `5a6c606` từ nhánh 5B (merge commit, không rebase) |
| `feature/phase6a-discovery` | commit WP0 | Báo cáo WP0, kế hoạch Extension ID, Draft PR, checklist, kế hoạch WP-UX |

Không force push, không merge PR, không tạo PR.

## 6. Dừng chờ PO

Cần PO quyết định:
1. Duyệt báo cáo WP0 và kế hoạch WP-UX (cửa G0) → cho bắt đầu WP-UX.
2. Hai câu hỏi trong `WPUX_PROTOTYPE_PLAN.md` §9 (file prototype riêng; đổi nhãn "Tiến độ kho" trong prototype).
3. Các mục ⛔ ở §3 — có thể quyết sau, không chặn WP-UX.
