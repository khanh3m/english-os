-- ENGLISH OS Central Database v0.3.3 — Migration 0014 (Phase 6C, ADR-0007, PO duyệt 2026-12-21): SRS v2 "ôn sớm không giãn".
-- Migration TIẾN: không sửa 0001–0013 (0011–0013 giữ nguyên checksum). Không thêm/bớt bảng hay cột; không đổi, không xoá dòng nhật ký
-- ôn nào (nhật ký vẫn chỉ-thêm). Chỉ thay THÂN hàm thuần eos.srs_replay (cùng chữ ký, cùng quyền — create or replace giữ grant/owner)
-- và ghi metadata phiên bản thuật toán. Bản dẫn xuất SRS luôn được tính lại từ nhật ký → không cần chuyển đổi dữ liệu.
-- CHỈ áp local/DB test. Áp lên dev thuộc gói G1 = 0011 + 0012 + 0013 + 0014, cần PO duyệt thực thi riêng.
--
-- Quy tắc v2 (= ReviewLog.step JS, SRS_ALGORITHM_VERSION = 2 — kiểm bằng test vector dùng chung):
--   Lượt graded là SỚM khi mục đã có lịch (đã có ≥ 1 lượt graded, dueAt ≠ null) và effAt < dueAt − 86 400 000 ms (24 giờ tuyệt đối,
--   không phụ thuộc múi giờ; effAt = effectiveAt ?? reviewedAt).
--   good sớm : ghi nhận (reviewCount + 1, lastGrade, lastReviewId, lastReviewedAt); intervalDays, ease, streak, dueAt GIỮ NGUYÊN.
--   hard sớm : như good sớm nhưng streak = 0.
--   again    : như v1 (sớm hay không) — interval 1, lapses + 1, ease − 0,20 (≥ 1,30), streak 0 → củng cố.
--   Lượt đúng hạn / quá hạn, mục mới, status_set: y hệt v1. Thứ tự phát lại, kẹp 3650 ngày, kiểm thời điểm hợp lệ: không đổi.

update eos.db_meta set value = '0.3.3', updated_at = now() where key = 'db_version';
insert into eos.db_meta (key, value) values ('srs_algorithm_version', '2')
  on conflict (key) do update set value = excluded.value, updated_at = now();

create or replace function eos.srs_replay(p_entries jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  e jsonb; iv int := 0; ease int := 250; lapses int := 0; streak int := 0; cnt int := 0; status_set text; last_grade text;
  last_id text; last_at bigint; due bigint; at bigint; ls text; lvl int;
  max_iv constant int := 3650;          -- = KnowledgeLimits.maxIntervalDays (JS) = db_meta srs_max_interval_days (F-02)
  early_ms constant bigint := 86400000; -- = ReviewLog.EARLY_THRESHOLD_MS (ADR-0007)
begin
  for e in
    select x from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) as t(x)
    order by coalesce((x ->> 'effectiveAt')::numeric, (x ->> 'reviewedAt')::numeric), (x ->> 'installId') collate "C",
             (x ->> 'clientSeq')::bigint, (x ->> 'reviewId') collate "C"
  loop
    if e ->> 'kind' = 'status_set' then
      status_set := e ->> 'status';
      continue;
    end if;
    -- Thời điểm phải nằm trong [2000-01-01, 2100-01-01] (ms) — như isMs của JS; ngoài phạm vi → lỗi, không tính tiếp.
    if coalesce((e ->> 'effectiveAt')::numeric, (e ->> 'reviewedAt')::numeric) is null
       or coalesce((e ->> 'effectiveAt')::numeric, (e ->> 'reviewedAt')::numeric) not between 946684800000 and 4102444800000 then
      raise exception 'eos:invalid_review_time' using errcode = '22023';
    end if;
    at := coalesce((e ->> 'effectiveAt')::numeric, (e ->> 'reviewedAt')::numeric)::bigint;
    if e ->> 'grade' is distinct from 'again' and cnt > 0 and due is not null and at < due - early_ms then
      -- v2 (ADR-0007): ôn SỚM được ghi nhận nhưng không giãn (cũng không rút) lịch; hard sớm chỉ đặt lại chuỗi nhớ.
      if e ->> 'grade' = 'hard' then streak := 0; end if;
    else
      -- Tính bằng bigint TRƯỚC khi kẹp max_iv (F-02: iv*ease tràn int4 ở lượt good thứ 20 trước đây).
      if e ->> 'grade' = 'again' then
        iv := 1; lapses := lapses + 1; ease := greatest(130, ease - 20); streak := 0;
      elsif e ->> 'grade' = 'hard' then
        iv := least(max_iv::bigint, greatest(1::bigint, (greatest(iv, 1)::bigint * 120 + 50) / 100))::int; streak := 0;
      else
        iv := case when iv = 0 then 1 when iv = 1 then 3 else least(max_iv::bigint, (iv::bigint * ease + 50) / 100)::int end;
        streak := streak + 1;
      end if;
      due := at + iv::bigint * 86400000;
    end if;
    cnt := cnt + 1; last_grade := e ->> 'grade'; last_id := e ->> 'reviewId'; last_at := at;
    if status_set is distinct from 'archived' then status_set := null; end if;
  end loop;
  ls := case when status_set is not null then status_set when cnt = 0 then 'new'
             when iv >= 30 and streak >= 2 then 'mastered' when iv >= 7 then 'reviewing' else 'learning' end;
  lvl := case when ls = 'mastered' and status_set = 'mastered' then 5 else least(5, streak + case when iv >= 30 then 1 else 0 end) end;
  return jsonb_build_object(
    'srs', case when cnt = 0 then null else jsonb_build_object('dueAt', due, 'intervalDays', iv, 'ease', (ease::numeric / 100)::float8,
                'lapses', lapses, 'streak', streak, 'reviewCount', cnt, 'lastGrade', last_grade, 'lastReviewId', last_id,
                'lastReviewedAt', last_at) end,
    'statusSet', status_set, 'learningStatus', ls, 'masteryLevel', lvl,
    'applied', jsonb_array_length(coalesce(p_entries, '[]'::jsonb)));
end $$;
comment on function eos.srs_replay(jsonb) is
  'Phát lại SRS thuần (số nguyên) — thuật toán v2 (ADR-0007, migration 0014): ôn sớm > 24 giờ trước hạn không giãn lịch. = ReviewLog.replay JS.';
