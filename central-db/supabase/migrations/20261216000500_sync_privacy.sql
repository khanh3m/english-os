-- =====================================================================================================
-- Migration 0500: nền tảng đồng bộ (lô, biên nhận bền vững), bia mộ xoá (tombstone), yêu cầu quyền riêng tư
-- Không có HTTP endpoint. Đây chỉ là các bảng mà hàm ingest (0700) và xoá (0800) sử dụng trong CÙNG giao dịch.
-- Roll-forward only.
-- =====================================================================================================

-- ---------------------------------------------------------------------------------------------- sync batches
-- Một lần push({batchId, events}). batch_id do client sinh (UUID); duy nhất THEO NGƯỜI DÙNG.
-- request_hash = sha256 của mảng events gửi lên: cùng batchId + cùng nội dung → trả lại biên nhận đã lưu (retry an toàn);
-- cùng batchId + khác nội dung → từ chối batch_id_conflict (không xử lý lại).
create table eos.sync_batches (
  user_id         uuid not null references eos.profiles (user_id) on delete cascade,
  batch_id        uuid not null,
  device_id       uuid not null,
  batch_kind      text not null default 'events' check (batch_kind in ('events', 'session', 'result', 'note', 'review_item', 'knowledge')),
  request_hash    text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  item_count      integer not null check (item_count between 0 and 50),
  accepted_count  integer not null default 0 check (accepted_count >= 0),
  duplicate_count integer not null default 0 check (duplicate_count >= 0),
  rejected_count  integer not null default 0 check (rejected_count >= 0),
  received_at     timestamptz not null default now(),
  expires_at      timestamptz not null,
  primary key (user_id, batch_id),
  foreign key (user_id, device_id) references eos.devices (user_id, device_id) on delete cascade,
  check (expires_at > received_at)
);
comment on table eos.sync_batches is
  'Biên nhận lô đồng bộ. Chỉ tồn tại khi giao dịch ingest đã COMMIT → ack chỉ có thật sau commit. Giữ có hạn (expires_at).';
create index sync_batches_expires_idx on eos.sync_batches (expires_at);
create index sync_batches_device_idx on eos.sync_batches (user_id, device_id, received_at desc);

create table eos.sync_receipts (
  user_id       uuid not null,
  batch_id      uuid not null,
  item_index    integer not null check (item_index between 0 and 49),
  -- eventId/khoá thực thể như client gửi (đã cắt ≤ 80 ký tự); NULL nếu client không gửi khoá đọc được.
  item_key      text check (item_key is null or char_length(item_key) <= 80),
  outcome       text not null check (outcome in ('accepted', 'duplicate', 'unchanged', 'rejected')),
  reason        text check (reason is null or reason ~ '^[A-Za-z0-9_:.-]{1,120}$'),
  retryable     boolean not null default false,
  ignored_fields text[] not null default '{}' check (cardinality(ignored_fields) <= 60),
  current_revision integer,
  primary key (user_id, batch_id, item_index),
  foreign key (user_id, batch_id) references eos.sync_batches (user_id, batch_id) on delete cascade,
  check ((outcome = 'rejected') = (reason is not null) or outcome = 'unchanged')
);
comment on table eos.sync_receipts is 'Kết quả từng mục trong lô. Không chứa payload — chỉ khoá, kết quả và mã lý do.';

-- ---------------------------------------------------------------------------------------------- tombstones
-- Bia mộ: bản ghi đã bị người dùng XOÁ TRÊN MÁY CHỦ. Hàm ingest từ chối tái tạo (deleted_on_server) — chặn retry cũ.
-- Bia mộ không chứa nội dung học tập: chỉ loại thực thể + khoá do client sinh (UUID / mã câu).
create table eos.data_tombstones (
  user_id     uuid not null references eos.profiles (user_id) on delete cascade,
  entity_type text not null check (entity_type in ('session', 'event', 'result', 'note', 'review_item', 'knowledge')),
  entity_key  text not null check (char_length(entity_key) between 1 and 80),
  deleted_at  timestamptz not null default now(),
  reason      text not null default 'user_request' check (reason ~ '^[a-z0-9_]{1,40}$'),
  request_id  uuid,
  primary key (user_id, entity_type, entity_key)
);
comment on table eos.data_tombstones is
  'Chặn bản ghi đã xoá bị tái tạo bởi hàng đợi/thiết bị cũ. Xoá toàn bộ dữ liệu dùng data_generation thay vì tombstone từng dòng.';

-- ---------------------------------------------------------------------------------------------- privacy requests
-- Nhật ký yêu cầu quyền riêng tư (xuất / xoá / thu hồi thiết bị / xoá tài khoản). Chỉ lưu SỐ LƯỢNG, không lưu nội dung.
-- Khi tài khoản bị xoá, user_id → NULL (bản ghi ẩn danh chứng minh yêu cầu đã thực hiện).
create table eos.privacy_requests (
  request_id   uuid primary key default gen_random_uuid(),
  user_id      uuid references eos.profiles (user_id) on delete set null,
  request_type text not null check (request_type in ('export', 'delete_selected', 'delete_all', 'revoke_device', 'delete_account')),
  status       text not null check (status in ('pending', 'completed', 'failed')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  affected     jsonb not null default '{}'::jsonb
               check (jsonb_typeof(affected) = 'object' and pg_column_size(affected) <= 2048 and eos.is_safe_json(affected)),
  check ((status = 'completed') = (completed_at is not null) or status = 'failed')
);
create index privacy_requests_user_idx on eos.privacy_requests (user_id, requested_at desc);
