# ENGLISH OS · Phase 6B WP1.1 · Nghiệm thu độc lập Codex

**Đề xuất G1 — NO-GO tại thời điểm kiểm tra.** WP1.1 đạt phần lớn mục tiêu sửa lỗi cục bộ. Chưa đủ bằng chứng đóng toàn bộ WP1.1. Migration 0011 đạt diễn tập trên dữ liệu tổng hợp. Không có kết luận rằng migration thất bại trên dev. Chưa thực hiện G1.

Trong 739 ca có **697 PASS, 1 FAIL, 41 BLOCKED**. Cả 14 kịch bản Antigravity được dựng lại đều đạt. Có một lỗi mới ghi nhận nhưng đã tồn tại từ WP1. Chưa xác nhận regression mới do WP1.1 trong các đường đã chạy.

## Nguồn và cách đếm

- Nhánh codex/qa-phase6b-wp1-1 tách trực tiếp từ **f64d572bf793f01652746f18d97af72543601bab**. Đây là SHA của mọi kết quả chính. Không lấy mã WP1.2 hoặc Wave 3. Checkpoint Codex trước là 23e9f02d397717570a4425b66882f899df80cec8 trên codex/independent-support.
- Đã đối chiếu docs/phase6/WP1_1_REMEDIATION_REPORT.md, WP1_G1_MIGRATION_PLAN.md, WP1_REPORT.md và WP1_SCHEMA_FIELD_MAPPING.md. Dùng WP1_ANTIGRAVITY_QA_REPORT.md tại 490b515ecbb1f500ec0c1b28c4c0eb896526b4f7 để định danh F-01…F-10. F-01 trong báo cáo gốc là lỗi xoá khi có nhật ký ôn, khác mô tả tóm tắt trong registry.
- Đối chiếu docs/ida/FINDING_REGISTRY.md, IDA_WAVE1_SUMMARY.md, IDA_WAVE2_SUMMARY.md và các báo cáo IDA liên quan tại 4015272e16b3d5008401cda420e35435655e33e4. Đối chiếu [báo cáo Codex trước](https://github.com/khanh3m/english-os/blob/23e9f02d397717570a4425b66882f899df80cec8/lac-copilot/docs/qa/IPV-02-03-f145047.md).
- [Trích kết quả thực thi](WP1_1_CODEX_EVIDENCE.md). Không cộng probe, lần chạy lại hoặc ca Codex riêng vào mẫu số 739. Không lấy số PASS của Claude hoặc Antigravity làm kết quả Codex.

| Suite | Tổng | PASS | FAIL | BLOCKED |
|---|---:|---:|---:|---:|
| Extension unit |224|224|0|0|
| Mock DOM |27|27|0|0|
| Chromium E2E |40|0|0|40|
| PostgreSQL pgTAP |322|322|0|0|
| Central DB Node |64|64|0|0|
| Backend gồm TLS |55|53|1|1|
| Edge smoke |7|7|0|0|
| **Tổng** |**739**|**697**|**1**|**41**|

- Chromium hệ thống chờ service worker 15 giây rồi timeout. Playwright CDN trả 403. Lần tuần tự kẹt sau hook lỗi, đã chạy lại đủ 40 ca với TAP và force-exit. Cả 40 đều báo cùng lỗi setup. Không kết luận hành vi sản phẩm từ đó.
- Backend ngoài TLS chạy không có NODE_PATH, 49/51. FE2 FAIL do assertion console sạch nhận 404, cùng dấu hiệu QA-05 có từ Phase 5B. Chưa truy riêng URL của 404 lần này. FE3 BLOCKED do ERR_BLOCKED_BY_ADMINISTRATOR với file://. FE1, FE4 qua. Không coi FE2 là lỗi nạp Playwright.
- 4/4 TLS sau chạy lại. Docker hết dung lượng khi chạy song song. PROBE-A ban đầu không tạo được DB, sau đó 13/13 probe DB và toàn bộ 64/64 Node qua khi chạy lại. TLS3 và smoke ban đầu không tạo được container. Đã chạy trực tiếp binary Edge từ các layer được kiểm digest của image supabase/edge-runtime:v1.82.0 (index sha256:fbb04a1cd39e603ea1fd9da2277dd5ce45368ee069ded446a9e6601ee955ee22). Dùng CA hệ thống. TLS3 dùng hai cổng loopback để tách hai lần khởi động, xác nhận 200 khi pin đúng và 503 khi thiếu pin. Không sửa assertion. Không xác nhận quy trình đóng gói Docker nguyên bản.

## Closure Matrix

“Sửa” dưới đây giới hạn ở hành vi mô tả trong báo cáo gốc và môi trường đã chạy. Chưa kiểm chứng ngoài phạm vi đó.

| ID | Kết luận | Bằng chứng và giới hạn |
|---|---|---|
|F-01 Critical|Đã sửa local|B1/B2/B3, ACC4, SQL 080. Xoá tài khoản và auth.users không còn 42501. Xoá thiết bị chỉ bỏ liên kết nguồn, giữ log. Trigger giới hạn UPDATE, không cấp quyền ghi trực tiếp. Không suy rộng sang retry xoá Auth giai đoạn hai của IDA-05-001.|
|F-02 High|Đã sửa|C1/C2, W4, R02. JS và SQL khớp ở 19/20/25/100/10.000 lượt, trần 3.650 ngày, không tràn. Giới hạn số lượt khi nhập là lỗi riêng.|
|F-03 High|Đã sửa local, dev chưa xác minh|H và G1R-1…3. Verify phân biệt pre/post-5B, kiểm LOGIN và CONNECT, từ chối quyền dư. Phục hồi DB mới trước migration, phát hiện snapshot lệch và dump hỏng. Chưa xác minh backup thực tế của PO.|
|F-04 Medium|Đã sửa cho ca gốc|E4, R04 và Codex importText. Mồ côi làm huỷ toàn file. Sau bỏ mục lỗi, 5 good cho mastered, level 5, interval 50. Không nhân đôi khi nhập lặp.|
|F-05 Medium|Đã sửa|E, R05. ruleId null và thiếu tương đương, đổi provenance thật vẫn bị từ chối.|
|F-06 Medium|Đã sửa trong tải thử|W1/W1b/W2/W3. 12 giao dịch từ 19.995 lên đúng 20.000, thêm ba vòng 8 giao dịch. Không deadlock khi xen kẽ review, người dùng khác không bị chặn theo khoá của A. Không bao quát mọi loại xung đột IDA-04.|
|F-07 Medium|Đã sửa cho nhật ký ôn|G, R07, SQL 080. Đổi cờ cả hai chiều gây review_conflict. Review thử bị chặn trên mục thật. Không đóng toàn bộ RC-TESTDATA-ISOLATION.|
|F-08 Low|Đã sửa lỗi dependency|Không NODE_PATH, frontend.test.js nạp được Playwright từ extension và chạy FE1–4. FE2/3 phân loại riêng.|
|F-09 Low|Đã sửa phía server|J và SQL 080. Chưa có release thì không gợi ý nâng cấp. Không kết luận UI đã sử dụng cờ.|
|F-10 Low|Xác minh một phần|Test Codex gọi HTTPS loopback nhận 302, theo path kết quả nhận HTML 200. Chưa xác minh redirect khi chạy cùng extension trên Chrome 147, 158 hoặc máy Antigravity. Chưa đóng.|

## 14 kịch bản Antigravity

490b515 chỉ thêm báo cáo. Không có script gốc trong cây Git tương ứng. Đã chạy bản tái dựng central-db/tests/node/wp1_1_probes.test.js và R04-1/2 trong lac-copilot/tests/unit/wp1_1Remediation.test.js. Codex kiểm E4 thêm qua importText. **14/14 PASS theo kịch bản, không phải lần chạy lại nguyên bản của tác giả.**

| Probe | Quan sát |
|---|---|
|A|DB có bản ghi 1.1/1.2, trùng lịch sử, tombstone. Nâng 10 → 11 giữ snapshot, parity 0.|
|B1|Xoá dữ liệu tài khoản có review thành công.|
|B2|Xoá auth.users cục bộ không bị trigger cản.|
|B3|Xoá thiết bị không làm mất nội dung review.|
|C1|20 good được nhận, không overflow.|
|C2|19 good dừng ở 3.650 ngày.|
|D|RLS A/B, anon, quyền hàm, view và export_page đạt.|
|E|Chuẩn hoá provenance và chặn thay đổi bất biến.|
|E4|Từ chối orphan nguyên tử, tính lại cả mastery, learningStatus và SRS.|
|F|Khoá Unicode JS/SQL khớp trên vector thử.|
|G|Biên lệch giờ, effectiveAt, testData, draft và context đạt.|
|H|Verify post-5B chạy trên catalog cục bộ, quyền dư bị chặn.|
|I|Tombstone ngăn hồi sinh qua 1.2, 1.3 và review, xoá toàn bộ theo generation.|
|J|Hai thiết bị 0.3.1/0.4.0, chiếu 1.2 và giữ trường 1.3. Không thúc nâng cấp trước release.|

## Migration, dữ liệu và tương thích

- SHA-256 file 20261218000100_knowledge_bank_v2.sql khớp kế hoạch **ed5c12945b4847aa837365f32bd4a4c0f261aeaeedf9c5b274d39d2bb7305bff**. Diff từ f145047 chỉ thêm file này trong migrations. Catalog sau chạy có 11 migration, db_version 0.3.0 và RLS bật 21/21 bảng.
- H6/H7 kiểm backup và restore DB riêng. G1R kiểm dump dữ liệu eos, khôi phục về nền 10 migration, đối chiếu và diễn tập 0011. Đây là dữ liệu tổng hợp, không thay cho bản sao lưu dự án dev.
- Probe Codex dùng mã 0.3.1 từ f1450473c2784e990909ec4e1e88d0b207f831f7 rồi 0.4.0 trên cùng fake IndexedDB. 6 phiên, 19 event, 3 kết quả, 1 note, 1 review item giữ nguyên nội dung. Hai mục knowledge giữ ID, fields, title, tags và testData, lên schema 1.3.0. Chạy migration lần hai không thay đổi sáu store.
- EXT3/EXT3b, J và W1–W3 kiểm đồng thời, conflict và giữ trường mới. Backend 0.1 chưa có endpoint đẩy/kéo reviewLog. Không kết luận đã đồng bộ reviewLog end-to-end. Canary PG-1 không thấy draft hoặc rejectedSuggestions trong export. Không xác nhận cách ly mọi loại testData ngoài bộ thử.

## Finding mới ghi nhận

**CX-WP11-01 · OPEN · đề xuất Medium · giới hạn review bị bỏ qua khi nhập JSON.** WP1_REPORT.md quy định 10.000 lượt/mục ở client và DB. SessionTracker.appendReview có kiểm tra. JsonExport.importBundle nạp log mà không kiểm tổng sau hợp nhất. Migration 0011 có kiểm trần phía DB.

1. Chạy wp11-local.cjs bên dưới. Dùng một mục tổng hợp và reviewId khác nhau, cùng dạng graded/good, file dưới 10 MiB.
2. 10.000 lượt nhập hai lần còn đúng 10.000, SRS dừng tại 3.650 ngày. Trên DB trống khác, 10.001 lượt trong file 3.492.392 byte lưu đủ **10.001**. Test giới hạn thất bại đúng tại assertion đếm store.
3. Chạy lại riêng ca per-item trên decfbc894c615ca9d05e57f164c5115191e759c3 cho cùng số byte và bản ghi. Đây là lỗi có trước WP1.1. Chưa chứng minh mất dữ liệu hay lỗi remote. Rủi ro là backup vượt hợp đồng khiến client và DB nhận lượng lịch sử khác nhau.
4. Đề xuất kiểm số ID riêng biệt sau hợp nhất theo knowledgeId trước ghi. Thử 9.999 + 1, 9.999 + 2, file lặp và đảm bảo rollback toàn bộ khi từ chối. Không tự sửa.

**Ghi chú tài liệu** — F-07 trong WP1_1_REMEDIATION_REPORT.md dùng tên event_conflict. SQL và probe G dùng review_conflict khi cùng reviewId đổi cờ. Đề xuất chỉnh tên trong tài liệu. Không coi đây là regression nghiệp vụ.

## G1 và IDA

**NO-GO hiện tại**. Kế hoạch WP1_G1_MIGRATION_PLAN.md yêu cầu nghiệm thu Antigravity vòng hai được PO chấp nhận, duyệt G1 riêng theo checksum và bản sao lưu có thể phục hồi. Chưa có bằng chứng các điều kiện này đã hoàn tất. Báo cáo này không thay thế vòng hai. Không yêu cầu cấp credential, không truy cập cloud.

- Wave 1 nêu IDA-02-002, IDA-03-001/002. Wave 2 bổ sung IDA-04-001/002, IDA-05-001/002. Đây là bảy High trong registry tại 4015272, không phải bảy phát hiện mới trên WP1.1. Chưa chạy lại từng ID. Cần PO đối chiếu phạm vi G1 với rủi ro mất thay đổi giữa thiết bị, retry xoá tài khoản, hồi sinh dữ liệu lệch giờ và backup. Không đóng các ID này bằng kết quả F-01…F-10.
- IDA-06-002 còn dấu hiệu tĩnh tại backend/scripts/remote-deploy.mjs:80–83, điều kiện 0.2.0 và 10 migration không khớp 0.3.0 và 11 sau G1. G1 không deploy backend. Cần xem xét trước lần deploy tiếp theo, không dùng điều này làm bằng chứng migration thất bại.
- Đề xuất xác nhận F-10 trên máy hỗ trợ MV3, tách lỗi FE2 khỏi việc nạp Playwright, xử lý CX-WP11-01 trước khi dựa vào import lịch sử 0.4.0. PO quyết định phạm vi khắc phục. Không thay đổi WP1.2 hay Wave 3.

## Tái hiện và audit

Debian, Node 24, PostgreSQL 17.12 native, pgTAP 1.3.3, GoTrue 2.199.0, SMTP giả. Chạy npm ci --ignore-scripts theo lockfile từng module. Chỉ chạy trên môi trường local dùng một lần có DB riêng. Các lệnh dưới giả định stack thử đã sẵn sàng theo README. Không trỏ vào DB dùng chung.

```bash
(cd lac-copilot && npm run test:fast)
(cd lac-copilot && node --test --test-force-exit --test-concurrency=2 --test-reporter=tap 'tests/e2e/*.test.js')
(cd central-db && npm test)
(cd central-db && node --test tests/node/wp1_1_probes.test.js)
(cd backend && env -u NODE_PATH npm test)
(cd backend && npm run edge:smoke)
node --test lac-copilot/tests/codex/wp11-local.cjs
node --test lac-copilot/tests/codex/wp11-fallback.cjs
OLD_LAC=/path/to/f145047/lac-copilot node --test lac-copilot/tests/codex/wp11-upgrade.cjs
```

OLD_LAC cần dependencies theo lockfile hoặc cùng fake-indexeddb tương thích. Chạy từng lệnh độc lập vì ca kiểm giới hạn hiện trả exit 1. Tổng riêng Codex **5 PASS, 1 FAIL**, ngoài 739. Đối chứng không cộng thêm. Để so sánh decfbc8, chép wp11-local.cjs vào cùng đường dẫn của snapshot cũ và dùng --test-name-pattern=per-item.

Khác biệt môi trường thực thi so với lệnh chuẩn: DB dùng adapter chỉ chuyển docker exec eosdb cho pg_dump, pg_restore, psql sang binary 17 trên loopback. Bootstrap local bỏ bước start container DB vì đã chạy native. Backend chia 51 ca ngoài TLS và 4 TLS. Harness tạm thay cách khởi chạy Edge/TLS3 như trên. Không đổi logic sản phẩm hay assertion.

Branch QA chỉ thêm tài liệu và test Codex. V3.6 giữ SHA-256 6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89. Chỉ dùng dữ liệu tổng hợp. Không merge, deploy hay chạy migration remote. Dừng chờ PO.
