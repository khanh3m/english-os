-- ENGLISH OS Central Database v0.3.0 — Migration 0011 (Phase 6B WP1): Knowledge Bank 1.3 + nhật ký ôn chỉ-thêm.
-- Migration TIẾN: không sửa 10 migration đã áp dụng. Chỉ THÊM cột/bảng/hàm và thay (create or replace) hàm với CÙNG chữ ký.
-- Mọi cột mới có giá trị mặc định → dòng hiện có hợp lệ ngay, không cần sửa dữ liệu ngoài phép điền mặc định.
--
-- Nội dung:
--   1. Hàm thuần: khoá chuẩn hoá N1–N4, senseKey, context, provenance, độ sẵn sàng ôn ("Chờ bổ sung"), so sánh phiên bản.
--   2. knowledge_entries: 10 loại, origin user|rules|import, sense_key, normalized_key (sinh), context, provenance, learning_status.
--   3. knowledge_review_log: luồng chỉ-thêm (idempotent theo (user_id, review_id)), lệch đồng hồ, xoá theo mục, giới hạn.
--   4. Nhập: map_knowledge theo phiên bản (1.2 không chạm cột 1.3), kiểm trước (origin/provenance bất biến, chặn trùng theo
--      type+normalized_key+sense_key, giới hạn), ingest_review_log; phân loại schema 1.3 = known.
--   5. Đọc: pull_entities/get_entity 3 tham số = PHÉP CHIẾU 1.2 (backend 0.1 + client 0.3.1 không thấy loại mới, không thấy
--      trường mới); bản 4 tham số theo schema client. sync_status thêm capabilities. touch_device. Phát lại SRS (số nguyên).
--   6. Xuất/xoá: nhật ký ôn có trong xuất dữ liệu; xoá mục / xoá toàn bộ xoá luôn nhật ký (FK cascade).
-- Bản nháp AI / gợi ý bị từ chối KHÔNG có bảng nào ở đây: chúng chỉ tồn tại trên thiết bị (reviewState ≠ confirmed bị từ chối).

-- ---------------------------------------------------------------------------------------------- 1. hàm thuần
-- So sánh phiên bản 1.x.y theo số (không theo chuỗi: '1.10.0' > '1.9.0'). Sai định dạng → false.
create function eos.schema_at_least(p text, p_min text) returns boolean
language sql immutable parallel safe set search_path = ''
as $$
  select case when p ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' and p_min ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'
              then string_to_array(p, '.')::int[] >= string_to_array(p_min, '.')::int[] else false end
$$;

-- N1 (= knowledge_title_key cũ) + N2 (thống nhất nháy/gạch). Tương đương KnowledgeModel.baseKey (JS) — kiểm bằng vector chung
-- lac-copilot/tests/fixtures/knowledge-v13-vectors.json (test node DB-PARITY).
create function eos.knowledge_base_key(p text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select btrim(regexp_replace(btrim(regexp_replace(lower(normalize(translate(coalesce(p, ''),
           U&'\2018\2019\201A\201B\02BC\0060\00B4\201C\201D\201E\201F\2010\2011\2012\2013\2014\2015\2212',
           repeat(chr(39), 7) || repeat('"', 4) || repeat('-', 7)), NFC)), '\s+', ' ', 'g')), '[\s.,;:!?' || chr(8230) || ']+$', ''))
$$;

-- Khoá chuẩn hoá theo loại (N3: vocabulary/phrasalVerb bỏ "to "; vocabulary bỏ a/an/the; N4: idiom/collocation sb/sth).
create function eos.knowledge_normalized_key(p_type text, p_title text) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
declare k text := eos.knowledge_base_key(p_title); m text[];
begin
  if k = '' then return ''; end if;
  if p_type in ('vocabulary', 'phrasalVerb') then
    m := regexp_match(k, '^to (.+)$');
    if m is not null then k := m[1]; end if;
  end if;
  if p_type = 'vocabulary' then
    m := regexp_match(k, '^(?:a|an|the) (.+)$');
    if m is not null then k := m[1]; end if;
  end if;
  if p_type in ('idiom', 'collocation') then
    k := array_to_string(array(
      select case when w in ('sb', 'sb.', 'someone', 'somebody', 'smb', 'smb.') then 'sb'
                  when w in ('sth', 'sth.', 'something', 'smth', 'smth.') then 'sth' else w end
      from unnest(string_to_array(k, ' ')) with ordinality as t(w, i) order by i), ' ');
  end if;
  return btrim(k);
end $$;

-- senseKey là KHOÁ: NFC, chữ thường, gộp khoảng trắng. '' = chưa phân nghĩa.
create function eos.knowledge_sense_key(p text) returns text
language sql immutable parallel safe set search_path = ''
as $$ select btrim(regexp_replace(lower(normalize(coalesce(p, ''), NFC)), '\s+', ' ', 'g')) $$;

create function eos.knowledge_types_v12() returns text[]
language sql immutable parallel safe set search_path = ''
as $$ select array['vocabulary','grammar','collocation','paraphrase','tip','errorPattern','personalNote'] $$;

create function eos.knowledge_types() returns text[]
language sql immutable parallel safe set search_path = ''
as $$ select eos.knowledge_types_v12() || array['phrasalVerb','idiom','insight'] $$;

-- Ngữ cảnh do NGƯỜI DÙNG soạn (không bao giờ là câu hỏi/đáp án/transcript STUDY4): {text ≤ 500, authoredBy 'user', sourceKind}.
create function eos.knowledge_context_error(p jsonb) returns text
language plpgsql immutable set search_path = ''
as $$
declare k text; t text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return null; end if;
  if jsonb_typeof(p) <> 'object' then return 'invalid_context'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('text', 'authoredBy', 'sourceKind') then return 'invalid_context'; end if;
  end loop;
  if jsonb_typeof(p -> 'text') is distinct from 'string' then return 'invalid_context'; end if;
  t := p ->> 'text';
  if char_length(t) > 500 or t ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]' then return 'invalid_context'; end if;
  if (p ->> 'authoredBy') is distinct from 'user' or jsonb_typeof(p -> 'authoredBy') <> 'string' then return 'invalid_context'; end if;
  if jsonb_typeof(p -> 'sourceKind') is distinct from 'string'
     or (p ->> 'sourceKind') not in ('own_sentence', 'user_typed', 'none') then return 'invalid_context'; end if;
  if (p ->> 'sourceKind') = 'none' and t <> '' then return 'invalid_context'; end if;
  if (p ->> 'sourceKind') <> 'none' and t !~ '\S' then return 'invalid_context'; end if;
  return null;
end $$;

-- Nguồn gốc kiến thức không do người dùng gõ tay. Không lưu văn bản đầu vào (chỉ băm), signal là nhãn, không phải xác suất.
create function eos.knowledge_provenance_error(p jsonb, p_origin text) returns text
language plpgsql immutable set search_path = ''
as $$
declare k text; c numeric;
begin
  if p_origin is null or p_origin = 'user' then
    return case when p is null or jsonb_typeof(p) = 'null' then null else 'unexpected_provenance' end;
  end if;
  if p is null or jsonb_typeof(p) = 'null' then return 'missing_provenance'; end if;
  if jsonb_typeof(p) <> 'object' then return 'invalid_provenance'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('generator', 'generatorVersion', 'ruleId', 'inputHash', 'createdAt', 'signal', 'editedByUser') then
      return 'invalid_provenance';
    end if;
  end loop;
  if jsonb_typeof(p -> 'generator') is distinct from 'string' or (p ->> 'generator') <> p_origin then return 'invalid_provenance'; end if;
  if jsonb_typeof(p -> 'generatorVersion') is distinct from 'string' or (p ->> 'generatorVersion') !~ '^[0-9A-Za-z._-]{1,20}$' then
    return 'invalid_provenance';
  end if;
  if coalesce(jsonb_typeof(p -> 'ruleId'), 'null') <> 'null'
     and (jsonb_typeof(p -> 'ruleId') <> 'string' or (p ->> 'ruleId') !~ '^[A-Za-z0-9._:-]{1,60}$') then return 'invalid_provenance'; end if;
  if coalesce(jsonb_typeof(p -> 'inputHash'), 'null') <> 'null'
     and (jsonb_typeof(p -> 'inputHash') <> 'string' or (p ->> 'inputHash') !~ '^[0-9a-f]{64}$') then return 'invalid_provenance'; end if;
  if jsonb_typeof(p -> 'createdAt') is distinct from 'number' then return 'invalid_provenance'; end if;
  c := (p ->> 'createdAt')::numeric;
  if c < 946684800000 or c > 4102444800000 or c <> trunc(c) then return 'invalid_provenance'; end if;
  if coalesce(jsonb_typeof(p -> 'signal'), 'null') <> 'null'
     and (jsonb_typeof(p -> 'signal') <> 'string' or (p ->> 'signal') not in ('strong', 'weak')) then return 'invalid_provenance'; end if;
  if p_origin = 'rules' and (coalesce(jsonb_typeof(p -> 'ruleId'), 'null') = 'null' or coalesce(jsonb_typeof(p -> 'inputHash'), 'null') = 'null'
                             or coalesce(jsonb_typeof(p -> 'signal'), 'null') = 'null') then return 'invalid_provenance'; end if;
  if jsonb_typeof(p -> 'editedByUser') is distinct from 'boolean' then return 'invalid_provenance'; end if;
  return null;
end $$;

-- "Chờ bổ sung" là TRẠNG THÁI DẪN XUẤT từ nội dung (không lưu). Khoá chuẩn 1.3 + khoá form cũ ≤ 0.3.1.
-- 'archived' | 'not_reviewable' (insight) | 'incomplete' | 'ready'. Tương đương KnowledgeModel.reviewReadiness.
create function eos.knowledge_review_readiness(p_type text, p_title text, p_fields jsonb, p_learning_status text) returns text
language plpgsql immutable set search_path = ''
as $$
declare spec text[][]; g int; ok boolean; k text; f jsonb := coalesce(p_fields, '{}'::jsonb);
begin
  if p_learning_status = 'archived' then return 'archived'; end if;
  spec := case p_type
    when 'vocabulary'   then array[array['meaning', 'meaningVi', '']]
    when 'paraphrase'   then array[array['meaning', 'meaningVi', 'paraphrase']]
    when 'collocation'  then array[array['meaning', 'meaningVi', '']]
    when 'phrasalVerb'  then array[array['meaning', 'meaningVi', '']]
    when 'idiom'        then array[array['meaning', 'meaningVi', '']]
    when 'grammar'      then array[array['pattern', 'usage', 'rule']]
    when 'tip'          then array[array['tipText', 'content', '']]
    when 'errorPattern' then array[array['wrong', 'description'], array['right', 'remedy']]
    when 'personalNote' then array[array['text', 'content', '']]
    else null end;
  if spec is null then return 'not_reviewable'; end if;
  if coalesce(p_title, '') !~ '\S' then return 'incomplete'; end if;
  for g in 1 .. array_length(spec, 1) loop
    ok := false;
    foreach k in array spec[g:g] loop
      if k <> '' and jsonb_typeof(f -> k) = 'string' and (f ->> k) ~ '\S' then ok := true; end if;
    end loop;
    if not ok then return 'incomplete'; end if;
  end loop;
  return 'ready';
end $$;

-- ---------------------------------------------------------------------------------------------- 2. knowledge_entries 1.3
alter table eos.knowledge_entries drop constraint knowledge_entries_type_check;
alter table eos.knowledge_entries add constraint knowledge_entries_type_check
  check (type in ('vocabulary', 'grammar', 'collocation', 'paraphrase', 'tip', 'errorPattern', 'personalNote',
                  'phrasalVerb', 'idiom', 'insight'));
alter table eos.knowledge_entries drop constraint knowledge_entries_origin_check;
alter table eos.knowledge_entries add constraint knowledge_entries_origin_check check (origin in ('user', 'rules', 'import'));

alter table eos.knowledge_entries
  add column sense_key       text not null default ''
    constraint knowledge_entries_sense_key_check
    check (char_length(sense_key) <= 40 and sense_key !~ '[[:cntrl:]<>]' and sense_key = eos.knowledge_sense_key(sense_key)),
  add column normalized_key  text generated always as (eos.knowledge_normalized_key(type, title)) stored,
  add column context         jsonb constraint knowledge_entries_context_check check (eos.knowledge_context_error(context) is null),
  add column provenance      jsonb,
  add column learning_status text not null default 'new'
    constraint knowledge_entries_learning_status_check
    check (learning_status in ('new', 'learning', 'reviewing', 'mastered', 'archived'));
alter table eos.knowledge_entries add constraint knowledge_entries_provenance_check
  check (eos.knowledge_provenance_error(provenance, origin) is null);

-- Điền mặc định cho dòng hiện có giống KnowledgeModel.upgrade: mastery ≥ 4 → 'reviewing', còn lại 'new'. Không đổi cột nào khác.
-- Dòng được cập nhật nhận change_seq mới (trigger); revision KHÔNG tăng (không phải sửa của người dùng). Phép chiếu 1.2 của dòng
-- không đổi nên client 0.3.1 kéo về chỉ thấy cùng nội dung.
update eos.knowledge_entries set learning_status = 'reviewing' where mastery_level >= 4 and learning_status = 'new';

comment on column eos.knowledge_entries.sense_key is 'Khoá nghĩa (1.3): phân biệt các nghĩa của cùng thuật ngữ. "" = chưa phân nghĩa.';
comment on column eos.knowledge_entries.normalized_key is 'Khoá chuẩn hoá N1–N4 (sinh từ type + title) — chặn trùng cùng (type, normalized_key, sense_key).';
comment on column eos.knowledge_entries.context is 'Ngữ cảnh do người dùng tự soạn {text, authoredBy:user, sourceKind}. Không bao giờ là nội dung STUDY4.';
comment on column eos.knowledge_entries.provenance is 'Nguồn gốc khi origin ≠ user (rules/import): bộ sinh, phiên bản, ruleId, băm đầu vào, signal, editedByUser.';
comment on column eos.knowledge_entries.learning_status is 'Trạng thái học (client dẫn xuất từ nhật ký ôn). "Chờ bổ sung" KHÔNG lưu — xem knowledge_review_readiness.';

create index knowledge_user_norm_sense_idx on eos.knowledge_entries (user_id, type, normalized_key, sense_key) where normalized_key <> '';
create index knowledge_user_status_idx on eos.knowledge_entries (user_id, learning_status);

-- ---------------------------------------------------------------------------------------------- 3. nhật ký ôn chỉ-thêm
create table eos.knowledge_review_log (
  user_id          uuid not null,
  review_id        uuid not null,
  knowledge_id     uuid not null,
  kind             text not null check (kind in ('graded', 'status_set')),
  grade            text check (grade is null or grade in ('again', 'hard', 'good')),
  status           text check (status is null or status in ('new', 'learning', 'reviewing', 'mastered', 'archived')),
  reviewed_at      timestamptz not null,
  effective_at     timestamptz not null,
  clock_skew       boolean not null default false,
  install_id       uuid not null,
  client_seq       bigint not null check (client_seq between 1 and 1000000000000),
  content_hash     text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  test_data        boolean not null default false,
  schema_version   text not null default '1.3.0' check (eos.is_schema_version(schema_version)),
  source_device_id uuid,
  received_at      timestamptz not null default now(),
  primary key (user_id, review_id),
  foreign key (user_id, knowledge_id) references eos.knowledge_entries (user_id, knowledge_id) on delete cascade,
  foreign key (user_id, source_device_id) references eos.devices (user_id, device_id) on delete set null (source_device_id),
  check ((kind = 'graded' and grade is not null and status is null) or (kind = 'status_set' and grade is null)),
  check (effective_at <= received_at + interval '5 minutes')
);
comment on table eos.knowledge_review_log is
  'Nhật ký ôn chỉ-thêm (1.3). Mỗi lượt ôn / đặt trạng thái là một dòng bất biến; SRS = phát lại theo (effective_at, install_id, '
  'client_seq, review_id). Không chứa nội dung câu hỏi/đáp án. Xoá mục kiến thức xoá nhật ký của mục (bia mộ thắng).';
create index knowledge_review_log_order_idx on eos.knowledge_review_log (user_id, knowledge_id, effective_at, install_id, client_seq, review_id);

alter table eos.knowledge_review_log enable row level security;
revoke all on eos.knowledge_review_log from public, anon, authenticated;
grant select on eos.knowledge_review_log to authenticated;
grant all on eos.knowledge_review_log to service_role;
create policy knowledge_review_log_select_own on eos.knowledge_review_log for select to authenticated
  using (user_id = (select auth.uid()));

-- Bất biến: không ai (kể cả hàm, kể cả service_role) được UPDATE NỘI DUNG dòng nhật ký. Xoá chỉ qua cascade / xoá dữ liệu theo yêu cầu.
-- WP1.1 (F-01): FK nguồn-thiết-bị là ON DELETE SET NULL (source_device_id) — khi xoá thiết bị (trực tiếp, hoặc do xoá tài khoản /
-- auth.users cascade) Postgres phát một UPDATE nội bộ chỉ null hoá cột liên kết. Ngoại lệ DUY NHẤT được cho phép, và chỉ khi thoả
-- ĐỒNG THỜI mọi điều kiện (không dựa riêng vào pg_trigger_depth):
--   (1) pg_trigger_depth() > 1 — đang chạy bên trong hành động RI (không phải câu UPDATE gõ trực tiếp ở mức 1);
--   (2) OLD.source_device_id có giá trị, NEW.source_device_id là NULL — đúng hình dạng SET NULL;
--   (3) mọi cột khác giữ nguyên từng giá trị (so to_jsonb trừ source_device_id) — nội dung bất biến;
--   (4) thiết bị nguồn ĐÃ không còn trong eos.devices (RI chạy sau khi dòng cha bị xoá) — không thể "tháo liên kết" thiết bị còn sống.
-- Mọi trường hợp khác → eos:review_log_append_only. Không tắt trigger, không cấp thêm UPDATE.
create function eos.trg_review_log_append_only() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1
     and old.source_device_id is not null and new.source_device_id is null
     and (to_jsonb(new) - 'source_device_id') = (to_jsonb(old) - 'source_device_id')
     and not exists (select 1 from eos.devices d where d.user_id = old.user_id and d.device_id = old.source_device_id) then
    return new;
  end if;
  raise exception 'eos:review_log_append_only' using errcode = '42501';
end $$;
revoke all on function eos.trg_review_log_append_only() from public, anon, authenticated;
create trigger knowledge_review_log_append_only before update on eos.knowledge_review_log
  for each row execute function eos.trg_review_log_append_only();

-- change_seq như các thực thể khác (WP4 dùng để kéo nhật ký về thiết bị khác).
alter table eos.knowledge_review_log add column change_seq bigint;
create trigger knowledge_review_log_change_seq before insert on eos.knowledge_review_log
  for each row execute function eos.trg_change_seq();
alter table eos.knowledge_review_log alter column change_seq set not null;
create index knowledge_review_log_user_change_idx on eos.knowledge_review_log (user_id, change_seq);

alter table eos.sync_batches drop constraint sync_batches_batch_kind_check;
alter table eos.sync_batches add constraint sync_batches_batch_kind_check
  check (batch_kind in ('events', 'session', 'result', 'note', 'review_item', 'knowledge', 'review_log'));

-- Phát lại SRS (thuần, số nguyên — khớp ReviewLog.step/derive JS). p_entries: mảng {reviewId, kind, grade, status, reviewedAt,
-- effectiveAt?, installId, clientSeq} (ms). Trả {srs|null, statusSet, learningStatus, masteryLevel, applied}.
create function eos.srs_replay(p_entries jsonb) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  e jsonb; iv int := 0; ease int := 250; lapses int := 0; streak int := 0; cnt int := 0; status_set text; last_grade text;
  last_id text; last_at bigint; due bigint; at bigint; ls text; lvl int;
  max_iv constant int := 3650;   -- = KnowledgeLimits.maxIntervalDays (JS) = db_meta srs_max_interval_days (F-02)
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
    -- Tính bằng bigint TRƯỚC khi kẹp max_iv (F-02: iv*ease tràn int4 ở lượt good thứ 20 trước đây).
    if e ->> 'grade' = 'again' then
      iv := 1; lapses := lapses + 1; ease := greatest(130, ease - 20); streak := 0;
    elsif e ->> 'grade' = 'hard' then
      iv := least(max_iv::bigint, greatest(1::bigint, (greatest(iv, 1)::bigint * 120 + 50) / 100))::int; streak := 0;
    else
      iv := case when iv = 0 then 1 when iv = 1 then 3 else least(max_iv::bigint, (iv::bigint * ease + 50) / 100)::int end;
      streak := streak + 1;
    end if;
    cnt := cnt + 1; last_grade := e ->> 'grade'; last_id := e ->> 'reviewId'; last_at := at;
    due := at + iv::bigint * 86400000;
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

create function eos.to_client_review_entry(r eos.knowledge_review_log) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('reviewId', r.review_id, 'knowledgeId', r.knowledge_id, 'kind', r.kind, 'grade', r.grade, 'status', r.status,
    'reviewedAt', eos.ts_ms(r.reviewed_at), 'effectiveAt', eos.ts_ms(r.effective_at), 'clockSkew', r.clock_skew,
    'installId', r.install_id, 'clientSeq', r.client_seq, 'testData', r.test_data, 'schemaVersion', r.schema_version)
$$;

-- SRS của một mục của CHÍNH người dùng (phát lại toàn bộ nhật ký). WP5 sẽ thêm bộ đệm; WP1 chỉ cung cấp phép tính chuẩn.
create function eos.knowledge_srs_replay(p_knowledge_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user();
begin
  -- F-07: lượt ôn testData KHÔNG BAO GIỜ ảnh hưởng SRS của mục học thật (= ReviewLog.replay JS với parentTestData).
  return eos.srs_replay(coalesce((select jsonb_agg(eos.to_client_review_entry(r)) from eos.knowledge_review_log r
                                  join eos.knowledge_entries k on k.user_id = r.user_id and k.knowledge_id = r.knowledge_id
                                  where r.user_id = uid and r.knowledge_id = p_knowledge_id and (not r.test_data or k.test_data)),
                                 '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------------------------- 4. nhập
-- 1.3 là "known": khoá lạ ở bản ghi 1.3 bị từ chối (unknown_field) thay vì bỏ qua.
create or replace function eos.classify_schema_version(p text) returns text
language plpgsql immutable parallel safe set search_path = ''
as $$
declare m text[];
begin
  if p is null then return 'invalid'; end if;
  m := regexp_match(p, '^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$');
  if m is null then return 'invalid'; end if;
  if m[1]::int <> 1 then return 'incompatible_major'; end if;
  if m[2]::int <= 3 then return 'known'; end if;
  return 'future_minor';
end $$;

-- Knowledge (client) → cột. Bản ghi < 1.3: CHỈ cột của 1.2 (không có origin — giữ nguyên giá trị đã lưu; không chạm sense_key/
-- context/provenance/learning_status) → client 0.3.1 sửa mục không làm mất trường mới. Bản ghi ≥ 1.3: đủ trường.
create or replace function eos.map_knowledge(p jsonb) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  f record; k jsonb; sv text; src jsonb; m jsonb; tags text[]; v13 boolean; origin text; sk text; e text; out jsonb;
  allowed text[] := array['knowledgeId','type','title','fields','note','tags','errorCategory','source','mastery','origin','testData',
                          'testDataReason','createdAt','updatedAt','schemaVersion'];
begin
  sv := eos.f_text(p, 'schemaVersion', 11);
  v13 := sv is not null and eos.classify_schema_version(sv) in ('known', 'future_minor') and eos.schema_at_least(sv, '1.3.0');
  if v13 then allowed := allowed || array['senseKey','context','provenance','reviewState','learningStatus']; end if;
  select * into f from eos.filter_top_keys(p, allowed, sv);
  k := f.filtered;
  e := eos.knowledge_fields_error(k -> 'fields');
  if e is not null then
    if e = 'fields_forbidden_key' then perform eos.reject('sensitive_field'); end if;
    perform eos.reject('invalid_field:fields');
  end if;
  src := coalesce(nullif(k -> 'source', 'null'::jsonb), '{}'::jsonb);
  perform eos.f_object_keys(src, 'source', array['sessionId','testId','resultId','qid','questionNumber','partLabel']);
  m := k -> 'mastery';
  if m is null or jsonb_typeof(m) <> 'object' then perform eos.reject('invalid_field:mastery'); end if;
  perform eos.f_object_keys(m, 'mastery', array['level','label','reviewCount','lastReviewedAt']);
  tags := eos.f_text_array(k, 'tags', 10, 40, '^[^[:cntrl:]<>]+$');

  if v13 then
    -- Bản nháp AI / gợi ý bị từ chối không bao giờ được đồng bộ.
    if coalesce(jsonb_typeof(k -> 'reviewState'), 'null') <> 'null' and (k ->> 'reviewState') is distinct from 'confirmed' then
      perform eos.reject('draft_not_syncable');
    end if;
    origin := coalesce(eos.f_enum(k, 'origin', array['user','rules','import'], false), 'user');
    if coalesce(jsonb_typeof(k -> 'senseKey'), 'null') not in ('null', 'string') then perform eos.reject('invalid_sense_key'); end if;
    sk := coalesce(k ->> 'senseKey', '');
    if char_length(sk) > 40 or sk ~ '[[:cntrl:]<>]' then perform eos.reject('invalid_sense_key'); end if;
    if sk <> eos.knowledge_sense_key(sk) then perform eos.reject('sense_key_not_normalized'); end if;
    e := eos.knowledge_context_error(k -> 'context');
    if e is not null then perform eos.reject(e); end if;
    e := eos.knowledge_provenance_error(nullif(k -> 'provenance', 'null'::jsonb), origin);
    if e is not null then perform eos.reject(e); end if;
  elsif k ? 'origin' and jsonb_typeof(k -> 'origin') <> 'null' and (k ->> 'origin') is distinct from 'user' then
    perform eos.reject('invalid_field:origin');   -- lược đồ ≤ 1.2 chỉ có kiến thức do người dùng tạo
  end if;

  out := jsonb_build_object(
    'knowledge_id', eos.f_uuid(k, 'knowledgeId'),
    'type', eos.f_enum(k, 'type', case when v13 then eos.knowledge_types() else eos.knowledge_types_v12() end),
    'title', coalesce(eos.f_text(k, 'title', 200), ''),
    'fields', k -> 'fields',
    'note', coalesce(eos.f_text(k, 'note', 3000), ''),
    'error_category', eos.f_text(k, 'errorCategory', 40),
    'source_session_id', eos.f_uuid(src, 'sessionId', false),
    'source_test_id', eos.f_s4id(src, 'testId'),
    'source_result_id', eos.f_s4id(src, 'resultId'),
    'source_qid', eos.f_s4id(src, 'qid'),
    'source_question_number', eos.f_int(src, 'questionNumber', 0, 1000000000, false),
    'source_part_label', eos.f_text(src, 'partLabel', 80),
    'mastery_level', eos.f_int(m, 'level', 0, 5),
    'mastery_label', eos.f_enum(m, 'label', array['Mới gặp','Đã xem','Đang làm quen','Khá quen','Tự tin','Vững vàng'], false),
    'mastery_review_count', eos.f_int(m, 'reviewCount', 0, 1000000, false),
    'mastery_last_reviewed_at', eos.f_ms(m, 'lastReviewedAt', false),
    'test_data', coalesce(eos.f_bool(k, 'testData'), false),
    'test_data_reason', eos.f_text(k, 'testDataReason', 60),
    'schema_version', coalesce(sv, '1.0.0'),
    'client_created_at', eos.f_ms(k, 'createdAt'),
    'client_updated_at', eos.f_ms(k, 'updatedAt'),
    '_key', k ->> 'knowledgeId',
    '_ignored', to_jsonb(f.ignored),
    '_tags', to_jsonb(tags),
    '_v13', v13);
  if v13 then
    out := out || jsonb_build_object('origin', origin, 'sense_key', sk, 'context', nullif(k -> 'context', 'null'::jsonb),
                                     -- F-05: dạng chuẩn — khoá giá trị null ≡ khoá vắng mặt (khớp knowledgeModel.canonicalProvenance JS).
                                     'provenance', jsonb_strip_nulls(nullif(k -> 'provenance', 'null'::jsonb)));
    if coalesce(jsonb_typeof(k -> 'learningStatus'), 'null') <> 'null' then
      out := out || jsonb_build_object('learning_status',
        eos.f_enum(k, 'learningStatus', array['new','learning','reviewing','mastered','archived']));
    end if;
  end if;
  return out;
end $$;

-- Kiểm trước khi áp ảnh chụp kiến thức (sau map_knowledge). Trả dòng đã điều chỉnh (bỏ "_v13").
--  • giới hạn 20 000 mục / người dùng (chỉ khi tạo mới) — an toàn đồng thời nhờ khoá tư vấn theo người dùng mà
--    ingest_entity_snapshots lấy ở ĐẦU lô kiến thức (F-06); hàm này không tự lấy khoá đó.
--  • ảnh chụp < 1.3 lên mục có loại mới → type_not_supported_by_client; giữ schema_version ≥ 1.3 đã lưu
--  • ảnh chụp ≥ 1.3: origin bất biến; provenance bất biến trừ editedByUser (chỉ false → true)
--  • chặn trùng — CHỈ khi tạo mới hoặc khi khoá đổi (sửa mục không đổi khoá luôn được, kể cả khi dữ liệu cũ đã trùng):
--      ≥ 1.3: (type, normalized_key, sense_key);  1.2.x: luật cũ (type, title_key);  < 1.2: không chặn (dữ liệu lịch sử).
create function eos.knowledge_precheck(p_user_id uuid, p_row jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  cur eos.knowledge_entries; has_cur boolean; v13 boolean := coalesce((p_row ->> '_v13')::boolean, false); out jsonb := p_row - '_v13';
  typ text := p_row ->> 'type'; nk text; sk text; tk text; dup uuid; kid uuid := (p_row ->> 'knowledge_id')::uuid;
begin
  select * into cur from eos.knowledge_entries where user_id = p_user_id and knowledge_id = kid;
  has_cur := found;
  if not has_cur then
    if (select count(*) from eos.knowledge_entries where user_id = p_user_id) >= 20000 then perform eos.reject('knowledge_limit_reached'); end if;
  elsif not v13 then
    if not (cur.type = any (eos.knowledge_types_v12())) then perform eos.reject('type_not_supported_by_client'); end if;
    if eos.schema_at_least(cur.schema_version, '1.3.0') then out := out - 'schema_version'; end if;
  else
    if (p_row ->> 'origin') is distinct from cur.origin then perform eos.reject('origin_immutable'); end if;
    if cur.provenance is not null then
      if jsonb_strip_nulls(p_row -> 'provenance') - 'editedByUser' is distinct from jsonb_strip_nulls(cur.provenance) - 'editedByUser' then
        perform eos.reject('provenance_immutable');
      end if;
      if (cur.provenance ->> 'editedByUser')::boolean then
        out := jsonb_set(out, '{provenance,editedByUser}', 'true'::jsonb);
      end if;
    end if;
  end if;

  if v13 then
    nk := eos.knowledge_normalized_key(typ, p_row ->> 'title');
    sk := coalesce(p_row ->> 'sense_key', '');
    if nk <> '' and (not has_cur or (cur.type, cur.normalized_key, cur.sense_key) is distinct from (typ, nk, sk)) then
      perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || '|' || typ || '|' || nk || '|' || sk, 0));
      select knowledge_id into dup from eos.knowledge_entries
      where user_id = p_user_id and type = typ and normalized_key = nk and sense_key = sk and knowledge_id <> kid limit 1;
      if dup is not null then perform eos.reject('duplicate_knowledge'); end if;
    end if;
  elsif eos.schema_at_least(p_row ->> 'schema_version', '1.2.0') then
    tk := eos.knowledge_title_key(p_row ->> 'title');
    if tk <> '' and (not has_cur or (cur.type, cur.title_key) is distinct from (typ, tk)) then
      perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || '|' || typ || '|' || tk, 0));
      select knowledge_id into dup from eos.knowledge_entries
      where user_id = p_user_id and type = typ and title_key = tk and knowledge_id <> kid limit 1;
      if dup is not null then perform eos.reject('duplicate_knowledge'); end if;
    end if;
  end if;
  return out;
end $$;
revoke all on function eos.knowledge_precheck(uuid, jsonb) from public, anon, authenticated;

-- Thay khối chặn trùng cũ bằng eos.knowledge_precheck (cùng chữ ký, các loại thực thể khác giữ nguyên).
create or replace function eos.ingest_entity_snapshots(p_device_id uuid, p_batch_id uuid, p_entity_type text, p_records jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user();
  t record; replay jsonb; item jsonb; rec jsonb; i int := -1; row jsonb; key text; ignored text[]; base int;
  res record; outcome text; reason text; retryable boolean; cur_rev int; cname text;
begin
  select * into t from eos.entity_table(p_entity_type);
  -- F-06: tuần tự hoá các lô KIẾN THỨC của cùng người dùng (giới hạn 20 000 mục không bị vượt khi nhiều giao dịch đồng thời).
  -- Lấy TRƯỚC mọi khoá dòng / khoá chặn trùng của lô → thứ tự khoá cố định, không deadlock. Khoá giải phóng khi giao dịch kết thúc.
  if p_entity_type = 'knowledge' then
    perform pg_advisory_xact_lock(hashtextextended('eos:knowledge_cap:' || uid::text, 0));
  end if;
  replay := eos.begin_sync_batch(uid, p_device_id, p_batch_id, p_entity_type, p_records, t.consent);
  if replay is not null then return replay; end if;

  for item in select x from jsonb_array_elements(p_records) as q(x) loop
    i := i + 1;
    rec := case when jsonb_typeof(item) = 'object' then item -> 'record' end;
    key := eos.item_key(rec, case p_entity_type when 'session' then 'sessionId' when 'result' then 'resultId' when 'note' then 'noteId'
                                                when 'review_item' then 'reviewItemId' else 'knowledgeId' end);
    outcome := null; reason := null; retryable := false; ignored := '{}'; cur_rev := null;
    begin
      if jsonb_typeof(item) <> 'object' or jsonb_typeof(rec) <> 'object' then perform eos.reject('record_not_object'); end if;
      for cname in select jsonb_object_keys(item) loop
        if cname not in ('record', 'baseRevision') then perform eos.reject('unknown_field'); end if;
      end loop;
      base := eos.f_int(item, 'baseRevision', 1, 2147483647, false);
      if octet_length(rec::text) > 524288 then perform eos.reject('record_too_large'); end if;
      row := case p_entity_type
        when 'session' then eos.map_session(rec)
        when 'result' then eos.map_result(rec)
        when 'note' then eos.map_note(rec)
        when 'review_item' then eos.map_review_item(rec)
        else eos.map_knowledge(rec) end;
      ignored := array(select jsonb_array_elements_text(row -> '_ignored'));
      if p_entity_type = 'knowledge' then row := eos.knowledge_precheck(uid, row); end if;

      select * into res from eos.apply_snapshot(uid, p_device_id, p_entity_type, row, base);
      outcome := res.outcome; reason := res.reason; cur_rev := res.current_revision;
      if outcome = 'accepted' and p_entity_type = 'session' then
        perform eos.replace_session_children(uid, (row ->> 'session_id')::uuid, row -> '_children');
      elsif outcome = 'accepted' and p_entity_type = 'knowledge' then
        perform eos.replace_knowledge_tags(uid, (row ->> 'knowledge_id')::uuid, row -> '_tags');
      end if;
    exception
      when sqlstate 'EOS01' then
        outcome := 'rejected'; reason := left(sqlerrm, 120); ignored := '{}';
      when integrity_constraint_violation or data_exception then
        get stacked diagnostics cname = constraint_name;
        outcome := 'rejected'; ignored := '{}';
        reason := case when cname is not null and cname <> '' then left('constraint:' || cname, 120) else 'invalid_record' end;
    end;
    retryable := coalesce(reason in ('revision_conflict', 'revision_required'), false);
    insert into eos.sync_receipts (user_id, batch_id, item_index, item_key, outcome, reason, retryable, ignored_fields, current_revision)
    values (uid, p_batch_id, i, key, outcome, reason, retryable, ignored, cur_rev);
  end loop;
  return eos.finish_sync_batch(uid, p_batch_id);
end $$;

-- Nhật ký ôn: p_entries là mảng mục ReviewEntry (client 1.3). Đồng ý remote_sync_knowledge. Kết quả từng mục:
--   mới → accepted | cùng review_id cùng nội dung → duplicate | cùng review_id khác nội dung → review_conflict (KHÔNG ghi đè)
--   mục kiến thức có bia mộ → deleted_on_server | chưa có trên máy chủ → knowledge_not_found (thử lại sau khi gửi mục)
--   lượt testData=true trên mục học thật → test_data_mismatch (WP1.1 F-07; không thử lại)
--   quá 10 000 mục / mục kiến thức → review_log_full. effective_at = reviewed_at, trừ khi đồng hồ thiết bị nhanh > 5 phút
--   (khi đó = thời điểm nhận, clock_skew = true). Ôn ngoại tuyến lâu (quá khứ) vẫn hợp lệ.
create function eos.ingest_review_log(p_device_id uuid, p_batch_id uuid, p_entries jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user(); replay jsonb; e jsonb; i int := -1; key text; outcome text; reason text; retryable boolean;
  cname text; rid uuid; kid uuid; kind text; grade text; status text; rat timestamptz; eff timestamptz; skew boolean; seq bigint;
  h text; prev text; sv text; td boolean; recv timestamptz := date_trunc('milliseconds', now());
begin
  replay := eos.begin_sync_batch(uid, p_device_id, p_batch_id, 'review_log', p_entries, 'remote_sync_knowledge');
  if replay is not null then return replay; end if;

  for e in select x from jsonb_array_elements(p_entries) as q(x) loop
    i := i + 1;
    key := eos.item_key(e, 'reviewId');
    outcome := null; reason := null; retryable := false;
    begin
      if jsonb_typeof(e) <> 'object' then perform eos.reject('record_not_object'); end if;
      for cname in select jsonb_object_keys(e) loop
        if eos.is_forbidden_key(cname) then perform eos.reject('sensitive_field'); end if;
        if cname not in ('reviewId','knowledgeId','kind','grade','status','reviewedAt','installId','clientSeq','effectiveAt',
                         'clockSkew','schemaVersion','createdAt','testData') then perform eos.reject('unknown_field'); end if;
      end loop;
      sv := coalesce(eos.f_text(e, 'schemaVersion', 11), '1.3.0');
      if eos.classify_schema_version(sv) not in ('known', 'future_minor') or not eos.schema_at_least(sv, '1.3.0') then
        perform eos.reject('invalid_schema_version');
      end if;
      rid := eos.f_uuid(e, 'reviewId');
      kid := eos.f_uuid(e, 'knowledgeId');
      kind := eos.f_enum(e, 'kind', array['graded', 'status_set']);
      grade := eos.f_enum(e, 'grade', array['again', 'hard', 'good'], false);
      status := eos.f_enum(e, 'status', array['new', 'learning', 'reviewing', 'mastered', 'archived'], false);
      if kind = 'graded' and (grade is null or status is not null) then perform eos.reject('invalid_field:grade'); end if;
      if kind = 'status_set' and grade is not null then perform eos.reject('invalid_field:status'); end if;
      rat := eos.f_ms(e, 'reviewedAt');
      seq := eos.f_int(e, 'clientSeq', 1, 1000000000000);
      perform eos.f_uuid(e, 'installId');
      perform eos.f_ms(e, 'effectiveAt', false);
      perform eos.f_bool(e, 'clockSkew');
      perform eos.f_ms(e, 'createdAt', false);
      td := coalesce(eos.f_bool(e, 'testData'), false);
      -- F-07: testData là NỘI DUNG — cùng reviewId mà đổi cờ (theo cả hai chiều) → review_conflict, không âm thầm bỏ/đổi cờ.
      h := eos.jsonb_sha256(jsonb_build_object('reviewId', rid, 'knowledgeId', kid, 'kind', kind, 'grade', grade, 'status', status,
                                               'reviewedAt', eos.ts_ms(rat), 'installId', (e ->> 'installId')::uuid, 'clientSeq', seq,
                                               'testData', td));

      select r.content_hash into prev from eos.knowledge_review_log r where r.user_id = uid and r.review_id = rid;
      if prev is not null then
        if prev = h then outcome := 'duplicate'; else perform eos.reject('review_conflict'); end if;
      elsif exists (select 1 from eos.data_tombstones x where x.user_id = uid and x.entity_type = 'knowledge' and x.entity_key = kid::text) then
        perform eos.reject('deleted_on_server');
      elsif not exists (select 1 from eos.knowledge_entries k where k.user_id = uid and k.knowledge_id = kid) then
        perform eos.reject('knowledge_not_found');
      elsif td and exists (select 1 from eos.knowledge_entries k where k.user_id = uid and k.knowledge_id = kid and not k.test_data) then
        -- F-07: lượt ôn dữ liệu test không được gắn vào mục học thật (tách biệt; không thể làm sai thống kê/SRS).
        perform eos.reject('test_data_mismatch');
      else
        perform pg_advisory_xact_lock(hashtextextended(uid::text || '|review|' || kid::text, 0));
        if (select count(*) from eos.knowledge_review_log r where r.user_id = uid and r.knowledge_id = kid) >= 10000 then
          perform eos.reject('review_log_full');
        end if;
        skew := rat > recv + interval '5 minutes';
        eff := case when skew then recv else rat end;
        insert into eos.knowledge_review_log (user_id, review_id, knowledge_id, kind, grade, status, reviewed_at, effective_at, clock_skew,
          install_id, client_seq, content_hash, test_data, schema_version, source_device_id, received_at)
        values (uid, rid, kid, kind, grade, status, rat, eff, skew, (e ->> 'installId')::uuid, seq, h,
          td, sv, p_device_id, recv)
        on conflict (user_id, review_id) do nothing;
        if found then outcome := 'accepted';
        else
          select r.content_hash into prev from eos.knowledge_review_log r where r.user_id = uid and r.review_id = rid;
          if prev = h then outcome := 'duplicate'; else perform eos.reject('review_conflict'); end if;
        end if;
      end if;
    exception
      when sqlstate 'EOS01' then
        outcome := 'rejected'; reason := left(sqlerrm, 120);
      when integrity_constraint_violation or data_exception then
        get stacked diagnostics cname = constraint_name;
        outcome := 'rejected';
        reason := case when cname is not null and cname <> '' then left('constraint:' || cname, 120) else 'invalid_record' end;
    end;
    retryable := coalesce(reason = 'knowledge_not_found', false);
    insert into eos.sync_receipts (user_id, batch_id, item_index, item_key, outcome, reason, retryable, ignored_fields, current_revision)
    values (uid, p_batch_id, i, key, outcome, reason, retryable, '{}', null);
  end loop;
  return eos.finish_sync_batch(uid, p_batch_id);
end $$;

-- ---------------------------------------------------------------------------------------------- 5. đọc
-- Hình dạng 1.2 (PHÉP CHIẾU cho backend 0.1 / client ≤ 0.3.1): origin luôn 'user' (lược đồ 1.2 chỉ có giá trị này; client 0.3.1
-- gửi lại không kèm origin → giá trị thật được giữ), schemaVersion ≥ 1.3 → '1.2.0'. Không có trường 1.3. Cùng chữ ký với 0010.
create or replace function eos.to_client_knowledge(k eos.knowledge_entries) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'knowledgeId', k.knowledge_id, 'type', k.type, 'title', k.title, 'fields', k.fields, 'note', k.note,
    'tags', coalesce((select jsonb_agg(t.label order by et.position)
                      from eos.knowledge_entry_tags et join eos.knowledge_tags t on t.user_id = et.user_id and t.tag_id = et.tag_id
                      where et.user_id = k.user_id and et.knowledge_id = k.knowledge_id), '[]'::jsonb),
    'errorCategory', k.error_category,
    'source', case when coalesce(k.source_session_id::text, k.source_test_id, k.source_result_id, k.source_qid,
                                 k.source_question_number::text, k.source_part_label) is null then null
                   else jsonb_build_object('sessionId', k.source_session_id, 'testId', k.source_test_id, 'resultId', k.source_result_id,
                                           'qid', k.source_qid, 'questionNumber', k.source_question_number, 'partLabel', k.source_part_label) end,
    'mastery', jsonb_build_object('level', k.mastery_level, 'label', k.mastery_label, 'reviewCount', k.mastery_review_count,
                                  'lastReviewedAt', eos.ts_ms(k.mastery_last_reviewed_at)),
    'origin', 'user', 'testData', k.test_data, 'testDataReason', k.test_data_reason,
    'createdAt', eos.ts_ms(k.client_created_at), 'updatedAt', eos.ts_ms(k.client_updated_at),
    'schemaVersion', case when eos.schema_at_least(k.schema_version, '1.3.0') then '1.2.0' else k.schema_version end)
$$;

-- Hình dạng 1.3 đầy đủ (client ≥ 1.3). schemaVersion luôn '1.3.0'; reviewState luôn 'confirmed' (máy chủ chỉ giữ mục đã duyệt).
-- normalizedKey/srs là trường dẫn xuất: client tự tính (WP4 có thể thêm vào API).
create function eos.to_client_knowledge_v13(k eos.knowledge_entries) returns jsonb
language sql stable set search_path = ''
as $$
  select eos.to_client_knowledge(k) || jsonb_build_object(
    'origin', k.origin, 'senseKey', k.sense_key, 'context', k.context, 'provenance', k.provenance,
    'learningStatus', k.learning_status, 'reviewState', 'confirmed', 'schemaVersion', '1.3.0')
$$;

-- Kéo thay đổi theo schema client. p_client_schema NULL hoặc < 1.3 → phép chiếu 1.2: ẩn loại phrasalVerb/idiom/insight nhưng
-- con trỏ VẪN tiến qua dòng bị ẩn (tính từ mọi dòng đã quét) → client cũ không kẹt, không bỏ sót.
create function eos.pull_entities(p_entity_type text, p_after bigint, p_limit integer, p_client_schema text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  uid uuid := eos.require_user(); items jsonb; lim int; gen bigint; last bigint; more boolean; scanned int;
  v13 boolean := p_client_schema is not null and eos.schema_at_least(p_client_schema, '1.3.0');
begin
  if p_entity_type not in ('note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_after is null or p_after < 0 then raise exception 'eos:invalid_cursor' using errcode = '22023'; end if;
  if p_client_schema is not null and not eos.is_schema_version(p_client_schema) then
    raise exception 'eos:invalid_schema_version' using errcode = '22023';
  end if;
  lim := least(greatest(coalesce(p_limit, 100), 1), 200);
  select data_generation into gen from eos.profiles where user_id = uid;
  if p_entity_type = 'note' then
    select coalesce(jsonb_agg(x.item order by x.seq), '[]'), count(*), max(x.seq) into items, scanned, last from (
      select n.change_seq seq, jsonb_build_object('key', n.note_id, 'changeSeq', n.change_seq, 'revision', n.revision,
             'serverUpdatedAt', n.server_updated_at, 'sourceDeviceId', n.source_device_id, 'record', eos.to_client_note(n)) item
      from eos.learning_notes n where n.user_id = uid and n.change_seq > p_after order by n.change_seq limit lim + 1) x;
  elsif p_entity_type = 'review_item' then
    select coalesce(jsonb_agg(x.item order by x.seq), '[]'), count(*), max(x.seq) into items, scanned, last from (
      select r.change_seq seq, jsonb_build_object('key', r.review_item_id, 'changeSeq', r.change_seq, 'revision', r.revision,
             'serverUpdatedAt', r.server_updated_at, 'sourceDeviceId', r.source_device_id, 'record', eos.to_client_review_item(r)) item
      from eos.review_items r where r.user_id = uid and r.change_seq > p_after order by r.change_seq limit lim + 1) x;
  else
    -- Quét lim+1 dòng theo change_seq; chỉ đưa vào items dòng hiển thị được với schema client.
    select coalesce(jsonb_agg(x.item order by x.seq) filter (where x.visible and x.rn <= lim), '[]'), count(*),
           max(x.seq) filter (where x.rn <= lim) into items, scanned, last from (
      select k.change_seq seq, row_number() over (order by k.change_seq) rn,
             (v13 or k.type = any (eos.knowledge_types_v12())) visible,
             jsonb_build_object('key', k.knowledge_id, 'changeSeq', k.change_seq, 'revision', k.revision,
               'serverUpdatedAt', k.server_updated_at, 'sourceDeviceId', k.source_device_id,
               'record', case when v13 then eos.to_client_knowledge_v13(k) else eos.to_client_knowledge(k) end) item
      from eos.knowledge_entries k where k.user_id = uid and k.change_seq > p_after order by k.change_seq limit lim + 1) x;
    more := scanned > lim;
    return jsonb_build_object('entityType', p_entity_type, 'items', items, 'nextCursor', coalesce(last, p_after),
                              'hasMore', more, 'dataGeneration', coalesce(gen, 0),
                              'knowledgeShape', case when v13 then '1.3.0' else '1.2.0' end);
  end if;
  more := scanned > lim;
  if more then
    items := items - lim;
    last := (items -> (lim - 1) ->> 'changeSeq')::bigint;
  end if;
  return jsonb_build_object('entityType', p_entity_type, 'items', items, 'nextCursor', coalesce(last, p_after),
                            'hasMore', more, 'dataGeneration', coalesce(gen, 0));
end $$;
revoke all on function eos.pull_entities(text, bigint, integer, text) from public, anon;
grant execute on function eos.pull_entities(text, bigint, integer, text) to authenticated;

-- Bản 3 tham số (backend 0.1 đang gọi) = phép chiếu 1.2.
create or replace function eos.pull_entities(p_entity_type text, p_after bigint, p_limit integer) returns jsonb
language sql stable security definer set search_path = ''
as $$ select eos.pull_entities(p_entity_type, p_after, p_limit, null) - 'knowledgeShape' $$;

create function eos.get_entity(p_entity_type text, p_key text, p_client_schema text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); out jsonb; k eos.knowledge_entries;
        v13 boolean := p_client_schema is not null and eos.schema_at_least(p_client_schema, '1.3.0');
begin
  if p_entity_type not in ('note', 'review_item', 'knowledge') then
    raise exception 'eos:invalid_entity_type' using errcode = '22023';
  end if;
  if p_key is null or char_length(p_key) not between 1 and 80 or p_key !~ '^[0-9A-Za-z:-]+$' then
    raise exception 'eos:invalid_keys' using errcode = '22023';
  end if;
  if p_client_schema is not null and not eos.is_schema_version(p_client_schema) then
    raise exception 'eos:invalid_schema_version' using errcode = '22023';
  end if;
  if p_entity_type = 'note' then
    select jsonb_build_object('key', n.note_id, 'changeSeq', n.change_seq, 'revision', n.revision, 'serverUpdatedAt', n.server_updated_at,
           'sourceDeviceId', n.source_device_id, 'record', eos.to_client_note(n)) into out
    from eos.learning_notes n where n.user_id = uid and n.note_id::text = p_key;
  elsif p_entity_type = 'review_item' then
    select jsonb_build_object('key', r.review_item_id, 'changeSeq', r.change_seq, 'revision', r.revision, 'serverUpdatedAt', r.server_updated_at,
           'sourceDeviceId', r.source_device_id, 'record', eos.to_client_review_item(r)) into out
    from eos.review_items r where r.user_id = uid and r.review_item_id = p_key;
  else
    select * into k from eos.knowledge_entries x where x.user_id = uid and x.knowledge_id::text = p_key;
    -- client < 1.3 không biết loại mới → coi như không có (không lộ hình dạng nó không xử lý được).
    if found and (v13 or k.type = any (eos.knowledge_types_v12())) then
      out := jsonb_build_object('key', k.knowledge_id, 'changeSeq', k.change_seq, 'revision', k.revision, 'serverUpdatedAt', k.server_updated_at,
             'sourceDeviceId', k.source_device_id,
             'record', case when v13 then eos.to_client_knowledge_v13(k) else eos.to_client_knowledge(k) end);
    end if;
  end if;
  if out is null and exists (select 1 from eos.data_tombstones t where t.user_id = uid and t.entity_type = p_entity_type and t.entity_key = p_key) then
    return jsonb_build_object('key', p_key, 'deleted', true);
  end if;
  return out;
end $$;
revoke all on function eos.get_entity(text, text, text) from public, anon;
grant execute on function eos.get_entity(text, text, text) to authenticated;

create or replace function eos.get_entity(p_entity_type text, p_key text) returns jsonb
language sql stable security definer set search_path = ''
as $$ select eos.get_entity(p_entity_type, p_key, null) $$;

-- Thiết bị báo phiên bản extension/schema hiện tại (C8) — để máy chủ biết thiết bị nào còn chạy client cũ.
create function eos.touch_device(p_device_id uuid, p_extension_version text, p_schema_version text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user();
begin
  perform eos.assert_active_device(uid, p_device_id);
  if p_extension_version is null or p_extension_version !~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$' then
    raise exception 'eos:invalid_extension_version' using errcode = '22023';
  end if;
  if not coalesce(eos.is_schema_version(p_schema_version), false) then
    raise exception 'eos:invalid_schema_version' using errcode = '22023';
  end if;
  update eos.devices set extension_version = p_extension_version, schema_version = p_schema_version, last_seen_at = now()
  where user_id = uid and device_id = p_device_id;
  return jsonb_build_object('deviceId', p_device_id, 'extensionVersion', p_extension_version, 'schemaVersion', p_schema_version);
end $$;
revoke all on function eos.touch_device(uuid, text, text) from public, anon;
grant execute on function eos.touch_device(uuid, text, text) to authenticated;

-- Trạng thái đồng bộ: thêm capabilities (client 1.3 chỉ gửi Knowledge 1.3 khi knowledgeSchema ≥ 1.3; chỉ kéo Knowledge khi
-- knowledgePull = 'client_schema' — backend 0.1 gọi pull_entities 3 tham số nên DB báo 'legacy_1_2'; backend 0.2 (WP4) ghi đè).
create or replace function eos.sync_status(p_device_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); d record; gen bigint;
begin
  select data_generation into gen from eos.profiles where user_id = uid;
  select device_id, label, data_generation, revoked_at, last_seen_at, schema_version, extension_version into d
  from eos.devices where user_id = uid and device_id = p_device_id;
  return jsonb_build_object(
    'dataGeneration', coalesce(gen, 0),
    'device', case when d.device_id is null then null else jsonb_build_object(
      'deviceId', d.device_id, 'label', d.label, 'dataGeneration', d.data_generation, 'revoked', d.revoked_at is not null,
      'lastSeenAt', d.last_seen_at) end,
    'resyncRequired', d.device_id is not null and d.revoked_at is null and d.data_generation < coalesce(gen, 0),
    'consent', jsonb_build_object(
      'remote_sync_activity', eos.has_active_consent(uid, 'remote_sync_activity'),
      'remote_sync_knowledge', eos.has_active_consent(uid, 'remote_sync_knowledge')),
    'lastBatchAt', (select max(received_at) from eos.sync_batches where user_id = uid and device_id = p_device_id),
    'serverCounts', jsonb_build_object(
      'events', (select count(*) from eos.learning_events where user_id = uid),
      'sessions', (select count(*) from eos.learning_sessions where user_id = uid),
      'results', (select count(*) from eos.exam_results where user_id = uid),
      'knowledge', (select count(*) from eos.knowledge_entries where user_id = uid)),
    'changeCursor', coalesce((select last_seq from eos.change_counters where user_id = uid), 0),
    'capabilities', jsonb_build_object('knowledgeSchema', (select value from eos.db_meta where key = 'client_schema_max_known'),
                                       'reviewLog', true, 'knowledgePull', 'legacy_1_2'),
    -- F-09: chỉ đề xuất nâng cấp khi ĐÃ có bản phát hành tương thích (db_meta extension_recommended_version ≠ ''), và thiết bị
    -- đang chạy bản cũ hơn. Mặc định '' → không bao giờ đề xuất (0011 áp trước backend 0.2 / extension 0.4.0). Đặt giá trị bằng
    -- một thao tác riêng khi phát hành (cần PO duyệt), không phải trong migration này.
    'recommendedExtensionVersion', nullif((select value from eos.db_meta where key = 'extension_recommended_version'), ''),
    'upgradeRecommended', coalesce(d.device_id is not null
      and (select value from eos.db_meta where key = 'extension_recommended_version') ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'
      and not eos.schema_at_least(d.extension_version, (select value from eos.db_meta where key = 'extension_recommended_version')), false));
end $$;

-- ---------------------------------------------------------------------------------------------- 6. xuất / xoá
create or replace function eos.export_sections() returns text[]
language sql immutable set search_path = ''
as $$ select array['profile','devices','consent_records','learning_sessions','learning_session_instances','learning_time_intervals',
                   'learning_events','exam_results','learning_notes','review_items','knowledge_entries','knowledge_tags',
                   'knowledge_entry_tags','knowledge_review_log','data_tombstones','privacy_requests'] $$;

create or replace function eos.export_sort_key(p_section text) returns text
language sql immutable set search_path = ''
as $$
  select case p_section
    when 'profile' then 't.user_id::text'
    when 'devices' then 't.device_id::text'
    when 'consent_records' then 'lpad(t.record_seq::text, 20, ''0'')'
    when 'learning_sessions' then 't.session_id::text'
    when 'learning_session_instances' then 't.session_id::text || ''|'' || t.instance_id::text'
    when 'learning_time_intervals' then 't.session_id::text || ''|'' || t.instance_id::text || ''|'' || t.interval_kind || ''|'' || to_char(t.starts_at at time zone ''UTC'', ''YYYYMMDDHH24MISSUS'')'
    when 'learning_events' then 't.event_id::text'
    when 'exam_results' then 't.result_uid::text'
    when 'learning_notes' then 't.note_id::text'
    when 'review_items' then 't.review_item_id'
    when 'knowledge_entries' then 't.knowledge_id::text'
    when 'knowledge_tags' then 't.tag_id::text'
    when 'knowledge_entry_tags' then 't.knowledge_id::text || ''|'' || lpad(t.position::text, 6, ''0'')'
    when 'knowledge_review_log' then 't.review_id::text'
    when 'data_tombstones' then 't.entity_type || ''|'' || t.entity_key'
    when 'privacy_requests' then 't.request_id::text'
  end
$$;

create or replace function eos.export_manifest() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); gen bigint; as_of timestamptz := now() - interval '2 minutes';
begin
  select data_generation into gen from eos.profiles where user_id = uid;
  return jsonb_build_object(
    'format', 'english-os-cloud-export', 'formatVersion', '1.0.0', 'dbVersion', (select value from eos.db_meta where key = 'db_version'),
    'asOf', as_of, 'generatedAt', now(), 'dataGeneration', coalesce(gen, 0), 'sections', to_jsonb(eos.export_sections()),
    'pageLimitMax', 500,
    'counts', jsonb_build_object(
      'learning_events', (select count(*) from eos.learning_events where user_id = uid and received_at <= as_of),
      'learning_sessions', (select count(*) from eos.learning_sessions where user_id = uid),
      'exam_results', (select count(*) from eos.exam_results where user_id = uid),
      'learning_notes', (select count(*) from eos.learning_notes where user_id = uid),
      'review_items', (select count(*) from eos.review_items where user_id = uid),
      'knowledge_entries', (select count(*) from eos.knowledge_entries where user_id = uid),
      'knowledge_review_log', (select count(*) from eos.knowledge_review_log where user_id = uid)));
end $$;

create or replace function eos.export_my_data() returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := eos.require_user(); out jsonb;
begin
  insert into eos.privacy_requests (user_id, request_type, status, completed_at) values (uid, 'export', 'completed', now());
  select jsonb_build_object(
    'format', 'english-os-central-export',
    'dbVersion', (select value from eos.db_meta where key = 'db_version'),
    'exportedAt', now(),
    'profile', (select to_jsonb(p) from eos.profiles p where p.user_id = uid),
    'devices', coalesce((select jsonb_agg(to_jsonb(d) order by d.registered_at) from eos.devices d where d.user_id = uid), '[]'),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) order by c.effective_at, c.recorded_at) from eos.consent_records c where c.user_id = uid), '[]'),
    'sessions', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object(
        'instances', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('intervals',
            coalesce((select jsonb_agg(jsonb_build_object('kind', t.interval_kind, 'startsAt', t.starts_at, 'endsAt', t.ends_at, 'approximate', t.approximate)
                                       order by t.interval_kind, t.starts_at)
                      from eos.learning_time_intervals t
                      where t.user_id = i.user_id and t.session_id = i.session_id and t.instance_id = i.instance_id), '[]')))
          from eos.learning_session_instances i where i.user_id = s.user_id and i.session_id = s.session_id), '[]'))
        order by s.client_created_at)
      from eos.learning_sessions s where s.user_id = uid), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.device_id, e.global_seq) from eos.learning_events e where e.user_id = uid), '[]'),
    'results', coalesce((select jsonb_agg(to_jsonb(r) order by r.first_seen_at) from eos.exam_results r where r.user_id = uid), '[]'),
    'notes', coalesce((select jsonb_agg(to_jsonb(n) order by n.client_created_at) from eos.learning_notes n where n.user_id = uid), '[]'),
    'reviewItems', coalesce((select jsonb_agg(to_jsonb(ri) order by ri.client_created_at) from eos.review_items ri where ri.user_id = uid), '[]'),
    'knowledge', coalesce((select jsonb_agg(to_jsonb(k) || jsonb_build_object('tags',
        coalesce((select jsonb_agg(t.label order by et.position) from eos.knowledge_entry_tags et
                  join eos.knowledge_tags t on t.user_id = et.user_id and t.tag_id = et.tag_id
                  where et.user_id = k.user_id and et.knowledge_id = k.knowledge_id), '[]'))
        order by k.client_created_at) from eos.knowledge_entries k where k.user_id = uid), '[]'),
    'knowledgeReviewLog', coalesce((select jsonb_agg(to_jsonb(r) order by r.knowledge_id, r.effective_at, r.install_id, r.client_seq, r.review_id)
        from eos.knowledge_review_log r where r.user_id = uid), '[]'),
    'tombstones', coalesce((select jsonb_agg(to_jsonb(t) order by t.deleted_at) from eos.data_tombstones t where t.user_id = uid), '[]'),
    'privacyRequests', coalesce((select jsonb_agg(to_jsonb(q) order by q.requested_at) from eos.privacy_requests q where q.user_id = uid), '[]')
  ) into out;
  return out;
end $$;

-- Tiến độ kiến thức theo trạng thái hiển thị ("Chờ bổ sung" dẫn xuất, không lưu).
create view eos.v_knowledge_progress with (security_invoker = true) as
  select k.user_id,
         case eos.knowledge_review_readiness(k.type, k.title, k.fields, k.learning_status)
           when 'archived' then 'archived' when 'not_reviewable' then 'note' when 'incomplete' then 'incomplete'
           else k.learning_status end as display_status,
         count(*)::int as entries
  from eos.knowledge_entries k
  where k.test_data = false   -- F-07: dữ liệu test không vào thống kê
  group by 1, 2;
grant select on eos.v_knowledge_progress to authenticated;

-- ---------------------------------------------------------------------------------------------- quyền + metadata
grant execute on function
  eos.schema_at_least(text, text), eos.knowledge_base_key(text), eos.knowledge_normalized_key(text, text), eos.knowledge_sense_key(text),
  eos.knowledge_types_v12(), eos.knowledge_types(), eos.knowledge_context_error(jsonb), eos.knowledge_provenance_error(jsonb, text),
  eos.knowledge_review_readiness(text, text, jsonb, text), eos.srs_replay(jsonb), eos.to_client_review_entry(eos.knowledge_review_log)
to authenticated, service_role;
revoke all on function eos.ingest_review_log(uuid, uuid, jsonb), eos.knowledge_srs_replay(uuid) from public, anon;
grant execute on function eos.ingest_review_log(uuid, uuid, jsonb), eos.knowledge_srs_replay(uuid) to authenticated;
revoke all on function eos.trg_review_log_append_only() from public, anon, authenticated;

update eos.db_meta set value = '1.3.0', updated_at = now() where key = 'client_schema_max_known';
update eos.db_meta set value = '0.3.0', updated_at = now() where key = 'db_version';
insert into eos.db_meta (key, value) values ('knowledge_entries_per_user_max', '20000'), ('review_entries_per_item_max', '10000'),
  ('srs_max_interval_days', '3650'), ('extension_recommended_version', '');

revoke execute on all functions in schema eos from public, anon;
