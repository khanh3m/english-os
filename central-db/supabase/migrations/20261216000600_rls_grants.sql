-- =====================================================================================================
-- Migration 0600: Row Level Security + quyền (grants)
-- Nguyên tắc:
--   • Bật RLS trên MỌI bảng của schema eos. Không có chính sách = từ chối.
--   • anon: không có quyền gì trên eos (không USAGE schema, không bảng, không hàm).
--   • authenticated: chỉ SELECT dòng của chính mình (user_id = auth.uid()). Mọi thao tác GHI đi qua hàm SECURITY DEFINER
--     đã kiểm tra quyền (0200/0700/0800). Ngoại lệ duy nhất: UPDATE vài cột hồ sơ của chính mình.
--   • service_role: vai trò backend tin cậy (BYPASSRLS trong Supabase) — chỉ dùng phía máy chủ, KHÔNG BAO GIỜ đưa vào
--     trình duyệt/extension. Có quyền bảng để bảo trì (dọn biên nhận, xuất/khôi phục).
--   • View: security_invoker = true (RLS của bảng gốc áp dụng với người gọi) — xem 0900.
-- Roll-forward only.
-- =====================================================================================================

-- ---------------------------------------------------------------------------------------------- bật RLS
alter table eos.db_meta                    enable row level security;
alter table eos.profiles                   enable row level security;
alter table eos.devices                    enable row level security;
alter table eos.consent_records            enable row level security;
alter table eos.learning_sessions          enable row level security;
alter table eos.learning_session_instances enable row level security;
alter table eos.learning_time_intervals    enable row level security;
alter table eos.learning_events            enable row level security;
alter table eos.exam_results               enable row level security;
alter table eos.learning_notes             enable row level security;
alter table eos.review_items               enable row level security;
alter table eos.knowledge_entries          enable row level security;
alter table eos.knowledge_tags             enable row level security;
alter table eos.knowledge_entry_tags       enable row level security;
alter table eos.sync_batches               enable row level security;
alter table eos.sync_receipts              enable row level security;
alter table eos.data_tombstones            enable row level security;
alter table eos.privacy_requests           enable row level security;

-- ---------------------------------------------------------------------------------------------- grants nền
revoke all on all tables in schema eos from public, anon, authenticated;
revoke all on schema eos from anon;
grant usage on schema eos to authenticated, service_role;

grant select on
  eos.db_meta, eos.profiles, eos.devices, eos.consent_records,
  eos.learning_sessions, eos.learning_session_instances, eos.learning_time_intervals, eos.learning_events,
  eos.exam_results, eos.learning_notes, eos.review_items, eos.knowledge_entries, eos.knowledge_tags, eos.knowledge_entry_tags,
  eos.sync_batches, eos.sync_receipts, eos.data_tombstones, eos.privacy_requests
to authenticated;
grant select on eos.v_consent_current to authenticated;
-- Hồ sơ: chỉ các cột người dùng được tự sửa.
grant update (display_name, preferred_language, timezone, learning_preferences) on eos.profiles to authenticated;

grant all on all tables in schema eos to service_role;

-- ---------------------------------------------------------------------------------------------- policies
-- (select auth.uid()) được bọc trong SELECT để PostgreSQL tính một lần cho mỗi câu lệnh (khuyến nghị hiệu năng của Supabase).
create policy db_meta_read on eos.db_meta for select to authenticated using (true);

create policy profiles_select_own on eos.profiles for select to authenticated using (user_id = (select auth.uid()));
create policy profiles_update_own on eos.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy devices_select_own on eos.devices for select to authenticated using (user_id = (select auth.uid()));
create policy consent_select_own on eos.consent_records for select to authenticated using (user_id = (select auth.uid()));

create policy sessions_select_own on eos.learning_sessions for select to authenticated using (user_id = (select auth.uid()));
create policy instances_select_own on eos.learning_session_instances for select to authenticated using (user_id = (select auth.uid()));
create policy intervals_select_own on eos.learning_time_intervals for select to authenticated using (user_id = (select auth.uid()));
create policy events_select_own on eos.learning_events for select to authenticated using (user_id = (select auth.uid()));

create policy results_select_own on eos.exam_results for select to authenticated using (user_id = (select auth.uid()));
create policy notes_select_own on eos.learning_notes for select to authenticated using (user_id = (select auth.uid()));
create policy review_items_select_own on eos.review_items for select to authenticated using (user_id = (select auth.uid()));
create policy knowledge_select_own on eos.knowledge_entries for select to authenticated using (user_id = (select auth.uid()));
create policy tags_select_own on eos.knowledge_tags for select to authenticated using (user_id = (select auth.uid()));
create policy entry_tags_select_own on eos.knowledge_entry_tags for select to authenticated using (user_id = (select auth.uid()));

create policy batches_select_own on eos.sync_batches for select to authenticated using (user_id = (select auth.uid()));
create policy receipts_select_own on eos.sync_receipts for select to authenticated using (user_id = (select auth.uid()));
create policy tombstones_select_own on eos.data_tombstones for select to authenticated using (user_id = (select auth.uid()));
create policy privacy_requests_select_own on eos.privacy_requests for select to authenticated using (user_id = (select auth.uid()));

-- Không có policy INSERT/UPDATE/DELETE nào khác cho authenticated (và không có grant tương ứng) → bị từ chối.
-- service_role có BYPASSRLS trong Supabase; không cần policy.
