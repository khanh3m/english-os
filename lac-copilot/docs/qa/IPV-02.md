# IPV-02 · Nghiệm thu độc lập Central Database v0.1.0

**Kết luận — FAIL ở tương thích timestamp. Nghiệm thu toàn bộ Phase 4 còn mở.**
190/190 kiểm tra DB sẵn có qua trên PostgreSQL cục bộ. Phép thử độc lập phát hiện hai chiều lệch định dạng
trên cùng một trường. Chưa xác minh được stack Supabase đầy đủ. Chưa có bằng chứng đọc chéo người dùng.

## Mốc kiểm tra và môi trường

- Đã đọc IPV-00-01 và FINDINGS. Branch codex/independent-support sạch, HEAD local và remote cùng
  `1f2e295ccc5d96d3677591c6a5c242ecf8593617`. Remote HEAD main là `70e9cb8dc6e1bc9741b06915150ffa9a92ae664c`.
- P4 = `c6914fa98a1717bf921e66c95b36281f941f3094`, đầu feature/phase4-central-database qua git ls-remote.
  Báo cáo nghiệm thu d3087b3, bổ sung fixture 5a14756 rồi đóng gói c6914fa. Chọn bản phát hành cuối nhánh.
  SHA256SUMS xác nhận ZIP và manifest. Không suy diễn thành phê duyệt của Product Owner.
- P5B = `2cc7cafe178254da7fc72067a68dccbe750b93ba`, chỉ kiểm tra QA-01/02 trên snapshot git archive.
  P4 dùng clone detached riêng. Không đổi checkout chính. Không kết nối cloud database.
- D = Debian 13 x86-64, PostgreSQL 17.12 bản Debian, pgTAP 1.3.3, Node 24.22.3, pg 8.23.1.
  Cluster SCRAM tạm trên 127.0.0.1, JIT tắt, Asia/Bangkok, tối đa 32 kết nối, hạn mức 2 CPU và 8 GiB.
  Dùng shim của dự án, SET ROLE và JWT claims tổng hợp. E = Node với fake IndexedDB và mock DOM. S = đọc tĩnh.
- Kiến trúc PostgreSQL schema eos, bảng theo user_id, RPC ingestion, biên nhận, consent, tombstone và view analytics.
  config.jsonc chỉ mở public và graphql_public qua API. Extension 0.2.0 local-only. Không có đường đồng bộ HTTP Phase 4.

## Ma trận theo central-db/docs/PHASE4_ACCEPTANCE_REPORT.md

Mọi dòng dùng SHA P4 ở trên. Mã A–J trỏ tới DATABASE_TEST_REPORT.md. PASS tĩnh chỉ áp dụng cho tài liệu ghi rõ.

| ID | Kỳ vọng | Môi trường và phương pháp | Quan sát và bằng chứng | Kết quả |
|---|---|---|---|---|
|0|Preflight đủ 206 test|E test:fast|143 unit + 27 DOM, thiếu 36 E2E|BLOCKED|
|1|Giữ baseline và extension|S sha256sum, diff aad77aa|SHA khớp, lac-copilot không có diff|PASS|
|2|Nền tảng local|S ADR-0001, D initdb|Chạy bằng PostgreSQL độc lập|PASS|
|3|Hợp đồng 1.x, chặn major mới|D+E I và QA-03|Fixture 1.0–1.2 qua, 1.3 có lọc, 2.0 bị chặn, timestamp lệch|FAIL|
|4|Mô hình miền|D catalog và A|18 bảng, 18 PK, 26 FK|PASS|
|5|Danh tính và thiết bị|D A/B/G|Tạo A/B, đăng ký máy và tách quyền|PASS|
|6|Event idempotent và hợp lệ|D C/D/I và QA-03|Chống trùng đạt, nhận timestamp thiếu giây|FAIL|
|7|Phiên riêng, event đến trước|D D1/E|Giữ sequence, không buộc có snapshot trước|PASS|
|8|Kết quả và testData|D E/I|Fixture, provenance và giá trị chưa biết qua suite|PASS|
|9|Knowledge, note, review|D E/I/H6|Nhập và khôi phục fixture|PASS|
|10|Thống kê thời gian|D F|26/26 gồm khoảng thời gian và múi giờ|PASS|
|11|Ack sau commit|D C7|Rollback không để event hoặc receipt|PASS|
|12|Xung đột|D C4/E|event_conflict, revision_required và revision_conflict|PASS|
|13|Consent|D G, S CONSENT_MODEL|Test quyền và thu hồi qua, chưa rà pháp lý|PASS|
|14|Phân quyền|D B và probe A/B|42/42 và kiểm tra độc lập bên dưới|PASS|
|15|Xoá và chống tái nhập|D G|Nhóm privacy/deletion 30/30|PASS|
|16|Migration tiến|D H1–H5|Giữ dữ liệu, rollback và chặn checksum sai|PASS|
|17|Cấu hình local|S .env.example, D|Kết nối loopback bằng mật khẩu tạm|PASS|
|18|Backup sang DB mới|D H6–H7 và restore riêng|18 bảng khớp, kiểm tra lại RLS|PASS|
|19|Đo 1k–100k|D J|Đủ ba mốc, nhãn image sai QA-04|PASS|
|20|Chạy A–J|D pgTAP, Node, perf|160 + 30, J đo riêng|PASS|
|21|Hợp đồng backend|S PHASE5_BACKEND_CONTRACT.md|Có đặc tả, không kiểm thử tích hợp|NOT TESTED|
|22|README và CLAUDE.md|S danh mục Git|Có tài liệu, chưa thử toàn bộ hướng dẫn|NOT TESTED|
|23|Git và PR xếp chồng|S refs|Đã kiểm nhánh, chưa xác minh lịch sử PR|NOT TESTED|
|Stack|GoTrue/PostgREST và supabase db reset|D kiểm tra môi trường|Thiếu Supabase CLI và stack cục bộ|BLOCKED|
|Cloud|Deploy production|Ngoài quyền|Không thực hiện|SKIPPED|

## Bằng chứng runtime và thử lỗi

Trong clone tạm, npm ci --ignore-scripts --no-audit --no-fund theo lockfile từng module.
Trong central-db với EOS_DB_ADMIN_URL và EOS_DB_URL chỉ vào cluster dùng một lần, chạy
`node scripts/db.mjs reset`, `node scripts/db.mjs test-sql`, `npm run test:node`.
Không dùng reset trên DB có dữ liệu cần giữ. Test H6 dùng bộ chuyển lệnh tạm thay docker exec eosdb
bằng pg_dump/pg_restore 17 thật trên cùng cluster. Luồng Docker nguyên bản **NOT TESTED**.

- **Claude** — pgTAP 010/020/030/040/050 lần lượt 30/42/32/26/30 qua, không skip.
  Node C/D/H/I 30 qua trong 5,176 giây, không skip. H1–H5 áp 9 migration, chạy lại không áp thêm,
  nâng 0100–0500 có dữ liệu lên 0900, lỗi SQL giữa migration rollback cả DDL và lịch sử, sau đó áp bản tiến.
  Từ chối đổi checksum. Không yêu cầu chạy lại từng SQL. Chưa mô phỏng mất điện.
- **Codex** — catalog có 266 cột, 174 NOT NULL, 84 có default, 155 CHECK, 3 UNIQUE dạng constraint,
  44 index, RLS trên 18/18 bảng, 19 policy. Bảng db_meta cho đọc chung. Kiểm tra mẫu int8 và timestamptz
  giữ nguyên globalSeq 10^12 và ts 1797386400123 ms. Chưa rà từng default, độ chính xác số và mọi liên kết mềm.
- **Bảo mật** — A đọc event của mình, B thấy 0 dòng. B thử INSERT mặc định, đổi chủ event, DELETE event A,
  đổi user_id profile A đều nhận 42501. anon SELECT nhận 42501, service_role thấy một dòng.
  Suite B bổ sung view và RPC. Giới hạn ở vai trò DB, chưa xác minh JWT thật.
- **Đồng thời** — hai client dùng L.pushEvents cùng event khác batch, 1 accepted và 1 duplicate.
  C6 thử 3 kết nối cùng batch. Retry trả receipt, batch đổi nội dung bị chặn. Xung đột revision thử tuần tự,
  chưa kiểm tra hai giao dịch cùng sửa một note. Lô 5 event có ngày 30/2, globalSeq 0, thiếu eventId,
  timestamp chỉ có ngày và 1 event chuẩn cho 4 rejected, 1 accepted. Đọc lại chỉ thấy sequence 1 và 6 kể cả event trước.
- **Khôi phục** — H6 kiểm 38 event của hai user, replay và export theo chủ. H7 chặn đè DB.
  Codex dùng pg_dump -Fc --no-owner từ eos_test sang eos_copy mới bằng pg_restore --exit-on-error --no-owner.
  SHA-256 của 18 dòng tên bảng, số dòng và MD5 toàn dòng JSONB đã sắp xếp (gồm ID) cùng bằng
  `c044d7140f2af91c1ff48b2622f65d6e77f181bcb3d54a10cbbabc0fa5906eb9` trong lần chạy này.
  Policy và RLS khớp. Ba CHECK label/display_name khác cách đặt ngoặc quanh AND tương đương.
  pgTAP chạy lại trên bản phục hồi 160/160, không cộng trùng.

## Hiệu năng

Chạy scripts/perf.mjs --max 100000 với --out trỏ ra thư mục tạm, timeout 160 giây.
Một kết nối tuần tự, lô 50, 4 user phụ. Truy vấn events_device_after_seq trả 500 dòng với authenticated.
Các suite khác chạy chồng một phần. Không có cơ sở kết luận regression.

| Event chính | Giây nạp đoạn | Event/s | p50/p95 lô (ms) | Thực thi truy vấn (ms) | Plan |
|---:|---:|---:|---:|---:|---|
|1.000|1,0|959|43,99 / 59,29|0,417|Seq Scan|
|10.000|8,3|1.089|39,11 / 59,10|0,178|learning_events_device_seq_idx|
|100.000|81,4|1.105|38,48 / 60,61|0,170|learning_events_device_seq_idx|

105.000 event toàn DB. learning_events chiếm 77.078.528 byte gồm 34.021.376 byte index.
Không đo peak RSS hay thời gian COMMIT riêng. Dùng phiên bản từ server thay nhãn image trong JSON.

## Sổ lỗi và giới hạn

- QA-01 và QA-02 đã xác nhận ở Phase 3, tái hiện cả P4 và P5B bằng qa/repro-date.js và qa/privacy.js.
  exportedAt sai vẫn nhập 2 phiên, 7 event, 1 kết quả. Diagnostics giữ email giả. Không có bằng chứng
  hai trường này đã vào DB. event.timestamp là trường khác và bị chặn khi ngày sai.
- QA-03 và QA-04 mới xác nhận trên P4. Xem [các bước tái hiện](FINDINGS.md). Lỗi tiềm ẩn khi gửi lại
  timestamp khác cách viết chưa chứng minh mất bản ghi thực. Chưa thử QA-03/04 trên P5B.
- Chrome E2E giữ BLOCKED theo ENV-01, chưa chạy lại. STUDY4 thật, PITR, render ERD và deploy ngoài phạm vi.
  Không cộng các phép thử độc lập vào số test tự động của Claude.

## Audit và đề xuất

Chỉ cập nhật lac-copilot/docs/qa/FINDINGS.md và IPV-02.md trên codex/independent-support.
Baseline trước và sau cùng SHA-256 `6f6f872459a94087d32a55cf8ba21f33eb5f7c463350598d00f14c09b323ae89`.
Không sửa production, migration, policy, API, schema, dependencies, UI, roadmap hoặc branch Claude.
Đã dừng PostgreSQL và dọn cluster, dump, thông tin kết nối, snapshot tạm. Không merge.
Commit và trạng thái push được xác nhận sau khi đóng báo cáo trong tin nhắn giao nhận.

Đề nghị Product Owner xem xét QA-03 trước khi duyệt tương thích dữ liệu, đối chiếu lại ba ca timestamp
và xác minh stack Supabase cục bộ đầy đủ khi có môi trường. Dừng ở IPV-02.
