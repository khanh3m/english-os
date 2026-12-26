# Changelog

## 0.5.0 · Phase 6C WP8c — gợi ý theo luật (2026-12-26) — BẢN XEM TRƯỚC, chưa phát hành, không thuộc gói 0.4.0

- Kho kiến thức → **🔧 Gợi ý**: dán câu tự viết, LAC dò theo 137 luật có sẵn trên máy (60 cụm động từ, 62 kết hợp từ, 15 lỗi). Người dùng chấp
  nhận, sửa hoặc từ chối. Không AI, không mạng, không đọc trang STUDY4, không lưu đoạn văn đã dán.
- Mục đã duyệt có `origin: 'rules'` và nguồn gốc đầy đủ; `inputHash` trộn chuỗi ngẫu nhiên của máy. Bản nháp, mục bị từ chối, bộ đếm chỉ ở máy này.
- "Ẩn mọi tính năng AI và gợi ý" tắt cả màn này. Schema 1.3.0, IndexedDB v3, quyền: không đổi.

## 0.4.0-rc1 · Gói ứng viên phát hành (2026-12-26) — CHƯA phát hành, chờ WP7 và R1

- `tools/release.js`: dựng gói từ mã nguồn; mọi file extension giữ nguyên từng byte, trừ `manifest.json` (bỏ nhãn "chưa phát hành", bỏ quyền
  tuỳ chọn và CSP tới `127.0.0.1:54321`, `localhost:54321`). Mã extension không đổi so với `819adc6`.
- `LAC_EXT_DIR=<thư mục>`: chạy bộ test trên gói đã giải nén. Test mới `releasePackage` (RP-1…3).
- `INSTALL_GUIDE.md` viết lại cho 0.4.0.

## Chưa phát hành · Phase 6C Final Remediation (2026-12-22) — vẫn 0.4.0, chưa phát hành

- **CX-FS-01**: "Kèm dữ liệu thử nghiệm" tự bật lại sau mỗi lần làm mới nền → file JSON/CSV có dữ liệu thử dù đã bỏ chọn. Lựa chọn nay
  nằm trong trạng thái panel, hai nút xuất đọc lúc bấm; đổi tài khoản/đăng xuất thì về mặc định.
- **CX-FS-02**: nội dung chưa lưu ở "Đồng bộ đám mây" (địa chỉ, khoá, email, mã, tên thiết bị) giữ qua làm mới nền, blur, chuyển tab. Bản nháp
  chỉ ở bộ nhớ của panel. Thêm nút **Huỷ**; lưu lỗi giữ địa chỉ nhưng xoá khoá bị từ chối; đổi tài khoản thì bỏ bản nháp.
- **Cùng nguyên nhân, tìm thấy khi rà các view còn lại**: form "Thêm/Sửa kiến thức", cảnh báo trùng của "Lưu nhanh", hộp gộp, ô xác nhận điều
  khoản, chẩn đoán, "Xem dữ liệu", các khung thu gọn, kết quả tự nhập, ghi chú/phân loại câu cần ôn, ô "Số câu" — đều mất khi làm mới nền.
- Dữ liệu / Cài đặt / Kho dùng `paint()` (`patchChildren`): nút không đổi giữ nguyên đối tượng DOM và tiêu điểm.
- Test: `tests/e2e/viewDraft.e2e.test.js` VD-1…VD-8 (trước khi sửa 0/8 đạt).

## Chưa phát hành · Phase 6C Final Stabilization (2026-12-22) — vẫn 0.4.0, chưa phát hành

- **WP6-F04 / INT-G1-R06 (nguyên nhân gốc)**: `renderNow` không còn `replaceChildren` toàn bộ `#view-now` sau mỗi `load()` nền
  (STATE_CHANGED, `tabs.onUpdated`, chu kỳ 15 giây). `LAC.UI.patchChildren`/`sameTree` (port chọn lọc từ nhánh tham chiếu G1) chỉ thay
  thẻ đổi nội dung; nút đang hiển thị giữ nguyên đối tượng DOM, tiêu điểm và trình xử lý. E2E WP6-E10b: trên b433212 4/4 nút bị gỡ;
  sau sửa giữ nguyên. Cách đo của Codex trong WP6-E10 (đo cùng khung hình sau khi tải font) giữ nguyên.
- **CX-G1-01**: ô "Ghi chú cá nhân"/"Ghi chú ôn tập" là thành phần bền theo phiên. Trước: lưu xong xoá bản nháp ngay trong khi
  trạng thái tab còn cũ → quay lại "Hiện tại" thấy ô rỗng; gõ tiếp sinh ghi chú **thứ hai** (noteId mất). Nay: nội dung đang
  soạn/đang lưu không bị trạng thái cũ ghi đè, noteId giữ qua các lần vẽ, lưu tuần tự (không hai lệnh tạo song song).
  Tái hiện tất định: `tests/e2e/noteDraft.e2e.test.js` FS-B1 (trước: ô `''`, 2 ghi chú; sau: đạt).
- **WP6-F04 cùng lớp — tab "Ôn tập"** (phát hiện trong regression đầy đủ: WP5-E9 chập chờn, `#rv-g-again` không đo được): `review.js`
  `draw()` cũng `replaceChildren` toàn bộ `#view-review` mỗi lần `load()` nền giữa phiên ôn → thẻ và nút chấm bị gỡ đúng lúc người dùng
  bấm. Nay dùng `patchChildren`. E2E mới WP5-E13 (STATE_CHANGED ×2 giữa phiên flashcard đã lật): trước 4/4 nút bị gỡ; sau giữ nguyên,
  thẻ vẫn lật, chấm vẫn sang thẻ mới, đúng một lượt ôn. Ba view Kho / Dữ liệu / Cài đặt cùng mẫu vẽ lại nhưng chưa có ca tái hiện — ghi
  rủi ro còn lại, chưa đổi.
- Test mới: DOM `patchChildren` (3), E2E `noteDraft` (3), WP6-E10b (1), WP5-E13 (1).

## [0.4.0] — 2026-12-19 · Phase 6B WP1 (Knowledge Data Model — CHƯA phát hành)

### Phase 6C — PO duyệt ADR-0007 phương án A + quyết định WP6-F01…F04 (2026-12-21, nhánh `feature/phase6c-wp6-session-summary`; vẫn CHƯA phát hành; 0.4.0, schema 1.3.0 **không đổi**, IndexedDB v3)
Chỉ local, dữ liệu tổng hợp. Không deploy, không truy cập remote, không đổi secrets. Migration 0014 chỉ áp trên DB test cục bộ.
- **SRS v2 "ôn sớm không giãn"** (`shared/reviewLog.js`, `SRS_ALGORITHM_VERSION = 2`, `EARLY_THRESHOLD_MS` = 24 giờ, `isEarly`): lượt
  `good`/`hard` sớm hơn hạn quá 24 giờ chỉ được ghi nhận (không giãn interval/ease/dueAt; `hard` sớm đặt streak = 0); `again` và lượt không
  sớm như v1. Nhật ký ôn không đổi (vẫn chỉ-thêm), "sớm" suy ra khi phát lại. Cặp SQL: migration tiến **0014**
  `central-db/supabase/migrations/20261221000200_srs_v2_early_review.sql` (DB 0.3.3); 0011–0013 không sửa. G1 = 0011 + 0012 + 0013 + 0014.
- Vector dùng chung sinh lại (`tools/gen-srs-long-vectors.js`): `srs.cases` có cột `dueDay`, `srsLong` v2, họ mới `srsOnTime` (đúng hạn,
  giữ độ phủ kẹp 3650). `tests/helpers/srsEarlyReference.js`: v1 đóng băng + v2 độc lập; `wp6SrsEarlyVectors` so với mã chạy thật.
- *Thay đổi test có chủ ý (không nới assertion):* RL1, KT4, R04-2/3, R07-2 chuyển sang lượt đúng hạn (giữ kỳ vọng cũ); R02-1 kiểm kẹp 3650
  qua `srsOnTime`; CX-WP11-01 c kiểm `intervalDays = 3` (v2; v1 cũ là 3650 do 10 000 lượt cách 1 ngày).
- **Giao diện:** tab Ôn tập giải thích ngưỡng 24 giờ (`#rv-early-rule`), bỏ câu "mỗi lượt vẫn vào lịch ôn"; thẻ ôn sớm và tổng kết phiên có câu
  tương ứng.
- **WP6-F02** (`TimeAccumulator.normalize`, `SessionTracker.cleanTime`, `JsonExport`): khối `instances.*.time` thiếu trường bắt buộc không còn
  làm bản xuất hỏng — ingest từ chối (giữ snapshot hợp lệ gần nhất), xuất/nhập ghi `null` + `counts.timeBlocksOmitted`; không điền 0.
- **WP6-F03** (`sidepanel/summary.js`): thẻ và lịch sử ghi "bắt đầu … · kết thúc …". **WP6-F01**: giữ tên tab "Hiện tại". **WP6-F04**: theo dõi.
- Test mới: `wp6TimeStatsF02` (4) unit; DB `srs_v2.test.js` (4) + pgTAP `110_srs_v2` (14) →
  **358 unit + 29 DOM + 77 E2E = 464** (extension).

### Phase 6C WP6 — Session Learning Summary (2026-12-21, nhánh `feature/phase6c-wp6-session-summary`; vẫn CHƯA phát hành; 0.4.0, schema 1.3.0, IndexedDB v3)
Chỉ local, dữ liệu tổng hợp. Không migration, không đổi DB/backend `src`, không đổi HTML V3.6/V3.7, không đổi content script/manifest.
Báo cáo: `docs/phase6/WP6_REPORT.md`.
- **`shared/sessionSummary.js`** (mới, hàm thuần) + **`background/summaryService.js`** (mới) + thông điệp `LAC_SUMMARY_LIST/GET/ACK`
  (chỉ từ trang extension): tổng kết phiên **tính lại từ dữ liệu gốc** (không lưu bản sao) — thời lượng hợp lệ, mục đã lưu theo nhóm,
  nhiều nghĩa, lỗi sai tự ghi, mục ôn được (mới/đến hạn/sớm/chờ bổ sung), kết quả chỉ khi hợp lệ và được phép (số đếm, không phần trăm);
  danh sách cụm cấm cho chữ LAC tự viết.
- Thông báo nhẹ: chấm 8 px trên tab "Hiện tại" + một dòng Xem/Bỏ qua; chống lặp bền (`chrome.storage.local` `lac.sessionSummaryNotice`);
  cần đồng ý theo dõi; công tắc "Báo khi có tổng kết phiên" (`settings.sessionSummaryNotice`, mặc định bật).
- **`sidepanel/summary.js`** (mới): thẻ tổng kết, lịch sử 30 phiên, phiên rỗng (LAC hỏi nhẹ + Lưu nhanh), "Nghỉ thôi" (câu nhắc V3.6 nguyên văn).
- Ôn theo phiên: `reviewEngine` nhận bộ lọc `sessionId` (UUID hợp lệ); tab Ôn tập có hộp "Chỉ mục đã lưu trong phiên" + "Ôn toàn bộ kho".
- ADR-0007 (WP5-F02, ĐỀ XUẤT — thuật toán đang chạy **không đổi**): bản tham chiếu v2 + 9 test vector.
- Công cụ: `tools/make-wp6-demo.js` (tệp demo tổng hợp, ngày tương đối).
- Test mới: `wp6Summary` (16), `wp6SrsEarlyVectors` (3) unit; `wp6Summary` (13) E2E; backend EXT14 →
  **354 unit + 29 DOM + 77 E2E = 460** (extension).

### Phase 6C WP5 — Smart Review Engine (2026-12-21, nhánh `feature/phase6c-wp5-smart-review`; vẫn CHƯA phát hành; 0.4.0, schema 1.3.0, IndexedDB v3)
Chỉ local, dữ liệu tổng hợp. Không migration, không đổi backend (chỉ thêm test), không đổi HTML V3.7. Báo cáo: `docs/phase6/WP5_REPORT.md`.
- **`shared/reviewEngine.js`** (mới, hàm thuần): lịch theo ngày từ nhật ký ôn (nửa đêm giờ máy, DST, 29/02), nhóm quá hạn / hôm nay / mới /
  cần củng cố / đã vững / chưa đến hạn, ưu tiên mục từng sai, không phạt khi bỏ học, đồng hồ lệch (`clockAnomaly`), loại bản nháp / bị từ chối /
  lưu trữ / Chờ bổ sung / nhận xét / testData; nội dung thẻ chỉ từ trường đã lưu (flashcard, điền từ từ câu của người dùng, sửa lỗi chọn/nhớ lại,
  ghép từ không trùng nghĩa); tiến độ mô tả (không phần trăm, xu hướng chỉ khi ≥ 3 tuần và ≥ 20 lượt).
- **`background/reviewService.js`** (mới) + thông điệp `LAC_REVIEW_OVERVIEW/START/CARDS/RECORD` (chỉ từ trang extension).
- `SessionTracker.appendReview/recordReview` nhận `reviewId` do giao diện sinh: trùng → `duplicate`, khác nội dung → `review_id_conflict`,
  sai định dạng → `invalid_review_id`, điểm lạ → `invalid_grade`.
- **Tab "Ôn tập"** (`sidepanel/review.js`): 5 chế độ chạy được + "Nghe và đoán từ" concept; phiên lưu `reviewId` trước khi gửi
  (`chrome.storage.local` `lac.reviewSession`, chỉ mã định danh + điểm), gửi lại sau tải lại; tạm dừng/tiếp tục; câu nhắc nghỉ nguyên văn V3.6;
  thẻ Tiến độ ôn tập. Form lỗi sai thêm hai ô tuỳ chọn "Câu sai / Câu đúng".
- **Sửa WP5-F01** (`cloudSync._applyPulledReviewLog`): lượt ôn của chính máy nhận `effectiveAt`/`clockSkew` máy chủ gán rồi phát lại SRS —
  thiết bị đồng hồ nhanh không còn lệch lịch ôn với thiết bị khác.
- *Thay đổi test có chủ ý:* `sidepanelTabs.e2e` thêm tab thứ 5 `review` (không nới assertion).
- Công cụ: `tools/make-wp5-demo.js` (tệp demo tổng hợp, ngày tương đối).
- Test mới: `wp5Engine` (13), `wp5Service` (8), `wp5Adversarial` (7) unit; `wp5Review` (13) E2E; backend EXT13 →
  **335 unit + 29 DOM + 64 E2E = 428** (extension).

### Tích hợp Phase 6B (2026-12-21, nhánh `feature/phase6b-integration` = Track A + Track B; vẫn CHƯA phát hành; 0.4.0, schema 1.3.0, IndexedDB v3)
- **CX-WP11-01** (`jsonExport.importBundle`): giới hạn 10.000 lượt ôn **mỗi mục** áp cho kết quả SAU hợp nhất (đã có trên máy + lượt ôn
  mới của file). Vượt → mã `review_log_limit`, từ chối CẢ file trước khi ghi (không ghi dở dang). Dữ liệu cũ đã vượt ngưỡng **không** bị xoá;
  file không thêm lượt mới cho mục đó vẫn nhập được. Trước đây nhập 10.001 lượt cho một mục được lưu đủ 10.001.
- Side panel: thông điệp tiếng Việt cho lỗi nhập `orphan_review_log`, `review_test_data_mismatch`, `review_log_limit`.
- Dev: `axe-core` 4.14.1 là devDependency ghim; E2E WP3-E6 **thất bại** (không còn skip) khi không tìm thấy axe.
- Test mới: `phase6bImportLimit` (6 unit), `phase6bQ1` (7 unit), `phase6bIntegration` (2 E2E) → **307 unit + 29 DOM + 51 E2E = 387**.

### WP2/WP3 (Track A, nhánh `feature/phase6b-wp2-wp3`) — vẫn CHƯA phát hành; phiên bản giữ 0.4.0, schema 1.3.0, IndexedDB v3
- **WP2 — chặn trùng & gộp thủ công** (`docs/phase6/WP2_REPORT.md`): `KnowledgeModel.classifyDuplicates` (trùng mục / hỏi nghĩa /
  nghĩa khác / khác loại / gần trùng), `mergePreview`, `defaultKeep`; `SessionTracker.checkKnowledgeDuplicates`, `previewKnowledgeMerge`,
  `mergeKnowledge` (một giao dịch, `merge_stale`); thông điệp `KNOWLEDGE_CHECK_DUPLICATE` / `KNOWLEDGE_MERGE_PREVIEW` / `KNOWLEDGE_MERGE`;
  tab Kho: ô "Từ loại / nghĩa này", hộp trùng/hỏi nghĩa, hộp gộp có xem trước. Không bao giờ tự gộp.
- Test: `wp2Dedup` (24 unit), `wp2Knowledge` (2 E2E) → **279 unit + 27 DOM + 42 E2E = 348**.
- **WP3 — Quick Capture, trang chi tiết, tìm & lọc** (`docs/phase6/WP3_REPORT.md`): `knowledgeSearch.js` (tìm bỏ dấu theo tiền tố,
  lọc 9 nhóm / trạng thái / mức / nguồn / thẻ / đề / ngày, lọc nhanh, sắp xếp; 1.000 mục < 100 ms); nút "＋ Lưu nhanh" ở header (Enter = lưu,
  đoán loại từ chữ gõ, "Ví dụ của bạn" → `context` own_sentence, gắn phiên); form đủ 10 loại và **giữ thẻ khi sửa** (trước đây bị mất);
  trang chi tiết (các nghĩa khác, nguồn gốc, học tập, liên quan, Đánh dấu đã thuộc / Lưu trữ qua thông điệp mới `KNOWLEDGE_SET_STATUS`
  → mục nhật ký `status_set`); xoá nêu phạm vi (C-12); `settings.hideAiFeatures` (C-08) "Ẩn mọi tính năng AI và gợi ý"; manifest
  `commands["quick-capture"]` không `suggested_key`. DATA_SCHEMA không đổi.
- Test WP3: `wp3Search` (5 unit), `wp3Router` (1 DOM), `wp3Knowledge` (6 E2E, gồm axe) → **284 unit + 28 DOM + 48 E2E = 360**.

### WP4 (Track B) — Knowledge Sync (2026-12-20, nhánh `feature/phase6b-wp4`, vẫn CHƯA phát hành; phiên bản 0.4.0, schema 1.3.0, IndexedDB v3)
Chỉ hoạt động đầy đủ với backend 0.2.0 + DB 0.3.2 (chưa deploy). Với backend 0.1 extension tự lùi về hành vi WP1.2.
- **Nhật ký ôn đồng bộ** (`cloudSync.js`): đẩy `POST /v1/sync/review-log` khi `capabilities.reviewLog` + `apiVersion ≥ 0.2.0`; kéo
  `GET /v1/sync/changes/review-log` khi `reviewLogSync`; lượt ôn của mục cha đã xoá/không có → bỏ (`parent_missing`); phát lại SRS cục bộ.
- **Tự hợp nhất trường dẫn xuất**: ôn đồng thời trên hai máy (chỉ khác `learningStatus`/`mastery`/`updatedAt`) → không tạo xung đột giả;
  sửa nội dung đồng thời vẫn là xung đột cho người dùng chọn.
- **C-12 lan truyền xoá**: mục xoá trên máy khi đồng bộ kiến thức BẬT → lệnh xoá máy chủ (≤ 10: `DELETE` từng khoá; > 10: một
  `POST /v1/privacy/delete-records`); không hồi tố mục xoá khi đồng bộ tắt; lỗi → giữ lệnh, thử lại có giãn cách.
  *Thay đổi kỳ vọng test có chủ ý:* `tests/unit/cloudSync.test.js` "xoá trên máy không bị kéo về lại" nay kiểm máy chủ **cũng** xoá (C-12)
  — không nới assertion nào khác.
- **C-12 thiết bị khác tự xoá theo** (quyết định PO 2026-12-20): bia mộ `knowledge` khi đồng bộ kiến thức BẬT → xoá bản cục bộ + thẻ xung đột +
  nhật ký ôn của mục, không ghi `KNOWLEDGE_DELETED` (không lệnh xoá ngược); giữ bản nếu mục `localOnly` hoặc consent kiến thức tắt; thông báo
  `#cloud-remote-deletes` có nút "Đã hiểu". Ghi chú/câu cần ôn vẫn hỏi như Phase 5. *Thay đổi kỳ vọng test có chủ ý:* `cloudSync` (bia mộ),
  `wp4TrackB` WP4-S2, backend EXT10/EXT11 nay kiểm tự xoá / giữ bản thay cho thẻ hỏi.
- **Kéo kiến thức theo schema client**: gửi `clientSchema=1.3.0` khi kéo/đọc knowledge (backend 0.1 bỏ qua tham số → vẫn an toàn).
- **Xoá kiến thức theo nhóm** (`sessionTracker.js`): `previewKnowledgeFilter` / `deleteKnowledgeByFilter` theo loại (≤ 10) và/hoặc
  khoảng ngày tạo `[from, to)`; bắt buộc ít nhất một điều kiện; một giao dịch, mỗi mục một `KNOWLEDGE_DELETED`, kèm nhật ký ôn.
- **Xoá trên máy chủ theo bộ lọc**: `CloudSync.deleteServerKnowledge` → `POST /v1/privacy/delete-knowledge` (kiểm bộ lọc trước khi gọi mạng;
  không xoá dữ liệu trên máy; máy ra lệnh đánh dấu các mục khớp là "chỉ trên máy này" nên giữ bản; thiết bị khác tự xoá theo).
- **Xuất CSV** (`jsonExport.buildKnowledgeCsv`, contract C-07): UTF-8 BOM, CRLF, RFC 4180, ô bắt đầu bằng `= + - @` tab/CR được thêm `'`,
  enum gốc, một dòng/mục đã xác nhận, không bản nháp/mục bị từ chối; testData theo lựa chọn.
- **Phiên bản thiết bị**: `PATCH /v1/devices/{id}` một lần mỗi phiên bản extension (backend ≥ 0.2.0); thông báo nâng cấp chỉ khi máy chủ
  khuyến nghị bản mới hơn (không chặn đồng bộ).
- **Thông điệp mới (C-09, chỉ trang extension):** `LAC_PRIVACY_DELETE_KNOWLEDGE`, `LAC_EXPORT_CSV`, `LAC_CLOUD_DELETE_SERVER_KNOWLEDGE`.
- **Side panel:** thẻ "Kho kiến thức: xuất CSV & xoá theo nhóm" cuối tab Dữ liệu (form giữ trạng thái khi render lại; hộp xác nhận nêu
  phạm vi: chỉ máy này, hoặc máy chủ + thiết bị khác khi đồng bộ kiến thức bật); thẻ đồng bộ hiện thông báo nâng cấp, lượt ôn/lệnh xoá chờ;
  thông điệp lỗi tiếng Việt cho `db_version_unsupported`, `filter_required`, `invalid_types`, `invalid_range`.
- Test: `wp4TrackB` (9 unit), `wp4Router` (1 DOM), `wp4Data` (1 E2E, 280 px) → **264 unit + 28 DOM + 41 E2E = 333**.

### WP1.2 — Ổn định hoá sau kiểm toán độc lập (2026-12-19, vẫn CHƯA phát hành; phiên bản giữ 0.4.0, schema 1.3.0, IndexedDB v3)
- **IDA-02-002** `db.js` / `authStore.js`: đóng và mở lại kết nối sau `onversionchange` hoặc handle bị đóng bất ngờ (không còn `InvalidStateError` vĩnh viễn).
- **IDA-02-003** `storageService.js` / `authStore.update`: khoá tuần tự cho đọc–sửa–ghi (10/10 cập nhật đồng thời được giữ).
- **IDA-03-001** `flagTestData` lan cờ xuống event/ghi chú/mục ôn/kết quả; gỡ cờ chỉ gỡ phần được gắn vì phiên; `buildBundle` phòng thủ lớp 2.
- **IDA-03-002** `saveManualResult` async + kiểm `testId`/`resultId`/số liệu (`missing_test_id`…); kết quả nhập tay không làm lệch mốc nhận diện
  kết quả thật; kết quả cũ hơn mốc có bằng chứng nộp mạnh → ứng viên chờ xác nhận (đổi đặc tả `resultMatching`).
- **IDA-03-003/004/005** đồng hồ lùi không mất thời gian học; DST 25 giờ + phiên qua nửa đêm; `knowledgeCount` bỏ testData; phiên
  `SUBMIT_PENDING` được kết thúc đúng khi đóng tab / mở đề mới cùng tab.
- **IDA-01-002…006, IDA-02-004…007, IDA-01-001**: route không cần `/` cuối; miền điểm 0..100 và `.incorrect`; `querySelector` an toàn;
  `readTimeLimitMin` rỗng → null; `/tests/analytics/` lỗi/đăng xuất; `scrubSensitive` mở rộng; `ts` ngoài miền không ném `RangeError`;
  `deepMerge` chặn `__proto__`; đọc khi cold start chờ `bootReady`; `study4_dom_probe.js` không chép value nhạy cảm.
- **IDA-05-002 (EOS10)** `SyncPolicy.resyncCutoff` hiệu chỉnh lệch đồng hồ theo `serverTime` của `/v1/me` (bảo thủ khi không đo được);
  bản ghi đã đồng bộ ở thế hệ cũ → `localOnly` (`before_server_deletion`); không xoá dữ liệu local.
- Test: `wp1_2D1` (26), `wp1_2D3` (5) → **255 unit + 27 DOM + 40 E2E = 322**.

### WP1.1 — Remediation (2026-12-19, vẫn CHƯA phát hành; phiên bản giữ 0.4.0)
- **F-02** `reviewLog.js`: `MAX_INTERVAL_DAYS = 3650` (`KnowledgeLimits.maxIntervalDays`, đồng nhất SQL) áp cho good/hard sau phép tính
  số an toàn; vector dài 19/20/25/100/10 000 lượt dùng chung với SQL (`tools/gen-srs-long-vectors.js`).
- **F-04** `jsonExport.importBundle`: từ chối cả file nếu có reviewLog mồ côi (`orphan_review_log`) hoặc lượt test trên mục thật
  (`review_test_data_mismatch`); bỏ qua mục/nhật ký đã có bia mộ máy chủ; nhập lặp lại không nhân bản; cùng reviewId khác nội dung →
  giữ bản trên máy (`reviewLogConflicts`); tính lại `srs`/`learningStatus`/`mastery` bằng `ReviewLog.replay` (giữ `archived`); một giao dịch.
- **F-05** `knowledgeModel.canonicalProvenance`: khoá giá trị null ≡ vắng mặt; `upgrade` chuẩn hoá (idempotent).
- **F-07** `testData` thuộc nội dung lượt ôn (`CONTENT_KEYS`); `replay(…, {parentTestData})` bỏ lượt test cho mục thật;
  `appendReview` truyền cờ của mục cha.
- **F-10** (chỉ test) `tests/helpers/e2e.js`: máy chủ HTTPS dự phòng cục bộ cho study4.com (chứng chỉ tự ký lúc chạy) phục vụ cùng mock
  khi Playwright/Chromium không chặn được request đích của redirect (tái hiện: playwright 1.59.1 + Chrome 147). Không đổi mã extension.
- Test: `tests/unit/wp1_1Remediation.test.js` (14). Tổng: unit 224, DOM 27, E2E 40 = 291.

Schema dữ liệu client **1.3.0**, IndexedDB **v3**. Chỉ kiểm thử cục bộ (unit + DOM + E2E Chromium + tích hợp với stack backend/DB local có
migration 0011). **Không phát hành trước backend 0.2 (WP4)** — xem `../docs/phase6/WP1_COMPATIBILITY_MATRIX.md`. Chưa có UI cho loại mới (WP3).
Chưa kiểm thử trên STUDY4 thật.

### Thêm
- `shared/knowledgeModel.js`: 10 loại (thêm `phrasalVerb`, `idiom`, `insight`) / 9 nhóm hiển thị; `senseKey`; khoá chuẩn hoá N1–N4 (khớp SQL);
  `origin` + `provenance`, `context` (chỉ câu tự soạn), `learningStatus`, `reviewState`; "Chờ bổ sung" dẫn xuất; validate + giới hạn;
  `upgrade` 1.2 → 1.3 (idempotent), `toLegacy`/`mergePulled` (không mất trường 1.3 khi nhận bản chiếu 1.2).
- `shared/reviewLog.js`: nhật ký ôn chỉ-thêm (`graded` / `status_set`), thứ tự toàn phần, trùng/xung đột, kẹp lệch đồng hồ, SRS số nguyên.
- IndexedDB v3: store `knowledgeDrafts`, `rejectedSuggestions` (chỉ trên máy — không xuất, không đồng bộ, không chẩn đoán), `reviewLog`;
  index `byStatus`, `bySession`, `byDue`, `byNormalized`. Migration dữ liệu `0002-knowledge-v13-backfill` (theo lô, chạy tiếp được).
- Đồng bộ: đọc `capabilities` của máy chủ; giữ knowledge 1.3 lại khi máy chủ cũ (`server_schema_outdated`); không kéo knowledge khi
  máy chủ chỉ có phép chiếu 1.2 (`legacy_projection`); chặn `reviewState ≠ confirmed` ở mọi đường đồng bộ và xuất. File xuất có `reviewLog`.

### Test
- `tests/unit/knowledgeV13.test.js` (24); E2E cập nhật v0.3.1 → v0.4.0 (cùng 0.1.0/0.1.1/0.2.0/0.3.0). Tổng: unit 210, DOM 27, E2E 40.

## [0.3.1] — 2026-12-17 · Phase 5B (sửa lỗi QA, giữ nguyên ID và dữ liệu khi cập nhật)

Chỉ sửa extension; backend, database, CORS và secrets **không** đổi. Không đổi quyền, không đổi IndexedDB (vẫn v2), schema dữ liệu client vẫn 1.2.0.
Đã kiểm thử: unit + DOM + E2E Chromium (gồm cập nhật v0.3.0 → v0.3.1 không gỡ cài đặt). **Chưa kiểm thử trên STUDY4 thật.**

### Sửa
- **QA-01** `shared/schemaValidator.js` — `format: date-time` kiểm theo lịch Gregory thay vì tin `Date.parse` (V8 tự "cuộn" ngày):
  từ chối 30/02, 29/02 năm không nhuận (kể cả 2100), 31/04 và mọi ngày 31 của tháng 30 ngày, giờ 24:00, phút/giây > 59, lệch múi giờ > 23:59;
  chấp nhận 29/02 năm nhuận. File nhập có ngày không tồn tại bị từ chối toàn bộ (`schema_invalid`), dữ liệu có sẵn giữ nguyên.
- **QA-02** `background/diagnostics.js` (+ `shared/util.js` `scrubSensitive`, `background/migrations.js`) — lỗi chẩn đoán được làm sạch
  trước khi lưu: email (kể cả `%40`), Bearer/JWT, `access_token`/`refresh_token`/`otp`/`apikey`/`password`=…, khoá `sb_publishable_`/`sb_secret_`,
  URL, số ≥ 5 chữ số (OTP), chuỗi mờ ≥ 32 ký tự; giữ mã lỗi kỹ thuật và UUID. Áp cho `recordError`, `recordIngest`, lỗi migration và
  báo cáo chẩn đoán. Lỗi cũ do v0.3.0 lưu được làm sạch lại ở mỗi lần service worker khởi động (idempotent, chỉ `chrome.storage.local`).

### Test
- `tests/unit/qaV031Regression.test.js` (12), đối chiếu validator nhúng ↔ Ajv date-time chặt (`importValidation.test.js`),
  E2E cập nhật v0.3.0 → v0.3.1 (giữ ID + dữ liệu, làm sạch chẩn đoán cũ).

## [0.3.0] — 2026-12-17 · Phase 5 (Backend, Authentication & Auto Sync)

Chỉ kiểm thử cục bộ (unit + DOM + E2E Chromium + tích hợp với backend/DB thật trên stack cục bộ). **Chưa nối Supabase cloud, chưa kiểm thử trên
STUDY4 thật.** Đồng bộ đám mây mặc định TẮT. Chi tiết: `../docs/phase5/CHANGELOG.md`, `../docs/phase5/SYNC_ARCHITECTURE.md`.

### Thêm
- `authStore.js`, `authClient.js` (OTP email, refresh single-flight), `apiClient.js`, `batchStore.js`, `cloudSync.js`, `syncPolicy.js`.
- IndexedDB v2: kho `syncBatches`, `entitySync`, `conflicts`; "Xoá dữ liệu cục bộ" giữ `entitySync` (không nội dung) để dữ liệu đã xoá không bị kéo về lại.
- Quyền `alarms`; `optional_host_permissions` cho `https://*.supabase.co/*` (+ stack thử nghiệm cục bộ); CSP `connect-src` giới hạn.
- Side panel: thẻ "Đồng bộ đám mây (ENGLISH OS)", thẻ "Cần xử lý xung đột", chip trạng thái đồng bộ (chỉ xanh khi thật sự đã đồng bộ).

### Sửa
- Gửi `syncStatus` và `nextSequence` (bắt buộc theo DATA_SCHEMA); cửa sổ đóng tính cả mốc; bỏ qua kéo về khi không có thay đổi.

## [0.2.0] — 2026-12-16 · Phase 3 (Real-world Integration Testing & QA)

Kiểm thử mức A (unit / mock DOM) và mức B (Chromium + trang STUDY4 giả lập). **Chưa kiểm thử trên STUDY4 thật (mức C)** —
xem `REAL_WORLD_TEST_CHECKLIST.md`. Không thêm quyền, không thêm kết nối mạng, không AI, không backend.
Báo cáo: `PHASE3_PREFLIGHT_REPORT.md`, `PHASE3_ACCEPTANCE_REPORT.md`.

### Thêm
- **Compatibility Engine** (`shared/compatibility.js`): trạng thái trang, họ đề (TOEIC / IELTS L-R-W / khác), layout, mức hỗ trợ
  (Hỗ trợ đầy đủ / một phần / Chưa xác minh / Không áp dụng), danh sách chức năng bật/tắt kèm lý do và selector thiếu.
  Trang chưa xác minh chỉ ghi thời gian; IELTS không dùng cấu trúc hay thang điểm TOEIC. Không suy ra "đang thi" chỉ từ URL.
- Nhận diện lại khi DOM đến muộn và khi điều hướng mềm (SPA). Phiên lưu `compat`.
- **Nâng cấp dữ liệu có phiên bản** (`background/migrations.js`): theo lô, nguyên tử, tiếp tục khi bị ngắt, không xoá/reset.
  Bước `0001-session-compat-backfill`. Lược đồ dữ liệu **1.2.0**.
- Side panel: thẻ mức hỗ trợ; thời gian tách "đo trực tiếp" và "ước tính"; điểm quy đổi hiện "Chưa xác minh";
  Kho kiến thức thêm loại **Ghi chú cá nhân**, đổi tên "Lỗi sai cần ôn tập", đếm theo loại, tìm kiếm, chống trùng tiêu đề;
  tab Dữ liệu thêm **Kiểm tra tính hợp lệ của dữ liệu** và thẻ **Sao lưu & khôi phục**; Cài đặt thêm "Theo dõi & quyền riêng tư"
  (mục "LAC thu thập gì?"), "Thông tin extension", chẩn đoán thu gọn mặc định.
- Selector: `testInfo.examTag` (VERIFIED), `protect.dropdown` (FALLBACK, chỉ dùng để né). `selectorVersion s4-default-2026.12.16.2`.
- Công cụ đo hiệu năng `tools/perf-measure.js`; báo cáo `PERFORMANCE_REPORT.md`, `SECURITY_PRIVACY_REPORT.md`,
  `STUDY4_COMPATIBILITY_MATRIX.md`, `BACKEND_INTEGRATION_CONTRACT.md`, `REAL_WORLD_TEST_CHECKLIST.md`.

### Sửa lỗi
- **P1 — Đặc quyền tin nhắn**: content script không còn gọi được lệnh dành cho side panel (xuất/xoá/đọc tổng quan…). Giới hạn 64 KB cho trạng thái tab.
- **P1 — `Db.write` không nguyên tử** khi một thao tác không hợp lệ nằm giữa danh sách → kiểm tra trước + `abort`.
- **P2 — Mascot** ở màn hình hẹp: thay dạng "ghost" mờ đè nội dung bằng thu nhỏ → tạm ẩn; né thêm dropdown; tôn trọng
  `prefers-reduced-motion`. Trang chữa đề ở độ rộng ≤ 966 px không còn chồng lên vùng mềm.
- **Tài liệu** — INSTALL_GUIDE cũ hướng dẫn "đặt ở thư mục mới rồi Load unpacked lại": sai, vì thư mục mới = ID tiện ích mới = dữ liệu
  trống. Nay hướng dẫn chép đè vào đúng thư mục cũ rồi bấm Tải lại, kèm kiểm tra ID.

### Kiểm thử
- Thêm `compatibility`, `migrations`, `phase3Regression` (unit), `compatibilityPipeline` (DOM), `mascotPlacement`, `updateCompat` (E2E);
  `sidepanelTabs` mở rộng 280/320/360/400/480/600 px sáng/tối. Số liệu: `TEST_REPORT.md`.

## [0.1.1] — 2026-12-16 · Phase 2.1 (Independent Acceptance Review & Hardening)

Bản sửa lỗi sau đợt nghiệm thu độc lập (kết luận CONDITIONAL PASS). Không đổi kiến trúc, không bỏ tính năng,
không thêm quyền. Chi tiết tái hiện / sửa / kiểm chứng: [ACCEPTANCE_FIX_REPORT.md](ACCEPTANCE_FIX_REPORT.md).

### Sửa lỗi
- **P1 — Ghép nhầm kết quả** (`sessionTracker.js`): `EXAM_SUBMITTED`/`COMPLETED` chỉ khi có ý định nộp còn hiệu lực
  (`navigated`, hoặc `dialog_open`/`pending` kèm CẢ cùng tab VÀ referrer trang đề) trong 10 phút. Ý định `canceled`/`unresolved`
  và "cùng tab + cùng testId" không còn là bằng chứng. resultId nhỏ hơn resultId lớn nhất đã biết bị coi là kết quả cũ (heuristic).
  Trường hợp mơ hồ (kể cả nghi tự nộp khi hết giờ) → `RESULT_OBSERVED` + ứng viên (`resultCandidates`, `candidateSessionIds`),
  phiên giữ nguyên trạng thái. Thêm đối soát muộn khi `SUBMIT_NAVIGATION` tới sau trang kết quả, và nút
  **"Đúng, ghép vào phiên này"** trong Review Mode (`LAC_CONFIRM_RESULT_LINK`, origin `user_linked`).
- **P1 — Kiểm tra file nhập JSON** (`jsonExport.js`): kiểm tra TOÀN BỘ theo `DATA_SCHEMA.json` bằng validator nhúng
  (`shared/schemaValidator.js` + `shared/dataSchema.js`, không thư viện ngoài, không mạng). Lược đồ 1.1.0 strict: kiểu,
  bắt buộc, UUID, timestamp (2000–2100), enum, giới hạn số/độ dài/số phần tử, độ sâu ≤ 12, cấm thuộc tính ngoài lược đồ và tên
  khoá nhạy cảm (password/cookie/token/secret/csrf/transcript/explanation/html/`__proto__`…). Giới hạn file 10 MB (đếm byte UTF-8,
  trước khi parse). Phát hiện khoá trùng trong file và event không thuộc phiên nào. Kiểm tra xong mới ghi, ghi trong MỘT transaction
  → file lỗi không làm thay đổi DB. Nhập lại nhiều lần không nhân bản. Settings trong file không được nhập. Side panel gửi nguyên văn file.
- **P2 — Cộng trùng thời gian học** (`views.js`, `timeAccumulator.js`): TimeAccumulator ghi khoảng thời gian tuyệt đối
  (`focusIntervals`, `visibleIntervals`, tối đa 200 khoảng, cờ `intervalsApproximate`). "Hôm nay" tách `sessionSum*` (tổng từng phiên)
  và `unique*` (hợp các khoảng, cắt theo ngày) + `overlap*`. Dữ liệu cũ không có khoảng → `unverifiedLegacy*`, không suy đoán.
  Khoảng thời gian chỉ lưu ở instance, không nhân bản vào từng event.
- **P2 — Phiên mất tín hiệu**: quét khi SW khởi động, khi mở Side Panel (GET_OVERVIEW/GET_TAB_VIEW) và khi nhận event mới
  (tối đa 1 lần/60 giây; không cần quyền `alarms`). Phiên `stale` kết thúc tại tín hiệu cuối (`endedAt = lastSeenAt`).
  Trạng thái tín hiệu `ACTIVE / UNKNOWN / STALE / PAUSED / INTERRUPTED / COMPLETED` hiển thị ở side panel.
  Tạm dừng theo dõi → `endReason: tracking_paused`.
- **P2 — Xoá dữ liệu & outbox**: thêm `dataEpoch` (thế hệ dữ liệu). Content script gắn epoch vào mọi event và outbox;
  service worker kiểm tra epoch BÊN TRONG mutex và bỏ event/outbox cũ (`dropped`, đếm ở chẩn đoán `droppedStaleEpoch`).
  `clearAll` tăng epoch trước, không còn dùng `local.clear()` (settings không "chớp" về mặc định → không phát `PAGE_LEFT` giả).
  Content script nhận epoch mới → bỏ event đang chờ, xoá outbox, bắt đầu instance mới (`navType: after_clear`).
### Sửa lỗi Side Panel (P1, phát hiện khi kiểm thử v0.1.0 trên Chrome thực tế)
- **Chuyển tab không ẩn nội dung tab cũ** (`sidepanel.css`, `sidepanel.js`): `.view { display: grid }` ghi đè thuộc tính HTML
  `hidden`, nên cả 4 section (Hiện tại, Kho kiến thức, Dữ liệu, Cài đặt) cùng hiển thị dù thanh tab đổi trạng thái active.
  Sửa: thêm `[hidden] { display: none !important; }`. Gom trạng thái tab vào `applyView()` (một nguồn sự thật `S.view`), gọi
  đồng bộ khi bấm tab và ở MỌI lần `render()`. Nhờ vậy làm mới nền cũng không làm hiện lại tab đã ẩn.
- **Kho kiến thức rỗng sau khi chuyển tab**: lỗi lộ ra sau khi sửa CSS. Danh sách kiến thức chỉ được tải khi side panel mở sẵn ở tab
  đó, nên chuyển sang tab này thấy "Kho kiến thức (0)" cho tới lần làm mới 15 giây. Sửa: tải lại danh sách khi chuyển sang tab.
- Thẻ **"Phiên gần đây"** (lịch sử phiên + trạng thái tín hiệu) chuyển từ tab Hiện tại sang tab **Dữ liệu**, theo yêu cầu của người dùng.
  Hiện tại chỉ còn phiên đang học / Exam Mode / Review Mode và thẻ "Hôm nay". Ngoài việc chuyển chỗ, nội dung và chức năng không đổi.
  Bản nháp ghi chú vẫn được giữ khi chuyển tab.

### UI/UX
- **Nút điều khiển Floating LAC Mascot — hover riêng từng nút** (`mascotHost.js`, chỉ CSS): nút thu gọn/mở rộng (–) và nút ẩn (×)
  luôn hiển thị với opacity 0.15. Chỉ nút đang được hover trực tiếp hoặc có `:focus-visible` mới lên opacity 1; nút còn lại giữ 0.15.
  Bỏ hover nhóm (`.wrap:hover .tools` / `:focus-within`): hover hay focus thân mascot không làm nút nào sáng. Chuyển đổi
  `opacity 200ms ease-in-out`. Vị trí, kích thước, màu, chức năng của nút và toàn bộ thiết kế/hoạt ảnh mascot giữ nguyên.

- Lỗi phát hiện thêm: `DATA_SCHEMA` 1.0.0 không chấp nhận `source: "manual_entry"` mà code ghi khi nhập kết quả tay → đã bổ sung.

### Bàn giao & kiểm thử
- Hai gói: `lac-copilot-v0.1.1-install.zip` (bản cài) và `lac-copilot-v0.1.1-source.zip` (mã nguồn + `package.json` +
  `package-lock.json` + toàn bộ test, fixtures, trình sinh fixture, công cụ). Hướng dẫn: [TESTING.md](TESTING.md).
- `playwright` 1.63.0 vào devDependencies (khoá phiên bản), `.nvmrc`, script `test:fast`.
- Test mới: `resultMatching` (11), `importValidation` (12), `timeAndLiveness` (10), `dom/clearData` (5), `e2e/hardening` (4),
  `e2e/mascotControls` (2), `e2e/sidepanelTabs` (10). Tổng: 112 unit + 20 mock DOM + 26 E2E.
- Phiên bản: extension 0.1.1, schema dữ liệu 1.1.0 (tương thích ngược khi nhập file 1.0.0).

## [0.1.0] — 2026-12-16

Bản đầu tiên của LAC AI Copilot (Phase 2). Chỉ lưu cục bộ, chưa có backend, chưa có AI API.

### Thêm mới
- Chrome Extension Manifest V3, cài bằng Load unpacked. Quyền: `storage`, `sidePanel`. Content script giới hạn ở `study4.com/tests/*`.
- **PageDetector + SelectorRegistry**: route theo thứ tự cụ thể → tổng quát, kết hợp URL với DOM marker, selector dự phòng, `selectorVersion`, health check.
- **SessionTracker**: phiên UUID, phân biệt phiên mới / reload / back-forward / bfcache / khôi phục bài / nhiều tab / gián đoạn / hoàn thành. Không gộp phiên chỉ vì cùng testId.
- **SubmitWatcher**: SUBMIT_INTENT → dialog → hủy / điều hướng. `EXAM_SUBMITTED` chỉ được xác nhận khi có trang kết quả mới hợp lệ. Mở lại kết quả cũ → `RESULT_VIEWED`.
- **TimeAccumulator**: wall clock, thời gian hiển thị, tương tác, audio, idle, ước tính tập trung, suspended.
- **EventQueue + outbox**: event có `eventId`/`sequence`/`globalSeq`/`schemaVersion`/`selectorVersion`/`syncStatus`; chống mất khi service worker bị dừng; chống trùng.
- **SyncEngine interface**: adapter, retry + backoff + jitter, idempotency, dead-letter, khôi phục inflight. v0.1 dùng adapter `local-only`.
- **ResultParser / ReviewDetector**: đúng / sai / bỏ trống / đã làm, 3 loại độ chính xác, thống kê theo tag, trạng thái câu. Dữ liệu thiếu = `null` + `fieldStatus`. TẮT mặc định.
- **Side Panel** tiếng Việt: Exam Mode, Review Mode (câu cần ôn, phân loại lỗi, ghi chú, nhập kết quả tay), Kho kiến thức (6 loại + mức thành thạo 0–5), Dữ liệu (xem / xuất / nhập / xoá / đánh dấu testData), Cài đặt (đồng ý, tạm dừng, sáng/tối, mascot, khoảng lặng, chẩn đoán).
- **Mascot LAC** trong Shadow DOM đóng: trích từ baseline V3.6 (chỉ đọc), 6 trạng thái, kéo thả, thu gọn, ẩn, né vùng bảo vệ, nép mép khi màn hình hẹp. Exam Mode không có hoạt ảnh lặp, không âm thanh.
- **JSON Export / Import** (`lac-copilot-export`, schema 1.0.0) + `DATA_SCHEMA.json`.
- **Diagnostics**: số lần SW khởi động, lỗi (đã che URL/số), thống kê hàng đợi, kiểm tra selector.
- `resultId 39997781` (khảo sát Phase 1) tự động được gắn `testData`.
- **STUDY4_DOM_PROBE_V1.1.js** (privacy hardened): mặc định chỉ xuất cấu trúc, che số, không xuất text / giá trị input / URL / hồ sơ.
- Bộ kiểm thử: 78 unit + 15 mock DOM + 10 E2E (Chromium thật, trang STUDY4 giả lập).

### Bảo mật
- CSP `connect-src 'none'` cho trang extension. Router chỉ nhận tin nhắn từ chính extension.
- Không đọc cookie / token / mật khẩu / hidden input / nội dung phím / nội dung câu hỏi và đáp án.

### Chưa làm (xem KNOWN_LIMITATIONS.md)
- Kiểm thử trên STUDY4 thật; layout toeic-v2; trang kết quả Full Test; đồng bộ với backend; AI Assist.
