# Phase 6C / WP5 — Smart Review Engine · Báo cáo phát triển

> **Gói G1 trong tài liệu này đã được thay thế (2026-12-22, Phase 6C Final Remediation):** gói đề xuất hiện hành là **0011 … 0017**, DB **0.3.6**; runbook duy nhất:
> [`WP1_G1_MIGRATION_PLAN.md`](WP1_G1_MIGRATION_PLAN.md). G1 Remote vẫn **NO-GO**. Số liệu bên dưới là ảnh chụp tại thời điểm viết.

> **Trạng thái: WP5 — Development Complete (Local) — Independent QA Pending.**
> Chỉ chạy trên máy cục bộ với **dữ liệu tổng hợp**. Không có migration remote, không deploy, không đổi secret, không G1/G2/G3/G4.
> Đồng bộ nhật ký ôn giữa nhiều thiết bị **chỉ** được kiểm trên stack backend cục bộ — **chưa** nghiệm thu trên cloud.

## 1. Nhánh, checkpoint, liên kết

| Mục | Giá trị |
|---|---|
| Nhánh | `feature/phase6c-wp5-smart-review` (tạo từ `feature/phase6b-integration` @ `c598cb0`) |
| Baseline (mã 6B) | `f66781f24918705e4eac8c1aa1e7bb5ab550ad23`; handoff `0aeb35f`; ghi nhận Q1 `c598cb0` |
| Checkpoint mã + test WP5 | `24061cf3a023486454ecf47080006e0ab220a9aa` (regression đầy đủ chạy trên đúng SHA này — xem `WP5_TEST_REPORT.md`) |
| GitHub | https://github.com/khanh3m/english-os/tree/feature/phase6c-wp5-smart-review |
| So sánh với baseline | https://github.com/khanh3m/english-os/compare/feature/phase6b-integration...feature/phase6c-wp5-smart-review |

Các commit (nhỏ, theo nhóm chức năng, đã push sau mỗi nhóm):

| Commit | Nội dung |
|---|---|
| `8075bb4` | Pre-flight: bằng chứng regression baseline (948/948) trên `c598cb0` — `docs/phase6/wp5-evidence/` |
| `256e205` | WP5.1/5.2: `reviewEngine.js` (lịch theo ngày, phân nhóm, hàng đợi), `reviewService.js`, ghi lượt ôn idempotent theo `reviewId` |
| `b08bcb6` | WP5.3–5.6: tab "Ôn tập" (flashcard, điền từ, sửa lỗi, ghép từ, ôn hỗn hợp), E2E + ảnh |
| `4ec117c` | WP5.7/5.8: sửa hội tụ lịch ôn khi đồng hồ lệch (WP5-F01), backend EXT13, test adversarial |
| `24061cf` | Script dữ liệu demo tổng hợp + test nhập qua đường Nhập thật |
| (commit tài liệu) | 5 tài liệu WP5, CHANGELOG, CLAUDE.md, kế hoạch, ảnh, gói cài |

## 2. Đã đọc / xác minh trước khi làm (pre-flight)

- Working tree sạch tại `c598cb0`; checkpoint `f66781f` là tổ tiên; V3.6 SHA-256 `6f6f8724…ae89` khớp (trước và sau WP5).
- Đã đọc: `CLAUDE.md`, tài liệu 6A (`PHASE6_*`), `WPUX_V2_REPORT.md` + prototype `frontend/prototype6/proto.js` (§3.9 Smart Review),
  WP1–WP4, `PHASE6B_INTEGRATION_REPORT.md`, `ADR-0006_REVIEW_LOG.md`, `PHASE6B_BACKLOG.md`, `PHASE6B_FINDING_CLOSURE_MATRIX.md`.
- Schema dữ liệu client 1.3.0, IndexedDB v3, `shared/reviewLog.js` (SRS 3 mức again/hard/good, phát lại xác định), contract đồng bộ
  nhật ký ôn của WP4 (`POST /v1/sync/review-log`, `GET /v1/sync/changes/review-log`).
- Regression baseline: **948/948 đạt, 0 skip** (extension 307 + 29 + 51; DB 391 pgTAP + 82 Node; backend 81; edge smoke 7).

**Tái sử dụng, không thiết kế lại:** thuật toán SRS, trạng thái học tập, nhật ký ôn chỉ-thêm, thứ tự phát lại, kẹp đồng hồ lệch (máy chủ),
đồng bộ nhật ký ôn, bia mộ C-12, consent — đều giữ nguyên. WP5 chỉ thêm tầng **lập lịch theo ngày + hàng đợi + giao diện ôn**.

## 3. Chức năng đã hoàn thành

### WP5.1 — SRS (lịch ôn)
- `extension/src/shared/reviewEngine.js` (hàm thuần, chạy cả trong service worker, side panel và Node):
  - Lịch **từ nhật ký ôn** (phát lại `ReviewLog.replay`), không tin trường `srs` lưu kèm (test S7).
  - Ranh giới ngày theo **nửa đêm giờ máy** (`dayStart`), đúng với DST (ngày 23 h / 25 h) và 29/02 (test E1 chạy tiến trình con
    `TZ=America/New_York`).
  - Nhóm: **Quá hạn** (trước hôm nay), **Đến hạn hôm nay**, **Mới**, **Cần củng cố** (lần cuối "Chưa nhớ"/"Hơi nhớ" hoặc từng quên và
    chưa nhớ liên tiếp 2 lần), **Đã vững** (dẫn xuất `mastered` của WP1 hoặc đánh dấu thủ công), **Chưa đến hạn** (ôn sớm).
  - Ưu tiên: quá hạn → đến hạn hôm nay (mục từng sai trước: again > hard > có lapses) → mới (≤ 5/phiên) → ôn sớm (chỉ khi người dùng chọn).
  - **Không phạt khi bỏ học**: nghỉ nhiều ngày không làm đổi ease/interval/lapses; mục quá hạn chỉ được xếp lên đầu (test E3).
  - Đồng hồ lệch: lượt ôn có thời điểm > hiện tại + 5 phút (đồng hồ hỏng, chưa đồng bộ) → không giấu mục, lịch tính từ hiện tại, đánh dấu
    `clockAnomaly` và hiện một dòng giải thích ở Tiến độ (test E6, A6).
  - Ba mức phản hồi đã thống nhất: **Chưa nhớ / Hơi nhớ / Nhớ rồi** (again/hard/good). **Không đổi thuật toán SRS hay trạng thái.**
- Hoàn thành một lượt ôn → ghi nhật ký + cập nhật `srs`/`learningStatus`/`mastery` trong **một giao dịch** (`SessionTracker.appendReview`).

### WP5.2 — Review Queue
- `ReviewService.overview/start/cards/record` (service worker) + 4 thông điệp `LAC_REVIEW_*` (chỉ chấp nhận từ trang của extension).
- Lọc theo **nhóm loại kiến thức** (9 nhóm, trừ "Nhận xét") và **nguồn** (tự nhập / gợi ý theo luật / nhập từ tệp).
- **Không** vào hàng đợi: mục đã xoá, bản nháp (`knowledgeDrafts`), gợi ý bị từ chối (`rejectedSuggestions`), mục dữ liệu kiểm thử
  (`testData`), mục lưu trữ, "Nhận xét" (insight), mục "Chờ bổ sung" (thiếu trường ôn — được đếm và có nút "Xem trong Kho").
- Kho trống → thông báo + nút "＋ Lưu nhanh một mục"; **không tạo nhiệm vụ giả** (E2E E0).
- `reviewId` do **giao diện sinh và lưu trước khi gửi** → bấm liên tục, tải lại hoặc đóng side panel giữa phiên không tạo hai lượt; cùng
  `reviewId` khác nội dung → `review_id_conflict` (không ghi đè). Giới hạn 10.000 lượt/mục giữ nguyên (S4).

### WP5.3 — Flashcard
- Mặt trước (từ/cụm/lỗi sai, kèm `senseKey` nếu có), mặt sau (nghĩa, từ loại, ví dụ **của người dùng**, ghi chú). Thẻ không có mặt sau
  → không tạo thẻ.
- Lật bằng chuột hoặc **Phím cách / Enter**; chấm **1 / 2 / 3**; nút chấm bị khoá trước khi lật.

### WP5.4 — Điền từ còn thiếu
- Chỉ dùng **câu ví dụ người dùng tự viết** (`context` own_sentence/user_typed hoặc `fields.example`) có chứa đúng một lần thuật ngữ và có
  chữ trước/sau; thuật ngữ có `sb/sth`, `/`, `…` bị bỏ qua. Thiếu ngữ cảnh → **không có thẻ**, không bịa câu.
- Nhập đáp án + Enter; so khớp nhất quán (`normAnswer`: NFKC, bỏ dấu, chữ thường, dấu nháy/gạch cong, dấu câu ở hai đầu; chấp nhận
  dạng biến đổi của từ đơn theo gốc). Sai → hiện đáp án + cả câu của người dùng; ghi "Chưa nhớ".
- Mục chưa đến hạn chỉ vào khi bấm "Ôn sớm" và luôn có nhãn "Ôn sớm — thẻ này chưa đến hạn."
- Không sao chép câu hỏi STUDY4 (không có nguồn nội dung nào từ STUDY4).

### WP5.5 — Sửa lỗi sai
- Mục "Lỗi thường gặp" có **câu sai + câu đúng** (hai ô tuỳ chọn mới trong form, schema 1.3.0 đã cho phép) → chọn 1 trong 2 (phím 1/2);
  chỉ có mô tả + cách khắc phục → dạng **nhớ lại** (xem cách sửa rồi tự kiểm, phím 1/2).
- Sai → hiện cách viết đúng + **giải thích lấy từ nội dung đã lưu** (cách khắc phục / mô tả / ghi chú); "Thử lại" chỉ để luyện —
  **lượt đầu quyết định điểm**, thử lại không ghi thêm (E2E E5).
- Không suy luận điểm yếu từ metadata phiên STUDY4.

### WP5.6 — Ghép từ và nghĩa
- 2–4 cặp từ/cụm/phrasal verb/idiom ↔ nghĩa; xáo ổn định theo phiên; loại trùng thuật ngữ **và** trùng nghĩa (sau chuẩn hoá) để không
  có hai đáp án đúng; hiển thị `senseKey` khi một từ có nhiều nghĩa. < 2 mục phù hợp → chế độ báo "chưa có thẻ".
- Ghép sai trước rồi đúng → "Chưa nhớ"; đúng ngay → "Nhớ rồi"; mỗi mục đúng một lượt.
- **"Nghe và đoán từ"**: vẫn là **concept** (thẻ "Concept — chưa hoạt động", nút vô hiệu). Không AI voice, không TTS, không gọi mạng.

### Ôn hỗn hợp 5 phút
- Tối đa 10 thẻ: lỗi sai → Sửa lỗi; từ vựng có câu → xen kẽ Điền từ / Flashcard; còn lại Flashcard.

### WP5.7 — Review Progress (trong tab "Ôn tập")
- Lượt ôn hôm nay (số mục), mục đến hạn, đã vững, cần củng cố; lịch sử 6 tuần (bảng); lịch ôn 7 ngày tới; bảng theo nhóm kiến thức.
- **Không** phần trăm năng lực, **không** quy đổi TOEIC. Nhận xét xu hướng chỉ khi có **≥ 3 tuần có lượt ôn và ≥ 20 lượt**, và chỉ mô tả
  số lượt ôn ("nhiều hơn/ít hơn tuần trước"); trước ngưỡng: "LAC cần thêm dữ liệu để nhận xét nhé…".
- Dữ liệu kiểm thử và lượt ôn của mục đã xoá không được tính.

### WP5.8 — Ngoại tuyến / đa thiết bị
- Ôn hoàn toàn cục bộ (IndexedDB) → ôn được khi mất mạng; side panel ghi rõ "Đang ngoại tuyến — bạn vẫn ôn được…" (E2E E8).
- Đồng bộ dùng nguyên đường WP4 (nhật ký ôn chỉ-thêm + consent "đồng bộ kiến thức"). Không có kênh mới, không gửi bản nháp / mục bị từ chối.
- **Sửa WP5-F01**: lượt ôn do chính máy ghi (chưa có `effectiveAt`) nay nhận `effectiveAt`/`clockSkew` máy chủ gán khi kéo về rồi phát lại
  SRS → hai thiết bị (một máy đồng hồ nhanh 2 ngày) có **cùng** SRS và **cùng** hàng đợi ôn (backend EXT13).
- Kiểm trên stack local: hai thiết bị ôn cùng mục khi ngoại tuyến, gửi lại `reviewId`, đồng ý tắt → bật (lượt ôn lúc tắt được gửi sau, không
  mất), xoá giữa lúc ôn (bia mộ thắng, không hồi sinh, không lượt mồ côi), tệp phiên bị sửa tay.

## 4. Giao diện (UI/UX)

- Tab mới **"Ôn tập"** nằm giữa "Kho kiến thức" và "Dữ liệu" (thứ tự giống prototype: Kho → Ôn). Bố cục: thẻ "Ôn 5 phút với LAC" (tóm tắt,
  nhóm, 6 chế độ) + thẻ "Tiến độ ôn tập".
- Giọng điệu nhẹ nhàng, không đếm giờ, không điểm số; dừng lúc nào cũng được ("Tạm dừng (đã lưu)"), phiên dở được giữ trong ngày (≤ 12 giờ).
- Mascot LAC giữ nhận diện, chỉ dùng trạng thái có sẵn: đúng/xong → `celebrate` (một lần, ~1,6 s), sai → `thinking` + lời động viên
  ("Không sao đâu…"), sau khi xong → `relax` + **câu nhắc nghỉ nguyên văn**:
  "Nghỉ một chút, uống ngụm nước ăn miếng bánh và nghe 1 bản nhạc rồi quay lại nhé !!!" (E2E so từng ký tự).
  Không có animation lặp liên tục; `prefers-reduced-motion` được tôn trọng (bộ điều khiển mascot sẵn có + CSS).
- Không có trạng thái nhóm "trách móc": khi hết thẻ đến hạn → "Hôm nay nghỉ cũng được, kho kiến thức vẫn ở đây chờ bạn."
- Trạng thái: loading, empty, error (nút "Thử lại"), offline, completed (tổng kết + "Lần ôn tới sớm nhất").
- Bàn phím: Phím cách/Enter lật, 1/2/3 chấm, 1/2 chọn ở Sửa lỗi, Enter ở Điền từ; focus được đặt lại sau mỗi lần vẽ.
- Sáng/tối; 280/400/600 px không tràn ngang, nút chấm không bị che (E2E E9); axe-core WCAG 2.1 A/AA **0 vi phạm** ở tổng quan + bộ lọc,
  flashcard đã lật, điền từ, sửa lỗi, ghép từ — sáng và tối (E10, thất bại nếu thiếu axe).
- **Không** gán Alt+Shift+L hay phím tắt toàn cục mới (chưa kiểm xung đột trên máy thật).
- Q1 phạm vi giao diện 6A giữ nguyên: ôn tương tác chỉ ở side panel; **web V3.7 không đổi** (chỉ đọc).

Ảnh giao diện thật (Chromium + extension thật, dữ liệu tổng hợp): `docs/phase6/wp5/` — `home-{280,400,600}-{light,dark}.png`,
`flash-*`, `match-*`, `cloze-400-{light,dark}.png`, `fix-choice-400-light.png`, `empty-400-light.png`.

## 5. Quyết định kỹ thuật

| # | Quyết định | Lý do |
|---|---|---|
| D1 | Engine thuần `reviewEngine.js` dùng chung SW/side panel/Node | Test xác định, không phụ thuộc DOM; side panel chỉ hiển thị |
| D2 | Side panel **không ghi IndexedDB**; mọi ghi qua `REVIEW_RECORD` trong mutex `exclusive` của SW | Giữ một luồng ghi như các tính năng trước |
| D3 | `reviewId` sinh ở giao diện, lưu vào `chrome.storage.local` (`lac.reviewSession`: chỉ mã định danh, loại thẻ, điểm — không nội dung học) **trước** khi gửi | Chống ghi trùng khi bấm liên tục / tải lại / mất phản hồi |
| D4 | Lượt đầu quyết định điểm; "Thử lại" không ghi | Nhật ký phản ánh trí nhớ thật, không bị thổi phồng |
| D5 | Ôn sớm chỉ khi người dùng bấm "Ôn sớm" (prototype tự thêm thẻ khi ít thẻ) | Phân biệt rõ đến hạn và ôn sớm theo brief |
| D6 | Ranh giới ngày = nửa đêm giờ máy | Khớp cảm nhận "hôm nay" của người học; DST đã test |
| D7 | Không thêm migration, không đổi backend | Engine dùng dữ liệu 1.3.0 sẵn có → **không ảnh hưởng kế hoạch G1** (0011/0012/0013) và G2 |
| D8 | Sửa `cloudSync._applyPulledReviewLog` nhận `effectiveAt` máy chủ cho lượt của chính máy | Đúng thiết kế ADR-0006/`ReviewLog.merge` ("bản có effectiveAt của máy chủ thắng"); chỉ trường máy chủ gán, không đổi nội dung |
| D9 | Phiên ôn hỏng/bị sửa tay trong `chrome.storage` → bỏ phiên | Không bao giờ kẹt ở trạng thái "chờ gửi" sai |

## 6. Điểm khác với PRD / prototype WP-UX V2

| Prototype / kế hoạch | WP5 | Ghi chú |
|---|---|---|
| Tab riêng "Tiến độ" | Tiến độ nằm trong tab "Ôn tập" | Side panel 280 px không đủ chỗ cho 6–7 tab; 5 tab vẫn vừa |
| Luyện tự thêm thẻ chưa đến hạn khi ít thẻ | Chỉ khi người dùng bấm "Ôn sớm" | Brief: phân biệt đến hạn / ôn sớm |
| Nhãn "Dừng (đã lưu)" | "Tạm dừng (đã lưu)" + nút "Tiếp tục" / "Bỏ phiên" | Có tạm dừng/tiếp tục thật |
| Mascot oops/cheer/curious | Ánh xạ sang `thinking`/`celebrate` có sẵn | Không vẽ thêm trạng thái mascot |
| `GET /v1/knowledge/progress`, `/due` (PHASE6_IMPLEMENTATION_PLAN, dòng WP5) | **Chưa làm** | Cần backend 0.2.x + G2; trang web đọc tiến độ thuộc WP8. Xem WP5-F07 |
| Ghép từ dạng thẻ chọn | Hai cột nút (từ ↔ nghĩa) | Dùng được bằng bàn phím (Tab + Enter) |

## 7. Ảnh hưởng tới phát hành và các cổng

- Phiên bản giữ **0.4.0** (chưa phát hành), schema 1.3.0, IndexedDB v3 — không đổi.
- **Không** có migration mới → kế hoạch G1 (0011 + 0012 + 0013) không đổi. **Không** đổi mã backend (chỉ thêm test EXT13) → G2 không đổi.
- Thứ tự phát hành bắt buộc giữ nguyên: DB 0.3 → backend 0.2 → extension 0.4.0.
- HTML V3.7 **không đổi**; V3.6 SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89` khớp.

## 8. Chưa làm / ngoài phạm vi

Xem `WP5_KNOWN_LIMITATIONS.md` và `WP5_FINDING_REGISTRY.md`. Tóm tắt: "Nghe và đoán từ" (concept), API tiến độ phía máy chủ (WP8),
nghiệm thu đa thiết bị trên cloud (WP7, cần G1–G3), BL-01/BL-07/BL-08 vẫn mở, phím tắt toàn cục chưa gán.

## 9. Đề xuất WP6 (chưa bắt đầu — chờ PO)

WP6 — **Session Learning Summary** (theo kế hoạch 6A): sau một phiên luyện đề, hiện chấm thông báo nhẹ + đếm số mục kiến thức đã lưu trong
phiên và nút "Ôn ngay những mục này" (dùng lại `ReviewService.start` với bộ lọc theo phiên — cần thêm một bộ lọc `sessionId`, không đổi
dữ liệu). Chỉ thống kê mô tả, không suy luận điểm yếu; kiểm danh sách cụm từ cấm. Ước lượng 1,5 đơn vị; phụ thuộc WP3 (đã xong).
Trước WP6 nên quyết WP5-F02 (ôn sớm có tăng khoảng ôn hay không).
