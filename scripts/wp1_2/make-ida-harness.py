# WP1.2 — sinh "harness" cho 4 probe IDA (chỉ dùng để chạy lại bằng chứng, KHÔNG phải test regression).
#
# Lý do: một số probe gốc của IDA (commit 4015272) sập hoặc tự kẹt khi gặp hành vi ĐÚNG sau khi sửa
# (ví dụ hàm nay ném lỗi thay vì ghi dữ liệu hỏng). Harness chỉ bọc các lời gọi đó bằng try/catch
# hoặc đổi thứ tự commit; KHÔNG đổi điều kiện PASS/FAIL của probe. Chi tiết: docs/phase6/WP1_2_TEST_REPORT.md §4.
#
# Cách dùng:
#   S=<thư mục làm việc>; mkdir -p $S/ida $S/ida-harness
#   git archive 4015272e16b3d5008401cda420e35435655e33e4 docs/ida scripts/ida | tar -x -C $S/ida
#   python3 -I scripts/wp1_2/make-ida-harness.py $S
#   cp $S/ida/scripts/ida/*.mjs <worktree>/scripts/ida/ ; cp $S/ida-harness/*.harness.mjs <worktree>/scripts/ida/
#   (rồi chạy từng probe như hướng dẫn trong docs/ida của commit 4015272)
import sys
S = sys.argv[1]
src = open(S + '/ida/scripts/ida/ida03-tracking-probes.mjs').read()
a = "    const impCounts = await JsonExport.importBundle({ db, bundle: orphanBundle });"
b = ("    // [WP1.2 harness] WP1-F-04 nay tu choi ca file (orphan_review_log): bat loi thay vi de probe sap.\n"
     "    let impCounts = { reviewLog: 'rejected' }; let impErr = null;\n"
     "    try { impCounts = await JsonExport.importBundle({ db, bundle: orphanBundle }); } catch (e) { impErr = e.code || String(e); }")
assert src.count(a) == 1
src = src.replace(a, b)
old = "(counts.reviewLog=${impCounts.reviewLog})`"
assert src.count(old) == 1
src = src.replace(old, "(counts.reviewLog=${impCounts.reviewLog}, importErr=${impErr})`")
open(S + '/ida-harness/ida03-tracking-probes.harness.mjs', 'w').write(src)
print('ok')
# --- WP1.2 D1: IDA-03-002 nay tu choi saveManualResult khong co testId (missing_test_id) — dung khuyen nghi IDA.
src = open(S + '/ida-harness/ida03-tracking-probes.harness.mjs').read()
a = "    await tracker.saveManualResult({ sessionId: null, resultId: '999999999', values: { totalQuestions: 100, correctCount: 80, wrongCount: 20, skippedCount: 0 } });"
b = ("    // [WP1.2 harness] IDA-03-002: ham nay nay tu choi (missing_test_id) thay vi ghi Result testId=null.\n"
     "    let manualErr = null;\n"
     "    try { await tracker.saveManualResult({ sessionId: null, resultId: '999999999', values: { totalQuestions: 100, correctCount: 80, wrongCount: 20, skippedCount: 0 } }); } catch (e) { manualErr = e.code || String(e); }\n"
     "    console.log('[WP1.2 harness] P03-02 partA saveManualResult rejected =', manualErr);")
assert src.count(a) == 1
src = src.replace(a, b)
open(S + '/ida-harness/ida03-tracking-probes.harness.mjs', 'w').write(src)
# --- WP1.2 D1: P02-05 goi build thieu selectorVersion (production luon truyen); harness them truong nay de do dung loi RangeError.
p2 = open(S + '/ida/scripts/ida/ida02-extension-probes.mjs').read()
a2 = "      { sessionId: U.uuid(), sequence: 1, globalSeq: 1 }"
assert p2.count(a2) == 1
p2 = p2.replace(a2, "      { sessionId: U.uuid(), sequence: 1, globalSeq: 1, selectorVersion: 's4-ida02' /* [WP1.2 harness] */ }")
open(S + '/ida-harness/ida02-extension-probes.harness.mjs', 'w').write(p2)
print('ok2')
# --- WP1.2 D2: P04-03 cho MOI loi goi xong roi moi commit -> voi bat ky co che loai tru dung (khoa hang / advisory /
# SERIALIZABLE) giao dich dau giu khoa cho commit, commit lai cho cac giao dich con lai: harness tu ket (client-side deadlock).
# Backend that commit tung yeu cau ngay khi ham tra ve. Harness commit/rollback ngay khi tung loi goi xong; dieu kien PASS giu nguyen.
p4 = open(S + '/ida/scripts/ida/ida04-central-db-probes.mjs').read()
a4 = """      const outcomes = await Promise.allSettled(
        conns.map((k, idx) => k.query(`select eos.register_device($1, '0.4.0', '1.3.0')`, [`race-${idx}`]))
      );
      await Promise.allSettled(conns.map((k, i) => (outcomes[i].status === 'fulfilled' ? k.query('commit') : k.query('rollback'))));"""
b4 = """      // [WP1.2 harness] commit/rollback ngay khi tung loi goi xong (nhu backend), thay vi cho tat ca.
      const outcomes = await Promise.allSettled(
        conns.map((k, idx) => k.query(`select eos.register_device($1, '0.4.0', '1.3.0')`, [`race-${idx}`])
          .then(async (r) => { await k.query('commit'); return r; }, async (e) => { await k.query('rollback'); throw e; }))
      );"""
assert p4.count(a4) == 1
p4 = p4.replace(a4, b4)
open(S + '/ida-harness/ida04-central-db-probes.harness.mjs', 'w').write(p4)
print('ok4')
# --- WP1.2 D4: P06-03 goi buildMigrationRequest voi BEGIN/COMMIT va mong no TRA VE chuoi (de chung minh loi). Sau IDA-06-003 ham
# tu choi bang exception EOS_TX_CONTROL (dung khuyen nghi IDA) -> probe sap. Harness bat loi: tu choi = allowsExplicitTx=false.
p6 = open(S + '/ida/scripts/ida/ida06-cloud-ops-probes.mjs').read()
a6 = """    const badMig = buildMigrationRequest({ version: '20261219000100', name: 'test_tx', sql: 'BEGIN;\\nSELECT 1;\\nCOMMIT;', sha: '0'.repeat(64) });
    const allowsExplicitTx = badMig.includes('BEGIN;\\nSELECT 1;\\nCOMMIT;');"""
b6 = """    // [WP1.2 harness] IDA-06-003: ham nay tu choi bang exception EOS_TX_CONTROL.
    let allowsExplicitTx = true; let txErr = null;
    try { const badMig = buildMigrationRequest({ version: '20261219000100', name: 'test_tx', sql: 'BEGIN;\\nSELECT 1;\\nCOMMIT;', sha: '0'.repeat(64) }); allowsExplicitTx = badMig.includes('BEGIN;\\nSELECT 1;\\nCOMMIT;'); }
    catch (e) { txErr = String(e.message).slice(0, 40); allowsExplicitTx = !/EOS_TX_CONTROL/.test(e.message); }
    console.log('[WP1.2 harness] P06-03 buildMigrationRequest rejected =', txErr);"""
assert p6.count(a6) == 1, 'a6'
p6 = p6.replace(a6, b6)
open(S + '/ida-harness/ida06-cloud-ops-probes.harness.mjs', 'w').write(p6)
print('ok6')
