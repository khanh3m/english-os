-- Nhóm G1S — migration 0015 (G1 Stabilization, DB 0.3.4). Dữ liệu tổng hợp. Các ca ĐỒNG THỜI (giao dịch thật trên nhiều kết nối)
-- ở tests/node/g1_stabilization.test.js; ở đây kiểm phần thuần SQL: WP12-F01 (attemptedCount), G1-F-03 (khử trùng reviewId),
-- G1-F-02 (xoá khi chưa có hồ sơ — một kết nối) và việc các hàm xoá lấy khoá user_data.
begin;
\ir _helpers.psql
select plan(16);

-- ---------------------------------------------------------------------------------------------- WP12-F01
select is(eos.result_summary_bounds_error('{"totalQuestions": 5, "attemptedCount": 10}'), 'summary_counts_exceed_total',
          'WP12-F01: attemptedCount 10 > totalQuestions 5 → lỗi (trước 0015: NULL)');
select is(eos.result_summary_bounds_error('{"totalQuestions": 5, "attemptedCount": 5, "correctCount": 3, "wrongCount": 2}'), null,
          'attemptedCount = totalQuestions → hợp lệ');
select is(eos.result_summary_bounds_error('{"attemptedCount": 10}'), null, 'thiếu totalQuestions (unknown) → không suy ra lỗi');
select is(eos.result_summary_bounds_error('{"totalQuestions": 5, "attemptedCount": null}'), null, 'attemptedCount null (unknown) → hợp lệ');

-- ---------------------------------------------------------------------------------------------- G1-F-03
create function pg_temp.r(p_seq int, p_day int, p_grade text default 'good') returns jsonb language sql as $$
  select jsonb_build_object('reviewId', '00000000-0000-4000-8000-' || lpad(p_seq::text, 12, '0'), 'knowledgeId', '00000000-0000-4000-a000-000000000001',
    'kind', 'graded', 'grade', p_grade, 'status', null, 'reviewedAt', 1799024400000 + p_day::bigint * 86400000,
    'installId', '00000000-0000-4000-9000-000000000001', 'clientSeq', p_seq, 'testData', false)
$$;
select is((eos.srs_replay(jsonb_build_array(pg_temp.r(1, 0), pg_temp.r(2, 1), pg_temp.r(1, 0), pg_temp.r(2, 1), pg_temp.r(1, 0))) ->> 'applied')::int, 2,
          'G1-F-03: 5 phần tử, 2 reviewId → applied = 2 (trước 0015: 5)');
select is(eos.srs_replay(jsonb_build_array(pg_temp.r(1, 0), pg_temp.r(2, 1), pg_temp.r(2, 1))) - 'applied',
          eos.srs_replay(jsonb_build_array(pg_temp.r(1, 0), pg_temp.r(2, 1))) - 'applied', 'bản trùng y hệt không đổi kết quả SRS');
select throws_ok($$select eos.srs_replay(jsonb_build_array(pg_temp.r(1, 0), pg_temp.r(1, 0, 'again')))$$, '22023', 'eos:review_conflict',
                 'cùng reviewId, khác grade → eos:review_conflict (không âm thầm chọn một)');
select throws_ok($$select eos.srs_replay(jsonb_build_array(pg_temp.r(1, 0), pg_temp.r(1, 0) || '{"testData": true}'))$$, '22023', 'eos:review_conflict',
                 'testData là nội dung (F-07): đổi cờ → xung đột');
select is((eos.srs_replay(jsonb_build_array(pg_temp.r(1, 0), (pg_temp.r(1, 0) - 'testData') || '{"effectiveAt": 1799024400000, "clockSkew": true, "schemaVersion": "1.3.0"}')) ->> 'applied')::int, 1,
          'khoá ngoài nội dung (effectiveAt, clockSkew, schemaVersion) và testData vắng ≡ false → vẫn là bản trùng');
select is(eos.srs_replay(jsonb_build_array(pg_temp.r(1, 0) || '{"effectiveAt": null}', pg_temp.r(1, 0) || '{"effectiveAt": 1799110800000, "clockSkew": true}')) -> 'srs' -> 'lastReviewedAt',
          '1799110800000'::jsonb, 'bản đầu thiếu effectiveAt, bản sau có → dùng effectiveAt (= ReviewLog.merge)');
select is((eos.srs_replay('[]'::jsonb) ->> 'applied')::int, 0, 'mảng rỗng → applied 0');
select is((eos.srs_replay(null) ->> 'applied')::int, 0, 'NULL → applied 0');

-- ---------------------------------------------------------------------------------------------- G1-F-02 (một kết nối)
insert into auth.users (id, aud, role) values ('bbbbbbbb-1500-4000-8000-000000000001', 'authenticated', 'authenticated');
select is((select count(*)::int from eos.profiles where user_id = 'bbbbbbbb-1500-4000-8000-000000000001'), 0, 'người dùng hợp lệ, chưa có hồ sơ');
select eos_test.login('bbbbbbbb-1500-4000-8000-000000000001');
select lives_ok($$select eos.delete_my_records('knowledge', array['bbbbbbbb-1500-4000-8000-0000000000aa'])$$, 'G1-F-02: delete_my_records không còn 23503');
select lives_ok($$select eos.delete_my_knowledge_by_filter(array['tip'], null, null, 'DELETE_KNOWLEDGE_SELECTION')$$, 'G1-F-02: xoá theo bộ lọc không còn 23503');
select lives_ok($$select eos.delete_all_my_learning_data('DELETE_ALL_MY_LEARNING_DATA')$$, 'G1-F-02: xoá toàn bộ không còn 23503');
select eos_test.logout();

select * from finish();
rollback;
