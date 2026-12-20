# WP1.2 · Trích kết quả local tại 4c8db4c

Tên ca và thời lượng từ runner. pgTAP gộp theo file. Đã bỏ log dịch vụ, dữ liệu request và thông tin kết nối. Xem [báo cáo](WP1_2_CODEX_QA_REPORT.md) để hiểu các giới hạn.

## fast

```text
✔ mặc định: chưa cấu hình / chưa đăng nhập / chưa đồng ý → không có yêu cầu mạng nào, event giữ pending (53.565453ms)
✔ DB-009: HEARTBEAT không bao giờ được gửi, giữ nguyên pending (không failed/dead) (17.503251ms)
✔ cửa sổ đồng bộ: lịch sử trên máy trước khi bật đồng bộ chỉ gửi khi người dùng chọn "đưa cả lịch sử" (17.692174ms)
✔ mất phản hồi sau khi máy chủ commit → gửi lại CÙNG batchId + cùng payload, máy chủ phát lại biên nhận, không nhân đôi (12.739369ms)
✔ service worker khởi động lại giữa chừng → lô đã ghi được gửi lại với cùng batchId (12.077096ms)
✔ kích hoạt đồng thời → một lượt, một lô (không gửi trùng bản ghi) (9.495241ms)
✔ batch_id_conflict → không phát lại mù: bỏ lô, gửi lại với batchId mới (15.400404ms)
✔ 413 → chia đôi lô rồi gửi tiếp; giới hạn đo theo byte UTF-8 (10.930525ms)
✔ 503 + Retry-After: lô chờ ≥ Retry-After, không tính là lỗi vĩnh viễn; quá 20 lần → dead nhưng KHÔNG xoá (64.175998ms)
✔ backoff: 30 s ×2 có jitter, trần 6 giờ (0.587662ms)
✔ chuyển tài khoản: dữ liệu và lô của A không bao giờ được gửi bằng tài khoản B; A đăng nhập lại → gửi tiếp cùng batchId (18.860166ms)
✔ làm mới token single-flight: nhiều yêu cầu đồng thời → 1 lần gọi /token; refresh bị từ chối → cần đăng nhập lại (3.317859ms)
✔ đăng xuất: dừng đồng bộ, xoá token, GIỮ dữ liệu cục bộ; trạng thái không chứa token (2.930148ms)
✔ thiết bị bị thu hồi: dừng, giữ dữ liệu, không tự thử lại (4.775157ms)
✔ đồng ý bị thu hồi ở thiết bị khác → dừng ngay, không gửi (5.213173ms)
✔ kiến thức: gửi kèm revision; sửa ở máy khác → máy này (chưa sửa) nhận bản mới; cả hai cùng sửa → xung đột, không LWW (45.016232ms)
✔ tiết kiệm lượt gọi: changeCursor không đổi → bỏ qua kéo về; thay đổi từ máy khác → kéo lại (29.534617ms)
✔ xoá trên máy không bị kéo về lại; "Xoá dữ liệu cục bộ" giữ sổ entitySync (không nội dung) (9.94136ms)
✔ bia mộ: bản ghi bị xoá trên máy chủ → hỏi người dùng (không tự xoá trên máy) (8.943683ms)
✔ EOS10: xoá toàn bộ trên máy chủ (từ thiết bị khác) → bỏ lô cũ, chặn dữ liệu trước mốc xoá, xác nhận SAU khi xử lý (16.67063ms)
✔ xuất đám mây: phân trang, tiếp tục sau gián đoạn, đủ dữ liệu (6.550261ms)
✔ cấu hình: từ chối khoá bí mật / service-role và địa chỉ lạ (1.046531ms)
✔ mỗi kết quả có đủ trường: pageState, confidence, selectorVersion, capabilities, missingRequired, verificationStatus, evidence (191.492756ms)
✔ ánh xạ trạng thái trang (mock fixtures) (236.660104ms)
✔ TOEIC layout mặc định → SUPPORTED + VERIFIED, mọi khả năng bật (trừ điểm quy đổi) (33.639317ms)
✔ TEST_INFO: loại đề đọc từ nhãn span.tag.gray (selector testInfo.examTag) (15.01782ms)
✔ IELTS (biến thể mock) → UNVERIFIED, KHÔNG áp dụng cấu trúc/điểm TOEIC, vẫn đo thời gian (81.702723ms)
✔ đề không rõ loại trên layout mặc định → LIMITED_SUPPORT/PARTIAL; tắt đọc số liệu kết quả (62.608004ms)
✔ loại đề khác (vd HSK) → OTHER/UNVERIFIED; tiêu đề vừa TOEIC vừa IELTS → UNKNOWN (không đoán) (13.304107ms)
✔ toeic-v2: chỉ URL (chưa thấy #toeic-test-root) → UNKNOWN, KHÔNG coi là đang làm bài (7.436882ms)
✔ URL trang làm bài nhưng DOM chưa có (render chậm / không có doc) → UNKNOWN (6.672845ms)
✔ selector bị đổi tên/thiếu → tắt đúng khả năng liên quan, phần còn lại vẫn chạy (graceful degradation) (22.412337ms)
✔ route không hợp lệ / trang không phải STUDY4 → UNKNOWN / NOT_APPLICABLE (0.406901ms)
✔ summary() và can(): bản rút gọn để lưu; thiếu compat (dữ liệu v0.1.x) → giữ hành vi cũ (11.622563ms)
✔ classifyStoredSession: suy ra phân loại cho phiên v0.1.x (dùng cho migration) (0.245018ms)
✔ bản xuất v0.1.1 (dữ liệu phong phú) hợp lệ theo cả validator nhúng và Ajv; nhập thành công (227.173471ms)
✔ P1 tái hiện: data.sessions là chuỗi → bị từ chối (schema_invalid), không ném TypeError, DB giữ nguyên (7.137983ms)
✔ JSON hỏng / không phải object / sai định dạng / sai phiên bản lớn (5.913425ms)
✔ file quá lớn (> 10 MB) bị từ chối TRƯỚC khi parse (21.517064ms)
✔ sai kiểu / thiếu trường bắt buộc / UUID sai / timestamp sai / enum sai / vượt giới hạn số (84.508505ms)
✔ thuộc tính ngoài lược đồ và khoá nhạy cảm bị từ chối (không nhập dữ liệu không được phép) (42.017031ms)
✔ payload lồng quá sâu (> 12 cấp) bị từ chối (5.96334ms)
✔ khoá trùng trong cùng một file → duplicate_id; event không thuộc phiên nào → orphan_event (23.988343ms)
✔ nhập lại nhiều lần không nhân bản dữ liệu; globalSeq vẫn duy nhất (15.408285ms)
✔ nhập là NGUYÊN TỬ: lỗi ghi giữa chừng (vi phạm unique index) → huỷ toàn bộ, DB giữ nguyên (3.289968ms)
✔ settings trong file KHÔNG được nhập; bản xuất v0.1.0 (schema 1.0.0) vẫn nhập được (7.256611ms)
✔ validator nhúng và Ajv cho cùng kết luận trên 400 biến thể ngẫu nhiên của bản xuất (538.769984ms)
✔ v0.3.1 QA-01: validator nhúng và Ajv (date-time chặt, độc lập) cùng kết luận cho ngày không tồn tại / năm nhuận (70.4722ms)
✔ KM1: chuẩn hoá N1–N4 khớp bảng vector dùng chung với SQL (0011) (1.73348ms)
✔ KM2: 10 loại lưu trữ thuộc 9 nhóm hiển thị; paraphrase thuộc nhóm Từ vựng, không đổi enum (0.890556ms)
✔ KM3: "Chờ bổ sung" dẫn xuất từ nội dung (khoá chuẩn 1.3 + khoá form cũ); insight không ôn; archived ưu tiên cao nhất (0.390275ms)
✔ KM4: validate — context/provenance/origin/reviewState/giới hạn/khoá nhạy cảm (1.001723ms)
✔ KM5: upgrade 1.2 → 1.3 chỉ bổ sung mặc định, idempotent; mastery ≥ 4 → reviewing (0.378017ms)
✔ KM6: chiếu 1.2 (toLegacy) bỏ trường 1.3; loại mới → null; mergePulled không mất trường 1.3 khi máy chủ trả hình dạng 1.2 (0.776855ms)
✔ RL1: bảng giá trị SRS (vector dùng chung với SQL) — số nguyên, xác định (2.112048ms)
✔ RL2: đa thiết bị — mọi hoán vị thứ tự nhận (120) cho CÙNG kết quả; cả hai lượt song song đều được tính (2.089684ms)
✔ RL3: timestamp bằng nhau → thứ tự toàn phần (installId, clientSeq, reviewId), không ngẫu nhiên (0.327471ms)
✔ RL4: lệch đồng hồ — tương lai > 5 phút bị kẹp + cờ; quá khứ xa vẫn hợp lệ; đồng hồ chạy lùi trên cùng máy không đảo thứ tự (0.494742ms)
✔ RL5: trùng sự kiện → bỏ qua; cùng reviewId khác nội dung → xung đột, KHÔNG ghi đè, kết quả xác định (0.219119ms)
✔ RL6: đặt trạng thái thủ công là một mục nhật ký; lượt chấm sau thắng, trừ archived (0.196255ms)
✔ KT1: nhiều nghĩa của cùng thuật ngữ — "address" (n) và (v) cùng tồn tại; cùng nghĩa bị chặn; khác loại được lưu; không tự gộp (23.848842ms)
✔ KT2: sửa bằng form cũ (chỉ biết 7 loại + khoá form cũ) KHÔNG làm mất trường 1.3; origin bất biến; provenance.editedByUser (2.687411ms)
✔ KT3: lưu đủ 10 loại (kể cả phrasalVerb/idiom/insight); loại lạ, origin ai, context sai bị từ chối (7.500651ms)
✔ KT4: ôn tập — mục "Chờ bổ sung"/insight không ôn được; nhật ký chỉ-thêm cập nhật srs/learningStatus; xoá mục xoá nhật ký (5.980691ms)
✔ MIG1: IndexedDB v2 → v3 + migration 0002 — giữ 100% mục (500, tổng hợp), mặc định đúng, chạy lại không đổi gì, store mới trống (106.653465ms)
✔ MIG2: migration 0002 bị ngắt giữa chừng → chạy tiếp từ con trỏ, không ghi dở, kết quả như chạy một lần (17.908682ms)
✔ PRIV1: bản nháp / gợi ý bị từ chối không vào file xuất, không vào chẩn đoán; file có draft bị từ chối khi nhập; xoá cục bộ xoá cả hai store (3.991878ms)
✔ PRIV2: chính sách đồng bộ chặn reviewState ≠ confirmed ở lớp 1, kể cả khi bản ghi lọt vào store knowledge (0.525258ms)
✔ PRIV3: nhập file 1.2 (v0.3.1) → mục được nâng 1.3; nhập lại không nhân bản; nhật ký ôn trong file được nhập chỉ-thêm và srs tính lại (11.076074ms)
✔ SYNC1: máy chủ cũ (DB < 0011, không có capabilities) → GIỮ knowledge 1.3 trên máy (không mất trường), ghi chú vẫn đồng bộ; máy chủ nâng cấp → gửi đủ trường (17.601872ms)
✔ SYNC2: DB 0011 + backend cũ (knowledgePull legacy) → client 1.3 KHÔNG kéo knowledge (tránh chèn bản thiếu origin thật) (5.4731ms)
✔ SYNC3: hai máy 1.3 — máy B nhận mục đủ trường 1.3; B sửa (chưa sửa ở A) → A nhận, giữ srs của A; mục đã xoá ở A không bị kéo về lại (29.728131ms)
✔ v0.1.0 → v0.2.0 (cùng IndexedDB, không gỡ cài đặt): chỉ BỔ SUNG compat, không xoá/không đổi dữ liệu cũ (35.959457ms)
✔ v0.1.1 → v0.2.0: phiên TOEIC → SUPPORTED, phiên IELTS → UNVERIFIED; chạy lại không đổi gì (idempotent) (21.079257ms)
✔ bị NGẮT giữa chừng (service worker dừng sau 1 lô) → lần khởi động sau chạy TIẾP từ con trỏ, không trùng, không sót (11.439168ms)
✔ lỗi giữa một lô → lô đó KHÔNG được ghi (all-or-nothing), lastError được ghi, lần sau thử lại thành công (8.470215ms)
✔ IndexedDB không mở được (lỗi khởi tạo storage) → run() trả về lỗi, KHÔNG ném, KHÔNG xoá gì (2.069555ms)
✔ summary() cho Diagnostics: chỉ id bước + số đếm, không chứa dữ liệu người dùng (2.370055ms)
✔ Db.write nguyên tử: op không hợp lệ hoặc bản ghi thiếu khoá ở GIỮA danh sách → không ghi gì (regression v0.2.0) (1.927712ms)
✔ nhiều bài cùng testId ở 2 tab: tab A nộp → chỉ phiên A COMPLETED; phiên B (cùng đề) giữ nguyên ACTIVE (50.604554ms)
✔ nhiều bài cùng testId: kết quả mở ở tab KHÁC cả hai (không referrer) → không ghép vào phiên nào (6.133129ms)
✔ trình duyệt bị ngắt ĐANG nộp (SW + Chrome khởi động lại), mở kết quả sau đó ở tab mới → không tự hoàn thành (3.935212ms)
✔ reload trang kết quả đã ghép → RESULT_VIEWED, không tạo lượt nộp thứ hai, phiên vẫn 1 kết quả (7.092279ms)
✔ chỉ có thao tác bấm Nộp bài (chưa có trang kết quả) → phiên SUBMIT_PENDING, KHÔNG COMPLETED (3.881372ms)
✔ testData: chỉ resultId 39997781 được gắn; kết quả sau đó (39997782, 50000014) KHÔNG phải dữ liệu kiểm thử (8.238538ms)
✔ điểm quy đổi: kết quả không bao giờ có điểm TOEIC/IELTS suy ra (selector UNVERIFIED → null) (547.774241ms)
✔ kho kiến thức: đủ danh mục Từ vựng / Ngữ pháp / Paraphrase / Lỗi sai cần ôn tập / Ghi chú cá nhân (1.225648ms)
✔ kho kiến thức: chống trùng (cùng loại + cùng tiêu đề, không phân biệt hoa thường/khoảng trắng/dấu câu cuối); sửa mục cũ vẫn được (17.888562ms)
✔ kho kiến thức: tiêu đề cho Paraphrase / Lỗi sai / Ghi chú cá nhân; mục không tiêu đề không bị chặn trùng (4.374411ms)
✔ kho kiến thức: lưu bền qua khởi động lại service worker; xoá thì mất thật, không tự khôi phục (5.04377ms)
✔ probe v1.1 trên exam-practice (textSamples=false): không rò rỉ (106.408237ms)
✔ probe v1.1 trên exam-practice (textSamples=true): không rò rỉ (48.217084ms)
✔ probe v1.1 trên exam-full (textSamples=false): không rò rỉ (61.341589ms)
✔ probe v1.1 trên exam-full (textSamples=true): không rò rỉ (55.657374ms)
✔ probe v1.1 trên result-practice (textSamples=false): không rò rỉ (37.679989ms)
✔ probe v1.1 trên result-practice (textSamples=true): không rò rỉ (37.926468ms)
✔ probe v1.1 trên review-practice (textSamples=false): không rò rỉ (39.536614ms)
✔ probe v1.1 trên review-practice (textSamples=true): không rò rỉ (27.619227ms)
✔ probe v1.1 trên test-info (textSamples=false): không rò rỉ (16.046759ms)
✔ probe v1.1 trên test-info (textSamples=true): không rò rỉ (16.947811ms)
✔ probe v1.1: kiểm tra selector khớp với trang làm bài mock (38.0346ms)
✔ probe v1.1: danh sách selector đồng bộ với selectors.json (cùng selector chính) (2.864927ms)
✔ QA-01 tái hiện trên v0.3.0: Date.parse của V8 chấp nhận các ngày không tồn tại (lý do không được dựa vào nó) (1.382754ms)
✔ QA-01 date-time: từ chối 30/02, 29/02 năm không nhuận, 31/04 và các ngày 31 của tháng 30 ngày (1.032258ms)
✔ QA-01 date-time: từ chối 24:00, phút/giây ngoài phạm vi, giây nhuận và lệch múi giờ không hợp lệ (hợp đồng RFC 3339 như toISOString) (0.276705ms)
✔ QA-01 date-time: chấp nhận 29/02 năm nhuận và mọi dạng hợp lệ mà extension tự sinh (2.921602ms)
✔ QA-01 nhập JSON: date-time không tồn tại → schema_invalid, dữ liệu có sẵn giữ nguyên từng byte; 29/02 năm nhuận → nhập được (78.423051ms)
✔ QA-02 tái hiện: scrub của v0.3.0 (chỉ URL + số dài) để lọt email và token (0.868052ms)
✔ QA-02 Diagnostics.scrub: che email, JWT, access/refresh token, OTP, khoá Supabase; idempotent (5.045087ms)
✔ QA-02 Diagnostics.scrub giữ thông tin kỹ thuật cần thiết (2.158958ms)
✔ QA-02 recordError + recordIngest: không lưu email/token/OTP vào chrome.storage.local, vẫn lưu mã lỗi (6.652769ms)
✔ QA-02 dữ liệu chẩn đoán CŨ (do v0.3.0 ghi) được làm sạch khi service worker khởi động — không cần migration IndexedDB (1.367602ms)
✔ QA-02 lỗi migration lưu vào meta và báo cáo chẩn đoán đều đã làm sạch (2.583005ms)
✔ Bàn giao Phase 5B: sample-import-39997781.json = dữ liệu tổng hợp 2 phiên / 7 sự kiện / 1 kết quả, mọi bản ghi testData=true (6.030014ms)
✔ EventQueue.validate: thiếu trường bắt buộc → lỗi (15.267961ms)
✔ SyncEngine (local-only mặc định): không gửi gì ra ngoài, event giữ trạng thái pending (35.254384ms)
✔ SyncEngine + adapter giả: ack, retry có backoff, idempotency, dead-letter, khôi phục inflight (24.987316ms)
✔ SyncEngine: backoff tăng theo cấp số nhân, có trần (0.661172ms)
✔ EventQueue.prune: chỉ xoá event ĐÃ đồng bộ cũ; event chưa đồng bộ không bao giờ bị xoá (5.695563ms)
✔ JSON Export hợp lệ theo DATA_SCHEMA.json; tùy chọn loại trừ testData (160.165711ms)
✔ Import: chống trùng theo id, gán lại globalSeq, gắn testData cho resultId 39997781 (14.242804ms)
✔ Mẫu import cho result 39997781 (tests/fixtures/sample-import-39997781.json) hợp lệ và được gắn testData (141.74479ms)
✔ StorageService: settings mặc định an toàn (chưa đồng ý, tính năng thu thập tắt, aiAssist không bật được) (0.771317ms)
✔ StorageService.clearAll: xoá dữ liệu học tập + outbox, giữ settings khi được yêu cầu (5.31981ms)
✔ Views: overview "hôm nay" không tính testData; tab view chế độ review có danh sách câu cần ôn (5.44001ms)
✔ Diagnostics.scrub che URL và số dài trong thông báo lỗi (2.088253ms)
✔ P1 tái hiện: phiên ACTIVE + intent CANCELED + resultId cũ chưa biết, cùng tab/testId, navigate → KHÔNG COMPLETED (50.298546ms)
✔ matchResult trực tiếp: canceled + same_tab → decision candidate, confidence low (không phải medium) (0.634742ms)
✔ chỉ cùng tab + cùng testId, không có ý định nộp → ứng viên no_submit_intent, phiên giữ nguyên (7.358607ms)
✔ nghi tự nộp khi hết giờ (chưa xác minh): ghi lý do possible_timeout_autosubmit, KHÔNG tự xác nhận (9.152869ms)
✔ intent UNRESOLVED (reload khi đang chờ nộp) → không là bằng chứng hoàn thành (6.055974ms)
✔ intent NAVIGATED nhưng đã quá 10 phút → ứng viên submit_intent_expired (12.819849ms)
✔ dialog_open + cùng tab + referrer trang đề (race: SUBMIT_NAVIGATION chưa tới) → COMPLETED (3.428923ms)
✔ dialog_open + chỉ cùng tab (không referrer) → chưa đủ; SUBMIT_NAVIGATION đến muộn → đối soát xác nhận (3.923935ms)
✔ rào chắn: resultId nhỏ hơn resultId lớn nhất đã biết → không tự ghép dù có intent navigated; chỉ thành ứng viên (6.375453ms)
✔ người dùng xác nhận liên kết → COMPLETED (user_linked); không cho xác nhận lần 2 / sai đề / phiên đã xong (8.561392ms)
✔ luồng nộp chuẩn (intent → dialog → navigation → kết quả) vẫn là high + không tạo lượt làm bài phụ (2.846861ms)
✔ manifest: MV3 hợp lệ, phiên bản 0.4.0, mọi file tham chiếu tồn tại (3.738317ms)
✔ manifest: quyền tối thiểu, phạm vi URL giới hạn, CSP chỉ cho phép máy chủ đồng bộ (v0.3.0) (0.96011ms)
✔ mã nguồn: chỉ authClient/apiClient gọi mạng; không đọc cookie/localStorage, không eval (12.890265ms)
✔ token chỉ nằm trong IndexedDB riêng của service worker (không ở chrome.storage mà content script đọc được) (1.101272ms)
✔ content script: không đọc phím người dùng gõ, không đọc giá trị input (trừ time_limit), không dùng innerHTML để đọc (3.723996ms)
✔ keydown chỉ được dùng như tín hiệu "có tương tác" (không đọc nội dung phím) (0.522033ms)
✔ side panel: chỉ dựng DOM bằng textContent (không innerHTML với dữ liệu) (1.010415ms)
✔ ảnh LAC trong extension được trích từ đúng baseline V3.6 (sha256 ghi trong lacArt.js) (0.401102ms)
✔ baseline ENGLISH OS V3.6 không bị chỉnh sửa (sha256 khớp) (1.258668ms)
✔ không có tài nguyên âm thanh trong extension (4.614582ms)
✔ phiên mới: UUID riêng, sequence tăng dần, event có đủ trường §4.6 (46.035932ms)
✔ KHÔNG gộp hai phiên cùng testId cách nhau < 30 phút (điều hướng mới) (3.629583ms)
✔ reload cùng tab + cùng examKey → tiếp tục phiên (RELOAD), reloadCount++ (2.610827ms)
✔ reload ở TAB KHÁC → phiên mới (3.264396ms)
✔ reload với examKey khác (Part khác) → phiên mới (4.632368ms)
✔ trang mở ra đã có đáp án → phiên mới RESTORED_STATE + linkCandidates, không gộp (2.731928ms)
✔ nút Khôi phục STUDY4 → ghi linkCandidates tới phiên bị gián đoạn, không gộp (4.60057ms)
✔ nhiều tab cùng mở một đề → hai phiên song song, đánh dấu concurrentWith hai chiều (3.222934ms)
✔ submit → hủy hộp xác nhận: không ghi EXAM_SUBMITTED, phiên quay về ACTIVE (4.699759ms)
✔ submit → điều hướng → trang kết quả mới cùng tab: EXAM_SUBMITTED (high) + phiên COMPLETED (11.981706ms)
✔ mở lại kết quả cũ (resultId đã biết) → RESULT_VIEWED, không phải bài nộp mới (12.163781ms)
✔ trang kết quả do reload / back_forward → không phải bằng chứng nộp bài (2.442503ms)
✔ kết quả mới ở tab khác, không có referrer → RESULT_OBSERVED (không đủ bằng chứng) (2.535142ms)
✔ kết quả trùng lặp: gửi lại cùng event → duplicates; cùng resultId → 1 bản ghi kết quả (3.258497ms)
✔ phiên COMPLETED không bao giờ được tiếp tục (reload trang đề sau khi nộp → phiên mới) (4.895072ms)
✔ bfcache: cùng instance quay lại → tiếp tục; nếu phiên đã COMPLETED → phiên mới (5.944657ms)
✔ toeic-v2: chỉ tạo phiên VISIT, examStarted = null (không giả định đã bắt đầu thi) (2.39303ms)
✔ resultId 39997781 (dữ liệu khảo sát Phase 1) → gắn testData cho phiên, kết quả và event (3.171357ms)
✔ event không hợp lệ bị từ chối, không làm hỏng cả lô (1.801823ms)
✔ event đến lệch thứ tự trong một lô được sắp theo localSeq (2.983114ms)
✔ sweep: ACTIVE mất tín hiệu > 5 phút → INTERRUPTED stale; heartbeat sau đó đánh thức lại (3.252259ms)
✔ SUBMIT_PENDING quá 15 phút không có kết quả → INTERRUPTED submit_unconfirmed, intent unresolved (1.307972ms)
✔ đóng tab → phiên INTERRUPTED tab_closed (2.466599ms)
✔ đánh dấu / bỏ đánh dấu câu hỏi cập nhật markedQuestions và markedCount (2.452859ms)
✔ service worker khởi động lại (instance tracker mới trên cùng DB) → tiếp tục đúng phiên + sequence (7.367301ms)
✔ hành động người dùng: ghi chú, câu cần ôn, kiến thức, nhập kết quả tay, cờ testData (16.651817ms)
✔ kiến thức không có phiên → gắn vào phiên PERSONAL duy nhất (2.705688ms)
✔ util: parseIntSafe nghiêm ngặt, parse %, tỉ lệ, thời lượng, tiêu đề (3.25804ms)
✔ util: mutex tuần tự hoá thao tác bất đồng bộ (22.467ms)
✔ SelectorRegistry: selector đầu không khớp → dùng fallback; selector hỏng không làm sập (113.834908ms)
✔ selectorConfig.js khớp extension/config/selectors.json (0.705459ms)
✔ PageDetector: nhận diện đúng các loại trang fixture (418.987692ms)
✔ PageDetector: route ambiguity — REVIEW trước RESULT, analytics trước list, exam trước testInfo (112.391818ms)
✔ PageDetector: trang đăng nhập / 404 KHÔNG BAO GIỜ là trang làm bài hay kết quả (20.822412ms)
✔ PageDetector: layout toeic-v2 → EXAM_V2, examStarted = null (không suy ra từ URL) (5.462108ms)
✔ PageDetector: thiếu selector bắt buộc → degraded/UNKNOWN, không sập (32.620359ms)
✔ PageDetector: tên đề chứa "500" không bị coi là trang lỗi (14.096318ms)
✔ ResultParser: tách đúng/sai/bỏ trống/đã làm + các loại độ chính xác, không quy đổi điểm TOEIC (19.80217ms)
✔ ResultParser: thiếu dữ liệu → null + missing (không dùng 0) (5.389799ms)
✔ ResultParser: bảng tag chỉ có nhãn + số liệu + số thứ tự câu, KHÔNG có đáp án/link (16.440466ms)
✔ ReviewDetector: trạng thái câu từ class điều hướng, không đọc transcript/giải thích (14.00504ms)
✔ TimeAccumulator: tách wall/visible/hidden/interaction/audio/idle; bất biến visible = focused + idle (0.73929ms)
✔ TimeAccumulator: không mặc định "không click 2 phút là không học" — nghe audio không bị tính idle (0.192099ms)
✔ TimeAccumulator: khoảng trống bất thường (máy ngủ) → suspended, không tính vào thời gian hiển thị (0.172118ms)
✔ LacAnimationController: Exam Mode không có chuyển động lặp, giới hạn tần suất, không âm thanh (0.66627ms)
✔ LacArt: SVG lấy từ baseline có đủ 6 trạng thái CSS, không có handler inline (0.244827ms)
✔ HEARTBEAT luôn bị loại (DB-009) — kể cả khi bật lịch sử (2.008074ms)
✔ cửa sổ theo tài khoản + loại đồng ý; biên đóng tính cả mốc đóng (0.382334ms)
✔ mốc xoá máy chủ (EOS10) chặn cả khi đã biết trên máy chủ và khi bật lịch sử (0.189785ms)
✔ bản ghi đã có trên máy chủ của chính tài khoản → sửa tiếp vẫn được gửi (0.249194ms)
✔ phiên ACTIVE chỉ gửi khi đứng yên ≥ 10 phút; trường chỉ-trên-máy không gửi (0.35944ms)
✔ event lên đường truyền: syncStatus cố định "pending", idempotencyKey = eventId, bỏ sổ sách đồng bộ (0.332669ms)
✔ băm chuẩn tắc không phụ thuộc thứ tự khoá; đóng gói lô theo số mục và byte (6.647948ms)
✔ TimeAccumulator: tổng các khoảng tuyệt đối = estimatedFocusedMs / visibleMs (mô phỏng ngẫu nhiên) (25.689536ms)
✔ TimeAccumulator: vượt maxIntervals → gộp khe nhỏ nhất, cờ intervalsApproximate, không vượt giới hạn (0.649625ms)
✔ TimeAccumulator.union / total: hợp khoảng chồng lấn, cắt theo ngày (0.927412ms)
✔ P2 tái hiện: hai tab học song song 1 giờ, chồng nhau 30 phút → không trùng lặp = 1g30, tổng từng phiên = 2g (117.644737ms)
✔ dữ liệu cũ (v0.1.0, không có khoảng thời gian) → báo riêng unverifiedLegacy, không suy đoán trùng lặp (6.265313ms)
✔ cleanTime: bỏ khoá lạ, số âm và khoảng hỏng trong snapshot thời gian từ content script (0.969945ms)
✔ P2 tái hiện: Chrome đóng đột ngột, 3 giờ sau sweep → INTERRUPTED stale, endedAt = tín hiệu cuối (không cộng giờ ảo) (5.164957ms)
✔ liveness: ACTIVE ≤ 90s · UNKNOWN (chậm) · STALE · PAUSED · INTERRUPTED · COMPLETED (2.970188ms)
✔ PAGE_LEFT do tạm dừng theo dõi → endReason tracking_paused (PAUSED), không phải rời trang (2.15197ms)
✔ dữ liệu không mất khi SW/Chrome dừng đột ngột: sweep ở lần khởi động sau giữ nguyên thời gian & tiến độ (28.186004ms)
✔ R02-1: vector dài dùng chung với SQL — 19/20/25/100/10 000 lượt good + chuỗi good/hard/again hỗn hợp; kẹp ≤ 3650 (113.318739ms)
✔ R02-2: bất biến trên 3 000 chuỗi giả ngẫu nhiên (≤ 400 lượt) — interval ∈ [1, 3650], dueAt ≤ năm 2100 + 3650 ngày, Date hợp lệ (754.728391ms)
✔ R02-3: dấu thời gian ngoài [2000, 2100] bị từ chối (entryError) và không bao giờ được phát lại (1.397868ms)
✔ R04-1 (PROBE-E4): nhập bundle có reviewLog MỒ CÔI → từ chối cả file (orphan_review_log), DB giữ nguyên (29.478895ms)
✔ R04-2 (PROBE-E4): 5 lượt good → learningStatus/mastery/srs khớp ReviewLog.replay (mastered, level 5, 50 ngày) (4.768406ms)
✔ R04-3: nhập lặp lại → không nhân bản; xung đột cùng reviewId khác nội dung → GIỮ bản trên máy, báo reviewLogConflicts (5.387577ms)
✔ R04-4: bia mộ — mục máy chủ đã xoá (entitySync serverDeleted) không được nhập lại, kể cả lượt ôn của nó (2.788816ms)
✔ R04-5: giữ trạng thái đặt tay hợp lệ — status_set "archived" trong nhật ký thắng; archived không kèm status_set cũng được giữ (4.15754ms)
✔ R04-6: mục không có lượt ôn nào → srs = null, mastery/learningStatus giữ nguyên (không bịa trạng thái) (2.279862ms)
✔ R05-1: provenance dạng chuẩn — null ≡ không gửi; upgrade idempotent; mục có khoá null được nâng lại (0.625439ms)
✔ R07-1: testData là NỘI DUNG — cùng reviewId khác testData (false→true và true→false) là xung đột, không âm thầm bỏ cờ (0.208222ms)
✔ R07-2: lượt ôn testData không ảnh hưởng SRS/trạng thái của mục THẬT; mục test dùng mọi lượt (0.20637ms)
✔ R07-3: appendReview kế thừa testData của mục; xuất → nhập giữ cờ; lượt test gắn vào mục thật bị từ chối khi nhập (10.985437ms)
✔ PG-1: canary trong knowledgeDrafts / rejectedSuggestions không lọt vào file xuất (1.633692ms)
✔ IDA-02-002: sau onversionchange (ngữ cảnh khác xoá/nâng cấp DB) kết nối được đóng và mở lại, ghi tiếp không kẹt InvalidStateError (13.968155ms)
✔ IDA-02-002: handle bị đóng bất ngờ (onversionchange gọi trực tiếp) → thao tác kế tiếp tự mở lại, không lỗi vĩnh viễn (2.622355ms)
✔ IDA-02-002: AuthStore cũng mở lại sau onversionchange và update() tuần tự theo khoá (4.467576ms)
✔ IDA-02-003: 10 lỗi chẩn đoán ghi đồng thời đều được lưu; updateSettings đồng thời không ghi đè nhau (4.282627ms)
✔ IDA-02-003: setTabState đồng thời cùng tab gộp đủ các trường; lỗi một lần cập nhật không chặn lần sau (0.882425ms)
✔ IDA-02-004: scrubSensitive che email Unicode, giá trị có khoảng trắng trong ngoặc, x-api-key, cookie, set-cookie, csrf (2.993753ms)
✔ IDA-02-005: EventQueue.build với ts hữu hạn nhưng ngoài miền (1e16, -1, 1e20) không ném RangeError, dùng giờ hiện tại (1.524137ms)
✔ IDA-02-006: deepMerge bỏ qua __proto__/constructor/prototype từ JSON không tin cậy (0.155033ms)
✔ IDA-02-007: GET_TAB_VIEW / GET_OVERVIEW / LIST_KNOWLEDGE chờ bootReady (phần cục bộ của boot) trước khi đọc (0.473471ms)
✔ IDA-03-001: flagTestData(true) lan cờ tới event/ghi chú/mục ôn/kết quả; bản xuất không gồm dữ liệu thử nghiệm nhập lại được (21.190285ms)
✔ IDA-03-001: gỡ cờ chỉ gỡ bản ghi con được gắn vì phiên; kết quả testData vì lý do khác giữ nguyên (5.096159ms)
✔ IDA-03-001 (phòng thủ lớp 2): dữ liệu cũ đã lệch (phiên testData, event con chưa gắn cờ) vẫn xuất ra file nhất quán (4.137179ms)
✔ IDA-03-002: saveManualResult kiểm tra resultId và testId — không bao giờ ghi Result có testId null (2.539812ms)
✔ IDA-03-002: kết quả nhập tay số lớn không chặn bài nộp thật; kết quả cũ hơn mốc thật có bằng chứng mạnh → ứng viên (3.321435ms)
✔ IDA-01-003: saveManualResult từ chối số liệu mâu thuẫn; manualSummary phân biệt MISSING / UNDEFINED, không bao giờ > 100% (0.591909ms)
✔ IDA-01-003: parseTagStats — class lạ (.incorrect) không bị coi là bỏ trống; câu không class vẫn là unanswered (56.650486ms)
✔ IDA-03-003: đồng hồ lùi 10 phút không làm mất 3 phút học và không kéo lệch mốc tương tác (0.831658ms)
✔ IDA-03-004: phiên 23:45→00:30 được tính là phiên hôm nay; knowledgeCount không gồm testData (3.596558ms)
✔ IDA-03-004: ngày lùi giờ DST (25 giờ) tính đủ phiên 23:15–23:45 (TZ=America/New_York) (90.479909ms)
✔ IDA-03-005: đóng tab khi phiên SUBMIT_PENDING → instance kết thúc, phiên INTERRUPTED, ý định nộp UNRESOLVED (2.923968ms)
✔ IDA-03-005: mở đề mới trên CÙNG tab khi phiên cũ SUBMIT_PENDING → phiên cũ bị gián đoạn, không có 2 phiên mở trên 1 tab (2.222426ms)
✔ IDA-01-002: route nhận diện đúng cả khi URL không có "/" cuối; không khớp nhầm tiền tố (1.440542ms)
✔ IDA-01-006: /tests/analytics/ có dấu hiệu lỗi 404 → ERROR; đăng xuất → AUTH; bình thường → ANALYTICS (51.004732ms)
✔ IDA-01-004: partLabelFor với id lạ (chứa ký tự CSS) trả null, không ném SyntaxError (11.087151ms)
✔ IDA-01-005: readTimeLimitMin — value rỗng / thiếu / âm → null; "120" → 120; "0" → 0 (45.73958ms)
✔ IDA-01-001: study4_dom_probe.js không chép value của input ẩn / mật khẩu / email / csrf / token (39.173425ms)
✔ D3-1: resyncCutoff hiệu chỉnh lệch đồng hồ (nhanh / chậm), cộng sai số khứ hồi theo hướng an toàn (5.660921ms)
✔ D3-2: không đo được lệch (máy chủ cũ không có serverTime, khứ hồi > 60 s, dữ liệu mâu thuẫn) → bảo thủ: mốc = giờ máy (0.254812ms)
✔ D3-3 (IDA-05-002): thiết bị nhanh 15 phút — event tạo TRƯỚC mốc xoá không quay lại máy chủ; event tạo SAU mốc vẫn được gửi (54.934631ms)
✔ D3-4: máy chủ cũ không trả serverTime → bảo thủ: mọi bản ghi đang có chỉ còn trên máy (không xoá); dữ liệu tạo SAU khi xác nhận vẫn gửi (9.001259ms)
✔ D3-5: kiến thức đã lên máy chủ ở thế hệ cũ → entitySync localOnly (before_server_deletion), không gửi lại kể cả khi sửa; mục mới vẫn gửi (23.15313ms)
ℹ tests 255
ℹ suites 0
ℹ pass 255
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 10493.501392
✔ tin nhắn EVENTS gửi TRƯỚC khi xoá nhưng tới SW SAU khi xoá → bị bỏ (dropped), không tái xuất hiện (1052.66894ms)
✔ PAGE_ENTERED đang bay đúng lúc xoá (race enqueue/flush ↔ clearAll) → không tạo lại phiên từ trước khi xoá (874.101421ms)
✔ outbox ghi trước khi xoá (có PAGE_ENTERED) bị ghi lại muộn + SW khởi động lại → không nhập lại dữ liệu cũ (2255.778702ms)
✔ xoá dữ liệu: settings giữ nguyên, không phát PAGE_LEFT giả, dataEpoch tăng và content script nhận epoch mới (982.601355ms)
✔ P2 stale: mở Side Panel (GET_OVERVIEW / GET_TAB_VIEW) tự quét phiên mất tín hiệu — không phụ thuộc alarms (v0.3.0 dùng alarms chỉ cho đồng bộ) (685.770138ms)
✔ TOEIC mock: phiên lưu compat SUPPORTED; tab state có pageState + capabilities cho side panel (544.555411ms)
✔ IELTS (biến thể mock): chỉ đo thời gian, KHÔNG đếm câu/đánh dấu, KHÔNG ghi từng câu trả lời (486.472438ms)
✔ IELTS trang kết quả: bật tính năng thử nghiệm cũng KHÔNG đọc số liệu (không áp cấu trúc TOEIC) (477.748496ms)
✔ DOM hiển thị CHẬM: lúc đầu UNKNOWN (không theo dõi), khi form xuất hiện → nhận diện lại và bắt đầu phiên (2200.823571ms)
✔ DOM không bao giờ xuất hiện → dừng thử lại sau 5 lần, không tạo phiên (2036.65658ms)
✔ chuyển trang mềm (History API, không tải lại) → kết thúc instance cũ (PAGE_LEFT soft_navigation), nhận diện trang mới (740.015814ms)
✔ bảo mật router v0.2.0: content script CHỈ gửi được HELLO/EVENTS/TAB_STATE/OPEN_SIDE_PANEL/PING (132.37913ms)
✔ chưa đồng ý theo dõi → không lưu bất kỳ dữ liệu học tập nào; mascot vẫn hiện (450.288119ms)
✔ trang làm bài: chọn đáp án, đổi Part, đánh dấu câu → event + tiến độ (không lưu lựa chọn) (734.126647ms)
✔ nộp bài rồi HỦY hộp xác nhận → SUBMIT_INTENT + SUBMIT_CANCELED, không có EXAM_SUBMITTED (2260.85639ms)
✔ nộp bài → điều hướng → trang kết quả mới cùng tab → EXAM_SUBMITTED, phiên COMPLETED (953.558683ms)
✔ bật tính năng thử nghiệm thu thập kết quả → tóm tắt kết quả + tag, không có đáp án/lời giải (515.401844ms)
✔ reload trang làm bài (cùng tab) → tiếp tục đúng phiên; mở ở tab thứ 2 → phiên song song (655.264795ms)
✔ nút Khôi phục của STUDY4 (gán checked bằng JS, không phát change) → đếm lại tiến độ (1547.222098ms)
✔ trang đăng nhập / 404 / thiếu selector: không tạo phiên làm bài, không lỗi trang (527.774948ms)
✔ toeic-v2: phiên VISIT chỉ ghi thời gian, examStarted = null (235.097284ms)
✔ service worker bị dừng: event nằm trong outbox, SW khởi động lại tự gom → không mất, không trùng (2331.146604ms)
✔ tạm dừng theo dõi → dừng ghi; bật lại → instance mới (resume_after_pause) (1279.385907ms)
✔ đóng tab → phiên INTERRUPTED; side panel nhận dữ liệu qua GET_TAB_VIEW / GET_OVERVIEW (600.737411ms)
✔ bảo mật router: trang web lạ không gửi được lệnh; content script không gọi được lệnh dành cho side panel (399.918377ms)
✔ xuất, xem và xóa dữ liệu cục bộ (415.927238ms)
✔ QUÉT RÒ RỈ: sau toàn bộ luồng (cả tính năng thử nghiệm bật), không có chuỗi SECRET_* nào trong dữ liệu LAC (2048.790612ms)
ℹ tests 27
ℹ suites 0
ℹ pass 27
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 43446.51373
```

## dbtest

```text
✔ 010_schema.test.sql: 30/30 ok
✔ 020_rls_ownership.test.sql: 42/42 ok
✔ 030_learning_data.test.sql: 32/32 ok
✔ 040_time_analytics.test.sql: 26/26 ok
✔ 050_privacy_deletion.test.sql: 30/30 ok
✔ 060_phase5_support.test.sql: 48/48 ok
✔ 070_knowledge_v2.test.sql: 64/64 ok
✔ 080_wp1_1_remediation.test.sql: 50/50 ok
✔ 090_wp1_2.test.sql: 35/35 ok
pgTAP: 357 pass, 0 fail, 0 skip / 357 planned trong 9 file.
✔ I: bản xuất schema 1.0.0 (v0.1.0 legacy) — mọi bản ghi được nhận, không mục nào bị từ chối, số lượng khớp (96.591956ms)
✔ I: bản xuất schema 1.1.0 (v0.1.1) — mọi bản ghi được nhận, không mục nào bị từ chối, số lượng khớp (49.702945ms)
✔ I: bản xuất schema 1.2.0 (v0.2.0, sinh bằng mã extension) — mọi bản ghi được nhận, không mục nào bị từ chối, số lượng khớp (81.793101ms)
✔ I: dữ liệu khảo sát 39997781 giữ cờ testData; HEARTBEAT không có trong taxonomy được lưu (106.066208ms)
✔ I: trường loại trừ có chủ đích (tabIds, lastTabId, tabId/navType của instance, nextSequence, eventCount, resultSummary) không được lưu (99.359705ms)
✔ I: 1.x tương lai (1.4.0; 1.3.0 đã là known từ 0011) — trường lạ an toàn bị bỏ qua và báo tên; trường lạ nhạy cảm bị từ chối (49.871564ms)
✔ I: schema đã biết (1.2.0) có trường lạ → unknown_field (không nới lỏng kiểm tra) (47.529357ms)
✔ I: major không tương thích (2.0.0) và phiên bản sai định dạng bị từ chối (47.739303ms)
✔ I: bản ghi sai định dạng — từng lỗi có mã lý do riêng (43.592588ms)
✔ I: khoá nhạy cảm lồng sâu trong payload và payload quá sâu/quá lớn bị từ chối (38.979854ms)
✔ I: thực thể — trường lạ lồng nhau, điểm quy đổi, nguồn kiến thức không phải người dùng bị từ chối (58.874348ms)
✔ G1R-1: dump dữ liệu eos → khôi phục vào DB mới (10 migration) KHỚP ảnh chụp nguồn; diễn tập 0011 trên bản khôi phục đạt (2011.317855ms)
✔ G1R-2: ảnh chụp remote KHÁC bản khôi phục → diễn tập báo lệch (không báo đạt nhầm) (822.481992ms)
✔ G1R-3: rào chắn — từ chối DB không phải eos_*, DB đã tồn tại, thiếu file dump; dump hỏng → báo lỗi nạp (1070.177249ms)
✔ C1: gửi lại cùng lô (cùng batchId, cùng nội dung) → phát lại biên nhận đã lưu, không ghi thêm (250.512805ms)
✔ C2: cùng batchId nhưng khác nội dung → eos:batch_id_conflict, không xử lý (192.826025ms)
✔ C3: event trùng ở lô khác → duplicate (được ack), không tạo dòng mới (278.121235ms)
✔ C4: cùng eventId nhưng nội dung khác → event_conflict (không retry), bản đã lưu giữ nguyên, không lộ nội dung (187.456335ms)
✔ C5: hai kết nối đẩy CÙNG event đồng thời → đúng một dòng, cả hai đều ack (589.779207ms)
✔ C6: cùng batchId gửi đồng thời từ 3 kết nối → một lần xử lý, hai lần phát lại (499.842243ms)
✔ C7: ack chỉ có sau COMMIT — giao dịch bị rollback không để lại event hay biên nhận; gửi lại được nhận như mới (138.630221ms)
✔ C8: lô có mục hỏng → kết quả từng phần (mục tốt được nhận, mục hỏng bị từ chối có lý do) (371.171274ms)
✔ C9: gắn cờ testData chỉ một chiều qua bản gửi lại (false → true), không bao giờ bỏ cờ (232.927223ms)
✔ D1: event lệch thứ tự, đến muộn (ts cũ), trước cả ảnh chụp phiên → đều được nhận, thứ tự tái dựng theo sequence (216.550089ms)
✔ D2: nhiều thiết bị cùng người dùng — globalSeq trùng nhau giữa thiết bị không gây xung đột; server lưu received_at (176.032717ms)
✔ D3: lô vượt giới hạn (51 event hoặc > 1 MiB) → từ chối cả lô, không ghi gì (109.360364ms)
✔ M1: nâng cấp DB có dữ liệu 0.2 → 0.3.1 (G1 = 0011 + 0012) — checksum 10 migration cũ không đổi; mọi dòng giữ nguyên; điền mặc định; RLS bảng mới (966.273363ms)
✔ M2: vector dùng chung JS ↔ SQL — chuẩn hoá N1–N4, senseKey, "Chờ bổ sung", SRS (100% khớp) (28.748105ms)
✔ M3: client 1.3 × DB 0.2 — trường 1.3 bị bỏ qua (không lưu) và sync_status không có capabilities → client phải giữ lại (299.429214ms)
✔ M4: client 1.2 × DB 0.3 — kéo phép chiếu 1.2 rồi gửi lại nguyên vẹn → unchanged; trường 1.3 không mất (63.171271ms)
✔ M5: hai kết nối đẩy CÙNG lượt ôn đồng thời → đúng một dòng; một accepted + một duplicate (57.655072ms)
✔ M6: giới hạn — 10 000 lượt / mục (review_log_full); 20 000 mục / người dùng (knowledge_limit_reached) (6893.289091ms)
✔ M7: nhật ký 2 thiết bị, 60 lượt (giả ngẫu nhiên, có timestamp trùng, có status_set) — SQL qua ingest = mô phỏng tham chiếu (117.895205ms)
✔ H1: áp mới trên database trống → đủ 9 migration, ghi lịch sử kèm checksum (537.881704ms)
✔ H2: chạy migrate lặp lại → 0 migration mới, không lỗi, không thay đổi (30.404666ms)
✔ H3: nâng cấp từng phần (0100–0500 → có dữ liệu → các migration còn lại) giữ nguyên dữ liệu, áp RLS và cấp change_seq cho dòng cũ (424.771583ms)
✔ H4: migration lỗi giữa chừng → rollback toàn bộ migration đó, không ghi lịch sử, dữ liệu cũ nguyên vẹn; sửa bằng migration tiến (426.236908ms)
✔ H5: migration ĐÃ áp dụng bị sửa nội dung → runner từ chối (không bao giờ sửa migration đã áp dụng) (36.199509ms)
✔ H6: sao lưu logic → khôi phục vào database MỚI → số dòng, checksum, RLS, policy, quyền hàm khớp; DB khôi phục hoạt động (1859.355645ms)
✔ H7: rào chắn khôi phục — từ chối khôi phục đè lên database đã tồn tại hoặc tên không phải eos_* (23.14917ms)
✔ R1: một request nhiều câu lệnh là một giao dịch — lỗi ở câu sau rollback cả câu trước (129.938897ms)
✔ R2: áp đủ migration bằng request từ xa → lịch sử + checksum + statements khớp file (261.875778ms)
✔ R3: kết quả giống thiết kế — db_version 0.3.1, 21 bảng, 0 bảng thiếu RLS, anon không có USAGE, eos_api NOINHERIT (5.492364ms)
✔ R4: gửi lại một migration đã áp → bị khoá chặn EOS_ALREADY_APPLIED, không đổi gì (71.364565ms)
✔ R5: migration lỗi giữa chừng → không còn bảng nào của nó, không có dòng lịch sử (12.79046ms)
✔ R6: thẻ dollar-quote của statements không trùng nội dung SQL (kể cả khi SQL chứa $eosmig_) (0.974172ms)
✔ W1 (F-06): 12 giao dịch đồng thời × (2 mục mới + 1 sửa) ở mốc 19 995 → đúng 20 000, không vượt, không deadlock (14473.18267ms)
✔ W1b (F-06): 3 vòng lặp lại, mỗi vòng 8 giao dịch × 3 mục mới ở mốc 19 990 → không vòng nào vượt 20 000 (29400.58437ms)
✔ W2 (F-06): lô kiến thức + lô nhật ký ôn của cùng người dùng xen kẽ đồng thời → không deadlock, số liệu nhất quán (1006.764267ms)
✔ W3 (F-06): khoá giới hạn là THEO NGƯỜI DÙNG — giao dịch của A đang giữ khoá không chặn B (518.93547ms)
✔ W4 (F-02): parity SQL ↔ JS (srsLong: 19/20/25/100/10 000 lượt, good/hard/again hỗn hợp) — kẹp 3650, không tràn số (351.091635ms)
✔ PROBE-A: nâng cấp DB có dữ liệu 10 → 12 migration (G1 = 0011 + 0012) (1.1/1.2, trùng lịch sử, bia mộ) — snapshot toàn vẹn trước = sau; parity = 0 (821.749622ms)
✔ PROBE-B1: eos.delete_my_account_data khi người dùng có nhật ký ôn → THÀNH CÔNG, nhật ký bị xoá (113.662907ms)
✔ PROBE-B2: DELETE FROM auth.users (Admin/Dashboard) khi có nhật ký ôn → THÀNH CÔNG, cascade sạch (83.699661ms)
✔ PROBE-B3: DELETE FROM eos.devices khi thiết bị là nguồn của nhật ký ôn → THÀNH CÔNG; nhật ký giữ nguyên nội dung, chỉ mất liên kết thiết bị (69.781732ms)
✔ PROBE-C1: 20 lượt good liên tiếp — ingest 20/20; knowledge_srs_replay KHÔNG tràn số, khớp JS (vector, kẹp 3650) (66.559534ms)
✔ PROBE-C2: biên 19 lượt good — intervalDays = 3650 (không còn 18 673 833), dueAt ≤ năm 2100 + 10 năm (100.590766ms)
✔ PROBE-D: RLS / cách ly A–B / anon / security_invoker / hàm nội bộ bị revoke / export_page không lộ user_id (167.193366ms)
✔ PROBE-E: provenance_immutable — đổi generatorVersion bị chặn; ruleId:null (≡ không gửi) KHÔNG bị chặn nhầm; đổi type ở 1.3 được nhận (111.304036ms)
✔ PROBE-F: parity chuẩn hoá khoá JS ↔ SQL trên Unicode (NFC/NFD tiếng Việt, "to the address", "ĐỊA CHỈ", emoji); T6 độ dài emoji (4.491421ms)
✔ PROBE-G: lệch đồng hồ (biên 5 phút), chống giả mạo effectiveAt/clockSkew, testData là nội dung, bản nháp/ngữ cảnh (255.05178ms)
✔ PROBE-H: remote.mjs verify — trạng thái sau Phase 5B (eos_api LOGIN) ĐẠT; vẫn chặn INHERIT/SUPERUSER/BYPASSRLS/CREATEROLE/CREATEDB/quyền DB (39.52783ms)
✔ PROBE-I: bia mộ — xoá chọn lọc cascade nhật ký; đẩy muộn 1.2/1.3/nhật ký → deleted_on_server; UUID mới được nhận; xoá toàn bộ → EOS10 (125.046443ms)
✔ PROBE-J: hai thiết bị 0.3.1 (1.2) và 0.4.0 (1.3) — phép chiếu 1.2, cột 1.3 được giữ; upgradeRecommended KHÔNG bật trước khi có bản phát hành (150.030123ms)
✔ MD1 (IDA-04-001): 2 thiết bị × 8 vòng đồng thời gửi cùng bản ghi MỚI → không constraint/pkey, 1 dòng, không mục nào bị khoá vĩnh viễn (510.57253ms)
✔ MD2: 2 thiết bị đồng thời sửa cùng mục (baseRevision 1) → 1 thắng, 1 revision_conflict (retryable); thử lại với revision mới được nhận; thẻ không mất (116.059674ms)
✔ MD3: mất phản hồi sau commit — gửi lại cùng batchId phát lại biên nhận; gửi lại 5 lần với batchId mới → unchanged; không trùng (144.14145ms)
✔ MD4 (IDA-04-002): chỉ đổi thẻ / chỉ đổi khoảng thời gian → được nhận và lưu; ảnh chụp cũ hơn → stale_snapshot; gửi lại → unchanged (115.028108ms)
✔ MD5: sửa cột vô hướng giữ nguyên thẻ và instance; bản ghi không có khoá con (client cũ) không bị coi là đổi (105.236949ms)
✔ MD6: client cũ (1.2) và client mới (1.3) cùng sửa một mục → cột 1.3 (senseKey, context, learningStatus) không bị client cũ xoá (55.997941ms)
✔ MD7: cùng khoá bản ghi ở hai người dùng → hai dòng riêng; RLS không cho đọc chéo (87.693973ms)
✔ MD8 (IDA-04-003): 19 thiết bị + 8 lần register_device đồng thời → đúng 20 thiết bị hoạt động, 7 lần bị từ chối too_many_devices (362.364011ms)
✔ MD9: 2 thiết bị đồng thời gửi cùng event (cùng eventId) → 1 accepted + 1 duplicate, không bị từ chối (133.957202ms)
✔ PE1: không chỉ định container (PostgreSQL trên máy chủ) → image null, unknown; không gọi docker (5.125598ms)
✔ PE2: container có system_identifier khác cụm đang đo → image null, unverified (0.430466ms)
✔ PE3: docker không có / lỗi → image null, unverified (1.546961ms)
✔ PE4: cùng system_identifier → ghi image thật của container, docker_verified (0.356605ms)
✔ PE5: perf.mjs không còn literal tên image (0.615142ms)
ℹ tests 78
ℹ suites 0
ℹ pass 78
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 73868.66434
```

## be

```text
✔ ACC1: xoá tài khoản khi CHƯA bật → 501 not_enabled, không xoá gì (669.529192ms)
✔ ACC2: xoá tài khoản khi bật → dữ liệu eos và người dùng Auth đều bị xoá; đăng nhập lại cùng email → tài khoản MỚI, không có dữ liệu cũ (687.281049ms)
✔ ACC3: chuyển tài khoản — token của A không truy cập được dữ liệu B và ngược lại; thiết bị A không dùng được với token B (612.826901ms)
✔ ACC4 (F-01): có nhật ký ôn → xoá thiết bị nguồn giữ nhật ký (mất liên kết); xoá tài khoản qua API → 200, Auth user bị xoá, nhật ký sạch; vẫn không sửa được nhật ký (540.261422ms)
✔ AU1: đăng nhập OTP email 6 số (GoTrue thật + SMTP giả) → access token ES256 được backend chấp nhận (370.139857ms)
✔ AU2: thiếu token → 401 auth_required + WWW-Authenticate; token rác → 401 auth_invalid (40.839515ms)
✔ AU3: token hết hạn → auth_expired; sai iss / sai aud / role khác / sub không phải UUID / ẩn danh → auth_invalid (52.889472ms)
✔ AU4: chữ ký bằng khoá KHÁC (cùng kid) và thuật toán không cho phép (HS256, none) bị từ chối (11.103297ms)
✔ AU5: token trong URL bị từ chối (không bao giờ đặt token trong query string) (236.474018ms)
✔ AU6: refresh token xoay vòng — token mới được chấp nhận; cùng sub (325.537151ms)
✔ AU7: đăng xuất → refresh token bị thu hồi (không làm mới được nữa) (231.601994ms)
✔ AU8: log không chứa token, header Authorization, email hay sub (218.076331ms)
✔ EXT1 luồng đầy đủ: OTP → thiết bị → đồng ý → đẩy event + thực thể → biên nhận → không xung đột giả khi kéo về (949.152527ms)
✔ EXT2 mất phản hồi sau commit (máy chủ thật) → cùng batchId, máy chủ phát lại biên nhận (495.491311ms)
✔ EXT3 hai thiết bị cùng tài khoản: kéo về, sửa đồng thời → xung đột (không LWW), giải quyết "dùng bản máy chủ" (669.136466ms)
✔ EXT3b ma trận: client 0.4.0 × backend 0.1 × DB 0011 — kiến thức 1.3 được GỬI đủ trường; KHÔNG kéo kiến thức (phép chiếu 1.2) → không mất trường (568.682164ms)
✔ EXT4 xoá toàn bộ trên máy chủ (EOS10 thật) → xác nhận thế hệ, dữ liệu cũ không quay lại, dữ liệu mới đồng bộ tiếp (491.9496ms)
✔ EXT5 chuyển tài khoản trên cùng extension: dữ liệu của A không sang B (519.752034ms)
✔ FE1 V3.6 không đổi; V3.7 = V3.6 + đúng các thay thế đã liệt kê; bản dựng tái lập được (920.807703ms)
✔ FE2 trang V3.7 trong Chromium: prototype giữ nguyên; đăng nhập OTP; lịch sử thật; "—" khi chưa có dữ liệu; không XSS; chỉ gọi origin cho phép (12488.294335ms)
✖ FE3 mở bằng file:// → cảnh báo rõ ràng, phần prototype vẫn chạy (415.121852ms)
✔ FE4 máy chủ tĩnh: chỉ 127.0.0.1, CSP giới hạn connect-src, không phục vụ file khác (68.461572ms)
✔ HT1: /health công khai; route lạ 404; sai phương thức 405 + Allow (109.124737ms)
✔ HT2: CORS — origin trong allowlist nhận header; origin lạ KHÔNG nhận; preflight (50.629545ms)
✔ HT3: request ID — nhận ID hợp lệ của client, thay ID không hợp lệ; header bảo mật; no-store (16.192486ms)
✔ HT4: lỗi từ DB không lộ thông điệp/SQL/SQLSTATE; thông điệp tiếng Việt (254.734951ms)
✔ HT5: giới hạn theo người dùng (DB) → 429 + Retry-After; người dùng khác không bị ảnh hưởng (581.126628ms)
✔ HT6: giới hạn theo IP trong bộ nhớ (best-effort, một isolate) chặn sau ngưỡng và tự mở lại sau cửa sổ (2.661044ms)
✔ HT7: tham số phân trang có trần; UUID/khoá/ngày sai → 400 có field (283.619971ms)
✔ ISO1: B không đọc/sửa/xoá được dữ liệu của A qua bất kỳ route nào (958.226993ms)
✔ ISO2: pool 1 kết nối, xen kẽ A/B — sau mỗi giao dịch kết nối không còn vai trò/claims; lỗi giữa chừng cũng sạch (1024.500001ms)
✔ ISO3: chạy song song 20 request xen kẽ hai người dùng → mỗi phản hồi /v1/me đúng chủ (652.115215ms)
✔ MT1: run_maintenance chỉ dành cho service_role (authenticated/anon/eos_api bị từ chối) (76.982882ms)
✔ MT2: dọn biên nhận hết hạn, giữ biên nhận còn hạn, không xoá event; gửi lại lô đã dọn vẫn idempotent (752.950983ms)
✔ MT3: bộ đếm rate limit cũ hơn 1 ngày bị dọn, cửa sổ hiện tại được giữ (26.53019ms)
✔ SF1 isMain: Windows — đường dẫn argv dạng C:\... (kể cả khác hoa/thường ổ đĩa) được nhận là chạy trực tiếp (2.830158ms)
✔ SF2 isMain: POSIX — đúng khi chạy trực tiếp, sai khi được import (0.256074ms)
✔ SF3 ROOT trên Windows tính bằng fileURLToPath ra đúng thư mục gói (không còn "\C:\...") (3.362397ms)
✔ SF4 chạy thật `node backend/scripts/serve-frontend.mjs`: in địa chỉ, phục vụ V3.7 trên 127.0.0.1 (429.889019ms)
✔ SY1: chưa đồng ý → 403 consent_required (retry=consent), không ghi gì (1298.391368ms)
✔ SY2: lô hợp lệ → biên nhận đúng hợp đồng {batchId, acked, duplicates, rejected, ignoredFields, counts, replayed, serverReceivedAt} (2293.42704ms)
✔ SY3: cùng batchId khác nội dung → 409 batch_id_conflict (retry=diagnose, không replay mù) (1298.678652ms)
✔ SY4: mục hỏng → từ chối theo mục (200, rejected[] có lý do), mục tốt vẫn được ack; HEARTBEAT bị từ chối unknown_event_type (531.505626ms)
✔ SY5: giới hạn kích thước — 51 event → 413; body > 1 MiB + khung → 413 trước khi chạm DB; JSON hỏng → 400; sai content-type → 415 (533.331978ms)
✔ SY6: thiết bị bị thu hồi → 403 device_revoked (retry=never); thiết bị người khác → device_not_registered (774.312274ms)
✔ SY7: thực thể — knowledge mới → revisions; thiết bị 2 sửa không baseRevision → revision_required; có baseRevision → rev 2; kéo tăng dần; GET thực thể (530.660807ms)
✔ SY8: xoá một bản ghi → 410 khi đọc, bia mộ xuất hiện, gửi lại bản cũ → deleted_on_server (không tái xuất hiện) (346.207897ms)
✔ SY9: xoá toàn bộ → mọi thiết bị nhận 409 resync_required cho tới khi acknowledge; event cũ không được nhận lại (384.129025ms)
✔ SY10: đẩy phiên/kết quả tổng hợp → lịch sử, thống kê theo ngày (hợp khoảng), tổng quan (467.233561ms)
✔ SY11: xuất đám mây phân trang theo manifest; đổi thế hệ giữa chừng → 409 export_restart_required (480.369719ms)
✔ SY12: xoá chọn lọc nhiều khoá qua /v1/privacy/delete-records; khoá sai định dạng → 400 (274.712016ms)
✔ W12-1 (IDA-05-001): bước xoá Auth lỗi lần 1 → 503; thử lại → bước DB chạy lại an toàn (alreadyDeleted), Auth được xoá, 200 (741.910168ms)
✔ W12-2 (IDA-05-003): /v1/analytics/overview không đếm bản ghi testData hoặc thuộc phiên testData (testDataExcluded = true là đúng) (433.38614ms)
✔ W12-3 (IDA-05-004): X-Forwarded-For đổi phần bên trái không né được giới hạn theo IP; hop bên phải (do proxy ghi) bị chặn ở lần 6 (14.548808ms)
✔ W12-4 (IDA-05-004): clientIp — nguồn cấu hình rõ, hop thứ N từ bên phải, giá trị lạ → unknown; cấu hình sai bị từ chối (0.62614ms)
✔ W12-5 (IDA-05-005): tài khoản mới (chưa có hồ sơ) — manifest dataGeneration 0 → trang xuất generation=0 trả 200, rỗng (203.275917ms)
✔ W12-6 (IDA-05-002): GET /v1/me trả serverTime (ISO, lệch < 5 s) để extension đo lệch đồng hồ (201.796497ms)
✔ OPS1 (IDA-06-001): không CA — sslmode trùng / khác hoa thường / kèm ssl, uselibpqcompat → từ chối (trước: verify-full&disable được nhận) (1.882065ms)
✔ OPS2: cấu hình được chấp nhận thì pg THẬT SỰ bật TLS (đối chiếu bằng chính pg-connection-string) (1.062946ms)
✔ OPS3 (mới, WP1.2): ?host= / hostaddr / port trong query bị từ chối — trước: URL 127.0.0.1?host=máy-từ-xa qua kiểm tra loopback, kết nối KHÔNG TLS (1.286932ms)
✔ OPS4 (IDA-06-002): remote-deploy chấp nhận 10/0.2.0, 11/0.3.0, 12/0.3.1; trạng thái lạ bị chặn; khớp bảng của remote.mjs (0.332899ms)
✔ OPS5 (IDA-06-003): BEGIN/COMMIT/ROLLBACK/END/START TRANSACTION top-level bị phát hiện; begin/end trong $$ / chú thích / chuỗi thì không (15.926256ms)
✔ OPS6 (CODEX-QA-05): máy chủ V3.7 trả /favicon.ico 204 (không console error), đường dẫn ngoài danh sách vẫn 404 (60.628536ms)
ℹ tests 63
ℹ suites 0
ℹ pass 62
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 41724.712945
✖ FE3 mở bằng file:// → cảnh báo rõ ràng, phần prototype vẫn chạy (415.121852ms)
```

## tls

```text
✔ TLS1: connectionConfig/normalizePem — bỏ tham số TLS trong URL khi ghim CA; PEM một dòng "\n" và CRLF; từ chối không phải PEM (114.751384ms)
✔ TLS2: Node — sslmode=require (pg 8) bị từ chối với CA riêng; ghim đúng CA → TLS; ghim sai CA → từ chối (106.088239ms)
✔ TLS3: Deno edge-runtime chạy mã eos-api — /health?deep=1 với EOS_DB_CA_CERT → database ok; không ghim CA → 503 (3321.324285ms)
✔ TLS4: fail-closed — máy chủ từ xa không có CA ghim/verify-full → không kết nối (không lộ mật khẩu qua kênh rõ); /health nông vẫn chạy (1.218209ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 7226.283147
```

## edge

```text
"name": "GET /health",
"pass": true
"name": "GET /v1/me (JWT ES256 qua JWKS)",
"pass": true
"name": "GET /v1/me không token → 401",
"pass": true
"name": "POST /v1/sync/events → ack",
"pass": true
"name": "đường dẫn có tiền tố /eos-api",
"pass": true
"name": "GET /v1/sync/status",
"pass": true
"name": "body quá lớn → 413",
"pass": true
```

## e2e

```text
not ok 1 - cài đặt: service worker khởi động, manifest đúng, không có quyền thừa
not ok 2 - side panel: thẻ đồng ý hiển thị; bấm "Bắt đầu đồng hành" → bật theo dõi
not ok 3 - trang làm bài (mock): content script chạy, mascot không che vùng được bảo vệ ở nhiều kích thước
not ok 4 - mascot: dialog xác nhận nộp bài mở → mascot tự ẩn; kéo vào vùng câu hỏi → tự né
not ok 5 - luồng làm bài → hủy nộp → nộp thật → trang kết quả: EXAM_SUBMITTED chỉ sau kết quả hợp lệ
not ok 6 - reload trang làm bài → cùng phiên; tab thứ hai → phiên song song
not ok 7 - service worker bị Chrome dừng giữa chừng → event vẫn được lưu đủ, không trùng
not ok 8 - toeic-v2 / login / 404: không tạo phiên làm bài
not ok 9 - tạm dừng theo dõi từ side panel → không ghi thêm
not ok 10 - JSON Export từ side panel + xóa dữ liệu + không có request ra ngoài
not ok 11 - v0.3.0 Cài đặt › Đồng bộ đám mây: mặc định tắt; từ chối khoá bí mật; thiếu quyền host → không có request nào
not ok 12 - P1: hủy nộp rồi mở kết quả CŨ cùng tab → KHÔNG tự COMPLETED; người dùng xác nhận trong side panel → COMPLETED
not ok 13 - P1: nhập JSON từ side panel — file hợp lệ được nhập; file sai lược đồ / JSON hỏng bị từ chối, DB không đổi
not ok 14 - P2: xoá dữ liệu khi trang làm bài đang mở (Chrome thật) → dữ liệu cũ không quay lại, theo dõi tiếp từ thời điểm xoá
not ok 15 - P2: thời gian học hôm nay không cộng trùng khi mở hai tab cùng lúc (Chrome thật)
not ok 16 - mascot: từng nút điều khiển mờ 0.15, chỉ sáng khi hover/focus-visible CHÍNH nút đó; hover thân mascot không làm nút sáng
not ok 17 - mascot: chức năng nút thu gọn/mở rộng và nút ẩn giữ nguyên (trang ngoài Exam Mode)
not ok 18 - mascot KHÔNG BAO GIỜ đè vùng hard hoặc câu hỏi (soft) ở 4 loại trang × 6 độ rộng; thiếu chỗ → thu nhỏ/nép mép/tạm ẩn
not ok 19 - mascot tránh menu thả xuống (dropdown Bootstrap) đang mở
not ok 20 - prefers-reduced-motion: reduce → nút điều khiển đổi opacity tức thì (transition 0s); bình thường 0.2s
not ok 21 - bấm mascot (chuột thật) → chrome.sidePanel.open thành công trong Chromium (Playwright); lỗi mở → bong bóng hướng dẫn
not ok 22 - chuẩn bị dữ liệu: một mục kiến thức + phiên Exam Mode
not ok 23 - Side Panel light 280px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 24 - Side Panel light 320px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 25 - Side Panel light 360px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 26 - Side Panel light 400px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 27 - Side Panel light 480px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 28 - Side Panel light 600px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 29 - Side Panel dark 280px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 30 - Side Panel dark 320px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 31 - Side Panel dark 360px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 32 - Side Panel dark 400px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 33 - Side Panel dark 480px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 34 - Side Panel dark 600px: mỗi lúc chỉ đúng MỘT tab hiển thị (computed display/visibility + nội dung render)
not ok 35 - làm mới nền (STATE_CHANGED từ trang làm bài) không làm hiện lại tab đã ẩn; dữ liệu đang nhập không mất khi chuyển tab
not ok 36 - cập nhật v0.1.0 → v0.4.0 không gỡ cài đặt: giữ nguyên dữ liệu, chạy migration, dữ liệu hợp lệ
not ok 37 - cập nhật v0.1.1 → v0.4.0 không gỡ cài đặt: giữ nguyên dữ liệu, chạy migration, dữ liệu hợp lệ
not ok 38 - cập nhật v0.2.0 → v0.4.0 không gỡ cài đặt: giữ nguyên dữ liệu, chạy migration, dữ liệu hợp lệ
not ok 39 - cập nhật v0.3.0 → v0.4.0 không gỡ cài đặt: giữ nguyên dữ liệu, chạy migration, dữ liệu hợp lệ
not ok 40 - cập nhật v0.3.1 → v0.4.0 không gỡ cài đặt: giữ nguyên dữ liệu, chạy migration, dữ liệu hợp lệ
# pass 0
# fail 40
# duration_ms 123948.574451
```

## cx

```text
✔ Codex: orphan or test review must roll back the whole import (86.480472ms)
✔ Codex: valid limit, replay and duplicate file (8872.885431ms)
✖ Codex: import must respect WP1 per-item review limit (1926.779785ms)
ℹ bytes=3492392
ℹ stored=10001
✔ Codex E4: five good reviews plus orphan, then corrected backup (8.509765ms)
ℹ tests 4
ℹ suites 0
ℹ pass 3
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 11062.109691
✖ Codex: import must respect WP1 per-item review limit (1926.779785ms)
```

## out01

```text
[FAIL] P01-01-PROBE-SECRET-LEAK
[PASS] P01-02-ROUTE-TRAILING-SLASH
[PASS] P01-03-ANALYTICS-404-MASKING
[PASS] P01-04-DOMOBSERVER-SELECTOR-CRASH
[PASS] P01-05-TIMELIMIT-EMPTY-COERCION
[PASS] P01-06-RESULTPARSER-BOUNDS-AND-DRIFT
[PASS] P01-07-COPYRIGHT-PRIVACY-CANARY
[PASS] P01-08-SELECTOR-MAP-PARITY
IDA-01 PROBE SUMMARY: total=8 PASS=7 FAIL=1
```

## out02

```text
[FAIL] P02-01-CONTENT-ROUTER-EXFIL
[PASS] P02-02-DB-VERSIONCHANGE-WEDGE
[PASS] P02-03-STORAGE-RMW-LOST-UPDATES
[PASS] P02-04-SCRUB-SENSITIVE-BYPASSES
[PASS] P02-05-EVENTQUEUE-TS-RANGEERROR
[PASS] P02-06-DEEPMERGE-PROTO-SAFETY
[PASS] P02-07-SIDEPANEL-UI-XSS
[PASS] P02-08-SW-INFLIGHT-RECOVERY
IDA-02 PROBE SUMMARY: total=8 PASS=7 FAIL=1
```

## out03

```text
[PASS] P03-01-FLAG-TESTDATA-ORPHAN-BACKUP
[PASS] P03-02-MANUAL-RESULT-POISON-AND-BLOCKER
[PASS] P03-03-TIMEACCUMULATOR-CLOCK-ROLLBACK
[PASS] P03-04-VIEWS-MIDNIGHT-DST-TESTDATA
[PASS] P03-05-SUBMIT-PENDING-ORPHAN-STATE
[PASS] P03-06-QA01-AND-ORPHAN-REVIEWLOG
[PASS] P03-07-MIGRATIONS-INTERRUPT-RESUME
[PASS] P03-08-COMPATIBILITY-DEGRADATION
IDA-03 PROBE SUMMARY: total=8 PASS=8 FAIL=0
```

## out04

```text
[PASS] P04-01-CONCURRENT-FIRST-INSERT-NONRETRYABLE
[PASS] P04-02-APPLY-SNAPSHOT-SILENT-CHILD-DROP
[PASS] P04-03-CONCURRENT-DEVICE-CAP-BYPASS
[PASS] P04-04-RESULT-SUMMARY-BOUNDS-ANALYTICS
[PASS] P04-05-TESTDATA-LEAK-AND-DUP-VIEW-HOMOGRAPH
[PASS] P04-06-ACCOUNT-DELETE-RATE-COUNTER-RESIDUE
[PASS] P04-07-CODEX-QA03-QA04-STILL-OPEN
[PASS] P04-08-RLS-SQLI-DST-AND-BACKUP-ROUNDTRIP
IDA-04 PROBE SUMMARY: total=8 PASS=8 FAIL=0
```

## out05

```text
[PASS] P05-01-DELETE-ACCOUNT-RETRY-DEADLOCK
[PASS] P05-02-EOS10-FAST-CLOCK-RESURRECTION
[PASS] P05-03-OVERVIEW-TESTDATA-EXCLUDED-LIE
[PASS] P05-04-XFF-IP-RATELIMIT-BYPASS
[PASS] P05-05-NEW-USER-EXPORT-GEN0-400
[PASS] P05-06-JWT-CORS-STREAM-POOL-LOG-CONTROLS
[PASS] P05-07-CONNECTED-FRONTEND-XSS-CONTROLS
IDA-05 PROBE SUMMARY: total=7 PASS=7 FAIL=0
```

## out06

```text
[PASS] P06-01-TLS-DUPLICATE-SSLMODE-BYPASS
[PASS] P06-02-REMOTE-DEPLOY-HARDCODED-020-BLOCKER
[PASS] P06-03-REMOTE-MJS-VERIFY-AND-TX-GUARD
[PASS] P06-04-SERVE-FRONTEND-SECURITY-AND-QA05
[FAIL] P06-05-PHASE5B-RELEASE-CHECKSUMS-AND-V36
IDA-06 PROBE SUMMARY: total=5 PASS=4 FAIL=1
```

## Kiểm tra bổ sung

```text
FE3 page.goto: net::ERR_BLOCKED_BY_ADMINISTRATOR (file://)
40 × browserContext.waitForEvent: Timeout 15000ms exceeded while waiting for event "serviceworker"
Migration ledger count 11 → migrate +1 → migrate +0 → count 12
RTT ms | cutoff | mode (clearedAt=500, serverTime=1000, t0=0, t1=RTT)
59999 59499 skew_corrected
60000 59500 skew_corrected
60001 60001 conservative
sha256sum -c release/phase5b/SHA256SUMS.txt
f145047 6/6 OK
4c8db4c 7/8 OK, backend/scripts/serve-frontend.mjs FAILED
```
