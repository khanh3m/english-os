-- Nhóm V — migration 0014 (ADR-0007 phương án A, PO duyệt 2026-12-21): SRS v2 "ôn sớm không giãn". Dữ liệu tổng hợp.
-- Vector đầy đủ (9 vector ADR + 400 nhật ký ngẫu nhiên JS ↔ SQL, nâng cấp 13 → 14) ở tests/node/srs_v2.test.js; ở đây kiểm
-- metadata, quyền/thuộc tính hàm và các ca biên của ngưỡng 24 giờ trực tiếp trong SQL.
begin;
\ir _helpers.psql
select plan(14);

-- e(ngày từ mốc, grade, seq): một lượt graded; mốc = 1 799 024 400 000 (= t0 của srs-early-review-vectors.json).
create function pg_temp.e(p_ms bigint, p_grade text, p_seq int) returns jsonb language sql as $$
  select jsonb_build_object('reviewId', '00000000-0000-4000-8000-' || lpad(p_seq::text, 12, '0'), 'kind', 'graded', 'grade', p_grade,
    'reviewedAt', 1799024400000 + p_ms, 'installId', '00000000-0000-4000-9000-000000000001', 'clientSeq', p_seq)
$$;
create function pg_temp.d(p_day numeric) returns bigint language sql as $$ select round(p_day * 86400000)::bigint $$;

select is((select value from eos.db_meta where key = 'db_version'), '0.3.4', 'V0: db_version 0.3.4 (0014 SRS v2 + 0015 G1 Stabilization)');
select is((select value from eos.db_meta where key = 'srs_algorithm_version'), '2', 'V0: srs_algorithm_version = 2 (= ReviewLog.SRS_ALGORITHM_VERSION)');
select is((select provolatile::text || case when prosecdef then 't' else 'f' end || coalesce(array_to_string(proconfig, ','), '')
           from pg_proc where oid = 'eos.srs_replay(jsonb)'::regprocedure), 'ifsearch_path=""', 'V0: srs_replay vẫn immutable, không SECURITY DEFINER, search_path rỗng');
select ok(not has_function_privilege('anon', 'eos.srs_replay(jsonb)', 'execute'), 'V0: anon không gọi được srs_replay (quyền giữ nguyên)');
select ok(has_function_privilege('authenticated', 'eos.knowledge_srs_replay(uuid)', 'execute')
          and not has_function_privilege('anon', 'eos.knowledge_srs_replay(uuid)', 'execute'), 'V0: knowledge_srs_replay chỉ authenticated');

-- 0, 1 (đúng hạn → iv 3, hạn = ngày 4). Lượt 3 ở ngày 2 (sớm hơn hạn 2 ngày).
select is(eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2), pg_temp.e(pg_temp.d(2), 'good', 3))) -> 'srs'
          -> 'intervalDays', '3'::jsonb, 'V1: good sớm 2 ngày → không giãn (v1 cũ: 8)');
select is((eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2), pg_temp.e(pg_temp.d(2), 'good', 3))) -> 'srs'
          ->> 'dueAt')::bigint, 1799024400000 + pg_temp.d(4), 'V1: good sớm giữ nguyên hạn cũ (ngày 4)');
select is(eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2), pg_temp.e(pg_temp.d(2), 'good', 3))) -> 'srs'
          -> 'reviewCount', '3'::jsonb, 'V1: lượt sớm vẫn được đếm (nhật ký không mất lượt nào)');
-- Ranh giới: hạn = ngày 4 → ngưỡng = ngày 3 đúng (hạn − 86 400 000 ms). Đúng ngưỡng → KHÔNG sớm; sớm hơn 1 ms → sớm.
select is(eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2), pg_temp.e(pg_temp.d(3), 'good', 3))) -> 'srs'
          -> 'intervalDays', '8'::jsonb, 'V2: đúng 24 giờ trước hạn → không sớm → giãn như v1');
select is(eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2), pg_temp.e(pg_temp.d(3) - 1, 'good', 3))) -> 'srs'
          -> 'intervalDays', '3'::jsonb, 'V2: sớm hơn ngưỡng 1 ms → sớm → không giãn');
select is((eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2), pg_temp.e(pg_temp.d(2), 'hard', 3))) -> 'srs')
          - array['dueAt', 'lastGrade', 'lastReviewId', 'lastReviewedAt', 'reviewCount', 'ease', 'lapses'],
          '{"intervalDays": 3, "streak": 0}'::jsonb, 'V3: hard sớm → giữ khoảng 3, streak = 0');
select is((eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2), pg_temp.e(pg_temp.d(2), 'again', 3))) -> 'srs')
          - array['dueAt', 'lastGrade', 'lastReviewId', 'lastReviewedAt', 'reviewCount', 'streak'],
          '{"intervalDays": 1, "ease": 2.3, "lapses": 1}'::jsonb, 'V4: again sớm → củng cố như v1 (khoảng 1, ease − 0,20, lapses + 1)');
-- effectiveAt (máy chủ kẹp khi lệch đồng hồ) quyết định "sớm", không phải reviewedAt.
select is(eos.srs_replay(jsonb_build_array(pg_temp.e(0, 'good', 1), pg_temp.e(pg_temp.d(1), 'good', 2),
          pg_temp.e(pg_temp.d(30), 'good', 3) || jsonb_build_object('effectiveAt', 1799024400000 + pg_temp.d(2), 'clockSkew', true))) -> 'srs'
          -> 'intervalDays', '3'::jsonb, 'V5: reviewedAt tương lai nhưng effectiveAt sớm → xét theo effectiveAt → không giãn');
select is(eos.srs_replay(jsonb_build_array(pg_temp.e(pg_temp.d(1), 'good', 1), pg_temp.e(0, 'good', 2))) -> 'srs' -> 'intervalDays', '3'::jsonb,
          'V6: hai lượt đầu (thứ tự nhận đảo) → lượt đầu theo thời điểm không bao giờ là sớm; lượt 2 đúng hạn → 3');

select * from finish();
rollback;
