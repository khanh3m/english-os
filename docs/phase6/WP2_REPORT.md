# Phase 6B — WP2: Chuẩn hoá & chặn trùng, gộp thủ công — Báo cáo (Track A)

| | |
|---|---|
| Nhánh | `feature/phase6b-wp2-wp3` (Track A), tạo từ `feature/phase6b-parallel-base` (`43ef851` + kế hoạch song song) |
| Trạng thái | **Hoàn thành ở mức local.** Chưa tích hợp chính thức (chờ WP1.2 được nghiệm thu và PO duyệt). Không deploy, không migration, không PR |
| Phiên bản | extension giữ **0.4.0** (schema 1.3.0, IndexedDB v3 — contract C-01 không đổi). DB/backend không đổi |
| Contract | C-02 (N1–N4 đóng băng), **C-03** (phân loại trùng), **C-04** (gộp thủ công), C-06 (mã lỗi), C-09 (thông điệp), C-12 (lan truyền xoá thuộc WP4) — `docs/phase6/PHASE6B_PARALLEL_PLAN.md` |

## 1. Đã làm gì

| Yêu cầu (Implementation Plan WP2, Architecture §4, Acceptance K4) | Kết quả |
|---|---|
| N1–N4 + senseKey | Đã có từ WP1, **không đổi** (vector dùng chung SHA-256 `b389fb06…` khớp hai phía). WP2 dùng lại `normalizeKey` / `normalizeSenseKey` |
| Trùng mục `(type, normalizedKey, senseKey)` → chặn | Như WP1 (`saveKnowledge` → `duplicate_knowledge`, máy chủ chặn cùng luật). UI hiện mục cũ + "Mở để bổ sung" |
| Cùng thuật ngữ, khác senseKey → cho lưu, hiện danh sách nghĩa | `classifyDuplicates().otherSenses`; thông báo sau khi lưu |
| Mục mới chưa có senseKey, mục cũ đã có → hỏi | `senseAmbiguous`; UI hỏi "nghĩa mới hay cùng nghĩa?" với nút "Lưu thành nghĩa mới" / "Cùng nghĩa: mở …". Dữ liệu không chặn |
| Khác type → cảnh báo nhẹ | `otherTypes` (so cả khoá theo loại của mục kia, ví dụ vocabulary "to take over" ~ phrasalVerb "take over") |
| Gần trùng → chỉ gợi ý | `near` (≤ 5): Levenshtein ≤ 1 khi cả hai khoá ≥ 5 ký tự, hoặc cùng lemma đơn giản (bỏ `-ing/-ed/-es/-s`, giữ `-ss`). Sai số đã biết ("news" ~ "new") chỉ là gợi ý |
| Gộp thủ công, mục kia thành bia mộ | `mergePreview` (thuần) → `previewKnowledgeMerge` → `mergeKnowledge`: một giao dịch IndexedDB = `KNOWLEDGE_SAVED` (mục giữ lại) + `KNOWLEDGE_DELETED` (mục bị gộp, xoá cùng nhật ký ôn của nó). Kiểm `updatedAt` từ bản xem trước (`merge_stale`). **Không bao giờ tự gộp** |
| UI | Tab Kho: ô "Từ loại / nghĩa này", hộp trùng/hỏi nghĩa (`aria-live`), nút "Gộp…" trên mỗi thẻ → hộp gộp: ứng viên cùng loại (★ = cùng thuật ngữ/gần trùng lên đầu), chọn mục giữ lại (mặc định nhiều lượt ôn hơn), xem trước, câu nói rõ phạm vi xoá, cảnh báo cắt bớt |

**Quy tắc gộp (C-04):** giữ id, type, title, senseKey, origin, provenance, learningStatus, srs, mastery, source, createdAt của mục giữ lại;
trường trống/thiếu lấy từ mục kia (≤ 20 khoá); thẻ hợp nhất (≤ 10); ghi chú nối `\n---\n` (≤ 3.000, không nối trùng); context của mục kia
chỉ khi mục giữ lại không có. Nhật ký ôn của mục bị gộp **không** chuyển (log chỉ-thêm gắn `knowledgeId`) — UI nói rõ số lượt ôn bị bỏ.

## 2. Thay đổi mã (chỉ vùng Track A sở hữu + khối đánh dấu ở file dùng chung)

| File | Thay đổi |
|---|---|
| `extension/src/shared/knowledgeModel.js` | `withinOneEdit`, `simpleLemma`, `isNear`, `classifyDuplicates`, `mergePreview`, `defaultKeep` (hàm thuần) |
| `extension/src/background/sessionTracker.js` | `checkKnowledgeDuplicates`, `previewKnowledgeMerge`, `mergeKnowledge` (khối "WP2"); `saveKnowledge` **không đổi** |
| `extension/src/background/service-worker.js` | Khối `// ── WP2/WP3 (Track A)`: `KNOWLEDGE_CHECK_DUPLICATE`, `KNOWLEDGE_MERGE_PREVIEW` (chỉ đọc, chờ `bootReady`), `KNOWLEDGE_MERGE` (`exclusive`, chỉ từ trang extension) |
| `extension/src/shared/constants.js` | 3 khoá `Msg` mới trong khối Track A |
| `extension/src/sidepanel/sidepanel.html` / `sidepanel.js` | Nạp `knowledgeModel.js` (thuần, không mạng); form + hộp trùng + hộp gộp |
| `tests/unit/wp2Dedup.test.js` (24), `tests/e2e/wp2Knowledge.e2e.test.js` (2), `docs/screenshots/wp2/merge-preview-280.png` | Mới |

## 3. Kiểm thử (đã chạy thật, 2026-12-20, worktree Track A)

| Bộ | Kết quả | Ghi chú |
|---|---|---|
| Extension unit | **279/279** (255 + 24 WP2) | Bảng giá trị K4: 15 dòng DUP + DUP-X; NEAR1; MRG1–7 |
| Extension DOM | 27/27 | |
| Extension E2E (Chromium thật + extension thật, trang mock) | **42/42** (40 + 2 WP2) | WP2-E1 chặn trùng / hỏi nghĩa; WP2-E2 gộp ở 280 px, không tràn ngang |
| Backend (stack local, mã extension Track A, EXT/FE + TLS) | 67/67 | Chạy dưới khoá stack (kế hoạch §5) |
| Hiệu năng `classifyDuplicates` (Node 22, 4 vCPU, dữ liệu tổng hợp, 15 lần) | trung vị 1,9 ms / 1.000 mục; 7,1 ms / 5.000; 27,6 ms / 20.000 (giới hạn mỗi người dùng) | Đo thô bằng `process.hrtime`, không phải benchmark chính thức |
| SHA-256 | V3.6 `6f6f8724…`, 0011 `ed5c1294…`, 0012 `13f3154c…`, `DATA_SCHEMA.json` `556151cc…`, vector `b389fb06…` khớp | |

Tổng extension: **348** (279 + 27 + 42). Không test nào bị skip.

## 4. Giới hạn và việc còn lại

| # | Mục | Xử lý |
|---|---|---|
| A2-1 | Xoá/gộp hiện chỉ xoá trên máy; máy chủ vẫn giữ mục bị gộp cho tới khi WP4 lan bia mộ qua `KNOWLEDGE_DELETED` (C-12). Mục bị gộp **không** hồi sinh trên máy đã gộp (MRG7), nhưng thiết bị khác vẫn thấy cho tới khi tích hợp WP4 | WP4 (Track B) + test tích hợp sau khi gộp nhánh |
| A2-2 | Form hiện tại vẫn là form 7 loại cũ (chưa có phrasalVerb/idiom/insight, nhãn "Chờ bổ sung") | WP3 (T1) |
| A2-3 | Chưa chạy axe-core cho hộp trùng/hộp gộp | Điều kiện xong của WP3 (UX §6: 0 vi phạm sáng + tối) |
| A2-4 | `classifyDuplicates` quét toàn bộ kho mỗi lần lưu (O(n)); 20.000 mục ≈ 28 ms | Chấp nhận ở 6B; chỉ mục theo `normalizedKey` nếu cần (đổi IDB = đổi contract C-01) |
| A2-5 | Lemma theo luật có sai số; không so "trùng nghĩa" bằng AI | Thiết kế (Architecture §4) |
